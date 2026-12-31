00:06 We're still experimenting with async/await by building a download manager app. Today, we want to add the option to resume a paused download. We also want to refactor the download delegate by using an `AsyncStream` to bridge between the delegate methods and the view model's `MainActor` context.

## Resuming a Download

00:46 Let's start by making it possible to resume a download that's been paused. This is done by passing the resume data — which we obtained after pausing the download — into a new download task. Apart from that, the logic is the same as what we wrote in the `start` method, so we can combine the two:

```swift
@MainActor
final class DownloadModel: NSObject, ObservableObject, Sendable {
    // ...
    
    func start() async {
        state = .started
        let task: URLSessionDownloadTask
        if case let .paused(data?) = state {
            task = URLSession.shared.downloadTask(withResumeData: data)
        } else {
            task = URLSession.shared.downloadTask(with: url)
        }
        task.delegate = self
        task.resume()
        downloadTask = task
    }
    
    func pause() async {
        let data = await downloadTask?.cancel()
        state = .paused(resumeData: data)
    }
}
```

04:08 We update `DownloadView` to call `pause` instead of `cancel`, and we show a button to resume the download when we're in the paused state:

```swift
struct DownloadView: View {
    @ObservedObject var model: DownloadModel
    
    var body: some View {
        VStack {
            Text("\(model.url)")
            switch model.state {
            case .notStarted:
                Button("Start") {
                    Task { [model] in
                        await model.start()
                    }
                }
            case .started:
                ProgressView()
                    .progressViewStyle(.linear)
                }
            case .paused(resumeData: _):
                Text("Paused...")
                Button("Resume") {
                    Task { [model] in
                        await model.start()
                    }
                }
            case let .inProgress(bytesWritten, bytesExpected):
                HStack {
                    ProgressView("Progress", value: Double(bytesWritten), total: Double(bytesExpected))
                        .progressViewStyle(.linear)
                    Button("Cancel") {
                        Task { [model] in
                            await model.pause()
                        }
                    }
                }
            case let .done(url):
                Text("Done: \(url)")
            }
        }
    }
}
```

04:56 When we try to pause and then resume a download, it seems to start from the beginning again. We've made a mistake; at the top of the `start` method, we're discarding the resume data by setting `state` to `.started`. We should only do this after creating the download task using the resume data:

```swift
@MainActor
final class DownloadModel: NSObject, ObservableObject, Sendable {
    // ...
    
    func start() async {
        let task: URLSessionDownloadTask
        if case let .paused(data?) = state {
            task = URLSession.shared.downloadTask(withResumeData: data)
        } else {
            task = URLSession.shared.downloadTask(with: url)
        }
        state = .started
        task.delegate = self
        task.resume()
        downloadTask = task
    }
    
    // ...
}

```

05:41 To prevent the progress bar from disappearing when the download is paused, we pull the progress information out of the `State` enum and into a separate `@Published` property on the model:

```swift
@MainActor
final class DownloadModel: NSObject, ObservableObject, Sendable {
    let url: URL
    init(_ url: URL) {
        self.url = url
    }
    
    enum State {
        case notStarted
        case started
        case paused(resumeData: Data?)
        case done(URL)
    }
    
    @Published var progress: (bytesWritten: Int64, bytesExpected: Int64)?
    
    // ...
}

extension DownloadModel: URLSessionDownloadDelegate {
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        Task {
            state = .done(location)
        }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        Task {
            progress = (bytesWritten: totalBytesWritten, bytesExpected: totalBytesExpectedToWrite)
        }
    }
}
```

06:28 We update `DownloadView` to show the progress bar if `progress` is non-`nil`, and to show the indeterminate progress view if we're in the `.started` state and there's no progress information yet:

```swift
struct DownloadView: View {
    @ObservedObject var model: DownloadModel
    
    var body: some View {
        VStack {
            Text("\(model.url)")
            if let p = model.progress {
                ProgressView("Progress", value: Double(p.bytesWritten), total: Double(p.bytesExpected))
                    .progressViewStyle(.linear)
            }
            switch model.state {
            case .notStarted:
                Button("Start") {
                    Task { [model] in
                        await model.start()
                    }
                }
            case .started:
                HStack {
                    if model.progress == nil {
                        ProgressView()
                            .progressViewStyle(.linear)
                    }
                    Button("Cancel") {
                        Task { [model] in
                            await model.pause()
                        }
                    }
                }
            case .paused(resumeData: _):
                Text("Paused...")
                Button("Resume") {
                    Task { [model] in
                        await model.start()
                    }
                }
            case let .done(url):
                Text("Done: \(url)")
            }
        }
    }
}
```

## Cleanup

08:02 Last week, we wrote an async version of `URLSessionDownloadTask.cancel` to show how `withCheckedContinuation` can bridge between callback-based APIs and the async/await world:

```swift
@MainActor
final class DownloadModel: ObservableObject, Sendable {
    // ...
    
    func pause() async {
        let data = await downloadTask?.cancel()
        state = .paused(resumeData: data)
    }
}

extension URLSessionDownloadTask {
    func cancel() async -> Data? {
        await withCheckedContinuation { cont in
            self.cancel(byProducingResumeData: { data in
                cont.resume(returning: data)
            })
        }
    }
}
```

08:37 But we actually don't need this extension, because `URLSessionDownloadTask` provides an async version itself. So we can get rid of it and call `cancelByProducingResumeData` instead:

```swift
@MainActor
final class DownloadModel: ObservableObject, Sendable {
    // ...
    
    func pause() async {
        let data = await downloadTask?.cancelByProducingResumeData()
        state = .paused(resumeData: data)
    }
}
```

09:13 In the future, we might also want to do something about the pattern in which we create tasks for many buttons in our view. We have to do this because we're calling async methods and the button actions don't provide asynchronous contexts to await those calls.

## AsyncStream

10:13 Let's move on to the download delegate. This is the current situation: our model class conforms to the delegate protocol, and we update the model's `state` from the various delegate methods. In each method, we create a task so that the mutation of the `state` property can be dispatched onto the correct execution context.

10:42 We'd like to refactor this in such a way that the delegate doesn't know about concurrency — it'll simply call a callback when an event occurs.

10:59 We convert the extension into a separate class, `DownloadModelDelegate`, and we add an `onEvent` property that stores a closure. We also define an `Event` enum with a case for each of the delegate methods we implemented:

```swift
final class DownloadModelDelegate: NSObject, URLSessionDownloadDelegate {
    enum Event {
        case didFinish(URL)
        case didWrite(bytesWritten: Int64, bytesExpected: Int64)
    }

    var onEvent: (Event) -> () = { _ in }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        onEvent(.didFinish(location))
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        onEvent(.didWrite(bytesWritten: totalBytesWritten, bytesExpected: totalBytesExpectedToWrite))
    }
}
```

13:22 We initialize `onEvent` with an empty closure so that we don't have to write an initializer for the class.

13:56 In `DownloadModel`, we create an instance of the new delegate, and we assign it to the download task:

```swift
@MainActor
final class DownloadModel: ObservableObject, Sendable {
    // ...
    private var delegate = DownloadModelDelegate()

    func start() async {
        let task: URLSessionDownloadTask
        if case let .paused(data?) = state {
            task = URLSession.shared.downloadTask(withResumeData: data)
        } else {
            task = URLSession.shared.downloadTask(with: url)
        }
        state = .started
        task.delegate = delegate
        
        task.resume()
        downloadTask = task
    }

    // ...
}
```

14:31 We also need to set the delegate's `onEvent` callback. In it, we need a way to update the model's `state`. Instead of creating a task and switching over the event, we want to create an `AsyncStream` of events.

15:17 As we saw in [episode #272](https://talk.objc.io/episodes/S01E272-swift-concurrency-async-streams) about parsing XML, `AsyncStream` is a push-based system that buffers elements as they come in, and we can asynchronously iterate over these elements. There's also the pull-based `AsyncSequence`, which we can ask to produce a next element when we're ready for it. Since our download delegate is called whenever something happens, `AsyncStream` seems like the best fit.

16:05 We initialize the stream with a closure that receives a continuation. Within the closure, we define the delegate's `onEvent` callback, calling `yield` on the continuation with each event:

```swift
@MainActor
final class DownloadModel: ObservableObject, Sendable {
    // ...
    private var delegate = DownloadModelDelegate()

    func start() async {
        let task: URLSessionDownloadTask
        if case let .paused(data?) = state {
            task = URLSession.shared.downloadTask(withResumeData: data)
        } else {
            task = URLSession.shared.downloadTask(with: url)
        }
        state = .started
        task.delegate = delegate
        let stream = AsyncStream<DownloadModelDelegate.Event> { cont in
            delegate.onEvent = { event in
                cont.yield(event)
            }
        }
        task.resume()
        downloadTask = task
    }

    // ...
}
```

16:50 Then we consume the stream in a for-await loop, updating `state` to the appropriate value for each event:

```swift
@MainActor
final class DownloadModel: ObservableObject, Sendable {
    // ...
    private var delegate = DownloadModelDelegate()

    func start() async {
        let task: URLSessionDownloadTask
        if case let .paused(data?) = state {
            task = URLSession.shared.downloadTask(withResumeData: data)
        } else {
            task = URLSession.shared.downloadTask(with: url)
        }
        state = .started
        task.delegate = delegate
        let stream = AsyncStream<DownloadModelDelegate.Event> { cont in
            delegate.onEvent = { event in
                cont.yield(event)
            }
        }
        task.resume()
        downloadTask = task
        for await event in stream {
            switch event {
            case .didFinish(let url):
                state = .done(url)
            case let .didWrite(bytesWritten: written, bytesExpected: expected):
                progress = (written, expected)
            }
        }
    }

    // ...
}
```

17:37 The for loop iterates over each event from the delegate, and it suspends itself after each iteration. This goes on until the download finishes, after which the `start` method returns.

18:54 When we run the app, we discover a bug in our code, which causes the progress view to stay visible even after a download has finished. Before showing the progress view, we need to check if the amount of expected total bytes is larger than zero:

```swift
struct DownloadView: View {
    @ObservedObject var model: DownloadModel
    
    var body: some View {
        VStack {
            Text("\(model.url)")
            if let p = model.progress, p.bytesExpected > 0 {
                ProgressView("Progress", value: Double(p.bytesWritten), total: Double(p.bytesExpected))
                    .progressViewStyle(.linear)
            }
            // ...
        }
    }
}
```

## Finishing the Stream

19:51 But there's also still a problem with our `AsyncStream`. We can see this when we try printing a message at the end of the `start` method, after the for loop:

```swift
@MainActor
final class DownloadModel: ObservableObject, Sendable {
    // ...
    private var delegate = DownloadModelDelegate()

    func start() async {
        let task: URLSessionDownloadTask
        if case let .paused(data?) = state {
            task = URLSession.shared.downloadTask(withResumeData: data)
        } else {
            task = URLSession.shared.downloadTask(with: url)
        }
        state = .started
        task.delegate = delegate
        let stream = AsyncStream<DownloadModelDelegate.Event> { cont in
            delegate.onEvent = { event in
                cont.yield(event)
            }
        }
        task.resume()
        downloadTask = task
        for await event in stream {
            switch event {
            case .didFinish(let url):
                state = .done(url)
            case let .didWrite(bytesWritten: written, bytesExpected: expected):
                progress = (written, expected)
            }
        }
        print("All done")
    }

    // ...
}
```

20:09 The print statement never arrives, because we never break out of the for loop — we still need to finish the stream when we receive the `didFinish` event from the delegate:

```swift
// ...
let stream = AsyncStream<DownloadModelDelegate.Event> { cont in
    delegate.onEvent = { event in
        cont.yield(event)
        if case .didFinish = event {
            cont.finish()
        }
    }
}
// ...
```

21:05 Now we get "All done" printed in the console after a download finishes. But we're not out of the woods yet. When we pause and resume a download, we end up with multiple streams — one for each time the download task starts. 

We might try breaking out of the for loop when we're in the `.paused` state:

```swift
// ...
for await event in stream {
    if case .paused = state {
        break // todo maybe do this in the delegate?
    }
    switch event {
    case .didFinish(let url):
        state = .done(url)
    case let .didWrite(bytesWritten: written, bytesExpected: expected):
        progress = (written, expected)
    }
}
// ...
```

22:11 But it's better to follow our own lead and have the delegate tell us the download is paused by sending another event through the stream. Besides, the above doesn't even work: pausing the download doesn't trigger an event, so we don't get into an iteration of the for loop, thus we never reach the if statement to break out of the loop.

22:52 Let's instead implement another delegate method, `didCompleteWithError`, which is called with a specific error code if the download task is canceled. We let this method send a new event, `.didCancel`:

```swift
final class DownloadModelDelegate: NSObject, URLSessionDownloadDelegate {
    enum Event {
        case didCancel
        case didFinish(URL)
        case didWrite(bytesWritten: Int64, bytesExpected: Int64)
    }

    var onEvent: (Event) -> () = { _ in }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        onEvent(.didFinish(location))
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let n = error as? NSError, n.code == CFNetworkErrors.cfurlErrorCancelled.rawValue {
            onEvent(.didCancel)
        } else {
            print("Error", error) // todo
        }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        onEvent(.didWrite(bytesWritten: totalBytesWritten, bytesExpected: totalBytesExpectedToWrite))
    }
}
```

24:07 And we finish the stream when we receive `.didCancel`:

```swift
@MainActor
final class DownloadModel: ObservableObject, Sendable {
    // ...

    func start() async {
        let task: URLSessionDownloadTask
        if case let .paused(data?) = state {
            task = URLSession.shared.downloadTask(withResumeData: data)
        } else {
            task = URLSession.shared.downloadTask(with: url)
        }
        state = .started
        task.delegate = delegate
        let stream = AsyncStream<DownloadModelDelegate.Event> { cont in
            delegate.onEvent = { event in
                cont.yield(event)
                if case .didFinish = event {
                    cont.finish()
                }
                if case .didCancel = event {
                    cont.finish()
                }
            }
        }
        task.resume()
        downloadTask = task
        for await event in stream {
            switch event {
            case .didCancel:
                ()
            case .didFinish(let url):
                state = .done(url)
            case let .didWrite(bytesWritten: written, bytesExpected: expected):
                progress = (written, expected)
            }
        }
        print("All done")
    }

    // ...
}
```

## Discussion

24:50 We're not sure whether this refactoring improves our code. Once we're used to an asynchronous for loop, we like it as a way to handle events from the delegate. But we've had to write a lot of infrastructure to get here: the `Event` enum, the delegate callback, and the construction of the `AsyncStream`. And we had to be careful about finishing the stream correctly.

25:58 We don't really win all that much by converting the task-based delegate into a stream, because it doesn't hide away any complexity. 

Thinking back to the XML-parsing episodes, consuming a sequence of `XMLEvent`s was a huge win for the parsing logic, because we allowed the sequence to define the state of our application. For example, when we saw the start of an element, we'd jump into a different method to interpret the rest of the sequence.

But here, we have a stateless for loop: every time we receive an event, we just update a property. There's no real state in the for loop itself. In cases where we do stateful processing of events, a stream can be very helpful in simplifying our code.

27:10 Next time, we can explore more ways of bridging between the delegate pattern and the world of concurrency.
