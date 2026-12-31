00:06 In the previous episode, we split up our reimplementation of `AsyncImage` into two versions: one that manages the lifetime of the image for us, and one that takes an observable image loader we control. Let's take a look at how we might benefit from using the latter.

## Slower Loading

00:29 In our image loader object, we can add an artificial delay to slow down the image loading. This simulates a slow network connection:

```swift
@MainActor
final class ImageLoader: ObservableObject {
    @Published var image: Image?

    func load(url: URL) async {
        do {
            try await Task.sleep(nanoseconds: NSEC_PER_SEC*3)
            let (data, _) = try await URLSession.shared.data(from: url)
            guard let nsImage = NSImage(data: data) else { return }
            image = Image(nsImage: nsImage)
        } catch {
            print(error)
        }
    }
}
```

00:48 Let's say we want to be able to click or tap on an image to view it on its own. We add tap gestures to quickly select and deselect an image, and if there's a selection, we display a single image view:

```swift
struct ContentView: View {
    @State var selectedPhoto: URL?

    var body: some View {
        if let url = selectedPhoto {
            MyAsyncImage(url: url, placeholder: {
                Color.gray
            })
            .resizable()
            .aspectRatio(contentMode: .fit)
            .onTapGesture {
                selectedPhoto = nil
            }
        } else {
            ScrollView {
                LazyVGrid(columns: [.init(.adaptive(minimum: 100))]) {
                    ForEach(Photo.sample) { photo in
                        MyAsyncImage(url: photo.urls.thumb, placeholder: {
                            Color.gray
                        })
                        .resizable()
                        .aspectRatio(contentMode: .fit)
                        .onTapGesture {
                            selectedPhoto = photo.urls.thumb
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
```

02:05 It now takes three seconds for the photos to appear in the grid, and when we tap a photo, it takes another three seconds for the same photo to show up in the detail view. Let's see how we can use the unmanaged version of our image view to gain control over the loading.

## Caching Loaders

02:59 First, we pull the creation of the image views into a method to make sure the photo in the grid and the detail photo use the same type of view:

```swift
struct ContentView: View {
    @State var selectedPhoto: URL?
    
    func image(for url: URL) -> some View {
        MyAsyncImage(url: url, placeholder: {
            Color.gray
        })
        .resizable()
        .aspectRatio(contentMode: .fit)
    }
    
    var body: some View {
        if let url = selectedPhoto {
            image(for: url)
                .onTapGesture {
                    selectedPhoto = nil
                }
        } else {
            ScrollView {
                LazyVGrid(columns: [.init(.adaptive(minimum: 100))]) {
                    ForEach(Photo.sample) { photo in
                        let url = photo.urls.thumb
                        image(for: url)
                            .onTapGesture {
                                selectedPhoto = url
                            }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
```

03:49 To be clear: these are still separate view instances. `@State` and `@StateObject` are tied to the lifetime of a view, and a view's identity is determined by its position in the view tree. So, although the grid photo and the detail photo are of the same type and they're created by the same method, they're different views, and they each have their own state.

04:21 Next, we switch to `MyUnmanagedAsyncImage`, for which we have to pass in our own loader object. We want to keep a cache of image loaders, and normally we'd organize them in some kind of model object, but for now, we'll just store a dictionary of URLs and loaders:

```swift
var loaders: [URL: ImageLoader] = [:]

@MainActor
func loader(for url: URL) -> ImageLoader {
    if let l = loaders[url] {
        return l
    }
    let l = ImageLoader()
    loaders[url] = l
    return l
}

@MainActor
struct ContentView: View {
    @State var selectedPhoto: URL?
    
    func image(for url: URL) -> some View {
        MyUnmanagedAsyncImage(url: url, loader: loader(for: url), placeholder: {
            Color.gray
        })
        .resizable()
        .aspectRatio(contentMode: .fit)
    }
    
    var body: some View {
        // ...
    }
}
```

07:42 Now, when we select an image that's already been loaded for the grid view, the photo of the detail view immediately appears without the three-second loading time. The placeholder isn't rendered in the detail view because the cached loader object can immediately return the previously loaded image.

08:34 So, this works, but there are many things to improve still. For one, we shouldn't store the loaders in a global dictionary. We also never invalidate our cache. And finally, we see a lot of cancelation errors being printed to the console, which hint at the fact that we always start loading images, even if they're already loaded.

09:01 Even though it's far from perfect, this prototype shows how we can have full control; we can do whatever we need to inside `load(url:)`, such as managing the caching of the image and keeping track of the loading state.

## URLSession Cache

09:23 But `URLSession` also comes with a built-in cache. Perhaps we can leverage it to avoid repeatedly loading an image, without needing to manually cache our loader objects. In fact, we're already using the built-in cache automatically, but it still takes a moment to retrieve a previously loaded image from the cache. We can see this after we switch back to `MyAsyncImage` and remove the artificial delay from the loader's `load` method:

```swift
@MainActor
final class ImageLoader: ObservableObject {
    @Published var image: Image?
    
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

@MainActor
struct ContentView: View {
    @State var selectedPhoto: URL?
    
    func image(for url: URL) -> some View {
        MyAsyncImage(url: url, placeholder: {
            Color.gray
        })
        .resizable()
        .aspectRatio(contentMode: .fit)
    }
    
    var body: some View {
        // ...
    }
}
```

10:46 The placeholder flickers before the photo appears, because the task that loads the image only finishes after the view's first render. To get rid of the flicker, we could make the loader's `image` property private and get the image from a method that checks if the cache holds a response for the image's URL:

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

12:40 This is far from perfect because we're recreating the `NSImage` from the cached data every time the method is called. Also, we should be checking that the previously stored `_image` still belongs to the passed-in URL.

13:12 But at least the image is now immediately retrieved from the cache, and the placeholder isn't used. Next time, we'll see how we can improve our code and create a better interface for our views.
