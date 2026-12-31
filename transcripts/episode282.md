00:06 Let's continue experimenting with Swift's concurrency APIs. We're building a simple download manager for this purpose, and today, we want to show the progress of a download.

## Assigning a Delegate

00:17 We start a download by calling `download(from:delegate:)` on the shared URL session, but we aren't passing in a delegate yet. This is fine for a download of a few kilobytes, but for larger files, it'd be nice to get some information about the download before it finishes.

00:41 We pass in `self` as the delegate for the download task. We implement two delegate methods that receive updates about the number of bytes written and the location of the finished download. We first print this information to the console to see what we get:

```swift
final class DownloadModel: NSObject, ObservableObject {
    // ...

    @MainActor @Published var state = State.notStarted

    @MainActor
    func start() async throws {
        state = .inProgress
        let (localURL, _) = try await URLSession.shared.downloadTask(from: url, delegate: nil)
        state = .done(localURL)
    }
}

extension DownloadModel: URLSessionDownloadDelegate {
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        print(location)
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        print(totalBytesWritten, totalBytesExpectedToWrite)
    }
}
```

01:28 When we try to download a file, the delegate doesn't seem to get any calls. It looks like setting a delegate through the new asynchronous `download` method is broken. Let's try using the old, synchronous API instead:

```swift
final class DownloadModel: NSObject, ObservableObject {
    // ...

    @MainActor
    func start() async throws {
        state = .inProgress
        let task = URLSession.shared.downloadTask(with: url)
        task.delegate = self
        task.resume()
    }
}
```

02:29 Now the delegate is called with progress updates and with the download location. We can use this information to update the model's `state` property:

```swift
extension DownloadModel: URLSessionDownloadDelegate {
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        state = .done(location)
    }

    // ...
}
```

02:52 An error pops up saying the `state` property can't be mutated from the delegate method because this method isn't part of the `MainActor` context. This makes sense, because the delegate method can be called from anywhere. Let's try marking the method with `@MainActor`:

```swift
extension DownloadModel: URLSessionDownloadDelegate {
    @MainActor
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        state = .done(location)
    }

    // ...
}
```

03:17 This makes the compiler error go away, but when we run the app and try to download a file, we still get a runtime warning about `state` being mutated from a background thread. This shows us that just marking the method as `@MainActor` doesn't have an effect on how it gets called.

## Enabling Compiler Warnings

03:44 `URLSession` calls the delegate method from the background thread it's working on. The fact that the delegate method isn't asynchronous means Swift is unable to suspend it to make a context switch onto the main thread — it would have to either dispatch the results to the main thread, meaning the delegate method would, rather confusingly, return before its code is executed, or it would have to do a synchronous dispatch, which is a bad idea because it would cause deadlocks.

05:11 So there's nothing Swift can do except show a compiler warning. We can set a flag in Xcode — `-Xfrontend -warn-concurrency` — to opt in to compiler warnings about concurrency.

05:32 After doing so, we get a warning about a different issue: we're capturing `self` in the action closure of the button that starts a download. We fix this by capturing the `model` instead, thus breaking the retain cycle:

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
                        try await model.start()
                    }
                }
            case .inProgress:
                ProgressView()
                        .progressViewStyle(.linear)
            case let .done(url):
                Text("Done: \(url)")
            }
        }
    }
}
```

06:03 Once we remove the `@MainActor` attribute from our delegate method, we get the error about mutating `state` again. We can fix this by pushing the mutation onto the `MainActor`. We have to further wrap this work in a `Task` because `MainActor.run` is asynchronous:

```swift
extension DownloadModel: URLSessionDownloadDelegate {
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        Task {
            await MainActor.run {
                state = .done(location)
            }
        }
    }

    // ...
}
```

07:06 Then the compiler gives us a warning about `location` being non-sendable. This suggests `URL` isn't thread-safe, but that seems to be a mistake, as `URL` is a value type. Perhaps it just hasn't been conformed to `Sendable` yet, but it probably should be. So, we'll ignore this warning for now.

08:15 Another warning states that `self` is non-sendable, referring to the `DownloadModel` class not being thread-safe. Guided by this warning, we decide to mark the entire model with `@MainActor`. That way, all methods and properties will be accessed on the main thread — as long as these accesses originate from an asynchronous context. And it makes sense for `DownloadModel` to be isolated to the main thread, because it's more or less a view model, and it uses `URLSession` to do any actual work:

```swift
@MainActor
final class DownloadModel: NSObject, ObservableObject, Sendable {
    let url: URL
    init(_ url: URL) {
        self.url = url
    }

    enum State {
        case notStarted
        case inProgress
        case done(URL)
    }

    @Published var state = State.notStarted

    func start() async throws {
        state = .inProgress
        let task = URLSession.shared.downloadTask(with: url)
        task.delegate = self
        task.resume()
    }
}
```

10:04 We no longer need to call `MainActor.run` to mutate `state`, because the task that executes this mutation now automatically inherits the `MainActor` execution context from the `DownloadModel`:

```swift
extension DownloadModel: URLSessionDownloadDelegate {
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        Task {
            state = .done(location)
        }
    }

    // ...
}
```

## Progress Reporting

11:38 We add two cases to the `DownloadModel.State` enum: one to indicate a download has started but we haven't received any updates about its progress yet, and one for when we do have information about the progress. We then set `state` to the appropriate values from the `start` method and the delegate methods:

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
        case inProgress(bytesWritten: UInt64, bytesExpected: UInt64)
        case done(URL)
    }

    @Published var state = State.notStarted

    func start() async throws {
        state = .started
        let task = URLSession.shared.downloadTask(with: url)
        task.delegate = self
        task.resume()
    }
}

extension DownloadModel: URLSessionDownloadDelegate {
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        Task {
            state = .done(location)
        }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        Task {
            state = .inProgress(bytesWritten: totalBytesWritten, bytesExpected: totalBytesExpectedToWrite)
        }
    }
}
```

13:14 In `DownloadView`, we handle the new `DownloadModel.State` cases by showing an indeterminate progress view for the `.started` case, and a determinate progress view for the `.inProgress` case:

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
                        try await model.start()
                    }
                }
            case .started:
                ProgressView()
                    .progressViewStyle(.linear)
            case let .inProgress(bytesWritten, bytesExpected):
                ProgressView("Progress", value: Double(bytesWritten), total: Double(bytesExpected))
                    .progressViewStyle(.linear)
            case let .done(url):
                Text("Done: \(url)")
            }
        }
    }
}
```

## Cancel and Resume

14:26 Next, we'd like to be able to cancel an in-progress download, so we add a cancel button next to the progress view:

```swift
struct DownloadView: View {
    @ObservedObject var model: DownloadModel
    
    var body: some View {
        VStack {
            Text("\(model.url)")
            switch model.state {
            // ...
            case let .inProgress(bytesWritten, bytesExpected):
                HStack {
                    ProgressView("Progress", value: Double(bytesWritten), total: Double(bytesExpected))
                        .progressViewStyle(.linear)
                    Button("Cancel") {
                        model.cancel()
                    }
                }
            // ...
            }
        }
    }
}
```

15:39 When `DownloadModel` starts a download task, we store the task to a property, and we add a method to cancel it:

```swift
@MainActor
final class DownloadModel: NSObject, ObservableObject, Sendable {
    // ...
    
    private var downloadTask: URLSessionDownloadTask?
    
    func start() async throws {
        state = .started
        let task = URLSession.shared.downloadTask(with: url)
        task.delegate = self
        task.resume()
        downloadTask = task
    }
    
    func cancel() {
        downloadTask?.cancel()
    }
}
```

16:36 That seems to work: when we start a large download and, after a while, click the cancel button, the progress bar stops moving.

16:53 There's also an API to cancel a download task with the option to resume it. This variant takes a closure that receives the downloaded data, which may be used to resume the task at a later point. But if we'd try to store this data in the model's `state` from the callback closure, we'd get a now-familiar runtime warning about `state` being mutated from a background thread:

```swift
@MainActor
final class DownloadModel: NSObject, ObservableObject, Sendable {
    // ...

    enum State {
        case notStarted
        case started
        case inProgress(bytesWritten: UInt64, bytesExpected: UInt64)
        case paused(resumeData: Data?)
        case done(URL)
    }

    // ...

    func cancel() {
        downloadTask?.cancel(byProducingResumeData: { resumeData in
            self.state = .paused(resumeData: resumeData)
        })
    }
}
```

18:04 As we've learned, we should only access the model's properties from an asynchronous context to allow the concurrency system to switch to the `MainActor`. 

We could do the same thing as in the delegate methods and wrap the mutation in a task. That would mean the model's `cancel` button remains synchronous, and it lets the task update the model's state whenever it's ready to do so. 

But we prefer to make the model's `cancel` method asynchronous, so that we can be sure the cancellation is done when the method returns:

```swift
@MainActor
final class DownloadModel: NSObject, ObservableObject, Sendable {
    // ...

    func cancel() async {
        let data = await downloadTask?.cancel()
        state = .paused(resumeData: data)
    }
}
```

19:35 For this to work, we need to turn the task's callback-based cancellation API into an asynchronous task. For cases like this — where we have to interface between synchronous and asynchronous code — we can use `withCheckedContinuation`. This executes a closure that receives a continuation. Within this closure, we can hit a callback-based API and let the callback call `resume` on the continuation to resume the asynchronous task. The compiler checks that we call `resume` exactly once (we can skip this check by using `withUnsafeContinuation`):

```swift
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

20:46 In `DownloadView`, we add the new `.paused` case to the switch statement. Also, now that the method is asynchronous, we have to wrap the `model.cancel()` call in a task, making sure to capture `model` instead of `self` in the task's closure:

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
                        try await model.start()
                    }
                }
            case .started:
                ProgressView()
                    .progressViewStyle(.linear)
            case .paused(resumeData: _):
                Text("Paused...")
            case let .inProgress(bytesWritten, bytesExpected):
                HStack {
                    ProgressView("Progress", value: Double(bytesWritten), total: Double(bytesExpected))
                        .progressViewStyle(.linear)
                    Button("Cancel") {
                        Task { [model] in
                            await model.cancel()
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

21:36 The next step would be to show a resume button if a download is paused, but it should be pretty straightforward to do so now.

## Next

21:47 We're not yet content about the fact that we create a `Task` instance in every delegate method. Next time, we can experiment with using an `AsyncStream` to see if that makes our code better or worse.
