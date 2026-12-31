00:06 Over the past few episodes, we built a web crawler. After some prototyping, we made it work with async streams, and we suspended workers using manual continuations to avoid unnecessary work. Today, we'll add cancelation to the crawler.

## Adding the Cancel Button

00:37 Our goal is simple: we want to add a button to our UI that cancels the crawling operation.

00:45 Let's start by making the workers sleep during each page fetch so that the crawling takes longer:

```swift
// ...
while let job = await queue.dequeue() {
    let page = try await URLSession.shared.page(from: job)
    try await Task.sleep(nanoseconds: NSEC_PER_SEC / 10)
    let newURLs = page.outgoingLinks.filter { url in
        url.absoluteString.hasPrefix(basePrefix)
    }
    await queue.add(newItems: newURLs)
    cont.yield(page)
    await queue.finish(page.url)
    numberOfJobs += 1
}
// ...
```

01:08 In `ContentView`, we wrap the list of results in a `VStack`, and we add a button that flips a `canceled` state to `true`:

```swift
@MainActor
struct ContentView: View {
    @State var items: [URL: Page] = [:]
    @State var loading = false
    @State var canceled = false

    var body: some View {
        VStack {
            Button("Cancel") {
                canceled = true
            }
            List {
                ForEach(Array(items.keys.sorted(by: { $0.absoluteString < $1.absoluteString })), id: \.self) { url in
                    HStack {
                        Text(url.absoluteString)
                        Text(items[url]!.title)
                    }
                }
            }
            .overlay(
                Text("\(items.count) items")
                    .padding()
                    .background(Color.black.opacity(0.8))
            )
            .padding()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .task {
                do {
                    let start = Date()
                    let results = crawl(url: URL(string: "http://localhost:8000/")!, numberOfWorkers: 8)
                    for try await page in results {
                        self.add(page)
                    }
                    let end = Date()
                    print(end.timeIntervalSince(start))
                } catch {
                    print(error)
                }
            }
        }
    }
}
```

01:50 We want to use this state to cancel the view's stream-consuming task. Tasks have a built-in cancelation API, which also propagates to child tasks, and a task created with the `.task` view modifier is automatically canceled when the view disappears. Our view is the app's main view, so it never disappears, but we can simulate it going away by giving the task an explicit identifier. When the identifier changes, the old task is canceled and the new one is created. Within the task, we check the `canceled` state, and we do nothing if it's set to `true`:

```swift
@MainActor
struct ContentView: View {
    @State var items: [URL: Page] = [:]
    @State var loading = false
    @State var canceled = false

    var body: some View {
        VStack {
            // ...
            .task(id: canceled) {
                guard !canceled else { return }
                do {
                    let start = Date()
                    let results = crawl(url: URL(string: "http://localhost:8000/")!, numberOfWorkers: 8)
                    for try await page in results {
                        self.add(page)
                    }
                    let end = Date()
                    print(end.timeIntervalSince(start))
                } catch {
                    print(error)
                }
            }
        }
    }
}
```

02:50 Unfortunately, this isn't enough. As soon as we click the cancel button, the time interval is printed to the console. But after a while, the crawler still prints details about its workers to the console, which tells us it doesn't actually get canceled.

## Canceling the Crawler

03:23 The view's task does get canceled. We can verify this by letting a cancelation handler print a message to the console:

```swift
@MainActor
struct ContentView: View {
    @State var items: [URL: Page] = [:]
    @State var loading = false
    @State var canceled = false

    var body: some View {
        VStack {
            // ...
            .task(id: canceled) {
                guard !canceled else { return }
                await withTaskCancellationHandler(handler: {
                    print("The consumer task got canceled")
                }) {
                    do {
                        let start = Date()
                        let results = crawl(url: URL(string: "http://localhost:8000/")!, numberOfWorkers: 8)
                        for try await page in results {
                            self.add(page)
                        }
                        let end = Date()
                        print(end.timeIntervalSince(start))
                    } catch {
                        print(error)
                    }
                }
            }
        }
    }

    func add(_ page: Page) {
        items[page.url] = page
    }
}
```

04:09 But this is just the task on the consumer side — the one iterating over the async stream and adding pages to the displayed results. The producer task — the one with the crawler's workers — is still running:

```swift
func crawl(url: URL, numberOfWorkers: Int = 4) -> CrawlerStream {
    return CrawlerStream { cont in
        Task {
            do {
                try await crawlHelper(url: url, numberOfWorkers: numberOfWorkers, cont: cont)
                cont.finish(throwing: nil)
            } catch {
                cont.finish(throwing: error)
            }
        }
    }
}
```

05:26 When the consumer task is canceled, it terminates the async stream. We can respond to this termination by setting the continuation's `onTermination` property to a closure that cancels the producer task:

```swift
func crawl(url: URL, numberOfWorkers: Int = 4) -> CrawlerStream {
    return CrawlerStream { cont in
        let task = Task {
            do {
                try await crawlHelper(url: url, numberOfWorkers: numberOfWorkers, cont: cont)
                cont.finish(throwing: nil)
            } catch {
                cont.finish(throwing: error)
            }
        }
        cont.onTermination = { @Sendable _ in
            print("onTermination got called")
            task.cancel()
        }
    }
}
```

06:44 Now we can see that the termination handler gets called when we click the cancel button. But there's no sign of the workers finishing. To see what's going on, we print messages when the workers' task group finishes and when it throws an error:

```swift
fileprivate func crawlHelper(url: URL, numberOfWorkers: Int, cont: CrawlerStream.Continuation) async throws {
    let basePrefix = url.absoluteString
    let queue = Queue()
    await queue.add(newItems: [url])
    try await withThrowingTaskGroup(of: Void.self) { group in
        // ...
    }
    print("Task group done")
}

func crawl(url: URL, numberOfWorkers: Int = 4) -> CrawlerStream {
    return CrawlerStream { cont in
        let task = Task {
            do {
                try await crawlHelper(url: url, numberOfWorkers: numberOfWorkers, cont: cont)
                cont.finish(throwing: nil)
            } catch {
                print("Task group done with error")
                cont.finish(throwing: error)
            }
        }
        cont.onTermination = { @Sendable _ in
            print("onTermination got called")
            task.cancel()
        }
    }
}
```

08:26 Apparently, the task group (correctly) finishes with an error when we cancel the crawler. But we're concerned about the continuations we store off: any workers that are busy with their `URLSession` task get canceled, but what happens to workers that are suspended when we cancel them? We'll need to resume any stored continuations before the task group can finish.

## Suspended Workers

09:55 When we start crawling, there's just a single URL in the queue. The first worker takes this URL out of the queue, and the other workers suspend themselves until the first page is fetched. To see what happens if we cancel the crawler when workers are suspended, we can artificially increase the time it takes to finish processing the first URL:

```swift
// ...
while let job = await queue.dequeue() {
    let page = try await URLSession.shared.page(from: job)
    try await Task.sleep(nanoseconds: NSEC_PER_SEC * 10)
    // ...
}
// ...
```

10:52 When we cancel the crawler while the first URL is being processed, we see that the stream-consuming task gets canceled, but the crawling task group is still alive — it's not doing anything other than endlessly sitting and waiting. Inside the group, the child task that was working on the first URL actually finishes when canceled, but the other child tasks are still suspended, keeping the parent task alive.

12:15 When an active worker gets canceled, it throws a `CancellationError`:

```swift
fileprivate func crawlHelper(url: URL, numberOfWorkers: Int, cont: CrawlerStream.Continuation) async throws {
    let basePrefix = url.absoluteString
    let queue = Queue()
    await queue.add(newItems: [url])
    try await withThrowingTaskGroup(of: Void.self) { group in
        for i in 0..<numberOfWorkers {
            group.addTask {
                var numberOfJobs = 0
                while let job = await queue.dequeue() {
                    let page = try await URLSession.shared.page(from: job)
                    try await Task.sleep(nanoseconds: NSEC_PER_SEC*10)
                    let newURLs = page.outgoingLinks.filter { url in
                        url.absoluteString.hasPrefix(basePrefix)
                    }
                    await queue.add(newItems: newURLs)
                    cont.yield(page)
                    await queue.finish(page.url)
                    numberOfJobs += 1
                }
                print("Worker \(i) did \(numberOfJobs) jobs")
            }
        }
        do {
            for try await _ in group {
            }
        } catch {
            print("Worker error: \(error)") // prints "Worker error: CancellationError()"
            throw error
        }
    }
    print("Task group done")
}
```

13:22 When we catch this error, we need to wake up the other workers by resuming the stored continuations in the queue:

```swift
fileprivate func crawlHelper(url: URL, numberOfWorkers: Int, cont: CrawlerStream.Continuation) async throws {
    // ...
    try await withThrowingTaskGroup(of: Void.self) { group in
        for i in 0..<numberOfWorkers {
            group.addTask {
                // ...
            }
        }
        do {
            for try await _ in group {
            }
        } catch {
            print("Worker error: \(error)")
            await queue.flushPendingDequeues()
            throw error
        }
    }
    print("Task group done")
}
```

14:20 But just resuming the continuations isn't enough. Upon doing so, the suspended workers retry dequeuing a URL, only to find the queue empty and not done, so they're immediately suspended again.

15:31 We break out of this endless loop by letting `Queue` check if the task it's in is canceled, and if so, return `nil`:

```swift
actor Queue {
    var items: Set<URL> = []
    var inProgress: Set<URL> = []
    var seen: Set<URL> = []
    var pendingDequeues: [() -> ()] = []
    
    func dequeue() async -> URL? {
        guard !Task.isCancelled else { return nil }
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

16:20 Now the active workers throw an error when we cancel, and we catch this error and flush any pending dequeues, after which point the resumed workers ask the queue for the next item. The queue then returns `nil` because the task was canceled, and the worker tasks finish.

## Conclusion

16:58 When we first added the manual suspension to our implementation, it felt like a clean solution. But it turned out there were a lot of details that are easy to get wrong — and cancelation adds even more complexity. Looking back, our first solution in which we used `Task.sleep` to avoid a busy loop was much more robust. And in practice, there's not a big difference in performance. It's definitely possible to get things right with continuations, but it takes a lot of work and extensive testing.

18:29 That's it for our crawler — this series is now canceled! Let's look into a new topic in the next episode.
