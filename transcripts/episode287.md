00:06 Today we'll make our crawler work in parallel: rather than crawling our site serially, we'll divide the work over a few tasks running simultaneously.

## Task Group

00:18 The way to go about this in the world of structured concurrency is by creating a task group. We specify `Void.self` as the result type of the task group — we don't need to return anything, because we'll be directly mutating `state` from within the tasks:

```swift
@MainActor
final class Crawler: ObservableObject {
    @Published var state: [URL: Page] = [:]
    
    func crawl(url: URL) async throws {
        let basePrefix = url.absoluteString
        var queue: Set<URL> = [url]
        await withTaskGroup(of: Void.self) { group in
            // ...
        }
    }
}
```

00:49 If we didn't need to update our UI with fetched pages as they come in, we'd be able to collect the results locally in each task and then combine the results from all tasks once the work is done.

01:16 Another use case of returning a result from a task group is to race tasks against each other: if some result can be produced in various ways, we could start a bunch of tasks, only use the result from the fastest one, and cancel the others.

01:52 But in our case, `state` will hold the result when the task group finishes. We add four child tasks to the group, and we move the code that processes the queue into these tasks. Because we're calling some throwing functions in this code, we have to switch to `withThrowingTaskGroup`:

```swift
@MainActor
final class Crawler: ObservableObject {
    @Published var state: [URL: Page] = [:]
    
    func crawl(url: URL) async throws {
        let basePrefix = url.absoluteString
        var queue: Set<URL> = [url]
        await withThrowingTaskGroup(of: Void.self) { group in
            for _ in 0..<4 {
                group.addTask {
                    // ...
                }
            }
        }
       
    }
}
```

02:39 The compiler forces us to `await` the task group's result. In other words, we can do work in parallel, but we have to wait until all child tasks are done before we can continue. This is what it means to have structured concurrency: the group runs for as long as any child task is running. This helps us avoid mistakes, such as ignoring a canceled child task.

03:31 One thing to note about task groups is that they aren't yet considered suitable for parallelizing computationally expensive work. However, they're perfect for long-running IO tasks like web requests, which is what we're using the API for.

## Using Actors

04:05 After pasting the crawler's code into the child tasks, we get two kinds of errors. One is about the capture `queue` variable being mutated by concurrently running tasks. The other has to do with the fact that we're mutating `state` — a property isolated to the main actor.

04:20 We can fix the latter by using a method to mutate `state`. Because we've marked the class with `@MainActor`, the method's public interface will automatically be async because an actor needs to guarantee that accessing its properties and methods is executed serially:

```swift
@MainActor
final class Crawler: ObservableObject {
    @Published var state: [URL: Page] = [:]
    
    func add(_ page: Page) {
        state[page.url] = page
    }
    
    func crawl(url: URL, numberOfWorkers: Int = 4) async throws {
        let basePrefix = url.absoluteString
        var queue: Set<URL> = [url]
        await withThrowingTaskGroup(of: Void.self) { group in
            for _ in 0..<4 {
                group.addTask {
                    while let job = queue.popFirst() { // error
                        let page = try await URLSession.shared.page(from: job)
                        // ...
                        await self.add(page)
                    }
                }
            }
        }
       
    }
}
```

05:02 The next error says our `Page` struct is non-sendable. This is caused by the fact that `URL` hasn't been conformed to `Sendable`. Because we believe it should be, we add the conformance to silence the error:

```swift
extension URL: @unchecked Sendable { }
```

05:22 Most of the remaining errors have to do with the mutation of `queue`. The child tasks all mutate the queue by taking elements out of it. We have to make sure this access is serialized, so it makes sense to turn the queue into an actor:

```swift
actor Queue {
    var items: Set<URL> = []
    
    func dequeue() -> URL? {
        items.popFirst()
    }
}
```

07:19 We now call `dequeue` to get the next item from the queue, and we have to `await` this call to allow the switch to the serial execution context of the actor:

```swift
@MainActor
final class Crawler: ObservableObject {
    @Published var state: [URL: Page] = [:]
    
    func add(_ page: Page) {
        state[page.url] = page
    }
    
    func crawl(url: URL, numberOfWorkers: Int = 4) async throws {
        let basePrefix = url.absoluteString
        let queue = Queue()
        // ...
        await withThrowingTaskGroup(of: Void.self) { group in
            for _ in 0..<4 {
                group.addTask {
                    while let job = await queue.dequeue() {
                        let page = try await URLSession.shared.page(from: job)
                        // ...
                        await self.add(page)
                    }
                }
            }
        }
       
    }
}
```

07:42 An actor ensures that only one method or property is accessed at a time. So even though we call `dequeue` from four different tasks, these calls are executed serially. This means that an actor's method — as long as it's not `async` — will run from top to bottom without being interrupted by a call from another thread.

09:06 We also need a way to add URLs to the queue:

```swift
actor Queue {
    var items: Set<URL> = []
    
    func dequeue() -> URL? {
        items.popFirst()
    }

    func add(newItems: [URL]) {
        items.formUnion(newItems)
    }
}
```

09:53 We add the initial URL and the outgoing URLs of each page to the queue:

```swift
@MainActor
final class Crawler: ObservableObject {
    @Published var state: [URL: Page] = [:]
    
    func add(_ page: Page) {
        state[page.url] = page
    }
    
    func crawl(url: URL) async throws {
        let basePrefix = url.absoluteString
        let queue = Queue()
        await queue.add(newItems: [url])
        await withThrowingTaskGroup(of: Void.self) { group in
            for _ in 0..<numberOfWorkers {
                group.addTask {
                    while let job = await queue.dequeue() {
                        let page = try await URLSession.shared.page(from: job)
                        let newURLs = page.outgoingLinks.filter { url in
                            url.absoluteString.hasPrefix(basePrefix) && self.state[url] == nil // error
                        }
                        await queue.add(newItems: newURLs)
                        await self.add(page)
                    }
                }
            }
        }
       
    }
}
```

10:27 There's now one error left. In filtering the fetched page's outgoing links, we look up if we've already processed each link by checking if it's contained in `state`. But we can't reference `state` from the task, because the property is isolated to the main actor and the task can be running in any context. So we need a different way of checking whether a URL has already been seen. 

11:26 Let's consider adding a method to look up if a URL is already contained in `state`:

```swift
@MainActor
final class Crawler: ObservableObject {
    // ...
    
    func state(contains url: URL) -> Bool {
        state[url] != nil
    }
    
    // ...
}
```

11:59 The problem with this approach is that we're switching to the main actor's context for each item in the array. Normally, a context switch isn't necessarily expensive, but switching to the main actor definitely is. So it'd be better to fetch the seen URLs once and then use the local copy of the set to filter the page's outgoing links:

```swift
@MainActor
final class Crawler: ObservableObject {
    @Published var state: [URL: Page] = [:]
    
    func add(_ page: Page) {
        state[page.url] = page
    }
    
    func seenURLs() -> Set<URL> {
        Set(state.keys)
    }
    
    func crawl(url: URL) async throws {
        let basePrefix = url.absoluteString
        let queue = Queue()
        await queue.add(newItems: [url])
        await withThrowingTaskGroup(of: Void.self) { group in
            for _ in 0..<4 {
                group.addTask {
                    while let job = await queue.dequeue() {
                        let page = try await URLSession.shared.page(from: job)
                        let seen = await self.seenURLs()
                        let newURLs = page.outgoingLinks.filter { url in
                            url.absoluteString.hasPrefix(basePrefix) && !seen.contains(url)
                        }
                        await queue.add(newItems: newURLs)
                        await self.add(page)
                    }
                }
            }
        }
       
    }
}
```

## Fixing the Loop

13:35 Now our code compiles. To see how the work gets divided over the child tasks, we log a count of jobs at the end of each task:

```swift
@MainActor
final class Crawler: ObservableObject {
    @Published var state: [URL: Page] = [:]
    
    func add(_ page: Page) {
        state[page.url] = page
    }
    
    func seenURLs() -> Set<URL> {
        Set(state.keys)
    }
    
    func crawl(url: URL) async throws {
        let basePrefix = url.absoluteString
        let queue = Queue()
        await queue.add(newItems: [url])
        await withThrowingTaskGroup(of: Void.self) { group in
            for i in 0..<4 {
                group.addTask {
                    var numberOfJobs = 0
                    while let job = await queue.dequeue() {
                        let page = try await URLSession.shared.page(from: job)
                        let seen = await self.seenURLs()
                        let newURLs = page.outgoingLinks.filter { url in
                            url.absoluteString.hasPrefix(basePrefix) && !seen.contains(url)
                        }
                        await queue.add(newItems: newURLs)
                        await self.add(page)
                        numberOfJobs += 1
                    }
                    print("Worker \(i) did \(numberOfJobs) jobs")
                }
            }
        }
    }
}

/*
Worker 1 did 0 jobs
Worker 2 did 0 jobs
Worker 3 did 0 jobs
Worker 0 did 657 jobs
*/
```

14:39 Apparently, the first worker does all the work. Initially, there's a single URL in the queue. The first worker takes this URL out of the queue, and the other workers see an empty queue and finish immediately.

15:18 We need a way to keep the child tasks running as long as we're fetching a URL. To keep track of this, we store the in-progress URL in the queue as well. When dequeueing a URL, we move it to the `inProgress` set. We add a method to mark a URL as finished, in which we remove it from `inProgress`. We also write a computed property, `done`, which returns `true` if the `items` and `inProgress` sets are both empty:

```swift
actor Queue {
    var items: Set<URL> = []
    var inProgress: Set<URL> = []
    
    func dequeue() -> URL? {
        guard let result = items.popFirst() else { return nil }
        inProgress.insert(result)
        return result
    }
    
    func finish(_ item: URL) {
        inProgress.remove(item)
    }
    
    var done: Bool {
        items.isEmpty && inProgress.isEmpty
    }
    
    func add(newItems: [URL]) {
        items.formUnion(newItems)
    }
}
```

16:29 The while loop should now check the `done` property of the queue, and as long as the queue isn't done, we keep trying to pull a job out. We also have to remember to call `finish` with the URLs we've fetched:

```swift
@MainActor
final class Crawler: ObservableObject {
    @Published var state: [URL: Page] = [:]
    
    func add(_ page: Page) {
        state[page.url] = page
    }
    
    func seenURLs() -> Set<URL> {
        Set(state.keys)
    }
    
    func crawl(url: URL) async throws {
        let basePrefix = url.absoluteString
        let queue = Queue()
        await queue.add(newItems: [url])
        await withThrowingTaskGroup(of: Void.self) { group in
            for i in 0..<4 {
                group.addTask {
                    var numberOfJobs = 0
                    while await !queue.done {
                        guard let job = await queue.dequeue() else { continue }
                        let page = try await URLSession.shared.page(from: job)
                        let seen = await self.seenURLs()
                        let newURLs = page.outgoingLinks.filter { url in
                            url.absoluteString.hasPrefix(basePrefix) && !seen.contains(url)
                        }
                        await queue.add(newItems: newURLs)
                        await self.add(page)
                        await queue.finish(page.url)
                        numberOfJobs += 1
                    }
                    print("Worker \(i) did \(numberOfJobs) jobs")
                }
            }
        }
    }
}
```

17:39 Somehow our tasks never finish, which we know because nothing gets printed to the console. We can try to see what happens if we back off a little when the queue doesn't return an item — we add a short timeout before calling `dequeue` again:

```swift
while await !queue.done {
    guard let job = await queue.dequeue() else {
        try await Task.sleep(nanoseconds: 100)
        continue
    }
    // ...
}
```

18:27 Now the workers do finish, and they've divided the work pretty evenly:

```
Worker 3 did 173 jobs
Worker 2 did 177 jobs
Worker 1 did 174 jobs
Worker 0 did 173 jobs
```

18:33 To see the effect of parallelizing the crawler, we measure how long it takes to crawl the entire site:

```swift
@MainActor
final class Crawler: ObservableObject {
    // ...
    
    func crawl(url: URL, numberOfWorkers: Int = 4) async throws {
        let basePrefix = url.absoluteString
        let queue = Queue()
        await queue.add(newItems: [url])
        await withThrowingTaskGroup(of: Void.self) { group in
            for i in 0..<numberOfWorkers {
                group.addTask {
                    // ...
                }
            }
        }
       
    }
}
```

At first, we'll measure the time it takes a single worker:

```swift
// ...
.task {
    do {
        let crawler = Crawler()
        let start = Date()
        try await crawler.crawl(url: URL(string: "http://localhost:8000/")!, numberOfWorkers: 1)
        let end = Date()
        print(end.timeIntervalSince(start))
    } catch {
        print(error)
    }
}
```

19:24 A single worker finishes in 2.1 seconds. When we use 4 workers, it takes 0.7 seconds. Finally, 8 workers crawl the site in 0.5 seconds. We could go on to find the optimal number.

## Further Improvements

20:10 The trickiest part of parallelizing the crawler was to actually make sure the work was divided over multiple tasks. It was relatively easy to find in this small example, but if we hadn't tested our code, we may have never figured it out — the result was correct; it just took more time than necessary. 

20:41 We're not sure how we feel about having to use `Task.sleep` in the loop trying to get the next URL from the queue. It feels wrong to add an arbitrary delay, but without it, we seem to be blocking the queue, never giving another job the possibility to run. By adding the sleep statement, we suspend the loop and allow for other work to be done, such as inserting a new URL. On the other hand, perhaps sleeping actually isn't that bad for this particular use case, because we know we're waiting for a web request, so it doesn't make sense to keep trying very quickly.

22:03 There are a few other things we're not yet happy with. The fact that we have to call `finish` on the queue is a point of weakness: if we forget to do so, we end up with a broken state.

22:17 We can probably improve the logic of the crawler's while loop; it may contain some steps we're executing serially, but that can be done in parallel instead. Finally, processing the queue could also be refactored and cleaned up. Let's revisit this in another episode.
