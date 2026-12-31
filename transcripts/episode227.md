00:06 Today we'll add support for alignment to our frames. We'll also add the ability to draw borders on views, which will help us ensure we're computing our layouts correctly.

## Borders

00:17 Let's get started with borders. This is how we'd want to give a view a blue border that's three points wide:

```swift
var sample: some View_ {
    Ellipse_()
        .frame(width: 200, height: 100)
        .border(NSColor.blue, width: 3)
        .frame(width: 300, height: 50)
}
```

00:37 To make this work, we need a method that wraps a view in a `Border` view:

```swift
extension View_ {
    func border(_ color: NSColor, width: CGFloat) -> some View_ {
        Border(color: color, width: width, content: self)
    }
}
```

01:09 We create a `Border` view that conforms to both `View_` and `BuiltinView`, which means we don't have to implement a `body` property, but we do need the `size` and `render` methods of `BuiltinView`. The border doesn't change the view's size, so we can simply return the content's size. In the `render` method, we first render the content and then we draw the border:

```swift
struct Border<Content: View_>: View_, BuiltinView {
    var color: NSColor
    var width: CGFloat
    var content: Content
    
    func size(proposed: ProposedSize) -> CGSize {
        content._size(proposed: proposed)
    }
    
    func render(context: RenderingContext, size: CGSize) {
        content._render(context: context, size: size)
        context.saveGState()
        context.setStrokeColor(color.cgColor)
        context.stroke(CGRect(origin: .zero, size: size)
        context.restoreGState()
    }
}
```

02:45 `Border` also needs to provide a SwiftUI version of itself:

```swift
struct Border<Content: View_>: View_, BuiltinView {
    // ...
    
    var swiftUI: some View {
        content.swiftUI.border(Color(color), width: width)
    }
}
```

03:38 Now we see a blue border around the ellipse. It looks like our border matches with SwiftUI's border, but when we increase the border's width, we do see a difference: we draw our border by stroking the frame, which means the border is centered on the frame's edge. But SwiftUI draws the border inside the frame.

04:24 To draw the same border as SwiftUI, we inset our border by half its width:

```swift
struct Border<Content: View_>: View_, BuiltinView {
    // ...
    
    func render(context: RenderingContext, size: CGSize) {
        content._render(context: context, size: size)
        context.saveGState()
        context.setStrokeColor(color.cgColor)
        context.stroke(CGRect(origin: .zero, size: size).insetBy(dx: width/2, dy: width/2), width: width)
        context.restoreGState()
    }
    
    // ...
}
```

04:52 Borders help us by making frames — which are normally invisible — visible. If we also apply a border to the outer frame, we can see that our ellipse is drawn out of bounds, just like SwiftUI's ellipse:

```swift
var sample: some View_ {
    Ellipse_()
        .frame(width: 200, height: 100)
        .border(NSColor.blue, width: 2)
        .frame(width: 300, height: 50)
        .border(NSColor.yellow, width: 2)
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/227-1.png)

## Alignment in SwiftUI

05:33 The next thing we want to tackle is alignment. [Last time](https://talk.objc.io/episodes/S01E226-fixed-frames), we implemented fixed frames, and an alignment parameter can be used to position a view's content within those frames. Let's take a look at how SwiftUI implements alignment so that we can replicate it.

06:08 The documentation of the `Alignment` type reveals that it's a struct that consists of a `HorizontalAlignment` property and a `VerticalAlignment` property. It also offers a range of static properties like `.topLeading`, `.center`, `bottomTrailing`, and so on:

```swift
@frozen public struct Alignment : Equatable {

    public var horizontal: HorizontalAlignment

    public var vertical: VerticalAlignment

    @inlinable public init(horizontal: HorizontalAlignment, vertical: VerticalAlignment)

    public static let center: Alignment

    public static let leading: Alignment

    public static let trailing: Alignment

    public static let top: Alignment

    public static let bottom: Alignment

    public static let topLeading: Alignment

    public static let topTrailing: Alignment

    public static let bottomLeading: Alignment

    public static let bottomTrailing: Alignment

    // ...
}
```

06:42 Going one step deeper, we see that `HorizontalAlignment` gets initialized — not with a value, but with a type conforming to `AlignmentID`:

```swift
@frozen public struct HorizontalAlignment : Equatable {

    public init(_ id: AlignmentID.Type)

    // ...
}
```

07:15 And `AlignmentID` itself is a protocol that defines a `defaultValue` method, which is where actual calculations are done:

```swift
public protocol AlignmentID {
    static func defaultValue(in context: ViewDimensions) -> CGFloat
}
```

## Replicating Alignment

07:29 Let's see how we can replicate the above one step at a time. We start by creating an `Alignment_` type:

```swift
struct Alignment_ {
    var horizontal: HorizontalAlignment_
    var vertical: VerticalAlignment_
}
```

07:59 We also create types to define alignment along the horizontal and vertical axes:

```swift
struct HorizontalAlignment_ {
    var alignmentID: AlignmentID.Type
}

struct VerticalAlignment_ {
    var alignmentID: AlignmentID.Type
}
```

08:42 And we need the `AlignmentID` protocol. In SwiftUI's version, the `defaultValue` method takes a value of type `ViewDimensions`, but we can just work with a more concrete type, `CGSize`:

```swift
protocol AlignmentID {
    static func defaultValue(in context: CGSize) -> CGFloat
}
```

09:25 All these types aren't doing anything yet. The actual work is done in types that conform to `AlignmentID`. So let's write one of these types to define a horizontal leading alignment. 

Since this type is only used as the namespace of a static method, it can be an enum without any cases, which prevents someone from needlessly creating an instance of the type. Assuming we're working with a left-to-right layout, we return `0` as the default value for the horizontal leading alignment:

```swift
enum HLeading: AlignmentID {
    static func defaultValue(in context: CGSize) -> CGFloat { 0 }
}
```

10:20 And we can quickly create variations for center and trailing alignment identifiers, as well as some vertical ones:

```swift
enum HCenter: AlignmentID {
    static func defaultValue(in context: CGSize) -> CGFloat { context.width/2 }
}

enum HTrailing: AlignmentID {
    static func defaultValue(in context: CGSize) -> CGFloat { context.width }
}

enum VTop: AlignmentID {
    static func defaultValue(in context: CGSize) -> CGFloat { context.height }
}

enum VCenter: AlignmentID {
    static func defaultValue(in context: CGSize) -> CGFloat { context.height/2 }
}
```

11:29 Now we can add static properties to `VerticalAlignment_` and `HorizontalAlignment_` to construct various alignment options for either dimension:

```swift
struct HorizontalAlignment_ {
    var alignmentID: AlignmentID.Type
    static let leading = Self(alignmentID: HLeading.self)
    static let center = Self(alignmentID: HCenter.self)
    static let trailing = Self(alignmentID: HTrailing.self)
}

struct VerticalAlignment_ {
    var alignmentID: AlignmentID.Type
    static let top = Self(alignmentID: VTop.self)
    static let center = Self(alignmentID: VCenter.self)
}
```

12:35 And on `Aligment_` itself, we define a couple of static properties combining vertical and horizontal alignments:

```swift
struct Alignment_ {
    var horizontal: HorizontalAlignment_
    var vertical: VerticalAlignment_
    
    static let center = Self(horizontal: .center, vertical: .center)
    static let topLeading = Self(horizontal: .leading, vertical: .top)
}
```

## Alignment of Fixed Frames

13:26 With this in place, we can add an alignment parameter to the `frame` method and to the `FixedFrame` view:

```swift
extension View_ {
    func frame(width: CGFloat? = nil, height: CGFloat? = nil, alignment: Alignment_ = .center) -> some View_ {
        FixedFrame(width: width, height: height, alignment: alignment, content: self)
    }
}
```

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    var width: CGFloat?
    var height: CGFloat?
    var alignment: Alignment_
    var content: Content
    
    // ...
}
```

13:54 Now we need to take this parameter into account when we render the view. We do this by getting a point in the view's frame and a point in the child's frame, and then translating the child view so that the two points coincide. 

14:19 We write a helper on `Alignment_` that returns a point given a size:

```swift
extension Alignment_ {
    func point(for size: CGSize) -> CGPoint {
        let x = horizontal.alignmentID.defaultValue(in: size)
        let y = vertical.alignmentID.defaultValue(in: size)
        return CGPoint(x: x, y: y)
    }
}
```

15:13 In the render function of `FixedFrame`, we compute the translation needed to align the view's child to the view itself by subtracting the child's alignment point from the view's alignment point:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    // ...

    func render(context: RenderingContext, size: ProposedSize) {
        context.saveGState()
        let childSize = content._size(proposed: size)
        
        let selfPoint = alignment.point(for: size)
        let childPoint = alignment.point(for: childSize)
        context.translateBy(x: selfPoint.x - childPoint.x, y: selfPoint.y-childPoint.y)
        content._render(context: context, size: childSize)
        context.restoreGState()
    }

    // ...
}
```

17:28 When we run the app, we see that the default centered alignment still works correctly. And when we make the outer frame taller and specify a `.topLeading` alignment, we see that the red ellipse is placed in the top-leading corner:

```swift
var sample: some View_ {
    Ellipse_()
        .frame(width: 200, height: 100)
        .border(NSColor.blue, width: 2)
        .frame(width: 300, height: 300, alignment: .topLeading)
        .border(NSColor.yellow, width: 2)
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/227-2.png)

18:14 However, the white SwiftUI ellipse still sits in the center of the view. That's because we aren't passing the alignment parameter on to the SwiftUI view generated by `FixedFrame`.

18:19 We add `swiftUI` properties to both `HorizontalAligment_` and `VerticalAlignment_`, which return the corresponding SwiftUI alignments:

```swift
struct HorizontalAlignment_ {
    var alignmentID: AlignmentID.Type
    var swiftUI: HorizontalAlignment
    static let leading = Self(alignmentID: HLeading.self, swiftUI: .leading)
    static let center = Self(alignmentID: HCenter.self, swiftUI: .center)
    static let trailing = Self(alignmentID: HTrailing.self, swiftUI: .trailing)
}

struct VerticalAlignment_ {
    var alignmentID: AlignmentID.Type
    var swiftUI: VerticalAlignment
    static let top = Self(alignmentID: VTop.self, swiftUI: .top)
    static let center = Self(alignmentID: VCenter.self, swiftUI: .center)
}
```

19:10 And we also need a property on `Alignment_` that combines the SwiftUI versions of its underlying horizontal and vertical alignments:

```swift
struct Alignment_ {
    var horizontal: HorizontalAlignment_
    var vertical: VerticalAlignment_
    var swiftUI: Alignment {
        Alignment(horizontal: horizontal.swiftUI, vertical: vertical.swiftUI)
    }
    static let center = Self(horizontal: .center, vertical: .center)
    static let topLeading = Self(horizontal: .leading, vertical: .top)
}
```

19:56 Finally, `FixedFrame` can specify the alignment parameter for its SwiftUI view:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    var width: CGFloat?
    var height: CGFloat?
    var alignment: Alignment_
    var content: Content
    
    // ...
    
    var swiftUI: some View {
        content.swiftUI.frame(width: width, height: height, alignment: alignment.swiftUI)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/227-3.png)

## Next Steps

20:29 We can go a number of ways from here. It'd be interesting to implement flexible frames. But we could also implement stack views or text views. Or we could work on more basic building blocks, such as overlays and backgrounds. We'll have to choose something nice for the next episode.
