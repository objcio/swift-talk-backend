00:06 Today, we want to refactor our crawler and decouple it from the UI. Currently, it's an `ObservableObject` that works by crawling asynchronously and updating its own state. We want to turn the crawler into a stream that yields `Page`s. Then, some other object can consume the stream and pass the results into a state variable for the view.

## Refactoring Queue

01:05 First, we'll move the logic of avoiding duplicate URLs into `Queue` so that we can remove the `seenURLs` method from the crawler and so we no longer have to filter out the seen URLs from each page's outgoing links:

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
        await queue.add(newItems: [url])
        await withThrowingTaskGroup(of: Void.self) { group in
            for i in 0..<numberOfWorkers {
                group.addTask {
                    var numberOfJobs = 0
                    while let job = await queue.dequeue() {
                        let page = try await URLSession.shared.page(from: job)
                        let newURLs = page.outgoingLinks.filter { url in
                            url.absoluteString.hasPrefix(basePrefix)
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

01:34 In `Queue`, we add a property, `seen`, to store the set of URLs we've already enqueued. In the `add(newItems:)` method, we filter out the items that have already been seen, and we add the remaining new items to both the `items` set and the `seen` set:

```swift
actor Queue {
    var items: Set<URL> = []
    var inProgress: Set<URL> = []
    var seen: Set<URL> = []
    var pendingDequeues: [() -> ()] = []
    
    // ...
    
    func add(newItems: [URL]) {
        let trulyNew = newItems.filter { !seen.contains($0) }
        seen.formUnion(trulyNew)
        items.formUnion(trulyNew)
        flushPendingDequeues()
    }
    
    // ...
}
```

02:31 We're now avoiding an extra hop to the main actor to fetch the seen URLs every time a crawler task fetches a page. This is a big improvement: the time it takes to crawl our site just went down from around 0.5 seconds to only 0.29 seconds.

## AsyncStream

03:36 Next, we want to restructure the crawler. We strip away the `Crawler` class, pulling its `crawl` method out into a free function. And instead of being an async throwing function, we make it return an `AsyncThrowingStream` of pages:

```swift
typealias CrawlerStream = AsyncThrowingStream<Page, Error>

func crawl(url: URL, numberOfWorkers: Int = 4) -> CrawlerStream {
    return CrawlerStream { cont in
        // ...
    }
}
```

05:15 The stream's initializer takes a closure in which we receive a continuation. This closure doesn't provide an async context, so we need to move the crawling logic into a task:

```swift
func crawl(url: URL, numberOfWorkers: Int = 4) -> CrawlerStream {
    return CrawlerStream { cont in
        Task {
            let basePrefix = url.absoluteString
            let queue = Queue()
            await queue.add(newItems: [url])
            await withThrowingTaskGroup(of: Void.self) { group in
                for i in 0..<numberOfWorkers {
                    group.addTask {
                        var numberOfJobs = 0
                        while let job = await queue.dequeue() {
                            let page = try await URLSession.shared.page(from: job)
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
            }
        }
    }
}
```

06:30 Instead of calling an `add` method with each crawled page, we now call the continuation's `yield` method.

## Using the Stream

06:55 In `ContentView`, we remove the crawler object, and we replace it with a state property, `items`, to store the crawled pages. In the view's task, we first call `crawl` to create a stream, and then we iterate over the stream, adding the results to the `items` property:

```swift
@MainActor
struct ContentView: View {
    @State var items: [URL: Page] = [:]

    var body: some View {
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
                    self.items[page.url] = page
                }
                let end = Date()
                print(end.timeIntervalSince(start))
            } catch {
                print(error)
            }
        }
    }
}
```

08:44 The compiler shows a warning that we can't capture `self` in the task because `ContentView` is non-sendable. In other words, the view needs to be safe to pass across execution contexts. 

09:46 When we mark `ContentView` as `@MainActor`, the compiler warning goes away, because we force Swift to only access the properties and methods of the view on the main actor:

```swift
@MainActor
struct ContentView: View {
    // ...
}
```

10:54 Running the crawler, we never see the print statement logging the time it takes to complete the crawl. So it seems that the for loop in `ContentView` is endlessly waiting for more results. We need to finish the stream to break out of the for loop, which we do by calling `finish` on the continuation when the task group is done:

```swift
func crawl(url: URL, numberOfWorkers: Int = 4) -> CrawlerStream {
    return CrawlerStream { cont in
        Task {
            let basePrefix = url.absoluteString
            let queue = Queue()
            await queue.add(newItems: [url])
            await withThrowingTaskGroup(of: Void.self) { group in
                for i in 0..<numberOfWorkers {
                    group.addTask {
                        var numberOfJobs = 0
                        while let job = await queue.dequeue() {
                            let page = try await URLSession.shared.page(from: job)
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
            }
            cont.finish(throwing: nil)
        }
    }
}
```

## Error Handling

12:22 There's another issue still. We use `withThrowingTaskGroup` to create a group of crawling tasks, but we're not actually handling any page fetching errors that might be thrown by any of the tasks. Before we fix that, we do a bit of cleanup by pulling out a helper function that creates the task group:

```swift
fileprivate func crawlHelper(url: URL, numberOfWorkers: Int, cont: CrawlerStream.Continuation) async {
    let basePrefix = url.absoluteString
    let queue = Queue()
    await queue.add(newItems: [url])
    await withThrowingTaskGroup(of: Void.self) { group in
        for i in 0..<numberOfWorkers {
            group.addTask {
                var numberOfJobs = 0
                while let job = await queue.dequeue() {
                    let page = try await URLSession.shared.page(from: job)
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
    }
}

func crawl(url: URL, numberOfWorkers: Int = 4) -> CrawlerStream {
    return CrawlerStream { cont in
        Task {
            await crawlHelper(url: url, numberOfWorkers: numberOfWorkers, cont: cont)
            cont.finish(throwing: nil)
        }
    }
}
```

14:05 `withThrowingTaskGroup` is marked as `rethrows`, which means it's only throwing if its body closure is throwing. The only thing we do in the body closure is call the `addTask` method on the group a number of times. This method eats up any errors coming from the child tasks, but we can iterate over the group to check for errors after the task group has finished. 

14:28 When we try reading the results from the tasks, the compiler starts to complain that `withThrowingTaskGroup` can throw, so we have to mark it with `try`:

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
        for try await _ in group {
        }
    }
}
```

15:08 This means that the helper method can also throw, and we need to respond by catching the first error and finishing the stream with it:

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

15:28 In the end, the `crawlHelper` function is almost exactly the same as the `Crawler.crawl` method we started with, but instead of adding pages to a dictionary, it yields the results through a stream.

## Cancelation

16:03 We haven't yet talked about cancelation of the stream. If we don't need all the results, we could take, say, the first 10 pages by calling `next` 10 times. But that doesn't stop the stream from producing and buffering all results. It'd be nice if we could actually cancel the stream's underlying tasks when we aren't interested in the other results. Let's look at this in a future episode.
