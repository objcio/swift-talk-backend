00:06 At the end of the last episode, we were able to prevent a flicker of the placeholder before showing a cached image using the `MyAsyncImage` view, which manages the image loading for us. But we left our code in pretty bad shape, so we have to do some cleaning up.

01:12 By manually checking whether the cache contains a response for the image URL, we can load the image during the first render pass of the image view:

```swift
@MainActor
final class ImageLoader: ObservableObject {
    @Published private var _image: Image?
    
    func image(url: URL) -> Image? {
        if let i = _image { return i }
        
        if let resp = URLSession.shared.configuration.urlCache?.cachedResponse(for: .init(url: url)) {
            guard let nsImage = NSImage(data: resp.data) else { return nil }
            return Image(nsImage: nsImage)
        }
        
        return nil
    }
    
    func load(url: URL) async {
        do {
            //try await Task.sleep(nanoseconds: NSEC_PER_SEC*3)
            let (data, _) = try await URLSession.shared.data(from: url)
            guard let nsImage = NSImage(data: data) else { return }
            _image = Image(nsImage: nsImage)
        } catch {
            print(error)
        }
    }
}
```

01:32 This works, but having to pass the URL in twice — first to load the image, and then again to get the loaded image out — isn't very elegant:

```swift
struct MyUnmanagedAsyncImage<Placeholder: View>: View {
    // ...

    var url: URL
    @ViewBuilder var placeholder: Placeholder
    private var _resizable = false
    @ObservedObject private var loader: ImageLoader

    var body: some View {
        ZStack {
            if let image = loader.image(url: url) {
                if _resizable {
                    image.resizable()
                } else {
                    image
                }
            } else {
                let _ = print("Showing placeholder")
                placeholder

            }
        }
        .task(id: url) {
            await loader.load(url: url)
        }
    }

    // ...
}
```

## Preloading from Cache

02:15 What if, as a start, we go back to using an `image` property and try to load a cached image synchronously in `onAppear`? To do this, we move the logic for preloading the image from cache into a separate method:

```swift
@MainActor
final class ImageLoader: ObservableObject {
    @Published private var image: Image?
    
    func loadFromCache(for url: URL) {
        if let resp = URLSession.shared.configuration.urlCache?.cachedResponse(for: .init(url: url)) {
            guard let nsImage = NSImage(data: resp.data) else { return }
            image = Image(nsImage: nsImage)
        }
    }
    
    func load(url: URL) async {
        do {
            //try await Task.sleep(nanoseconds: NSEC_PER_SEC*3)
            let (data, _) = try await URLSession.shared.data(from: url)
            guard let nsImage = NSImage(data: data) else { return }
            image = Image(nsImage: nsImage)
        } catch {
            print(error)
        }
    }
}
```

04:06 We call the preloading method in an `onAppear` closure:

```swift
struct MyUnmanagedAsyncImage<Placeholder: View>: View {
    // ...

    var body: some View {
        ZStack {
            if let image = loader.image {
                if _resizable {
                    image.resizable()
                } else {
                    image
                }
            } else {
                let _ = print("Showing placeholder")
                placeholder

            }
        }
        .task(id: url) {
            await loader.load(url: url)
        }
        .onAppear {
            loader.loadFromCache(for: url)
        }
    }

    // ...
}
```

04:37 Using both `task` and `onAppear` isn't great, but the advantage of `onAppear` is that it runs synchronously within the first render pass and — by changing the view's state — it can trigger another execution of `body` before the frame finishes rendering. We change the placeholder color to red so that it'll be very clear if it flashes:

```swift
@MainActor
struct ContentView: View {
    @State var selectedPhoto: URL?

    func image(for url: URL) -> some View {
        MyAsyncImage(url: url, placeholder: {
            Color.red
        })
        .resizable()
        .aspectRatio(contentMode: .fit)
    }

    var body: some View {
        // ...
    }
}
```

05:31 The "Showing placeholder" message is printed to the console because the image isn't yet loaded during the first render pass — but we don't see a red frame. By updating the state, the `onAppear` block causes an immediate rerender with the cached image. The first render, with the placeholder, never makes it to the screen.

## Storing the URL in ImageLoader

06:15 Let's look for an alternative for the `onAppear` call. One option is to make the URL a requirement of the initialization of `ImageLoader`:

```swift
@MainActor
final class ImageLoader: ObservableObject {
    @Published private var image: Image?
    @Published var url: URL

    init(url: URL) {
        self.url = url
    }

    // ...
}
```

06:57 The problem is we can't create and assign an `ImageLoader` instance to the `@StateObject` property directly. Instead, we have to create the instance in an initializer of the view. After doing so, we can't assign the instance to `loader`, because this would create a new loader every time the view struct is initialized. We have to assign the instance to `_loader`, i.e. the `StateObject` wrapper:

```swift
struct MyAsyncImage<Placeholder: View>: View {
    var url: URL
    @ViewBuilder var placeholder: Placeholder
    private var _resizable = false
    @StateObject private var loader: ImageLoader

    init(url: URL, @ViewBuilder placeholder: () -> Placeholder) {
        self.url = url
        self.placeholder = placeholder()
        self._loader = .init(wrappedValue: ImageLoader(url: url))
    }

    // ...
}
```

It may not seem like a big difference, but a `StateObject` only gets initialized once, and SwiftUI restores the original instance for each render pass. If we wanted to verify this, we could print a message in the initialization of `ImageLoader`; we'd only see that message once.

08:45 Now that the URL is stored in the image loader, we can remove it as a parameter from the `loadFromCache` and `load` methods:

```swift
@MainActor
final class ImageLoader: ObservableObject {
    @Published private var image: Image?
    @Published var url: URL

    init(url: URL) {
        self.url = url
    }

    func loadFromCache() {
        if let resp = URLSession.shared.configuration.urlCache?.cachedResponse(for: .init(url: url)) {
            guard let nsImage = NSImage(data: resp.data) else { return }
            image = Image(nsImage: nsImage)
        }
    }

    func load() async {
        do {
            //try await Task.sleep(nanoseconds: NSEC_PER_SEC*3)
            let (data, _) = try await URLSession.shared.data(from: url)
            guard let nsImage = NSImage(data: data) else { return }
            image = Image(nsImage: nsImage)
        } catch {
            print(error)
        }
    }
}
```

```swift
struct MyUnmanagedAsyncImage<Placeholder: View>: View {
    // ...

    var body: some View {
        ZStack {
            if let image = loader.image {
                if _resizable {
                    image.resizable()
                } else {
                    image
                }
            } else {
                let _ = print("Showing placeholder")
                placeholder

            }
        }
        .task(id: url) {
            await loader.load()
        }
        .onAppear {
            loader.loadFromCache()
        }
    }

    // ...
}
```

09:15 But what if we want to update the URL for an image view? We create a quick demo for this by moving the grid of images into a tabbed view, and by adding a second tab in which we can select different images to be displayed in a `MyAsyncImage` view:

```swift
struct ChangeView: View {
    @State private var selectedURL = Photo.sample[0].urls.full

    var body: some View {
        HStack {
            VStack {
                ForEach(Photo.sample) { photo in
                    Text(photo.id)
                        .onTapGesture {
                            selectedURL = photo.urls.full
                        }
                }
            }
            MyAsyncImage(url: selectedURL, placeholder: { Color.pink })
                .resizable()
                .aspectRatio(contentMode: .fit)
                .frame(width: 300, height: 300)
        }
    }
}

struct ContentView: View {
    var body: some View {
        TabView {
            GridView().tabItem { Text("Grid") }
            ChangeView().tabItem { Text("Change URL") }
        }
    }
}
```

11:47 The first image shows up, but tapping any of the other image names has no effect whatsoever. This is because when we select an image, we update the `selectedURL` property. This triggers the `body` to be reexecuted, which in turn creates a new `MyAsyncImage` with the new URL. In the initializer of `MyAsyncImage`, we create a new image loader for the new URL, but this gets discarded and replaced with the original loader. So, in the view's task, we call `load` on the original loader, which holds the original URL.

13:13 The task does get reexecuted when the URL changes, but we also have to update the URL stored in the loader. After doing so, newly selected images do get loaded:

```swift
struct MyUnmanagedAsyncImage<Placeholder: View>: View {
    // ...

    var body: some View {
        ZStack {
            // ...
        }
        .task(id: url) {
            loader.url = url
            await loader.load()
        }
        .onAppear {
            loader.loadFromCache()
        }
    }

    // ...
}
```

14:09 In `load`, we clear out any previously loaded image, as we're about to load a new image. This causes the placeholder to reappear every time we select a new image:

```swift
@MainActor
final class ImageLoader: ObservableObject {
    // ...

    func load() async {
        image = nil
        do {
            //try await Task.sleep(nanoseconds: NSEC_PER_SEC*3)
            let (data, _) = try await URLSession.shared.data(from: url)
            guard let nsImage = NSImage(data: data) else { return }
            image = Image(nsImage: nsImage)
        } catch {
            print(error)
        }
    }
}
```

14:25 We're still using both `task` and `onAppear`. However, now that we're storing the URL in the image loader itself, we should be able to get rid of the `onAppear`. In the `ImageLoader` class, we go back to using a computed property to expose the image, so that we can check the cache while the image is being accessed: 

```swift
@MainActor
final class ImageLoader: ObservableObject {
    @Published private var _image: Image?
    @Published var url: URL

    var image: Image? {
        guard _image == nil else { return _image }
        loadFromCache()
        return _image
    }

    init(url: URL) {
        self.url = url
    }

    func loadFromCache() {
        if let resp = URLSession.shared.configuration.urlCache?.cachedResponse(for: .init(url: url)) {
            guard let nsImage = NSImage(data: resp.data) else { return }
            _image = Image(nsImage: nsImage)
        }
    }

    func load() async {
        _image = nil
        do {
            //try await Task.sleep(nanoseconds: NSEC_PER_SEC*3)
            let (data, _) = try await URLSession.shared.data(from: url)
            guard let nsImage = NSImage(data: data) else { return }
            _image = Image(nsImage: nsImage)
        } catch {
            print(error)
        }
    }
}
```

## Conclusion

16:50 In the image view, we now only have the task left, and we get the image from the loader without having to pass its URL in. This feels like a better API. But it's still quite tricky: if we forget to use the image URL as the task's identifier, the loader won't reload. 

17:10 Another weird detail is that the image URL is stored in both the image view and in the loader. We pass the URL in when initializing the loader, but we also assign it before calling `load`. And it's not very obvious to the user that we need the URL in the loader's initializer just to be able to check the cache in the first render pass.

17:51 We might want to consider taking control of the task. Currently, the loading task is owned by SwiftUI, but it could be useful to create the task within the loader. The loader would then be responsible for cancelation of the task, but it'd also allow the loading task to be reused across views. A use case for this would be to allow the user to switch from the photos grid to the detail view during the loading of the image, and to have the same loading task continue along the way.

18:43 It's definitely a good thing `AsyncImage` exists, because implementing it ourselves is very tricky. But there are advantages to having more control over the image loading. However, it'd take more work and an extensive test suite before we can make our implementation ready for production. For now, this wraps up the improvements we wanted to make, so let's call it a day.
