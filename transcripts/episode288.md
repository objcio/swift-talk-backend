00:06 In the [previous episode](https://talk.objc.io/episodes/S01E287-concurrent-web-crawler-part-2), we made our crawler work in parallel; we used concurrently running child tasks to more quickly fetch all our site's pages.

## Task.yield

00:24 We resorted to `Task.sleep` to suspend the busy loop in which we try to get the next URL out of the queue for processing. Without it, one of the workers would occupy the thread, blocking other workers from adding new URLs to be crawled:

```swift
await withThrowingTaskGroup(of: Void.self) { group in
    for i in 0..<numberOfWorkers {
        group.addTask {
            while await !queue.done {
                guard let job = await queue.dequeue() else {
                    try await Task.sleep(nanoseconds: 100)
                    continue
                }
                let page = try await URLSession.shared.page(from: job)
                // ...
            }
        }
    }
}
```

01:24 An alternative to sleeping for an arbitrary length of time is calling `Task.yield`. This also gives the other tasks a chance to run, and it has almost the same effect:

```swift
await withThrowingTaskGroup(of: Void.self) { group in
    for i in 0..<numberOfWorkers {
        group.addTask {
            while await !queue.done {
                guard let job = await queue.dequeue() else {
                    await Task.yield
                    continue
                }
                let page = try await URLSession.shared.page(from: job)
                // ...
            }
        }
    }
}
```

01:47 The `Task.yield` API exists to create a suspension point in the middle of a long-running task. Let's say we're doing some indexing job in a database and we don't want to block the thread for the entire duration of this job. We could then call `Task.yield` after processing each chunk of 1,000 work items.

02:27 In our case, we're calling `Task.yield` in a loop until another worker has added more URLs to the queue. But there's no reason to keep checking the queue so rapidly. It'd make more sense if we had an API like the following:

```swift
await withThrowingTaskGroup(of: Void.self) { group in
    for i in 0..<numberOfWorkers {
        group.addTask {
            while let job = await queue.dequeue() {
                let page = try await URLSession.shared.page(from: job)
                // ...
            }
        }
    }
}
```

## Refactoring Queue

02:54 For this, we need to change how `dequeue` works. Even if the queue is empty, we shouldn't return `nil` immediately, because another worker might be running and add more jobs when it's done. We need a way to suspend `dequeue` if the queue is empty and other workers are still running.

04:16 We mark `dequeue` as `async`. If there's an element in the queue, we can return it. Otherwise, we have to somehow suspend the method until new items are added:

```swift
actor Queue {
    var items: Set<URL> = []
    var inProgress: Set<URL> = []
    
    func dequeue() async -> URL? {
        if let result = items.popFirst() {
            inProgress.insert(result)
            return result
        } else {
            // suspend
        }
    }
    
    func finish(_ item: URL) {
        inProgress.remove(item)
    }
    
    private var done: Bool {
        items.isEmpty && inProgress.isEmpty
    }
    
    func add(newItems: [URL]) {
        items.formUnion(newItems)
        // resume
    }
}
```

05:26 The only mechanisms with which we can suspend and resume execution manually are `withCheckedContinuation` and `withUnsafeContinuation`. The main use case for these APIs is to convert a completion handler into an async function. But we can also use them for suspension in different places, such as making a delegate async. And there's precedence in `AsyncStream`, which also uses the APIs in the way we intend to.

06:55 The first variant, `withCheckedContinuation`, checks at runtime that we don't call `resume` more than once, and it crashes if this rule is violated. It's best to write our code using this variant first, and to switch to `withUnsafeContinuation` when we're confident that we're using it correctly.

07:57 `withCheckedContinuation` also logs a message if we don't call `resume` before the continuation is deallocated. This second check is less airtight, because we can keep the continuation alive by storing a reference to it.

08:40 By calling `withCheckedContinuation`, we suspend the execution of the current context until we call `resume` on the continuation object we receive inside the closure. We want to call this function at a later time, so we store it in an array:

```swift
actor Queue {
    var items: Set<URL> = []
    var inProgress: Set<URL> = []
    var pendingDequeues: [() -> ()] = []
    
    func dequeue() async -> URL? {
        if let result = items.popFirst() {
            inProgress.insert(result)
            return result
        } else {
            await withCheckedContinuation { cont in
                pendingDequeues.append(cont.resume)
            }
            
        }
    }
    
    // ...
}
```

09:54 After the suspension, we check if there's an element in the `items` array by calling `dequeue` recursively:

```swift
actor Queue {
    var items: Set<URL> = []
    var inProgress: Set<URL> = []
    var pendingDequeues: [() -> ()] = []
    
    func dequeue() async -> URL? {
        if let result = items.popFirst() {
            inProgress.insert(result)
            return result
        } else {
            await withCheckedContinuation { cont in
                pendingDequeues.append(cont.resume)
            }
            return await dequeue()
        }
    }
    
    // ...
}
```

10:23 After adding new URLs in the `add(newItems:)` method, we call the stored resume functions, and then we remove them:

```swift
actor Queue {
    var items: Set<URL> = []
    var inProgress: Set<URL> = []
    var pendingDequeues: [() -> ()] = []
    
    // ...
    
    func add(newItems: [URL]) {
        items.formUnion(newItems)
        flushPendingDequeues()
    }
    
    private func flushPendingDequeues() {
        for cont in pendingDequeues {
            cont()
        }
        pendingDequeues.removeAll()
    }
}
```

11:37 This is a good moment to ask ourselves: what happens if we resume a continuation and this causes another element to be added to `pendingDequeues`? In other words, could the `pendingDequeues` array change in between the for loop and the removal of the stored functions? 

The answer is no. The `flushPendingDequeues` method is part of an actor, and an actor's (synchronous) methods run atomically. The continuations only resume after the actor finishes executing `flushPendingDequeues`.

## Missing Pieces

12:33 There are two things still missing from our code. First, we have to resume the suspended continuations when a worker is done with the last URL. Otherwise, workers might be awaiting new items even though there's nothing else coming in:

```swift
actor Queue {
    var items: Set<URL> = []
    var inProgress: Set<URL> = []
    var pendingDequeues: [() -> ()] = []
    
    // ...
    
    func finish(_ item: URL) {
        inProgress.remove(item)
        if done {
            flushPendingDequeues()
        }
    }
    
    private var done: Bool {
        items.isEmpty && inProgress.isEmpty
    }
    
    // ...
}
```

13:37 Secondly, we have to check whether the queue is done and return `nil` in the else branch of `dequeue`. Otherwise, we'd be waiting indefinitely:

```swift
actor Queue {
    var items: Set<URL> = []
    var inProgress: Set<URL> = []
    var pendingDequeues: [() -> ()] = []
    
    func dequeue() async -> URL? {
        if let result = items.popFirst() {
            inProgress.insert(result)
            return result
        } else {
            if done {
                return nil
            }
            await withCheckedContinuation { cont in
                pendingDequeues.append(cont.resume)
            }
            return await dequeue()
        }
    }
    
    // ...
}
```

14:20 Now the crawler can finish the queue. We switch back to using the view's crawler to update our UI with the results:

```swift
struct ContentView: View {
    @StateObject var crawler = Crawler()
    @State var loading = false
    var body: some View {
        List {
            // ...
        }
        // ...
        .task { [crawler] in
            do {
                let start = Date()
                try await crawler.crawl(url: URL(string: "http://localhost:8000/")!, numberOfWorkers: 8)
                let end = Date()
                print(end.timeIntervalSince(start))
            } catch {
                print(error)
            }
        }
    }
}
```

## Complexity

14:38 It'd be interesting to see how often the `dequeue` method actually needs to suspend itself to await new URLs. We print a message to the console each time we suspend:

```swift
actor Queue {
    // ...

    func dequeue() async -> URL? {
        if let result = items.popFirst() {
            inProgress.insert(result)
            return result
        } else {
            if done {
                return nil
            }
            print("No items, going to suspend...")
            await withCheckedContinuation { cont in
                pendingDequeues.append(cont.resume)
            }
            return await dequeue()
        }
    }

    // ...
}
```

15:04 We're seeing around 15 suspensions, and this number can vary with each execution. We could try optimizing away some unnecessary suspensions by not always resuming every worker — but only the number of workers for which we've added new URLs. But this also adds more complexity to our code.

16:05 And it was already pretty tricky to get everything right. We had to make sure to resume suspended workers in two different places (when new URLs are added, and after finishing the last URL). Another thing we almost overlooked was checking if the queue is done, because if it is, `dequeue` should return `nil`.

All these details make the current implementation much more complicated than what we had before. Most of this complexity is incurred by storing a continuation outside the scope of the closure that receives it. And without extensive testing, we're not entirely sure that we got everything right. 

## Next

17:26 Next time, we want to do something about the app's state being stored in the crawler:

```swift
@MainActor
final class Crawler: ObservableObject {
    @Published var state: [URL: Page] = [:]
    
    // ...
}
```

It's possible to instantiate a `Crawler` object and call its `crawl` method multiple times. The results from those calls would all be collected in the same state variable. We should rethink this structure, and in the process, decouple the crawler from the UI.
