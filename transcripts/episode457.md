00:06 Today we want to take advantage of SwiftUI in our static site generator and use it to generate images — especially dynamic ones like preview thumbnails for our blog posts, which appear when we share a post on social media.

## Rendering PNGs from Views

00:42 Since we're already using SwiftUI, we can use a view to compose this type of image. We create a `ShareImage` view, and we use a frame to give our image a certain size. We also add a background gradient, we use a large title font, and we give the view some padding:

```swift
struct ShareImage: View {
    var size: CGSize = CGSize(width: 1280, height: 720)
    var body: some View {
        Text("ShareImage")
            .bold()
            .font(.largeTitle)
            .padding(50)
            .foregroundStyle(.white)
            .frame(width: size.width, height: size.height)
            .background(.blue.gradient)
    }
}
```

02:21 Then we write a new rule called `RenderImage` that takes a view, uses `ImageRenderer` to create an `NSImage` from it, and converts the image to PNG data. We're not sure what's the best way to get image data out of an `ImageRenderer`, but one way is to take the `tiffRepresentation` from the renderer's `nsImage` and convert that into an `NSBitmapImageRep`, which can provide the data for a PNG file:

```swift
struct RenderImage<V: View>: Rule {
    @ViewBuilder var image: V

    var body: some View {
        let rend = ImageRenderer(content: image)
        if
            let tiff = rend.nsImage?.tiffRepresentation,
            let data = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) {
            
        }
    }
}
```

06:39 This data can be passed to a `Write` rule to save it as a file. We add a `name` property to `RenderImage`, so that we can pass it on to `Write`, together with the PNG data:

```swift
struct RenderImage<V: View>: Rule {
    var name: String
    @ViewBuilder var image: V

    var body: some View {
        let rend = ImageRenderer(content: image)
        if
            let tiff = rend.nsImage?.tiffRepresentation,
            let data = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) {
            Write(name: name, data: data)
        }
    }
}
```

07:08 We add a `RenderImage` to the blog post rule, providing a `ShareImage` as the view to render:

```swift
struct Blogpost: Rule {
    var path: String

    var body: some View {
        Read(path) { data in
            VStack {
                RenderImage(name: "share_image.png", image: { ShareImage() })
                WriteNode {
                    String(decoding: data!, as: UTF8.self)
                }
            }
            .outputDir((path as NSString).deletingPathExtension)
        }
        .preference(key: BlogpostTitleKey.self , value: [path])
    }
}
```

07:51 Running this, we confirm that each blog post gets its own shareable PNG file. However, it always contains the text "ShareImage" where we want it to say the blog post's title.

## Rendering Post Titles

08:24 To make the title dynamic, we modify `ShareImage` to accept a `title` string. We pass in the post's file path as the title for now:

```swift
struct ShareImage: View {
    var title: String
    var size: CGSize = CGSize(width: 1280, height: 720)
    var body: some View {
        Text(title)
            .bold()
            .font(.largeTitle)
            .padding(50)
            .foregroundStyle(.white)
            .frame(width: size.width, height: size.height)
            .background(.blue.gradient)
    }
}

struct Blogpost: Rule {
    var path: String

    var body: some View {
        Read(path) { data in
            VStack {
                RenderImage(name: "share_image.png", image: { ShareImage(title: path) })
                WriteNode {
                    String(decoding: data!, as: UTF8.self)
                }
            }
            .outputDir((path as NSString).deletingPathExtension)
        }
        .preference(key: BlogpostTitleKey.self , value: [path])
    }
}
```

09:45 To improve the title, we can read the first line of the `.md` file and use that as the post title. We pull the decoding of the input file's data to a string out of the `VStack`, we split it into an array of lines, and we store the first line as our title. We can then use the title for both the `ShareImage` and the page title preference:

```swift
struct Blogpost: Rule {
    var path: String
    
    var body: some View {
        Read(path) { data in
            let str = String(decoding: data!, as: UTF8.self)
            let title = String(str.split(separator: "\n").first ?? "<untitled>")
            VStack {
                RenderImage(image: { ShareImage(title: title) })
                WriteNode { str }
            }
            .preference(key: BlogpostTitleKey.self , value: [title])
            .outputDir((path as NSString).deletingPathExtension)
        }
    }
}
```

11:14 Now the shareable images contain a different title for each blog post. And when we edit the first line in a blog post's input file and save it, the associated PNG is automatically rerendered.

## Generating Content Hashes

11:54 So far, so good. Where it gets a little tricky is when responding to changes to `ShareImage` contents and rerendering the HTML page. This is important because we want to avoid displaying an old, cached version of the image, so we'll incorporate a hash of the PNG data into the file name. And if the file name will change based on the image's contents, the HTML page also needs to be rerendered to reference the new image file.

13:45 We update `RenderImage` to compute a SHA-1 hash from the image data and to add the last five characters of the hash to the file name:

```swift
import CryptoKit

struct RenderImage<V: View>: Rule {
    var name: String
    @ViewBuilder var image: V

    var body: some View {
        let rend = ImageRenderer(content: image)
        if
            let tiff = rend.nsImage?.tiffRepresentation,
            let data = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) {
            let digest = Insecure.SHA1.hash(data: data)
            let hash = "\(digest)".suffix(5)
            // ...
        }
    }
}
```

14:51 Rather than adding the hash to the file name inside `RenderImage`, we add a closure to handle the data and the computed hash from outside:

```swift
struct RenderImage<Content: View, V: View>: Rule {
    @ViewBuilder var image: V
    @ViewBuilder var content: (Data, String) -> Content

    var body: some View {
        let rend = ImageRenderer(content: image)
        if
            let tiff = rend.nsImage?.tiffRepresentation,
            let data = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) {
            let digest = Insecure.SHA1.hash(data: data)
            let hash = "\(digest)".suffix(5)
            content(data, String(hash))
        }
    }
}
```

16:33 This enables the blog post to embed the image hash into the file name and write the image file:

```swift
struct Blogpost: Rule {
    var path: String
    
    var body: some View {
        Read(path) { data in
            let str = String(decoding: data!, as: UTF8.self)
            let title = String(str.split(separator: "\n").first ?? "<untitled>")
            VStack {
                RenderImage(image: { ShareImage(title: title) }) { data, hash in
                    Write(name: "share_image_\(hash).png", data: data)
                }
                WriteNode { str }
            }
            .preference(key: BlogpostTitleKey.self , value: [title])
            .outputDir((path as NSString).deletingPathExtension)
        }
    }
}
```

17:29 Now, if we update a post title, a new PNG is written with a different hash in its file name.

## Rerendering the HTML Page

18:16 By moving the `WriteNode` used to render the HTML page into the closure of `RenderImage`, we create a dependency on the image, and we can then use the generated file name in the page. We can use the environment to pass the shareable image's file name down to the page's template:

```swift
extension EnvironmentValues {
    @Entry var templates: [any Template] = []
    @Entry var pageTitle: String = "My Site"
    @Entry var shareImage: String? = nil
}

struct Blogpost: Rule {
    var path: String
    
    var body: some View {
        Read(path) { data in
            let str = String(decoding: data!, as: UTF8.self)
            let title = String(str.split(separator: "\n").first ?? "<untitled>")
            VStack {
                RenderImage(image: { ShareImage(title: title) }) { data, hash in
                    let shareImg = "share_image_\(hash).png"
                    Write(name: shareImg, data: data)
                    WriteNode { str }
                        .environment(\.shareImage, shareImg)
                }
            }
            .preference(key: BlogpostTitleKey.self , value: [title])
            .outputDir((path as NSString).deletingPathExtension)
        }
    }
}
```

19:14 In the template, we'd actually have to add an `<og:image>` tag to the head of the page, but for now, we can just display the image's path in the blog post using a `<p>` tag:

```swift
struct HomepageTemplate: Template {
    func run(content: Node, environment: EnvironmentValues) -> Node {
        html {
            head {
                title {
                    environment.pageTitle
                }
            }
            body {
                if let i = environment.shareImage {
                    p {
                        "Share Image: "
                        i
                    }
                }
                content
            }
        }
    }
}
```

19:42 When we try changing a post's title, we see that a new image file appears and the updated file name propagates correctly into the HTML page.

## Final Thoughts

20:08 For real-world usage, Open Graph images need to use absolute URLs. That means we have to know the site's base URL and the full path to the image — more work, but all very doable.

20:31 The power of using SwiftUI directly for image generation is immense. It also makes it easy to render views with different accessibility sizes and color schemes. One thing to keep in mind though: `ImageRenderer` doesn't inherit the app's environment by default, so we may need to manually set values like the color scheme or the locale.
