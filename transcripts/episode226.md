00:06 We're ready to add an actual layout construct — the fixed frame — to our implementation of SwiftUI's layout system. Along with it, we'll be able to give a view a fixed width and/or height.

00:26 Developers used to working with UIKit may have a different understanding of what a frame is. In SwiftUI, setting a view's frame to a fixed size means two things: the view proposes that size to its content; and it reports the fixed size as its own size, regardless of the size reported by its content.

01:17 Another difference between UIKit and SwiftUI is the fact that we can define a frame's width and height in SwiftUI, but not its origin. Instead of an origin, SwiftUI uses the concept of alignment of content within a view.

01:44 If we don't specify an alignment, a view centers its content by default. Even if a piece of content is larger than its containing view due to a fixed frame of that view, SwiftUI lays out the view using the fixed frame, and the view's content is centered on that frame and drawn out of bounds.

## FixedFrame

02:29 For now, we'll ignore the alignment parameter and focus on the width and height of a fixed frame. In the end, we want to be able to write the following:

```swift
let sample = NSColor.blue.frame(width: 200, height: 100)
```

02:59 For this, we need a `frame` method on `View_`, as well as a wrapper view that stores the specified constraints. Both `width` and `height` are optional because we can specify just one or both dimensions:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    var width: CGFloat?
    var height: CGFloat?
    var content: Content
    
    func render(context: RenderingContext, size: ProposedSize) {
        
    }
}

extension View_ {
    func frame(width: CGFloat? = nil, height: CGFloat? = nil) -> some View_ {
        FixedFrame(width: width, height: height, content: self)
    }
}
```

05:30 The compiler now wants us to explicitly declare our sample view's type as `some View_`. To do this, we change the variable into a computed property:

```swift
var sample: some View_ {
    NSColor.blue.frame(width: 200, height: 100)
}
```

05:45 Before we can center the content of the `FixedFrame` view, we need to know the content's size. So we have to add a method to `BuiltinView` that returns a `CGSize` given a proposed size. And having added that method, the `render` method's size parameter can be of the concrete `CGSize` type, rather than `ProposedSize`:

```swift
protocol BuiltinView {
    func render(context: RenderingContext, size: CGSize)
    func size(proposed: ProposedSize) -> CGSize
    typealias Body = Never
}
```

07:03 We need to implement a similar method on `View_`. Just like in the `_render` method, we check if the view is a built-in view to determine which size method to call:

```swift
extension View_ {
    func _render(context: RenderingContext, size: CGSize) {
        if let builtin = self as? BuiltinView {
            builtin.render(context: context, size: size)
        } else {
            body._render(context: context, size: size)
        }
    }
    
    func _size(proposed: ProposedSize) -> CGSize {
        if let builtin = self as? BuiltinView {
            return builtin.size(proposed: proposed)
        } else {
            return body._size(proposed: proposed)
        }
    }
}
```

08:01 Now we need to implement the `size` method on `FixedFrame`. In it, we propose a size to the view's content before returning the view's own size. The size we propose to the content depends on whether or not a fixed width or height is defined. If it is, we use that value. Otherwise, we use the proposed size that's passed in:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    var width: CGFloat?
    var height: CGFloat?
    var content: Content
    
    func size(proposed: ProposedSize) -> CGSize {
        let childSize = content._size(proposed: ProposedSize(width: width ?? proposed.width, height: height ?? proposed.height))
        
    }

    func render(context: RenderingContext, size: CGSize) {
        
    }
}
```

09:24 And then we need to return a new `CGSize` that uses the fixed dimensions if they're set, and the child's dimensions otherwise:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    var width: CGFloat?
    var height: CGFloat?
    var content: Content
    
    func size(proposed: ProposedSize) -> CGSize {
        let childSize = content._size(proposed: ProposedSize(width: width ?? proposed.width, height: height ?? proposed.height))
        return CGSize(width: width ?? childSize.width, height: height ?? childSize.height)
    }

    func render(context: RenderingContext, size: CGSize) {
        
    }
}
```

Technically, if both the width and height are fixed, we don't need to consult the child, but we'll leave this as an optimization for later.

10:15 Now we can render the content. We ask the child for its size again — this repetition can also be optimized away later — and we translate the context so that the content is centered in the view:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    var width: CGFloat?
    var height: CGFloat?
    var content: Content
    
    func size(proposed: ProposedSize) -> CGSize {
        let childSize = content._size(proposed: ProposedSize(width: width ?? proposed.width, height: height ?? proposed.height))
        return CGSize(width: width ?? childSize.width, height: height ?? childSize.height)
    }

    func render(context: RenderingContext, size: CGSize) {
        context.saveGState()
        let childSize = content._size(proposed: size)
        let x = (size.width-childSize.width)/2
        let y = (size.height-childSize.height)/2
        context.translateBy(x: x, y: y)
        content._render(context: context, size: childSize)
        context.restoreGState()
    }
}
```

11:52 To make the code compile, we have to bring `ShapeView_` in conformance with the `BuiltinView` protocol by implementing `size(proposed:)`. In SwiftUI, a shape always takes on the proposed size, so we simply return that size:

```swift
struct ShapeView<S: Shape_>: BuiltinView, View_ {
    var shape: S
    var color: NSColor =  .red
    
    func size(proposed: ProposedSize) -> CGSize {
        return proposed
    }
    
    func render(context: RenderingContext, size: CGSize) {
        // ...
    }
}
```

12:51 If we try running the app at this point, we don't see the effect of the fixed frame because we're not taking the outermost view's frame into account. We're simply calling the view's `render` method without letting it calculate a size first. The easiest way to fix this is by wrapping the sample view in another fixed frame that has the same dimensions as the PDF data. By calling `render` on this outer `FixedFrame` view, we get into its `size(proposed:)` method code path:

```swift
func render<V: View_>(view: V) -> Data {
    let size = CGSize(width: 600, height: 400)
    return CGContext.pdf(size: size) { context in
        view
            .frame(width: size.width, height: size.height)
            ._render(context: context, size: size)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/226-1.png)

## Generating SwiftUI Views

14:23 It would be nice to compare this result to how an honest SwiftUI version of the sample view would look. Since we're recreating SwiftUI's API, we can find a way to generate a SwiftUI `View` from our sample `View_`. We can then overlay the two views.

15:06 We add a property to the `View_` protocol that returns some SwiftUI `View`:

```swift
protocol View_ {
    associatedtype Body: View_
    var body: Body { get }
    
    // for debugging
    associatedtype SwiftUIView: View
    var swiftUI: SwiftUIView { get }
}
```

15:54 Now we have to implement this property for every type that conforms to `View_`. In the case of `Never`, we throw a fatal error:

```swift
extension Never: View_ {
    typealias Body = Never
    var swiftUI: Never { fatalError("Should never be called") }
}
```

16:32 `NSColor` returns itself as a SwiftUI `Color`:

```swift
extension NSColor: View_ {
    var body: some View_ {
        ShapeView(shape: Rectangle_(), color: self)
    }
    
    var swiftUI: some View {
        Color(self)
    }
}
```

17:06 `ShapeView_` returns its shape value as a SwiftUI `Shape`. This means we have to find a way to convert a `Shape_` value into a `Shape`. We could do so by defining the corresponding `Shape` for every type of `Shape_`. But since the `Shape` protocol is only defined by a path function, we can easily write a type-erased `AnyShape` that can wrap any kind of shape:

```swift
struct AnyShape: Shape {
    let _path: (CGRect) -> CGPath
    init<S: Shape_>(shape: S) {
        _path = shape.path(in:)
    }
    
    func path(in rect: CGRect) -> Path {
        Path(_path(rect))
    }
}
```

19:29 `ShapeView` can now return an `AnyShape` as its corresponding SwiftUI view:

```swift
struct ShapeView<S: Shape_>: BuiltinView, View_ {
    var shape: S
    var color: NSColor =  .red
    
    // ...
    
    var swiftUI: some View {
        AnyShape(shape: shape)
    }
}
```

19:42 And `Shape_` can do the same:

```swift
extension Shape_ {
    var body: some View_ {
        ShapeView(shape: self)
    }
    var swiftUI: AnyShape {
        AnyShape(shape: self)
    }
}
```

20:19 Finally, `FixedFrame` returns the SwiftUI version of its content with a fixed frame:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    var width: CGFloat?
    var height: CGFloat?
    var content: Content
    
    // ...
    
    var swiftUI: some View {
        content.swiftUI.frame(width: width, height: height)
    }
}
```

## Comparing

20:39 It would be nice to be able to switch back and forth between the SwiftUI view and our `View_`. In `ContentView`, we add a slider to crossfade between the two views:

```swift
struct ContentView: View {
    let size = CGSize(width: 600, height: 400)

    @State var opacity: Double = 0.5
    var body: some View {
        VStack {
            ZStack  {
                Image(nsImage: NSImage(data: render(view: sample, size: size))!)
                    .opacity(1-opacity)
                sample.swiftUI.frame(width: size.width, height: size.height)
                    .opacity(opacity)
            }
            Slider(value: $opacity, in: 0...1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

22:31 We change our sample view to an ellipse, and now we can compare our red version to SwiftUI's ellipse that has the default fill color — and we confirm that the ellipses have the same size and position within the content view.

23:16 We can also try adding one more level of nesting by wrapping the ellipse in another `FixedFrame` view. We don't have a way to visualize the view's frames, but we can see that our positioning of the ellipse still matches with SwiftUI's layout system:

```swift
var sample: some View_ {
    Ellipse_()
        .frame(width: 200, height: 100)
        .frame(width: 300, height: 50)
}
```

23:56 Of course, there are much better ways to test our layout system than with an interactive slider: We could generate `View_` values and make sure that their frames are a reasonable match with the frames of their SwiftUI counterparts.

24:14 Next time, we'll add the alignment parameter to the fixed frame modifier and try to match the various horizontal and vertical alignments supported by SwiftUI.
