00:06 In the [previous episode](https://talk.objc.io/episodes/S01E283-delegates-and-asyncstream), about our download manager, we looked for a way to represent the download task delegate using a stream. Although we made it work, it wasn't a big improvement for our use case, because we looped over events in a stateless way. Today we'll look at a more promising pattern.

## Defining an Async Delegate

00:36 Currently, `URLSession` calls delegate methods on any queue — most likely a background queue. We wonder how Apple would bridge these calls to the world of structured concurrence — how would Apple design an API for that? One possibility is that it'd provide us with a stream of events. Although Swift already defines some event enums, it's not a very common pattern, especially not coming from Apple.

01:32 Another possibility is that there will be some kind of asynchronous delegate protocol. A simplified version of such a protocol could look like this:

```swift
protocol AsyncDownloadDelegate {
    func didFinishDownloading(location: URL) async
    func didWrite(bytesWritten: Int64, bytesExpected: Int64) async
}
```

02:11 It may look strange to require async methods on a delegate, since the caller of those methods probably isn't interested in awaiting their return. But defining a method as async has another effect: it creates the opportunity for a context switch. In other words, if we mark our delegate class as `@MainActor`, we can be sure that its async methods are executed on the main queue.

03:23 To get an idea of how we'd be able to use this async protocol, let's see if we can make it work by forwarding the method calls from our own `DownloadModelDelegate`:

```swift
final class DownloadModelDelegate: NSObject, URLSessionDownloadDelegate {
    var delegate: AsyncDownloadDelegate?
        
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        Task {
            await delegate?.didFinishDownloading(location: location)
        }
    }
    
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        Task {
            await delegate?.didWrite(bytesWritten: totalBytesWritten, bytesExpected: totalBytesExpectedToWrite)
        }
    }
}
```

04:28 Implementing the calls to the async delegate looks a lot like what we did in the first iteration of our delegate: we use `Task` to create an asynchronous context for awaiting each call.

04:43 If we require the delegate to be an object (by inheriting from `AnyObject`), we can make the reference weak and avoid retain cycles:

```swift
protocol AsyncDownloadDelegate: AnyObject {
    func didFinishDownloading(location: URL) async
    func didWrite(bytesWritten: Int64, bytesExpected: Int64) async
}

final class DownloadModelDelegate: NSObject, URLSessionDownloadDelegate {
    weak var delegate: AsyncDownloadDelegate?
        
    // ...
}
```

05:10 As we've seen before, we get compiler warnings about `URL` being non-sendable, but we'll keep ignoring this warning because we expect it to be fixed soon.

## Using the Async Delegate

05:44 Next, we conform our model to `AsyncDownloadDelegate`:

```swift
@MainActor
final class DownloadModel: ObservableObject, Sendable, AsyncDownloadDelegate {
    // ...
    
    @Published var progress: (bytesWritten: Int64, bytesExpected: Int64)?
    
    @Published var state = State.notStarted
    
    // ...
    
    func didFinishDownloading(location: URL) async {
        state = .done(location)
    }
    
    func didWrite(bytesWritten: Int64, bytesExpected: Int64) async {
        progress = (bytesWritten, bytesExpected)
    }
}
```

06:51 Since the delegate methods are marked `async` in the protocol, we can also implement them as such. And since our model is `@MainActor`, the methods will be executed on the main queue automatically. The combination of `@MainActor` and `async` guarantees this.

07:59 If `AsyncDownloadDelegate` were a real API provided by `URLSession`, then the above would be all we have to write. We can delete the `AsyncStream` and the for-await loop from the model. 

08:49 But we do still have to assign `self` as the async delegate:

```swift
@MainActor
final class DownloadModel: ObservableObject, Sendable, AsyncDownloadDelegate {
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
        delegate.delegate = self
        task.delegate = delegate
        task.resume()
        downloadTask = task
    }
    
    // ...
}
```

09:32 Looking at the code again, we realize that `start` no longer needs to be async because it doesn't use `await` anywhere.

10:25 After removing `async` from the method, we can also remove the `await` keyword from the call in our view, which in turn means we can get rid of the wrapping task:

```swift
struct DownloadView: View {
    @ObservedObject var model: DownloadModel
    
    var body: some View {
        VStack {
            // ...
            switch model.state {
            case .notStarted:
                Button("Start") {
                    model.start()
                }
            case .started:
                HStack {
                    if model.progress == nil {
                        ProgressView()
                            .progressViewStyle(.linear)
                    }
                    Button("Pause") {
                        Task { [model] in
                            await model.pause()
                        }
                    }
                }
            case .paused(resumeData: _):
                Text("Paused...")
                Button("Resume") {
                    model.start()
                }
            case let .done(url):
                Text("Done: \(url)")
            }
        }
    }
}
```

12:11 The `pause` method is currently also marked `async`. This is a clear message that the download will in fact be paused once the method returns. But our view doesn't really depend on this guarantee, so we could remove `async` and move the work into a task:

```swift
@MainActor
final class DownloadModel: ObservableObject, Sendable, AsyncDownloadDelegate {
    // ...
    
    func pause() {
        Task {
            let data = await downloadTask?.cancelByProducingResumeData()
            state = .paused(resumeData: data)
        }
    }
    
    // ...
}
```

13:40 By deciding to make the asynchronous work private to the model and not providing an async API to the outside, we can further simplify our view code, because we no longer need to create a task to await the call to `pause`:

```swift
struct DownloadView: View {
    @ObservedObject var model: DownloadModel
    
    var body: some View {
        VStack {
            // ...
            switch model.state {
            case .notStarted:
                Button("Start") {
                    model.start()
                }
            case .started:
                HStack {
                    if model.progress == nil {
                        ProgressView()
                            .progressViewStyle(.linear)
                    }
                    Button("Pause") {
                        model.pause()
                    }
                }
            case .paused(resumeData: _):
                Text("Paused...")
                Button("Resume") {
                    model.start()
                }
            case let .done(url):
                Text("Done: \(url)")
            }
        }
    }
}
```

## API Design

14:24 We could argue that once we're in the world of structured concurrency, we should stay in it. How `pause` is implemented can feel wrong to some, because by executing its work in a `Task`, it creates unstructured concurrency.

15:44 The only reason for having defined the delegate methods as being asynchronous is so that the delegate methods can be executed in the correct context. The consequence is that we have to use `await` to call those methods, even though we don't need return values, and we don't really care about when the async work is done.

## AsyncStream vs. Async Delegates

17:15 We might end up with both patterns side by side. For the XML parser we wrote, it makes a lot of sense to process an `AsyncStream` of events. With the download delegate, we don't really see an advantage for a stream, and an async delegate can clean up our code a lot.

18:10 If anything, the takeaway is to be careful when we're bridging between the two worlds. We can't assume that our methods get called on the main queue just because we write `@MainActor` — if they're called from a non-structured concurrency context, it could be on any queue. 

18:28 But if we define a method as async, it gets called in the correct context. This is even the case if the call originates from Objective-C, which sees an async method as a method with a completion callback and makes the context switch to call that callback.

19:00 It'll be interesting to see what happens between now and a next big release. Currently, we still have to deal with a lot of bridging when using structured concurrency and async/await. But let's see what the future brings us!
