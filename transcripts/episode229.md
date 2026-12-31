00:06 Today we'll continue our reimplementation of SwiftUI's layout system with a component that's more complicated than the ones we discussed before: flexible frames. 

00:24 Where the fixed frame modifier gives a view a specific size, a flexible frame needs to consider a multitude of optional parameters. In addition to an alignment, it lets us specify a minimum, maximum, and/or ideal value for both the width and height of the frame. To figure out how to implement this, we'll have to closely examine how SwiftUI deals with each parameter.

## Setting Up FlexibleFrame

01:00 Let's get started by wrapping the ellipse with a flexible frame. We keep the geometry reader overlay so that we can read the size the flexible frame adopts. We also add a slider to play with the minimum width passed to the flexible frame:

```swift
struct ContentView: View {
    let size = CGSize(width: 600, height: 400)

    var sample: some View_ {
        Ellipse_()
            .foregroundColor(.red)
            .frame(minWidth: minWidth.rounded())
            .overlay(GeometryReader_ { size in
                Text_("\(Int(size.width))x\(Int(size.height))")
            })
            .border(NSColor.blue, width: 2)
            .frame(width: width.rounded(), height: 300)
            .border(NSColor.yellow, width: 2)
    }
    
    @State var opacity: Double = 0.5
    @State var width: CGFloat  = 300
    @State var minWidth: CGFloat = 100

    var body: some View {
        VStack {
            ZStack  {
                Image(nsImage: NSImage(data: render(view: sample, size: size))!)
                    .opacity(1-opacity)
                sample.swiftUI.frame(width: size.width, height: size.height)
                    .opacity(opacity)
            }
            Slider(value: $opacity, in: 0...1)
            HStack {
                Text("Width \(width.rounded())")
                Slider(value: $width, in: 0...600)
            }
            HStack {
                Text("Min Width \(minWidth.rounded())")
                Slider(value: $minWidth, in: 0...600)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

02:07 We need a method on `View_` to apply the flexible frame wrapper:

```swift
extension View_ {
    func frame(width: CGFloat? = nil, height: CGFloat? = nil, alignment: Alignment_ = .center) -> some View_ {
        FixedFrame(width: width, height: height, alignment: alignment, content: self)
    }
    
    func frame(minWidth: CGFloat? = nil, idealWidth: CGFloat? = nil, maxWidth: CGFloat? = nil, minHeight: CGFloat? = nil, idealHeight: CGFloat? = nil, maxHeight: CGFloat? = nil, alignment: Alignment_ = .center) -> some View_ {
        FlexibleFrame(minWidth: minWidth, idealWidth: idealWidth, maxWidth: maxWidth, minHeight: minHeight, idealHeight: idealHeight, maxHeight: maxHeight, alignment: alignment, content: self)
    }
}
```

02:56 The `FlexibleFrame` wrapper we need to write is similar to `FixedFrame`, so we can copy its code and modify it to include the extra parameters:

```swift
struct FlexibleFrame<Content: View_>: View_, BuiltinView {
    var minWidth: CGFloat?
    var idealWidth: CGFloat?
    var maxWidth: CGFloat?
    var minHeight: CGFloat?
    var idealHeight: CGFloat?
    var maxHeight: CGFloat?
    var alignment: Alignment_
    var content: Content
    
    // ...
}
```

03:36 To stub out the `size` method, we just return the content size for now:

```swift
struct FlexibleFrame<Content: View_>: View_, BuiltinView {
    // ...
    
    func size(proposed p: ProposedSize) -> CGSize {
        let childSize = content._size(proposed: proposed)
        return childSize
    }

    // ...
}
```

03:55 We don't have to change anything about the `render` method — it already correctly sizes the content and applies the alignment:

```swift
struct FlexibleFrame<Content: View_>: View_, BuiltinView {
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
}
```

04:05 In the `swiftUI` computed property, we convert the content view, and we call SwiftUI's `frame` method on it:

```swift
struct FlexibleFrame<Content: View_>: View_, BuiltinView {
    // ...
    
    var swiftUI: some View {
        content.swiftUI.frame(minWidth: minWidth, idealWidth: idealWidth, maxWidth: maxWidth, minHeight: minHeight, idealHeight: idealHeight, maxHeight: maxHeight, alignment: alignment.swiftUI)
    }
}
```

04:42 The code now compiles, but since we don't do anything with the parameters in the `size` method of `FlexibleFrame`, the content is always rendered at its intrinsic size. 

## Minimum and Maximum Width

If we play with the slider and increase the flexible frame's minimum width, we can see that SwiftUI renders the view at the minimum width if that value is larger than the content's width.

05:34 To copy this behavior, we unwrap the optional minimum and maximum widths and clamp the proposed size's width between those values:

```swift
struct FlexibleFrame<Content: View_>: View_, BuiltinView {
    // ...
    
    func size(proposed p: ProposedSize) -> CGSize {
        var proposed = p
        if let min = minWidth, min > proposed.width {
            proposed.width = min
        }
        if let max = maxWidth, max <  proposed.width {
            proposed.width = max
        }
        let childSize = content._size(proposed: proposed)
        return childSize
    }

    // ...
}
```

07:08 We add another slider to test the maximum width parameter. And to see what happens when we enable or disable each parameter, we also add a toggle next to each slider. By modeling the state variables for these controls as tuples instead of optional floats, the slider's value is preserved when the toggle is switched off:

```swift
struct ContentView: View {
    // ...

    var sample: some View_ {
        Ellipse_()
            .foregroundColor(.red)
            .frame(
                minWidth: minWidth.enabled ? minWidth.0.rounded() : nil,
                maxWidth: maxWidth.enabled ? maxWidth.0.rounded() : nil
            )
            .overlay(GeometryReader_ { size in
                Text_("\(Int(size.width))x\(Int(size.height))")
            })
            .border(NSColor.blue, width: 2)
            .frame(width: width.rounded(), height: 300)
            .border(NSColor.yellow, width: 2)
    }
    
    @State var opacity: Double = 0.5
    @State var width: CGFloat  = 300
    @State var minWidth: (CGFloat, enabled: Bool)  = (100, true)
    @State var maxWidth: (CGFloat, enabled: Bool)  = (400, true)

    var body: some View {
        VStack {
            // ...
            HStack {
                Text("Min Width \(minWidth.0.rounded())")
                Slider(value: $minWidth.0, in: 0...600)
                Toggle("", isOn: $minWidth.enabled)
            }
            HStack {
                Text("Max Width \(maxWidth.0.rounded())")
                Slider(value: $maxWidth.0, in: 0...600)
                Toggle("", isOn: $maxWidth.enabled)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

09:33 Now we can see how our flexible frame behaves if it has both a minimum and maximum width. If we increase the minimum width beyond the proposed width, the ellipse grows to the minimum width. And likewise for the opposite direction: if the flexible frame's maximum width is less than the proposed width, it takes on the maximum width.

## Content Size

10:00 So far so good, but what happens when we have to take the content size into account? By giving the ellipse a fixed width of 150 points, it no longer takes on the proposed size:

```swift
struct ContentView: View {
    // ...

    var sample: some View_ {
        Ellipse_()
            .foregroundColor(.red)
            .frame(width: 150)
            .frame(
                minWidth: minWidth.enabled ? minWidth.0.rounded() : nil,
                maxWidth: maxWidth.enabled ? maxWidth.0.rounded() : nil
            )
            .overlay(GeometryReader_ { size in
                Text_("\(Int(size.width))x\(Int(size.height))")
            })
            .border(NSColor.blue, width: 2)
            .frame(width: width.rounded(), height: 300)
            .border(NSColor.yellow, width: 2)
    }

    // ...

    @State var width: CGFloat  = 300
    @State var minWidth: (CGFloat, enabled: Bool)  = (100, true)
    @State var maxWidth: (CGFloat, enabled: Bool)  = (400, false)

    // ...
}
```

10:58 We now have an outer frame that's 300 points wide. It proposes this width to the flexible frame, whose minimum width is 100 points and whose content is an ellipse that's 150 points wide. In the SwiftUI view, the flexible frame becomes 150 points wide.

![](https://d2sazdeahkz1yk.cloudfront.net/images/229-1.png)

11:59 But when we propose a width of 60 by shrinking the outermost frame, the flexible frame shrinks down to its minimum width of 100, and it also reports this size, ignoring the content's fixed width of 150:

![](https://d2sazdeahkz1yk.cloudfront.net/images/229-2.png)

12:58 Just looking at the API, we might assume that if we only define a minimum width, the flexible frame would follow the content's width as long as the content is wider than the minimum value. But the opposite is true: the flexible frame gives a higher priority to its own parameters.

13:37 However, if we don't define a maximum width and the proposed width is larger than the content, the flexible frame takes on the content's size. In the absence of a maximum width value, the content's width becomes the maximum. 

14:00 To implement this, we need to first clamp the proposed size between the minimum width and the content size, if a minimum is defined. And then, if we have a maximum width value, we also need to clamp the proposed size between the content's size and that maximum:

```swift
struct FlexibleFrame<Content: View_>: View_, BuiltinView {
    // ...
    
    func size(proposed p: ProposedSize) -> CGSize {
        var proposed = p
        if let min = minWidth, min > proposed.width {
            proposed.width = min
        }
        if let max = maxWidth, max <  proposed.width {
            proposed.width = max
        }
        var result = content._size(proposed: proposed)
        if let m = minWidth {
            result.width = max(m, min(result.width, proposed.width))
        }
        if let m = maxWidth {
            result.width = min(m, max(result.width, proposed.width))
        }
        return result
    }
    
    // ...
}
```

## TL;DR

19:04 A flexible frame clamps the proposed size between two values. If both a minimum and maximum width are set and the proposed width is between those values, the flexible frame becomes as wide as proposed, ignoring its content view's size. And if we define only a minimum or only a maximum width, the content's width is used as the missing constraint.

20:20 It takes time to fully understand this logic because there's more to it than simply defining a minimum or maximum value. We've implemented our version of the flexible frame three times, and we've spent hours trying to find out exactly how SwiftUI behaves. We've also tested our implementation by generating random values for all parameters and checking that SwiftUI's results matched with our own (within rounding margins).

21:46 But we're not done yet: we've only implemented the minimum and maximum width parameters. We'll add the corresponding parameters for the frame's height off-camera, and next time, we'll take a look at the ideal width parameter.
