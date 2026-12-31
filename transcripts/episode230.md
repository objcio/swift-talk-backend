00:06 Today we'll reimplement SwiftUI's fixed size modifier, and we'll see what the ideal size properties of a flexible frame have to do with it. When we call `fixedSize` on a SwiftUI view, it means that the proposed size sent to the view is `nil`, resulting in the view becoming as large as it wants to be.

00:46 If we apply this to a text view, for example, the view takes on the size it needs to lay out its text without having to wrap the text onto multiple lines.

01:14 For other kinds of views — ones that don't have an intrinsic size — we can specify an ideal size using the flexible frame modifier. The flexible frame then passes that ideal size to its content if it's wrapped inside a fixed size modifier.

## Proposed Size Struct

01:49 We need to update our types so that we're able to use `nil` for the proposed width or height or both. We defined `ProposedSize` as a type alias of `CGSize`, but now we need a new struct whose width and height are optional. And since we'll want to mutate these properties later, we declare them with `var`:

```swift
struct ProposedSize {
    var width: CGFloat?
    var height: CGFloat?
}
```

02:46 We'll also need to convert `CGSize` into `ProposedSize`, so we prepare an initializer for that:

```swift
extension ProposedSize {
    init(_ cgSize: CGSize) {
        self.init(width: cgSize.width, height: cgSize.height)
    }
}
```

03:33 After changing the definition of `ProposedSize`, we get a long list of compiler errors. Let's go over these one by one to update the rest of the code.

## Updating Views

03:46 In `Text_`, we use the framesetter API to determine the size needed to lay out the text. This API takes a `CGSize` to constrain the resulting frame. We construct this `CGSize` by substituting any `nil` values of the proposed size with the maximum value, `CGFloat.greatestFiniteMagnitude`. This effectively removes the constraints and lets the framesetter take the space it needs:

```swift
extension ProposedSize {
    var orMax: CGSize {
        CGSize(width: width ?? .greatestFiniteMagnitude, height: height ?? .greatestFiniteMagnitude)
    }
}
```

```swift
struct Text_: View_, BuiltinView {
    // ...
    func size(proposed: ProposedSize) -> CGSize {
        return CTFramesetterSuggestFrameSizeWithConstraints(framesetter, CFRange(), nil, proposed.orMax, nil)
    }
    // ...
}
```

05:31 In `ShapeView`, as well as in some other views, we accidentally used `ProposedSize` as the type of the `render` method's size parameter. This only worked because `ProposedSize` was a type alias of `CGSize`. We have to change this type to `CGSize`.

05:50 `ShapeView` is a leaf view (it doesn't have a content view), so its `size` method can't do anything except return the proposed size as a `CGSize`. To account for `nil` values in the proposed size, SwiftUI seems to use `10` as a default if there are no other clues about how large a view should be. We add a helper property on `ProposedSize` that fills in the default value of `10` for the width or height if either property is `nil`:

```swift
extension ProposedSize {
    var orDefault: CGSize  {
        CGSize(width: width ??  10, height: height ?? 10)
    }
}
```

```swift
struct ShapeView<S: Shape_>: BuiltinView, View_ {
    var shape: S
    
    func size(proposed: ProposedSize) -> CGSize {
        proposed.orDefault
    }
    
    func render(context: RenderingContext, size: CGSize) {
        context.saveGState()
        context.addPath(shape.path(in: CGRect(origin: .zero, size: size)))
        context.fillPath()
        context.restoreGState()
    }
    
    var swiftUI: some View {
        AnyShape(shape: shape)
    }
}
```

07:04 In `Overlay`, we need to pass the rendering size to the overlay view as a proposed size, and we do this using the initializer we wrote before:

```swift
struct Overlay<Content: View_, O: View_>: View_, BuiltinView {
    // ...
    func render(context: RenderingContext, size: CGSize) {
        content._render(context: context, size: size)
        let childSize = overlay._size(proposed: ProposedSize(size))
        context.saveGState()
        context.align(childSize, in: size, alignment: alignment)
        overlay._render(context: context, size: childSize)
        context.restoreGState()
    }
    // ...
}
```

07:52 In `FixedFrame`, we also need to update the `render` method to take in a `CGSize` and to convert that value into a `ProposedSize` for the content view:

```swift
struct FixedFrame<Content: View_>: View_, BuiltinView {
    // ...
    func render(context: RenderingContext, size: CGSize) {
        context.saveGState()
        let childSize = content._size(proposed: ProposedSize(size))
        context.align(childSize, in: size, alignment: alignment)
        content._render(context: context, size: childSize)
        context.restoreGState()
    }
    // ...
}
```

08:37 `FlexibleFrame` is one of the more interesting components, with its explicit `idealWidth` and `idealHeight` properties. Before clamping the proposed width and height, we modify the proposed size by substituting `nil`s with the ideal values for width and height. And if the ideal width and height properties themselves are `nil`, we let them fall back to the default value:

```swift
truct FlexibleFrame<Content: View_>: View_, BuiltinView {
    var minWidth: CGFloat?
    var idealWidth: CGFloat?
    var maxWidth: CGFloat?
    var minHeight: CGFloat?
    var idealHeight: CGFloat?
    var maxHeight: CGFloat?
    var alignment: Alignment_
    var content: Content
    
    func size(proposed p: ProposedSize) -> CGSize {
        var proposed = ProposedSize(width: p.width ?? idealWidth, height: p.height ??  idealHeight).orDefault
        if let min = minWidth, min > proposed.width {
            proposed.width = min
        }
        if let max = maxWidth, max <  proposed.width {
            proposed.width = max
        }
        if let min = minHeight, min > proposed.height {
            proposed.height = min
        }
        if let max = maxHeight, max <  proposed.height {
            proposed.height = max
        }
        var result = content._size(proposed: ProposedSize(proposed))
        if let m = minWidth {
            result.width = max(m, min(result.width, proposed.width))
        }
        if let m = maxWidth {
            result.width = min(m, max(result.width, proposed.width))
        }
        if let m = minHeight {
            result.height = max(m, min(result.height, proposed.height))
        }
        if let m = maxHeight {
            result.height = min(m, max(result.height, proposed.height))
        }
        return result
    }
    // ...
}
```

10:16 This way, we always end up with a non-`nil` proposed size, but we'll need to verify that this results in the correct behavior for flexible frames.

10:55 Finally, in `GeometryReader_.render`, we again have to convert the `CGSize` into a `ProposedSize` before passing it to the content view. And to return the proposed size as the view's size, we use the `orDefault` helper to fill in the missing width or height values:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    let content: (CGSize) -> Content
    
    func render(context: RenderingContext, size: CGSize) {
        let child = content(size)
        let childSize = child._size(proposed: ProposedSize(size))
        context.saveGState()
        context.align(childSize, in: size, alignment: .center)
        child._render(context: context, size: childSize)
        context.restoreGState()
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        return proposed.orDefault
    }
    
    var swiftUI: some View {
        GeometryReader { proxy in
            content(proxy.size).swiftUI
        }
    }
}
```

11:45 We perform a quick visual test while tweaking the parameters with the sliders, and we see our layout still matches the SwiftUI version.

## Fixed Size

12:32 We're now ready to create a fixed size modifier so that we can let a sample text view be the size it wants, regardless of the size it gets proposed:

```swift
struct ContentView: View {
    // ...
    var sample: some View_ {
        Text_("Hello World")
            .fixedSize()
            .foregroundColor(.red)
            .border(NSColor.blue, width: 2)
            .frame(width: width.rounded(), height: 300)
            .border(NSColor.yellow, width: 2)
    }
    // ...
}
```

13:08 For this, we need a `FixedSize` wrapper view, which conforms to both `View_` and `BuiltinView`. We add two Boolean properties with which we can specify that the content's size should be fixed either in the horizontal or vertical dimension, or in both:

```swift
struct FixedSize<Content: View_>: View_, BuiltinView {
    var content: Content
    var horizontal: Bool
    var vertical: Bool
    
    // ...
}
```

14:01 The `swiftUI` property returns the content view, which is converted to a SwiftUI view, which is wrapped in the SwiftUI version of the fixed size modifier:

```swift
struct FixedSize<Content: View_>: View_, BuiltinView {
    // ...
    
    var swiftUI: some View {
        content.swiftUI.fixedSize(horizontal: horizontal, vertical: vertical)
    }
}
```

14:26 For `size`, we make a copy of the proposed size, and we modify it to erase the proposed width or height or both, which we determine based on the `horizontal` and `vertical` properties:

```swift
struct FixedSize<Content: View_>: View_, BuiltinView {
    // ...
    
    func size(proposed p: ProposedSize) -> CGSize {
        var proposed = p
        if horizontal { proposed.width = nil }
        if vertical { proposed.height = nil }
        return content._size(proposed: proposed)
    }
    
    // ...
}
```

15:27 And the `render` method simply calls `render` on the content view:

```swift
struct FixedSize<Content: View_>: View_, BuiltinView {
    // ...

    func render(context: RenderingContext, size: CGSize) {
        content._render(context: context, size: size)
    }
    
    // ...
}
```

15:41 The only thing left is a method on `View_` that wraps the receiver in a `FixedSize` view:

```swift
extension View_ {
    func fixedSize(horizontal: Bool  = true, vertical: Bool  = true) -> some View_ {
        FixedSize(content: self, horizontal: horizontal, vertical: vertical)
    }
}
```

## Results

16:09 "Fixed size" might be a bad name for this modifier. It's not to be confused with "fixed frame," which lets us choose a size for a view. Rather, the fixed size modifier allows a view to ignore the proposed size and always become the size it wants. Perhaps "intrinsic size" would be a more suitable name.

16:43 When we run the app and we make the containing view smaller than the text, we can see that the text doesn't wrap to multiple lines — it stays as large as it wants to be:

![](https://d2sazdeahkz1yk.cloudfront.net/images/230-1.png)

18:59 And that's basically all the fixed size modifier does: it discards the proposed size calculated by the layout system, and it lets the content decide how large it is. 

19:25 This is most commonly used for text views. But we can also let other views decide their own size by applying a flexible frame with values for the ideal width and height; these values are then used to replace `nil` values of the proposed size.

20:02 Next up is the implementation of stack views. We'll see that `HStack` and `VStack` use the same logic but with a different direction, while `ZStack` is another story entirely.
