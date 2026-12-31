00:06 Today we'll add some macOS-specific features to our app. We want to integrate a Share button, which means we have to expose our data as transferable content in multiple formats. The `Transferable` protocol is the modern approach to do this — it replaces older clipboard-based and proxy representation APIs.

## Adding a Toolbar and Share Button

00:39 We start by adding a toolbar to our `GraphView`. Inside it, we create a `ShareLink`, using the initializer that has `item` and `preview` parameters. The shared item is our graph, and the preview is a `SharePreview` with a placeholder title. Later, we could also add an image to this preview, since we'll be generating that from our graph view anyway:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        let translated = $state.translated
        ZStack(alignment: .topLeading) {
            // ...
        }
        // ...
        .toolbar {
            ShareLink(item: state.graph, preview: SharePreview("TODO: graph"))
        }
    }
}
```

01:21 The compiler reminds us that `Graph` doesn't conform to `Transferable` yet. Because our `Graph.swift` file is becoming quite big, we create a new file for this conformance — `Graph+Transferable.swift`. In it, we import SwiftUI, and we extend `Graph` with a `transferRepresentation` property:

```swift
import SwiftUI

extension Graph: Transferable {
    static var transferRepresentation: some TransferRepresentation {
        // todo
    }
}
```

01:43 This is a static property, so it isn't tied to a specific instance; it declares which representations are available for values of the `Graph` type. These definitions tell the system how it can transform a graph into other transferable data types.

## JSON and Plain Text

02:14 The simplest representation is `CodableRepresentation` with a content type of `.json`. That's enough to allow the share sheet to export our graph as JSON, since `Graph` already conforms to `Codable`:

```swift
extension Graph: Transferable {
    static var transferRepresentation: some TransferRepresentation {
        CodableRepresentation(contentType: .json)
    }
}
```

02:36 When we run the app, the toolbar appears with a Share button. We can copy the graph, but if we try pasting it into TextEdit, it doesn't work, because TextEdit doesn't accept JSON. However, when we inspect the clipboard using a clipboard viewer, we do see the `public.json` item, which means the encoded graph is copied.

03:23 To also support plain text, we add a `ProxyRepresentation` that uses a key path to a `String` property on the graph — e.g. `\.plainText`. This property can generate a human-readable summary such as "Graph with X nodes," or any other textual description:

```swift
extension Graph: Transferable {
    static var transferRepresentation: some TransferRepresentation {
        CodableRepresentation(contentType: .json)
        ProxyRepresentation(exporting: \.plainText)
    }

    var plainText: String {
        "\(self)"
    }
}
```

03:48 The purpose of a proxy representation is to convert our custom type into something that's already `Transferable`, such as strings and images. After adding this representation, we get a different share sheet when we click the Share button, and pasting into TextEdit now inserts the plain text description of our graph:

![](https://d2sazdeahkz1yk.cloudfront.net/images/467-1.jpg)

## Creating an Image Representation

04:28 We can go further by providing an image representation, which allows us to paste a graph directly into apps like Preview or Keynote. We add another proxy representation that exports the graph as an image:

```swift
extension Graph: Transferable {
    static var transferRepresentation: some TransferRepresentation {
        CodableRepresentation(contentType: .json)
        ProxyRepresentation(exporting: \.plainText)
        ProxyRepresentation(exporting: \.image)
    }
    // ...
}
```

05:09 The `image` property needs to return an `NSImage`. To render it, we use an `ImageRenderer` whose content is a `GraphView`. Since we're inside `Graph`, not `EditableGraph`, we first create a constant binding to a new `EditableGraph(graph: self)`. The renderer requires main-actor isolation, so we mark the property with `@MainActor`:

```swift
extension Graph: Transferable {
    // ...
    @MainActor
    var image: NSImage {
        let renderer = ImageRenderer(content: GraphView(state: .constant(EditableGraph(graph: self))))
        return renderer.nsImage!
    }
}
```

06:29 Running the app again, the share sheet now includes even more options. The clipboard viewer confirms that we have JSON and plain text, as well as a `public.tiff` entry.

06:58 In Preview, creating a new document (Command-N) pastes the image:

![](https://d2sazdeahkz1yk.cloudfront.net/images/467-2.jpg)

07:08 We notice two issues: the yellow box comes from the `NSTextField` — this bridged AppKit view doesn't support the `ImageRenderer` — and we're missing the second node because the rendered image isn't large enough.

## Adjusting Render Size

07:33 Our layout uses offsets, which causes the `GraphView` to render outside its own bounds. To quickly test this, we can extract the view into a variable and wrap it in a fixed frame of 800 by 600 points and render that:

```swift
extension Graph: Transferable {
    // ...
    @MainActor
    var image: NSImage {
        let view = GraphView(state: .constant(EditableGraph(graph: self)))
        let renderer = ImageRenderer(content: view.frame(width: 800, height: 600))
        return renderer.nsImage!
    }
}
```

08:13 Running again and pasting into Preview now shows a large enough image to capture the whole graph:

![](https://d2sazdeahkz1yk.cloudfront.net/images/467-3.jpg)

08:28 To find the correct size for the renderer automatically, we can compute the graph's bounds from its model. On `Graph`, we add a computed property that unions the frames of all nodes into a bounding rect and then returns its size:

```swift
struct Graph: Codable {
    var nodes: [Node]
    var edges: [Edge]

    // ...

    var size: CGSize {
        // todo include edges?
        nodes.map(\.frame).reduce(CGRect.null, { $0.union($1) }).size
    }
}
```

09:24 This isn't perfect yet, because some of the node edges might draw outside the bounds, but it's a good approximation. In `GraphView`, we use the computed size to set a frame on the `ZStack` that draws the graph:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        let translated = $state.translated
        let size = state.graph.size
        ZStack(alignment: .topLeading) {
            // ...
        }
        .frame(idealWidth: size.width, idealHeight: size.height)
        // ...
        .toolbar {
            ShareLink(item: state.graph, preview: SharePreview("TODO: graph"))
        }
    }
}
```

10:09 By setting the `idealWidth` and `idealHeight` of this frame, it doesn't affect the view in our app window, but when the image renderer calls `fixedSize` on the view, it assumes the correct size to capture the graph. So, we can remove the temporary fixed frame:

```swift
extension Graph: Transferable {
    // ...
    @MainActor
    var image: NSImage {
        let view = GraphView(state: .constant(EditableGraph(graph: self)))
        let renderer = ImageRenderer(content: view)
        return renderer.nsImage!
    }
}
```

10:41 Copying and pasting again shows a much better image:

![](https://d2sazdeahkz1yk.cloudfront.net/images/467-4.jpg)

10:56 We can see that top and bottom borders get cut off because the `.border` modifier draws half of it inside and half of it outside the node view. By changing it to `strokeBorder`, the line is drawn inside the view:

```swift
struct NodeView: View {
    @Binding var node: Node
    var isSelected: Bool

    var body: some View {
        Rectangle()
            .fill(.background)
            .strokeBorder(isSelected ? Color.accentColor : .primary, lineWidth: 2)
            .frame(width: node.frame.width, height: node.frame.height)
            .overlay {
                TextField("Title", text: $node.title)
            }
    }
}
```

11:25 To fix the yellow boxes, we can render the node titles as text instead of editable text fields. We first add an environment value called `readOnly`, which we can use to determine whether the node view should show static text or an editable field:

```swift
extension EnvironmentValues {
    @Entry var readOnly = false
}

struct NodeView: View {
    @Binding var node: Node
    var isSelected: Bool
    @Environment(\.readOnly) var readOnly

    var body: some View {
        Rectangle()
            .fill(.background)
            .strokeBorder(isSelected ? Color.accentColor : .primary, lineWidth: 2)
            .frame(width: node.frame.width, height: node.frame.height)
            .overlay {
                if readOnly {
                    Text(node.title)
                } else {
                    TextField("Title", text: $node.title)
                }
            }
    }
}
```

11:51 For the transferable representation, we set `readOnly` to `true` in the environment before rendering:

```swift
extension Graph: Transferable {
    // ...
    @MainActor
    var image: NSImage {
        let view = GraphView(state: .constant(EditableGraph(graph: self)))
            .environment(\.readOnly, true)
        let renderer = ImageRenderer(content: view)
        return renderer.nsImage!
    }
}
```

12:01 Now the copied image shows the node titles and complete borders — exactly what we want:

![](https://d2sazdeahkz1yk.cloudfront.net/images/467-5.jpg)

## Adding a PDF Representation

12:19 The image export produces bitmap data, which is fine but not ideal — it quickly becomes pixelated when we zoom in. We can also offer a PDF representation to preserve vector quality, which should give us smooth lines when we paste our graph into Preview or Keynote.

12:49 To do that, we add another proxy representation with a key path to a property that converts the graph into PDF data. We also pull the rendered view out to a private variable so that we can reuse it:

```swift
extension Graph: Transferable {
    static var transferRepresentation: some TransferRepresentation {
        CodableRepresentation(contentType: .json)
        ProxyRepresentation(exporting: \.plainText)
        ProxyRepresentation(exporting: \.image)
        ProxyRepresentation(exporting: \.pdf)
    }

    var plainText: String {
        "\(self)"
    }

    fileprivate var exportView: some View {
        GraphView(state: .constant(EditableGraph(graph: self)))
            .environment(\.readOnly, true)
    }

    @MainActor
    var image: NSImage {
        let renderer = ImageRenderer(content: exportView)
        return renderer.nsImage!
    }

    @MainActor
    var pdf: Data {
        // todo
    }
}
```

13:35 In `pdf`, we use `ImageRenderer` again — only this time, creating a PDF graphics context for it. This context requires a data consumer and a media box rect. We can create the media box from the graph's size:

```swift
extension Graph: Transferable {
    // ...
    @MainActor
    var pdf: Data {
        var box = CGRect(origin: .zero, size: size)
        let pdfContext = CGContext(consumer: /*...*/, mediaBox: &box, nil)!
        let renderer = ImageRenderer(content: exportView)
        renderer.render { _, renderer in
            
        }

    }
}
```

15:35 For the consumer, we initialize a `CGDataConsumer` with a pointer to an instance of `NSMutableData`:

```swift
extension Graph: Transferable {
    // ...
    @MainActor
    var pdf: Data {
        var mutableData = NSMutableData()
        let consumer = CGDataConsumer(data: mutableData)!
        var box = CGRect(origin: .zero, size: size)
        let pdfContext = CGContext(consumer: consumer, mediaBox: &box, nil)!
        let renderer = ImageRenderer(content: exportView)
        renderer.render { _, renderer in
            
        }

    }
}
```

16:44 Now we can render the view into the PDF context, which we in turn write into our `mutableData`. We can find the boilerplate code for this in the `ImageRenderer` documentation. Finally, we return the accumulated PDF data:

```swift
extension Graph: Transferable {
    // ...
    @MainActor
    var pdf: Data {
        var mutableData = NSMutableData()
        let consumer = CGDataConsumer(data: mutableData)!
        var box = CGRect(origin: .zero, size: size)
        let pdfContext = CGContext(consumer: consumer, mediaBox: &box, nil)!
        let renderer = ImageRenderer(content: exportView)
        renderer.render { _, renderer in
            pdfContext.beginPDFPage(nil)
            pdfContext.translateBy(x: box.size.width / 2 - size.width / 2,
                                   y: box.size.height / 2 - size.height / 2)
            renderer(pdfContext)
            pdfContext.endPDFPage()
            pdfContext.closePDF()
        }
        return mutableData as Data
    }
}
```

19:24 When we paste the copied content into Preview, we’d expect it to now prefer the PDF representation. However, we still only get a bitmap image at this point.

20:03 The issue is that we used a `ProxyRepresentation`, but there’s another representation — `DataRepresentation` — that allows us to specify the exported content type as `.pdf`. For its `exporting` parameter, we provide a closure that takes a `Graph` value and returns the data from that graph's `pdf` property. We can use `await` in this closure to allow the necessary switch to the main actor:

```swift
extension Graph: Transferable {
    static var transferRepresentation: some TransferRepresentation {
        CodableRepresentation(contentType: .json)
        ProxyRepresentation(exporting: \.plainText)
        ProxyRepresentation(exporting: \.image)
        DataRepresentation(exportedContentType: .pdf) { graph in
            await graph.pdf
        }
    }

    // ...
}
```

20:47 When we test again, the clipboard now shows a proper `com.adobe.pdf` entry. After pasting it in Preview, we see a crisp vector image:

![](https://d2sazdeahkz1yk.cloudfront.net/images/467-6.jpg)

## Wrapping Up

21:31 Once we know how `Transferable` should be used, it’s surprisingly straightforward. The same mechanism used for sharing could also enable copy and paste inside the app. By adding the `.copyable` modifier, we can make nodes, selections, or even entire graphs copyable using data representations in just a few lines of code.
