00:06 Last time, we just explored structured concurrency constructs, execution contexts, and actors, but today we want to add some functionality to our web archiver app: more specifically, we want to wrap `WKWebView` and take a snapshot of a web page.

00:39 We'll first see how we can get something working at all, and later we can see if we can improve our code. Before we begin, we have to fix some issues from last week; after we delete the global actor, the store's `nonisolated init`, and the asynchronous task that submits a link to the store, the app is in working order again.

## Wrapping WKWebView

01:17 To create a `WebView` wrapper, we need to import WebKit. The wrapper is an `NSViewRepresentable`, which means we need to implement `makeNSView`, `updateNSView`, and `makeCoordinator`. Xcode 16's AI-powered code completion appears to be able to write almost all of this for us:

```swift
struct WebView: NSViewRepresentable {
    class Coordinator: NSObject, WKNavigationDelegate {

    }

    func makeCoordinator() -> Coordinator {
        .init()
    }

    func makeNSView(context: Context) -> WKWebView {
        let result = WKWebView()
        result.navigationDelegate = context.coordinator
        return result
    }

    func updateNSView(_ nsView: WKWebView, context: Context) {

    }
}
```

02:09 We want to be able to load a page by passing a `URL` into the view, so we add a parameter, and we tell the wrapped web view to load the page when the URL changes:

```swift
struct WebView: NSViewRepresentable {
    var url: URL
    
    // ...

    func updateNSView(_ nsView: WKWebView, context: Context) {
        if nsView.url != url {
            let request = URLRequest(url: url)
            nsView.load(request)
        }
    }
}
```

02:29 In the navigation view's detail view, we look up the URL for the selected page ID, and we create a `WebView` with it:

```swift
struct ContentView: View {
    @State var store = Store()
    @State var currentURLString: String = "https://www.objc.io"
    @State var selectedPage: Page.ID?
    
    var body: some View {
        NavigationSplitView(sidebar: {
            List(selection: $selectedPage) {
                ForEach(store.pages) { page in
                    Text(page.url.absoluteString)
                }
            }
        }, detail: {
            if let s = selectedPage, let page = store.pages.first(where: { $0.id == s }) {
                WebView(url: page.url)
            } else {
                ContentUnavailableView("No page selected", systemImage: "globe")
            }
        })
        .toolbar {
            ToolbarItem(placement: .principal) {
                TextField("URL", text: $currentURLString)
                    .onSubmit {
                        if let u = URL(string: currentURLString) {
                            currentURLString = ""
                            store.submit(u)
                        }
                    }
            }
        }
    }
}
```

03:05 After we go to the app target's sandbox settings and allow outgoing connections, we can select a page in the sidebar and see it loading in the detail view:

![](https://d2sazdeahkz1yk.cloudfront.net/images/425-1.jpg)

03:33 We add some default values to our store, which makes it easy to check that the web view updates correctly when the selected URL changes:

```swift
@Observable
class Store {
    var pages: [Page] = [
        .init(url: .init(string: "https://www.objc.io")!),
        .init(url: .init(string: "https://www.apple.com")!)
    ]

    func submit(_ url: URL) {
        pages.append(Page(url: url))
    }
}
```

## Communicating with the Web View

04:13 Next, we want to add a button to take a bitmap snapshot of the currently loaded webpage. The main challenge with this is figuring out how we're going to communicate with the web view. Inside the wrapped `WKWebView`, we can request a snapshot and receive it in a callback, but since our `WebView` isn't a reference type, we can't simply call a method on the `WKWebView` inside it. Instead, we need a way for the `WKWebView` to send an image back out.

05:06 There are different ways for a child view to communicate to a parent, and the first thing we can try is passing a completion handler, i.e. a closure, into the web view. That also gives us the opportunity to await the asynchronous API we'll use to create the snapshot.

05:46 Let's start by adding a second toolbar item with a button to kick off the process:

```swift
struct ContentView: View {
    @State var store = Store()
    @State var currentURLString: String = "https://www.objc.io"
    @State var selectedPage: Page.ID?

    var body: some View {
        NavigationSplitView(sidebar: {
            List(selection: $selectedPage) {
                ForEach(store.pages) { page in
                    Text(page.url.absoluteString)
                }
            }
        }, detail: {
            if let s = selectedPage, let page = store.pages.first(where: { $0.id == s }) {
                WebView(url: page.url)
            } else {
                ContentUnavailableView("No page selected", systemImage: "globe")
            }
        })
        .toolbar {
            // ...
            ToolbarItem {
                Button("Take Snapshot") {

                }
            }
        }
    }
}
```

06:17 This button needs to execute a closure, which we have to receive from the `WebView`. For this, we want to pass into `WebView` a closure that returns a closure that returns a snapshot image, and we store that returned closure in a state property of `ContentView`, `takeSnapshot`:

```swift
struct ContentView: View {
    @State var store = Store()
    @State var currentURLString: String = "https://www.objc.io"
    @State var selectedPage: Page.ID?
    @State var takeSnapshot: () -> NSImage

    var body: some View {
        NavigationSplitView(sidebar: {
            // ...
        }, detail: {
            if let s = selectedPage, let page = store.pages.first(where: { $0.id == s }) {
                WebView(url: page.url, snapshot: { takeSnapshot in
                    self.takeSnapshot = takeSnapshot
                })
            } else {
                ContentUnavailableView("No page selected", systemImage: "globe")
            }
        })
        .toolbar {
            // ...
            ToolbarItem {
                Button("Take Snapshot") {
                    Task {
                        image = await takeSnapshot?()
                    }
                }
            }
        }
    }
}
```

07:12 Now we can run the stored `takeSnapshot` closure from the toolbar button's action closure, and we store the returned image in another state property, `image`:

```swift
struct ContentView: View {
    @State var store = Store()
    @State var currentURLString: String = "https://www.objc.io"
    @State var selectedPage: Page.ID?
    @State var image: NSImage?
    @State var takeSnapshot: () -> NSImage

    var body: some View {
        NavigationSplitView(sidebar: {
            // ...
        }, detail: {
            if let s = selectedPage, let page = store.pages.first(where: { $0.id == s }) {
                WebView(url: page.url, snapshot: { takeSnapshot in
                    self.takeSnapshot = takeSnapshot
                })
            } else {
                ContentUnavailableView("No page selected", systemImage: "globe")
            }
        })
        .toolbar {
            // ...
            ToolbarItem {
                Button("Take Snapshot") {
                    image = takeSnapshot()
                }
            }
        }
    }
}
```

07:34 In `WebView`, we add the property for the `snapshot` closure. This closure's parameter is another closure, which is the function that takes the snapshot. The closure parameter has to be marked as escaping, because the `ContentView` will be storing it for later use:

```swift
struct WebView: NSViewRepresentable {
    var url: URL
    var snapshot: (_ takeSnapshot: @escaping () -> NSImage) -> ()

    // ...
}
```

08:12 We need some default value for `takeSnapshot`, or we can just make the property optional:

```swift
struct ContentView: View {
    @State var store = Store()
    @State var currentURLString: String = "https://www.objc.io"
    @State var selectedPage: Page.ID?
    @State var image: NSImage?
    @State var takeSnapshot: (() async -> NSImage)?

    var body: some View {
        NavigationSplitView(sidebar: {
            // ...
        }, detail: {
            // ...
        })
        .toolbar {
            // ...
            ToolbarItem {
                Button("Take Snapshot") {
                    image = takeSnapshot?()
                }
            }
        }
    }
}
```

08:51 Then, `WebView` needs to call the `snapshot` closure with a function that returns an image. We can do this in `updateNSView`:

```swift
struct WebView: NSViewRepresentable {
    var url: URL
    var snapshot: (_ takeSnapshot: @escaping () async -> NSImage) -> ()

    // ...

    func updateNSView(_ nsView: WKWebView, context: Context) {
        snapshot({
            return NSImage() // todo
        })
        if nsView.url != url {
            let request = URLRequest(url: url)
            nsView.load(request)
        }
    }
}
```

09:58 Instead of returning an empty image, we want to call a method on `NSView` that takes a snapshot and passes it to a completion handler:

```swift
struct WebView: NSViewRepresentable {
    var url: URL
    var snapshot: (_ takeSnapshot: @escaping () -> NSImage) -> ()

    // ...

    func updateNSView(_ nsView: WKWebView, context: Context) {
        snapshot({
            nsView.takeSnapshot(with: nil, { img, _ in

            })
        })
        if nsView.url != url {
            let request = URLRequest(url: url)
            nsView.load(request)
        }
    }
}
```

10:34 Since the method passes the snapshot to a completion handler, we can't immediately return the image, but we have to make the `takeSnapshot` closure async:

```swift
struct WebView: NSViewRepresentable {
    var url: URL
    var snapshot: (_ takeSnapshot: @escaping () async -> NSImage) -> ()

    // ...
}
```

11:01 To bridge between a callback-based API and the async/await world, we can use `withCheckedContinuation`, which suspends until we call the continuation with a result:

```swift
struct WebView: NSViewRepresentable {
    var url: URL
    var snapshot: (_ takeSnapshot: @escaping () async -> NSImage) -> ()

    // ...

    func updateNSView(_ nsView: WKWebView, context: Context) {
        snapshot({
            await withCheckedContinuation { cont in
                nsView.takeSnapshot(with: nil) { img, _ in
                    cont.resume(returning: img!) // todo check for errors
                }
            }
        })
        if nsView.url != url {
            let request = URLRequest(url: url)
            nsView.load(request)
        }
    }
}
```

11:41 Following the compiler, we can work our way through the errors to update the rest of our code. The `takeSnapshot` property needs the `async` keyword:

```swift
struct ContentView: View {
    @State var store = Store()
    @State var currentURLString: String = "https://www.objc.io"
    @State var selectedPage: Page.ID?
    @State var image: NSImage?
    @State var takeSnapshot: (() async -> NSImage)?

    var body: some View {
        // ...
    }
}
```

11:51 And we have to call the closure inside a `Task`, which gives us an asynchronous execution context:

```swift
struct ContentView: View {
    @State var store = Store()
    @State var currentURLString: String = "https://www.objc.io"
    @State var selectedPage: Page.ID?
    @State var image: NSImage?
    @State var takeSnapshot: (() async -> NSImage)?

    var body: some View {
        NavigationSplitView(sidebar: {
            // ...
        }, detail: {
            // ...
        })
        .toolbar {
            // ...
            ToolbarItem {
                Button("Take Snapshot") {
                    Task {
                        image = await takeSnapshot?()
                    }
                }
            }
        }
    }
}
```

12:08 Now we get an important error — `NSImage` can't be returned from the asynchronous closure because it's non-sendable.

## Non-Sendable NSImage

12:19 We conform types to the `Sendable` protocol to say that they're safe to be transferred across execution contexts, i.e. to mark them as thread-safe. And `NSImage` is not marked as such by Apple because an `NSImage` is mutable, so it's susceptible to data races — e.g. while we're copying an image in one context, it may be changed from a different thread.

13:09 As a quick workaround, we can add the conformance for now, because we think the image is actually sendable for our purpose. This makes everything compile again:

```swift
// todo remove this
extension NSImage: @unchecked Sendable { }
```

13:30 We get a very good compiler warning, saying we shouldn't conform a type we don't own to a protocol we don't own. This makes sense, because we'll run into problems if Apple adds the conformance at some point in the future. For now though, we can make it work this way.

13:50 We can now display the snapshot as an overlay over the web view:

```swift
struct ContentView: View {
    @State var store = Store()
    @State var currentURLString: String = "https://www.objc.io"
    @State var selectedPage: Page.ID?
    @State var image: NSImage?
    @State var takeSnapshot: (() async -> NSImage)?

    var body: some View {
        NavigationSplitView(sidebar: {
            // ...
        }, detail: {
            if let s = selectedPage, let page = store.pages.first(where: { $0.id == s }) {
                WebView(url: page.url, snapshot: { takeSnapshot in
                    self.takeSnapshot = takeSnapshot
                })
                .overlay {
                    if let i = image {
                        Image(nsImage: i)
                            .scaleEffect(0.5)
                            .border(Color.red)
                    }
                }
            } else {
                ContentUnavailableView("No page selected", systemImage: "globe")
            }
        })
        .toolbar {
            // ...
        }
    }
}
```

14:31 And indeed, it shows up after we tap the snapshot button:

TODO screenshot at 14:38 

## Async takeSnapshot

14:39 Let's take another look at our code. `WebView` implements the `NSViewRepresentable` protocol, which inherits from `View`. Because it's a view, it also means that it's main actor-isolated. Therefore, every closure we define in it is also isolated to the main actor. Well, not every closure, because the compiler cannot guarantee that a completion handler passed to the `takeSnapshot` API is going to run in the same context, but `withCheckedContinuation` does check that the execution after a suspension point (marked with `await`) continues to run in the same context as before the suspension, i.e. the main actor in this case.

15:55 There's one other way to write the snapshot code without the completion handler, because there's also an asynchronous variant, which allows us to get rid of the `withCheckedContinuation` call:

```swift
struct WebView: NSViewRepresentable {
    var url: URL
    var snapshot: (_ takeSnapshot: @escaping () async -> NSImage) -> ()

    // ...

    func updateNSView(_ nsView: WKWebView, context: Context) {
        snapshot({
            return try! await nsView.takeSnapshot(configuration: nil)
        })
        if nsView.url != url {
            let request = URLRequest(url: url)
            nsView.load(request)
        }
    }
}
```

16:46 We can easily check our assumption that the closure inherits the main actor-isolation from the view. If we're correct, we should be on the main thread before we run the `snapshot` closure, and also inside the closure we return:

```swift
struct WebView: NSViewRepresentable {
    var url: URL
    var snapshot: (_ takeSnapshot: @escaping () async -> NSImage) -> ()

    // ...

    func updateNSView(_ nsView: WKWebView, context: Context) {
        assert(Thread.isMainThread)
        snapshot({
            assert(Thread.isMainThread)
            return try! await nsView.takeSnapshot(configuration: nil)
        })
        if nsView.url != url {
            let request = URLRequest(url: url)
            nsView.load(request)
        }
    }
}
```

17:22 And we can take a snapshot without a problem, which means the assertions are passed.

## The Proxy Pattern

17:32 We're not so happy with passing all these closures around, as this kind of code can get quickly out of hand if we want to add more functionality. And this is where we can take some inspiration from SwiftUI, which uses the proxy pattern to expose a method to a parent view. We can see this in `GeometryReader`, which passes a proxy object with geometry information into our closure, and also in `ScrollViewReader`, which gives us a proxy object with a method we can call to scroll to a certain position. Let's see if we can implement something similar and if it results in a nicer API.
