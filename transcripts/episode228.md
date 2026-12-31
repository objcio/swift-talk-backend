00:06 When building a layout in SwiftUI, it can sometimes be useful to measure the size of a view and show it live in a text view. We often do this by putting a geometry reader in an overlay of the view. But we can't do this with our SwiftUI implementation yet, because we don't have overlays, geometry readers, or text views.

## Text

00:40 Let's create a text view first:

```swift
var sample: some View_ {
    Text_("Hello, World!")
        .frame(width: 200, height: 100)
        .border(NSColor.blue, width: 2)
        .frame(width: 300, height: 300, alignment: .topLeading)
        .border(NSColor.yellow, width: 2)
}
```

01:07 After the previous episode, we cleaned up our project by moving some code out of `ContentView.swift` and organizing it into separate files. Now we create a new file for `Text_`, which will conform to `BuiltinView` because we need to implement the rendering of text:

```swift
import SwiftUI

struct Text_: View_, BuiltinView {
    let text: String
    
    // ...
}
```

02:33 The `swiftUI` property is easy to implement:

```swift
struct Text_: View_, BuiltinView {
    let text: String
    
    func render(context: RenderingContext, size: CGSize) {
        
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        
    }
    
    var swiftUI: some View {
        Text(text)
    }
}
```

02:43 Meanwhile, implementing `size(proposed:)` is the most complicated part. There are methods on `CGContext` to easily draw attributed strings, but they don't tell us anything about the size of a rendered string. However, it turns out that the [`CTFramesetter` API](https://developer.apple.com/documentation/coretext/ctframesetter-2eg) from Core Text gives quick and reliable results which are very close to how SwiftUI renders text, apart from minor typographic details.

03:29 In both the `size` and `render` methods, we need to create a framesetter from an attributed string, so we write a reusable property:

```swift
struct Text_: View_, BuiltinView {
    let text: String

    var framesetter: CTFramesetter {
        let str = NSAttributedString(string: text)
        return CTFramesetterCreateWithAttributedString(str)
    }

    // ...
}
```

04:29 Core Foundation objects are automatically memory managed, so we don't need to worry about having to release the framesetter object after we're done with it.

05:03 To measure the size of the string, we call `CTFramesetterSuggestFrameSizeWithConstraints`. The constraints parameter of this function represents the size the string should fit inside. We use the proposed size for the constraints, and we return the resulting size:

```swift
struct Text_: View_, BuiltinView {
    // ...
    
    func size(proposed: ProposedSize) -> CGSize {
        return CTFramesetterSuggestFrameSizeWithConstraints(framesetter, CFRange(), nil, proposed, nil)
    }
    
    // ...
}
```

06:37 Then, to render the text, we call another function with the framesetter: `CTFramesetterCreateFrame`. This results in a layout of lines of text inside any given path, which in our case is a rectangle of the proposed size. And this layout can be drawn into the rendering context:

```swift
struct Text_: View_, BuiltinView {
    // ...
    
    func render(context: RenderingContext, size: CGSize) {
        let path = CGPath(rect: CGRect(origin: .zero, size: size), transform: nil)
        let frame = CTFramesetterCreateFrame(framesetter, CFRange(), path, nil)
        context.saveGState()
        CTFrameDraw(frame, context)
        context.restoreGState()
    }
    
    // ...
}
```

08:25 We get rid of the unnecessary `text:` parameter label by adding a custom initializer on `Text_`:

```swift
struct Text_: View_, BuiltinView {
    let text: String
    init(_ text: String) {
        self.text = text
    }
    
    // ...
}
```

08:52 Running the app, we see that our text is a bit smaller than SwiftUI's rendering. But the two get very close when we use the same font for the attributed string and the SwiftUI `Text` view:

```swift
struct Text_: View_, BuiltinView {
    // ...
    
    let font = NSFont.systemFont(ofSize: 16)
    var attributes: [NSAttributedString.Key: Any] {
        [
            .font: font
        ]
    }

    var framesetter: CTFramesetter {
        let str = NSAttributedString(string: text, attributes: attributes)
        return CTFramesetterCreateWithAttributedString(str)
    }
    
    // ...
    
    var swiftUI: some View {
        Text(text).font(Font(font))
    }
}
```

10:20 Now the two views seem to render their text in the same way. To see if both views also break lines in the same places, we first remove the fixed frame so that the blue border is drawn directly around the text view, and then we add a slider to play with the view's width:

```swift
struct ContentView: View {
    let size = CGSize(width: 600, height: 400)
    
    @State var opacity: Double = 0.5
    @State var width: CGFloat  = 300
    
    var sample: some View_ {
        Text_("Hello, World!")
            .border(NSColor.blue, width: 2)
            .frame(width: width.rounded(), height: 300, alignment: .topLeading)
            .border(NSColor.yellow, width: 2)
    }
    
    var body: some View {
        VStack {
            ZStack  {
                Image(nsImage: NSImage(data: render(view: sample, size: size))!)
                    .opacity(1-opacity)
                sample.swiftUI.frame(width: size.width, height: size.height)
                    .opacity(opacity)
            }
            Slider(value: $opacity, in: 0...1)
            HStack  {
                Text("Width \(width.rounded())")
                Slider(value: $width, in: 0...600)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

12:17 When we make the text view shrink or grow by moving the slider, we can see that our text view and the SwiftUI view break the text into lines in roughly the same places. There may be single-pixel differences due to specific text setting details built into SwiftUI, which we aren't trying to mimic.

12:40 Before we move on, we change our text view's default text color to white to improve the legibility on the dark background:

```swift
struct Text_: View_, BuiltinView {
    // ...
    var attributes: [NSAttributedString.Key: Any] {
        [
            .font: font,
            .foregroundColor: NSColor.white
        ]
    }
    // ...
}
```

## Overlay

13:13 Next, we want to add overlays. We change our sample view to an ellipse with a text view overlay:

```swift
struct ContentView: View {
    // ...
    var sample: some View_ {
        Ellipse_()
            .overlay(Text_("Hello, World!"))
            .border(NSColor.blue, width: 2)
            .frame(width: width.rounded(), height: 300, alignment: .topLeading)
            .border(NSColor.yellow, width: 2)
    }
    // ...
}
```

13:55 To render an overlay, SwiftUI first lays out the child view — in our case, the ellipse — and then it passes the child's size as the proposed size to the overlay view.

14:24 Let's start by writing the `overlay` method that wraps a content view and an overlay view in an `Overlay` wrapper. This method also takes an alignment parameter, which defaults to a center alignment:

```swift
extension View_ {
    func overlay<O: View_>(_  overlay: O, alignment: Alignment_ = .center) -> some View_  {
        Overlay(content: self, overlay: overlay, alignment: alignment)
    }
}
```

15:09 The `Overlay` wrapper view is generic over both its content view and its overlay view, and it'll conform to `BuiltinView`:

```swift
struct Overlay<Content: View_, O: View_>: View_, BuiltinView {
    let content: Content
    let overlay: O
    let alignment: Alignment_
    
    
}
```

16:00 To produce a SwiftUI view, we first convert the content view to a SwiftUI view, and then we call `overlay` on it, passing in the SwiftUI version of the overlay view:

```swift
struct Overlay<Content: View_, O: View_>: View_, BuiltinView {
    let content: Content
    let overlay: O
    let alignment: Alignment_
    
    func render(context: RenderingContext, size: CGSize) {
        
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        
    }
    
    var swiftUI: some View {
        content.swiftUI.overlay(overlay.swiftUI, alignment: alignment.swiftUI)
    }
}
```

16:41 The `size(proposed:)` method returns the content view's size:

```swift
struct Overlay<Content: View_, O: View_>: View_, BuiltinView {
    let content: Content
    let overlay: O
    let alignment: Alignment_
    
    func render(context: RenderingContext, size: CGSize) {
        
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        content._size(proposed: proposed)
    }
    
    var swiftUI: some View {
        content.swiftUI.overlay(overlay.swiftUI, alignment: alignment.swiftUI)
    }
}
```

17:14 In the `render` method, after rendering the content view, we need to render the overlay, respecting the defined alignment. We've already implemented the alignment of views in the `FixedFrame` view, so we can pull this out into a helper function:

```swift
extension RenderingContext {
    func align(_ childSize: CGSize, in parentSize: CGSize, alignment: Alignment_) {
        let parentPoint = alignment.point(for: parentSize)
        let childPoint = alignment.point(for: childSize)
        translateBy(x: parentPoint.x - childPoint.x, y: parentPoint.y-childPoint.y)
    }
}
```

19:47 We now call the above helper to shift the context in order to align the `FixedFrame`'s child view:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    // ...
    func render(context: RenderingContext, size: ProposedSize) {
        context.saveGState()
        let childSize = content._size(proposed: size)
        context.align(childSize, in: size, alignment: alignment)
        content._render(context: context, size: childSize)
        context.restoreGState()
    }
    // ...
}
```

20:13 We do the same thing in `Overlay`. Afterward, we can render the overlay view using the child's size:

```swift
struct Overlay<Content: View_, O: View_>: View_, BuiltinView {
    let content: Content
    let overlay: O
    let alignment: Alignment_
    
    func render(context: RenderingContext, size: CGSize) {
        content._render(context: context, size: size)
        let childSize = overlay._size(proposed: size)
        context.saveGState()
        context.align(childSize, in: size, alignment: alignment)
        overlay._render(context: context, size: childSize)
        context.restoreGState()
    }
    // ...
}
```

21:33 Now the text gets rendered at the center of the ellipse:

![](https://d2sazdeahkz1yk.cloudfront.net/images/228-1.png)

21:48 And specifying a different alignment also works:

```swift
struct ContentView: View {
    // ...
    var sample: some View_ {
        Ellipse_()
            .overlay(Text_("Hello, World!"), alignment: .topTrailing)
            .border(NSColor.blue, width: 2)
            .frame(width: width.rounded(), height: 300, alignment: .topLeading)
            .border(NSColor.yellow, width: 2)
    }
    // ...
}
```

Backgrounds do the same thing as overlays, with the difference that they render the background view before rendering the content view.

## Geometry Reader

22:13 Creating a geometry reader might sound complicated. But it's actually just a wrapper around a closure that takes a geometry proxy — or in our case, just a size — and produces a content view:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    let content: (CGSize) -> Content
    
    // ...
}
```

23:39 For the SwiftUI version, we return a `GeometryReader` whose view builder function runs the `content` closure with the passed-in proxy's size:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    let content: (CGSize) -> Content
    
    // ...
    
    var swiftUI: some View {
        GeometryReader { proxy in
            content(proxy.size).swiftUI
        }
    }
}
```

23:59 The price of using a geometry reader is that it always takes on the proposed size, so that makes the implementation of the `size` method straightforward:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    let content: (CGSize) -> Content
    
    // ...
    
    func size(proposed: ProposedSize) -> CGSize {
        return proposed
    }
    
    var swiftUI: some View {
        GeometryReader { proxy in
            content(proxy.size).swiftUI
        }
    }
}
```

24:18 And to render, we just call `content` with the given size:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    let content: (CGSize) -> Content
    
    func render(context: RenderingContext, size: CGSize) {
        content(size)._render(context: context, size: size)
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        return proposed
    }
    
    var swiftUI: some View {
        GeometryReader { proxy in
            content(proxy.size).swiftUI
        }
    }
}
```

24:35 That's all we need to do before taking it for a spin:

```swift
struct ContentView: View {
    // ...
    var sample: some View_ {
        Ellipse_()
            .overlay(GeometryReader_ { size in
                Text_("\(Int(size.width))x\(Int(size.height))")
            })
            .border(NSColor.blue, width: 2)
            .frame(width: width.rounded(), height: 300, alignment: .topLeading)
            .border(NSColor.yellow, width: 2)
    }
    // ...
}
```

25:25 When we run the app, the reported size is correct, but we're displaying the geometry reader's content view in the top-leading corner, while SwiftUI centers the content. We fix it by calling the `align` helper on the context:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    // ...
    func render(context: RenderingContext, size: CGSize) {
        let child = content(size)
        context.saveGState()
        context.align(child._size(child._size(proposed: size), in: size, alignment: .center)
        child._render(/* ... */)
        context.restoreGState()
    }
    // ...
}
```

26:36 And instead of the geometry reader's size, we now need to pass the child's size to its `render` method:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    // ...
    func render(context: RenderingContext, size: CGSize) {
        let child = content(size)
        let childSize = child._size(proposed: size)
        context.saveGState()
        context.align(childSize, in: size, alignment: .center)
        child._render(context: context, size: childSize)
        context.restoreGState()
    }
    // ...
}
```

## Coming Up

27:47 We probably need to do more testing before we can say that our implementations of the discussed SwiftUI constructs are correct, though we're pretty confident that our overlay and our geometry reader are. We could consider doing more finetuning of the text view if we want to have a 100 percent match with SwiftUI.

28:10 And there are a couple of challenges remaining for next time. It'd be interesting to implement flexible frames, i.e. the specification of a view's minimum, maximum, and/or ideal width and height. And then there are also stack views: `VStack`, `HStack`, and `ZStack`.
