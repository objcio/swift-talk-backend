00:06 Today, we want to add support for images to our attributed string builder. And once we have images working, we can also work on including non-interactive SwiftUI views.

## Conforming NSImage

00:38 In a new file, we make `NSImage` conform to the `AttributedStringConvertible` protocol by creating an `NSTextAttachment` from the image and attaching it to an `NSAttributedString`:

```swift
import Cocoa

extension NSImage: AttributedStringConvertible {
    @MainActor
    func attributedString(environment: Environment) -> [NSAttributedString] {
        let attachment = NSTextAttachment()
        attachment.image = self
        return [
            .init(attachment: attachment)
        ]
    }
}
```

02:08 Now we can add an `NSImage` to the builder closure of our example string:

```swift
@AttributedStringBuilder
var example: some AttributedStringConvertible {
    "Hello, World!"
        .bold()
    NSImage(systemSymbolName: "hand.wave", accessibilityDescription: nil)!
    try! AttributedString(markdown: "Hello *world*")
}
```

02:44 This compiles and runs, but we don't see the image when we resume the preview. That's because we're rendering the string with the SwiftUI `Text` view with an `AttributedString`. This setup doesn't support image attachments, so we'll need to replace it with an `NSTextView`, which we can bridge to SwiftUI by writing an `NSViewRepresentable`:

```swift
struct TextView: NSViewRepresentable {
    var attributedString: NSAttributedString

    func makeNSView(context: Context) -> NSTextView {
        // ...
    }

    func updateNSView(_ nsView: NSTextView, context: Context) {
        // ...
    }

    func sizeThatFits(_ proposal: ProposedViewSize, nsView: NSTextView, context: Context) -> CGSize? {
        // ...
    }
}
```

03:55 We create and configure an `NSTextView` in the `makeNSView` method. We set its `editable` property to `false`, and we remove the text container's default padding:

```swift
struct TextView: NSViewRepresentable {
    var attributedString: NSAttributedString

    func makeNSView(context: Context) -> NSTextView {
        let v = NSTextView()
        v.isEditable = false
        v.textContainer!.lineFragmentPadding = 0
        return v
    }

    // ...
}
```

04:39 We set the view's text in the `updateNSView` method:

```swift
struct TextView: NSViewRepresentable {
    var attributedString: NSAttributedString

    func makeNSView(context: Context) -> NSTextView {
        // ...
    }

    func updateNSView(_ nsView: NSTextView, context: Context) {
        nsView.textStorage?.setAttributedString(attributedString)
    }

    // ...
}
```

05:08 For `sizeThatFits`, we need to return the text view's size for the given proposed size. We first replace the unspecified dimensions of the proposed size with zeros, which tells the layout manager of `NSTextView` to take on the text's natural size. We set the size of the text container, and we force the layout to be updated. Finally, we can return the size of the laid-out text:

```swift
struct TextView: NSViewRepresentable {
    // ...

    func sizeThatFits(_ proposal: ProposedViewSize, nsView: NSTextView, context: Context) -> CGSize? {
        let size = proposal.replacingUnspecifiedDimensions(by: .zero)
        let c = nsView.textContainer!
        c.size = size
        nsView.layoutManager?.ensureLayout(for: c)
        return nsView.layoutManager?.usedRect(for: c).size
    }
}
```

07:14 Now we can use `TextView` to render the attributed string:

```swift
struct DebugPreview: PreviewProvider {
    static var previews: some View {
        let attStr = example
            .joined()
            .run(environment: .init(attributes: sampleAttributes))
        TextView(attributedString: attStr)
    }
}
```

07:34 The text view doesn't show up in the preview yet, but it does after we set the `widthTracksTextView` property to `false` on the `NSTextView`:

```swift
struct TextView: NSViewRepresentable {
    var attributedString: NSAttributedString

    func makeNSView(context: Context) -> NSTextView {
        let v = NSTextView()
        v.isEditable = false
        v.textContainer!.lineFragmentPadding = 0
        v.textContainer!.widthTracksTextView = false
        return v
    }

    // ...
}
```

08:13 The preview takes on a default size, but we can make it fit the view exactly by specifying `.sizeThatFits` for the layout:

```swift
struct DebugPreview: PreviewProvider {
    static var previews: some View {
        let attStr = example
            .joined()
            .run(environment: .init(attributes: sampleAttributes))
        TextView(attributedString: attStr)
            .previewLayout(.sizeThatFits)
    }
}
```

08:32 The image is displayed, but it's hard to see with a black foreground color against a dark background. Since we eventually want to render PDFs, we decide to set the default foreground color to black and the text view's background color to white:

```swift
struct Attributes {
    var family: String = "Helvetica"
    var size: CGFloat = 14
    var traits: NSFontTraitMask = []
    var weight = 5
    var foregroundColor: NSColor = .black
    // ...
}
```

```swift
struct TextView: NSViewRepresentable {
    var attributedString: NSAttributedString

    func makeNSView(context: Context) -> NSTextView {
        let v = NSTextView()
        v.isEditable = false
        v.textContainer!.lineFragmentPadding = 0
        v.textContainer!.widthTracksTextView = false
        v.drawsBackground = true
        v.backgroundColor = .white
        return v
    }

    // ...
}
```

09:19 We also switch from the dark stylesheet to the default one for Swift code highlighting:

```swift
import SwiftHighlighting

extension String {
    func highlightSwift() -> NSAttributedString {
        .highlightSwift(self, stylesheet: .xcodeDefault)
    }
}
```

## Rendering Views

10:05 Basic image rendering works. Next, we want to be able to render any SwiftUI view as an image to include it in an attributed string. We can't retroactively make the `View` protocol inherit from `AttributedStringConvertible`, but we can create a conforming wrapper for a view:

```swift
import Cocoa
import SwiftUI

struct Embed<V: View>: AttributedStringConvertible {
    @ViewBuilder var view: V

    func attributedString(environment: Environment) -> [NSAttributedString] {

    }
}
```

11:30 The wrapped view needs to receive a proposed size to do its layout, so we give the wrapper a property for the proposed size, and we assign a default value of `.unspecified`, which gives the view a fixed size:

```swift
struct Embed<V: View>: AttributedStringConvertible {
    var proposal: ProposedViewSize = .unspecified
    @ViewBuilder var view: V

    func attributedString(environment: Environment) -> [NSAttributedString] {

    }
}
```

12:07 The `attributedString` method needs to render the view to an image and forward the call to that image. So we create an image renderer, we pass in the view, and we get the output from the renderer's `nsImage` property.

12:24 However, we get an error stating that this property is isolated to the main actor. This means we have to either create an asynchronous context to await the image, or we have to mark the `attributedString` method itself as `@MainActor`. In both cases, we have to update the protocol and all of its conformances as well. We'll go for the `@MainActor` approach for now:

```swift
protocol AttributedStringConvertible {
    @MainActor
    func attributedString(environment: Environment) -> [NSAttributedString]
}
```

```swift
struct Embed<V: View>: AttributedStringConvertible {
    var proposal: ProposedViewSize = .unspecified
    @ViewBuilder var view: V

    @MainActor
    func attributedString(environment: Environment) -> [NSAttributedString] {
        let renderer = ImageRenderer(content: view)
        return renderer.nsImage!.attributedString(environment: environment)
    }
}
```

14:25 The `@MainActor` attribute is limiting in how we render the string, but it prevents us from having to do any tricky things with locks and dispatch groups.

14:42 We should now be able to embed a SwiftUI view in our example:

```swift
@AttributedStringBuilder
var example: some AttributedStringConvertible {
    "Hello, World!"
        .bold()
    NSImage(systemSymbolName: "hand.wave", accessibilityDescription: nil)!
    Embed {
        HStack {
            Image(systemName: "hand.wave")
            Text("Hello from SwiftUI")
            Color.red.frame(width: 100, height: 50)
        }
    }
    try! AttributedString(markdown: "Hello *world*")
}
```

15:45 It works, but there's a problem with the resolution, resulting in a pixelated image. We can try proposing a larger size to `Embed`, but we aren't actually using the proposed size yet:

```swift
@AttributedStringBuilder
var example: some AttributedStringConvertible {
    "Hello, World!"
        .bold()
    NSImage(systemSymbolName: "hand.wave", accessibilityDescription: nil)!
    Embed(proposal: .init(width: 200, height: nil)) {
        HStack {
            Image(systemName: "hand.wave")
            Text("Hello from SwiftUI")
            Color.red.frame(width: 100, height: 50)
        }
    }
    try! AttributedString(markdown: "Hello *world*")
}
```

16:35 To fix this, we only have to set the proposed size on the image renderer:

```swift
struct Embed<V: View>: AttributedStringConvertible {
    var proposal: ProposedViewSize = .unspecified
    // ...

    @MainActor
    func attributedString(environment: Environment) -> [NSAttributedString] {
        let renderer = ImageRenderer(content: view)
        renderer.proposedSize = proposal
        return renderer.nsImage!.attributedString(environment: environment)
    }
}
```

17:20 This gives the view the correct layout, but the rendered image is still low-res. In the end, we want to create PDFs, so it makes sense to render the view to a vector graphic instead of rasterizing it.

18:15 Creating a vector PDF involves quite a few steps, but we can get the basic outline of the code from an example in the [documentation](https://developer.apple.com/documentation/swiftui/imagerenderer) of `ImageRenderer`. We still create the renderer and set its proposed size like before, but then we call the `render` method, passing in a closure in which we control how the rendering is done.

18:59 We use the `nsImage` from the renderer to find out the size of the rendered view for the given proposed size. We need this size to construct the media box of the PDF context:

```swift
struct Embed<V: View>: AttributedStringConvertible {
    var proposal: ProposedViewSize = .unspecified
    @ViewBuilder var view: V

    @MainActor
    func attributedString(environment: Environment) -> [NSAttributedString] {
        let renderer = ImageRenderer(content: view)
        renderer.proposedSize = proposal
        let resultSize = renderer.nsImage!.size
        
        renderer.render { size, renderer in
            var mediaBox = CGRect(origin: .zero, size: resultSize)
            

        }

    }
}
```

19:52 In the sample code, a consumer that outputs the rendering result to a file is being used, but we want the result as data instead. So we create an `NSMutableData` outside the render closure, and we use it to initialize the correct kind of consumer:

```swift
struct Embed<V: View>: AttributedStringConvertible {
    var proposal: ProposedViewSize = .unspecified
    @ViewBuilder var view: V

    @MainActor
    func attributedString(environment: Environment) -> [NSAttributedString] {
        let renderer = ImageRenderer(content: view)
        renderer.proposedSize = proposal
        let resultSize = renderer.nsImage!.size
        let data = NSMutableData()
        renderer.render { size, renderer in
            var mediaBox = CGRect(origin: .zero, size: resultSize)
            guard let consumer = CGDataConsumer(data: data),
                  let pdfContext =  CGContext(consumer: consumer, mediaBox: &mediaBox, nil)
            else {
                return
            }
            pdfContext.beginPDFPage(nil)
            pdfContext.translateBy(x: mediaBox.size.width / 2 - size.width / 2,
                                   y: mediaBox.size.height / 2 - size.height / 2)
            renderer(pdfContext)
            pdfContext.endPDFPage()
            pdfContext.closePDF()
        }
        
    }
}
```

21:26 After the `render` call, we create an image from the data, and we finally call `attributedString` on the image:

```swift
struct Embed<V: View>: AttributedStringConvertible {
    var proposal: ProposedViewSize = .unspecified
    @ViewBuilder var view: V

    @MainActor
    func attributedString(environment: Environment) -> [NSAttributedString] {
        let renderer = ImageRenderer(content: view)
        renderer.proposedSize = proposal
        let resultSize = renderer.nsImage!.size
        let data = NSMutableData()
        renderer.render { size, renderer in
            var mediaBox = CGRect(origin: .zero, size: resultSize)
            guard let consumer = CGDataConsumer(data: data),
                  let pdfContext =  CGContext(consumer: consumer, mediaBox: &mediaBox, nil)
            else {
                return
            }
            pdfContext.beginPDFPage(nil)
            pdfContext.translateBy(x: mediaBox.size.width / 2 - size.width / 2,
                                   y: mediaBox.size.height / 2 - size.height / 2)
            renderer(pdfContext)
            pdfContext.endPDFPage()
            pdfContext.closePDF()
        }
        return NSImage(data: data as Data)!.attributedString(environment: environment)
    }
}
```

22:27 The preview shows a rasterized version of the rendered PDF, but if we were to output it to an actual PDF file, we'd be able to zoom in and see the preserved vector data from the text and shapes in the SwiftUI view. 

Next, we want to take a look at embedding interactive SwiftUI views.
