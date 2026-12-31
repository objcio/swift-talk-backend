00:06 Today we'll look at custom alignment guides. It's quite a bit of work to implement these, so we'll only have time to make them work for frames and overlays. And we'll only talk about horizontal guides, which should save half the typing.

00:31 To specify how a view should be aligned within superviews, we normally use one of the predefined alignment guides, such as `leading`, `center`, and `trailing`. These guides return a value within the view's dimensions. When we ask a view for its horizontal `center` alignment guide — the default alignment of most SwiftUI layouts — it usually returns the x coordinate that's half its width. Likewise, we get zero if we ask for its `leading` alignment guide, and we get the view's full width if we ask for its `trailing` alignment guide.

01:07 But a view can also have a custom alignment guide that provides a different value within the view's dimensions. To implement this, we need to be able to ask a view whether or not it has a custom alignment guide when we're computing its alignment value. And to position a subview within a parent view, we need to convert the subview's alignment value into a value in the parent view's dimensions. Finally, we need a way to specify a custom alignment guide for a view.

## Getting a View's Custom Alignment Guide

02:34 We add a method to the `BuiltinView` protocol to get a view's custom alignment guide, if it has one. It returns an optional value, which will be `nil` if no custom alignment guide is specified:

```swift
protocol BuiltinView {
    func render(context: RenderingContext, size: CGSize)
    func size(proposed: ProposedSize) -> CGSize
    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat?
    typealias Body = Never
}
```

05:07 Just like we did for other methods of `BuiltinView`, we write a version of this method in an extension of `View_` that looks for a built-in implementation. If it's not there, it forwards the call to its body view:

```swift
extension View_ {
    func _customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        if let builtin = self as? BuiltinView {
            return builtin.customAlignment(for: alignment, in: size)
        } else {
            return  body._customAlignment(for: alignment, in: size)
        }
    }
}
```

06:13 Now we have to implement the `customAlignment` method for all built-in views. 

## Updating Built-in Views

06:33 Leaf views such as `ShapeView` and `Text` don't have custom alignments themselves, nor do they contain any child views with a custom alignment. So these views return `nil`:

```swift
struct ShapeView<S: Shape_>: BuiltinView, View_ {
    var shape: S

    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        return nil
    }

    // ...
}
```

07:27 Views like `ForegroundColor` and `Border` only change the environment, without adding any layout behavior to their content. This is also true for `Overlay`, which may contain an overlay view with a custom alignment, but this doesn't affect the layout of the view it's overlaying. So, all these views simply return the custom alignment guide of their content:

```swift
struct ForegroundColor<Content: View_>: View_, BuiltinView {
    var content: Content
    var color: NSColor

    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        content._customAlignment(for: alignment, in: size)
    }

    // ...
}
```

08:23 Geometry readers don't support custom alignments, so we can return `nil`; anything else would be too inefficient, since the geometry reader would have to execute its closure to determine the size of its content:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    let content: (CGSize) -> Content

    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        return nil
    }

    // ...
}
```

08:57 `FixedSize` returns its content view's custom alignment guide:

```swift
struct FixedSize<Content: View_>: View_, BuiltinView {
    var content: Content
    var horizontal: Bool
    var vertical: Bool

    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        content._customAlignment(for: alignment, in: size)
    }

    // ...
}
```

09:16 Both `AnyViewImpl` and `AnyView_` return the custom alignment guide of their respective wrapped view:

```swift
class AnyViewBase: BuiltinView {
    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        fatalError()
    }
    // ...
}

final class AnyViewImpl<V: View_>: AnyViewBase {
    let view: V

    init(_ view: V) {
        self.view = view
    }

    override func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        view._customAlignment(for: alignment, in: size)
    }
    // ...
}

struct AnyView_: View_, BuiltinView {
    let swiftUI: AnyView
    let impl: AnyViewBase
    
    init<V: View_>(_ view: V) {
        self.swiftUI = AnyView(view.swiftUI)
        self.impl = AnyViewImpl(view)
    }
    
    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        impl.customAlignment(for: alignment, in: size)
    }
    
    // ...
}
```

10:10 `FixedFrame` is a modifier that might be translating the context to draw its child. But if the child has a custom alignment guide, it needs to consider this when computing the translation.

11:51 Currently, the `render` method calls the `align` helper, which both computes the translation based on the frame's alignment and translates the context. However, we need to separate these actions. We write a method on `View_` that calculates the translation for a child view by using the child's custom alignment guide if it has one. Otherwise, it calculates the translation using the default value for the given alignment guide:

```swift
extension View_ {
    func translation<V: View_>(for childView: V, in parentSize: CGSize, childSize: CGSize, alignment: Alignment_) -> CGPoint {
        let parentPoint = alignment.point(for: parentSize)
        var childPoint = alignment.point(for: childSize)
        if let customX  = childView._customAlignment(for: alignment.horizontal, in: childSize) {
            childPoint.x = customX
        }
        // TODO vertical axis
        return CGPoint(x: parentPoint.x-childPoint.x, y: parentPoint.y-childPoint.y)
    }
}
```

15:42 The `align` helper should no longer be used because it doesn't take the custom alignment guide into account, so we remove it.

15:59 In the `render` method of `FixedFrame`, we use the new helper to get the translation for the content view, and we translate the rendering context with the resulting value:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    // ...

    func render(context: RenderingContext, size: CGSize) {
        context.saveGState()
        let childSize = content._size(proposed: ProposedSize(size))
        let t = translation(for: content, in: size, childSize: childSize, alignment: alignment)
        context.translateBy(x: t.x, y: t.y)
        content._render(context: context, size: childSize)
        context.restoreGState()
    }

    // ...
}
```

16:36 We replace calls to the old `align` helper with fatal errors in `Overlay`, `GeometryReader_`, and `FlexibleFrame` — we'll fix these views later on.

## Specifying Custom Alignment Guides

17:33 Next, we want to be able to specify a custom alignment guide for a view:

```swift
extension View_ {
    func alignmentGuide(for alignment: HorizontalAlignment_, computeValue: @escaping (CGSize) -> CGFloat) -> some View_ {
        CustomHAlignmentGuide(content: self, alignment: alignment, computeValue: computeValue)
    }
}
```

18:42 For this, we need a wrapper view that stores the wrapped content view, the alignment guide the wrapper modifies, and a `computeValue` function that provides a new value for the alignment guide:

```swift
struct CustomHAlignmentGuide<Content: View_>: View_, BuiltinView {
    var content: Content
    var alignment: HorizontalAlignment_
    var computeValue: (CGSize) -> CGFloat
    
    // ...
}
```

19:55 For the wrapper's `swiftUI` view, we first convert its content view to a SwiftUI view, and then we set an alignment guide on it using the wrapper's parameters:

```swift
struct CustomHAlignmentGuide<Content: View_>: View_, BuiltinView {
    // ...

    var swiftUI: some View {
        content.swiftUI.alignmentGuide(alignment.swiftUI, computeValue: {
            computeValue(CGSize(width: $0.width, height: $0.height))
        })
    }
}
```

20:31 The `render` and `size` methods simply forward to the content view:

```swift
struct CustomHAlignmentGuide<Content: View_>: View_, BuiltinView {
    // ...
    
    func render(context: RenderingContext, size: CGSize) {
        content._render(context: context, size: size)
    }

    func size(proposed: ProposedSize) -> CGSize {
        content._size(proposed: proposed)
    }

    // ...
}
```

20:43 In the `customAlignment` method, we also forward the call to the content view in most cases, except when the requested alignment guide is the one the wrapper is customizing — in that case, we compute a value with the stored `computeValue` function:

```swift
struct CustomHAlignmentGuide<Content: View_>: View_, BuiltinView {
    var content: Content
    var alignment: HorizontalAlignment_
    var computeValue: (CGSize) -> CGFloat
    
    // ...

    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        if alignment.alignmentID == self.alignment.alignmentID {
            return computeValue(size)
        }
        return content._customAlignment(for: alignment, in: size)
    }

    // ...
}
```

22:09 We still have to finish the implementation of custom alignment guides in the `FixedFrame` modifier, but let's see if `CustomHAlignmentGuide` works for a simpler sample view:

```swift
struct ContentView: View {
    // ...
    
    var sample: some View_ {
        Rectangle_()
            .foregroundColor(.gray)
            .frame(width: 200, height: 200)
            .alignmentGuide(for: .center) { size in
                size.width
            }
            .frame(width: width.rounded(), height: 300, alignment: .center)
    }

    // ...
}
```

23:46 The outer frame centers its content view (the gray rectangle), and we modify the rectangle's `center` alignment guide to return its trailing edge. When we run the app, we confirm that the rectangle's right edge gets centered within the fixed frame:

![](https://d2sazdeahkz1yk.cloudfront.net/images/233-1.png)

24:35 When we change the outer frame's alignment to `leading`, we run into the code path we haven't yet implemented: `FixedFrame` still needs to return its custom alignment value. This value is calculated by adding up the content view's custom alignment value and the translation needed to align the view within the frame:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    var width: CGFloat?
    var height: CGFloat?
    var alignment: Alignment_
    var content: Content

    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        let childSize = content._size(proposed: ProposedSize(size))
        if let customX = content._customAlignment(for: alignment, in: childSize) {
            let t = translation(for: content, in: size, childSize: childSize, alignment: self.alignment)
            return t.x + customX
        }
        return nil
    }

    // ...
}
```

26:05 By adding together the translation computed by the content view's custom alignment guide and the translation for the alignment of the `FixedFrame` itself, we're converting the translation from the nested view's coordinate system into the parent's coordinate system.

## Border Alignment

26:51 The rectangle is now positioned correctly according to SwiftUI, but we get some interesting behavior if we draw a border around the rectangle:

```swift
struct ContentView: View {
    // ...
    
    var sample: some View_ {
        Rectangle_()
            .foregroundColor(.gray)
            .frame(width: 100, height: 100)
            .alignmentGuide(for: .center) { size in
                size.width
            }
            .border(.red, width: 2)
            .frame(width: width.rounded(), height: 300, alignment: .center)
    }
    
    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/233-2.png)

27:25 We render the border directly around the rectangle, but interestingly, SwiftUI renders it around the rectangle's alignment guide. If we were to inspect SwiftUI's view tree, we'd see that a border is actually an overlay on top of its content view. And overlays have an alignment, which, for borders, is always set to `center`. We customized the center alignment guide of the rectangle to be its trailing edge, so that's why the rectangle and the border are positioned this way, relative to each other.

28:41 And the `Border` wrapper is positioned within the outer, fixed frame in the way we see above, because the custom alignment guide of its content view — i.e. the rectangle — is propagated up out of the `Border` wrapper and used for the wrapper's alignment as well.

29:02 To mimic SwiftUI, we need to replace our `Border` view with an overlay implementation using a custom `BorderShape`. To construct the border shape's path, we first create a rectangle path by insetting the passed-in frame so that the border will be drawn on the inside of a frame. And since our `ShapeView` displays a shape by filling it, we convert the rectangular path into one that describes the rectangle's edges:

 ```swift
struct BorderShape: Shape_ {
    var width: CGFloat

    func path(in rect: CGRect) -> CGPath {
        CGPath(rect: rect.insetBy(dx: width/2, dy: width/2), transform: nil)
            .copy(strokingWithWidth: width, lineCap: .butt, lineJoin: .miter, miterLimit: 10)
    }
}
```

31:18 In the `border` method on `View_`, we no longer wrap views in a `Border`, but instead we overlay a `BorderShape`:

```swift
extension View_ {
    func border(_ color: NSColor, width: CGFloat = 1) -> some View_ {
        overlay(BorderShape(width: width).foregroundColor(color))
    }
}
```

## Aligning Overlays

31:42 To align an overlay with the view it's overlaying, we need a variant of `translation` that computes the translation between two sibling views (a content view, and an overlay or background). The difference to the method that calculates a translation of a child view is that this new one uses both the custom alignment of `self` and the custom alignment of the sibling view:

```swift
extension View_ {
    func translation<V: View_>(for childView: V, in parentSize: CGSize, childSize: CGSize, alignment: Alignment_) -> CGPoint {
        let parentPoint = alignment.point(for: parentSize)
        var childPoint = alignment.point(for: childSize)
        if let customX  = childView._customAlignment(for: alignment.horizontal, in: childSize) {
            childPoint.x = customX
        }
        // TODO vertical axis
        return CGPoint(x: parentPoint.x-childPoint.x, y: parentPoint.y-childPoint.y)
    }
    
    func translation<V: View_>(for sibling: V, in size: CGSize, siblingSize: CGSize, alignment: Alignment_) -> CGPoint {
        var selfPoint = alignment.point(for: size)
        if let customX  = self._customAlignment(for: alignment.horizontal, in: size) {
            selfPoint.x = customX
        }
        var childPoint = alignment.point(for: siblingSize)
        if let customX  = sibling._customAlignment(for: alignment.horizontal, in: siblingSize) {
            childPoint.x = customX
        }
        // TODO vertical axis
        return CGPoint(x: selfPoint.x-childPoint.x, y: selfPoint.y-childPoint.y)
    }
}
```

33:46 In the `render` method of `Overlay`, we ask the content view for the translation needed to align the overlay view, and we translate the context accordingly:

```swift
struct Overlay<Content: View_, O: View_>: View_, BuiltinView {
    let content: Content
    let overlay: O
    let alignment: Alignment_

    // ...

    func render(context: RenderingContext, size: CGSize) {
        content._render(context: context, size: size)
        let childSize = overlay._size(proposed: ProposedSize(size))
        context.saveGState()
        let t = content.translation(for: overlay, in: size, siblingSize: childSize, alignment: alignment)
        context.translateBy(x: t.x, y: t.y)
        overlay._render(context: context, size: childSize)
        context.restoreGState()
    }
    
    // ...
}
```

34:40 Now our implementation has the same behavior as SwiftUI. But we aren't done yet — next time, we can make alignment work for backgrounds, stacks, and other views that currently throw fatal errors.
