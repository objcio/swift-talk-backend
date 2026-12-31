00:06 Today we want to improve the API of `WebView`. Last time, we wrote a complicated nesting of closures to get a snapshot out of the `WebView`, and we want to replace this with the reader/proxy pattern we know from SwiftUI. More specifically, we want to create a `WebViewReader` with a content view builder that receives a `WebViewProxy`. When we place our `WebView` in this view builder, we'll be able to take a snapshot of it by calling a method on the proxy.

00:42 To connect the `WebView` to the `WebViewReader` parent view, we can either set a preference on the `WebView` and pass the `NSView` up to the reader, or pass some object down to the `WebView` for it to pass the `NSView` into the object.

## WebViewReader

01:16 Let's first sketch out the basic API. `WebViewReader` is a view generic over the type of its content view. It takes a view builder function that accepts a `WebViewProxy` and returns a content view:

```swift
struct WebViewProxy {

}

struct WebViewReader<Content: View>: View {
    @ViewBuilder var content: (WebViewProxy) -> Content

    var body: some View {

    }
}
```

01:58 The proxy will contain a reference to the underlying `NSView`, and since we don't want to recreate this reference with every render pass, we store the proxy in a state property:

```swift
struct WebViewProxy {

}

struct WebViewReader<Content: View>: View {
    @State private var proxy = WebViewProxy()
    @ViewBuilder var content: (WebViewProxy) -> Content

    var body: some View {
        content(proxy)
    }
}
```

02:22 We can now wrap our `WebView` in a `WebViewReader` and use the proxy to take a snapshot from a toolbar button:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        NavigationSplitView(sidebar: {
            List(selection: $selectedPage) {
                ForEach(store.pages) { page in
                    Text(page.url.absoluteString)
                }
            }
        }, detail: {
            if let s = selectedPage, let page = store.pages.first(where: { $0.id == s }) {
                WebViewReader { proxy in
                    WebView(url: page.url, snapshot: {/*...*/})
                        .toolbar {
                            Button("Snapshot Alt") {
                                image = proxy.takeSnapshot()
                            }
                        }
                }
                .overlay {
                    // ...
                }
            } else {
                // ...
            }
        })
        // ...
    }
}
```

02:57 The proxy exposes a single method:

```swift
struct WebViewProxy {
    func takeSnapshot() async throws -> NSImage {
        fatalError()
    }
}
```

03:35 To implement it, we need access to the `WKWebView` wrapped by `WebView`. We can store the reference to the view in a box. The box holds an optional `WKWebView?`, and it starts out empty:

```swift
class Box<A> {
    var value: A
    init(_ value: A) {
        self.value = value
    }
}

struct WebViewProxy {
    var box: Box<WKWebView?> = Box(nil)

    func takeSnapshot() async throws -> NSImage {
        fatalError()
    }
}
```

04:33 We throw an error if `takeSnapshot` gets called before the box contains a `WKWebView`, but if we do have a view, we can forward the call to its `takeSnapshot` method:

```swift
struct NoWebViewError: Error {}

struct WebViewProxy {
    var box: Box<WKWebView?> = Box(nil)

    func takeSnapshot() async throws -> NSImage {
        guard let w = box.value else { throw NoWebViewError() }
        return try await w.takeSnapshot(configuration: nil)
    }
}
```

## Accessing the WKWebView

06:01 All that's left for `WebViewProxy` is to get access to the `WKWebView` somewhere down the view tree. For this, we want to pass the box down through the environment and have the `WebView` pick it up and populate it with its `WKWebView`.

06:37 We extend `EnvironmentValues` with a property for an optional box. The `@Entry` macro now generates an environment key and a getter and setter for the property. We then pass the box to the environment for the reader's content view:

```swift
extension EnvironmentValues {
    @Entry var webViewBox: Box<WKWebView?>?
}

struct WebViewReader<Content: View>: View {
    @State private var proxy = WebViewProxy()
    @ViewBuilder var content: (WebViewProxy) -> Content
    
    var body: some View {
        content(proxy)
            .environment(\.webViewBox, proxy.box)
    }
}
```

07:18 In `WebView`, we could use the `@Environment` property wrapper, but we can also access the environment directly via the context passed into `updateNSView`:

```swift
struct WebView: NSViewRepresentable {
    // ...

    func updateNSView(_ nsView: WKWebView, context: Context) {
        context.environment.webViewBox?.value = nsView
        // ...
    }
}
```

07:43 Note that the box needs to be a class, i.e. a reference type, so that we can mutate the contents of the box without triggering a redraw of the `WebViewReader`.

08:06 We now get a number of errors having to do with the new toolbar button. We need to call the proxy's asynchronous method inside a `Task` and use `try await`:

```swift
// ...
WebViewReader { proxy in
    WebView(url: page.url, snapshot: {/*...*/})
        .toolbar {
            Button("Snapshot Alt") {
                Task {
                    image = try await proxy.takeSnapshot()
                }
            }
        }
}
// ...
```

08:29 When we tap the button, it seems to work.

## Contexts

08:38 However, we get a purple warning saying the `WKWebView.takeSnapshot` method must be called from the main thread only. We're calling `takeSnapshot` from a task in our button's action closure. The task's body is executed by the main actor, because it inherits this context from the view, but we call the method with `await`, which suspends the execution by the main actor to run the method on some global actor.

10:00 Since `WKWebView.takeSnapshot` must be called on the main thread, we need to mark the proxy's method with `@MainActor`:

```swift
struct WebViewProxy {
    var box: Box<WKWebView?> = Box(nil)

    @MainActor
    func takeSnapshot() async throws -> NSImage {
        guard let w = box.value else { throw NoWebViewError() }
        return try await w.takeSnapshot(configuration: nil)
    }
}
```

10:21 Arguably, it would make sense to place the annotation on the proxy struct itself, because it's a view proxy, and views are isolated to the main actor. But the `box` property prevents the struct from being sendable, because classes are non-sendable by default. So, we can only isolate the `takeSnapshot` method to the main actor.

11:27 A lot of code can be removed now that we have our proxy working; we can get rid of the `snapshot` closure parameter of `WebView`, the `takeSnapshot` state property of `ContentView`, and the old toolbar button.

12:13 Interestingly, we also no longer need the extension that conformed `NSImage` to `Sendable`, because the compiler knows that the taken snapshot stays on the main actor.

12:46 We could try to see when the compiler starts to complain about `NSImage` being non-sendable, or what it accepts. For example, we don't get an error when we store the snapshot in our proxy, or even when we try reading the stored image in another method:

```swift
struct WebViewProxy {
    var box: Box<WKWebView?> = Box(nil)
    var test: Box<NSImage?> = Box(nil)

    @MainActor
    func takeSnapshot() async throws -> NSImage {
        guard let w = box.value else { throw NoWebViewError() }
        let img = try await w.takeSnapshot(configuration: nil)
        test.value = img
        return img
    }
    
    func foo() -> NSImage {
        return test.value ?? NSImage()
    }
}
```

13:50 We're guaranteed to be on the main actor in the `takeSnapshot` method. If we were to remove the `@MainActor` annotation from this method, the compiler would complain that `NSImage` is non-sendable. But the conformance to `Sendable` isn't required as long as the method is executed on the main actor, because then the image doesn't cross any context boundaries. It would only be a problem if we call `takeSnapshot` from a different actor, but we're good as long as we only access the image from the main actor context, and the compiler can prove that.

## Other Improvements

15:47 There are still a few things we can improve. Firstly, the toolbar button for taking a snapshot only appears when we've selected a page in the sidebar. That's because the toolbar button is part of the `WebViewReader` in the detail view.

16:20 Secondly, we might run into issues when we have multiple `WebView`s inside our `WebViewReader`. Currently, we pass the `WKWebView` to the proxy's box in the `updateNSView` method, which means that reader only has access to the `WebView` that has been updated most recently. This might lead to unexpected results, which we might be able to prevent by passing the view up to the reader through the preferences.

16:41 The first issue can be fixed by moving the entire view tree into the `WebViewReader`. That way, the toolbar item is present at all times — although it'll only take a snapshot when we have an active `WebView` around:

```swift
struct ContentView: View {
    @State var store = Store()
    @State var currentURLString: String = "https://www.objc.io"
    @State var selectedPage: Page.ID?
    @State var image: NSImage?

    var body: some View {
        WebViewReader { proxy in
            NavigationSplitView(sidebar: {
                List(selection: $selectedPage) {
                    ForEach(store.pages) { page in
                        Text(page.url.absoluteString)
                    }
                }
            }, detail: {
                if let s = selectedPage, let page = store.pages.first(where: { $0.id == s }) {
                    WebView(url: page.url)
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
            .toolbar {
                Button("Snapshot Alt") {
                    Task {
                        image = try await proxy.takeSnapshot()
                    }
                }
            }
        }
    }
}
```

17:42 The benefit of using the reader/proxy pattern is that we can easily add more methods to the proxy as we need them and get direct access to functionalities of the `NSView` without exposing the entire view itself. This is a big improvement compared to the nested closures from last week.
