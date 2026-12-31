00:06 Today we'll finish the implementation of alignment guides. More specifically, `HStack`'s support for custom alignment guides needs more work. But we'll start with something easier and replace our fatal error placeholders from the previous episode with implementations.

## Alignment of Geometry Readers

00:44 In `GeometryReader_`, we currently have a fatal error where we should be centering the content by using our new helpers for calculating the translation based on alignment parameters.

01:31 We can look at `FixedFrame` for inspiration on how to calculate the translation of child views and how to apply that translation to the context. We can actually copy most of the logic, with the exception of the alignment parameter — `GeometryReader_` implicitly centers its contents on macOS, and it uses a top-leading alignment on iOS:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    let content: (CGSize) -> Content

    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        return nil
    }

    func render(context: RenderingContext, size: CGSize) {
        let child = content(size)
        let childSize = child._size(proposed: ProposedSize(size))
        context.saveGState()
        let t = translation(for: child, in: size, childSize: childSize, alignment: .center)
        context.translateBy(x: t.x, y: t.y)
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

02:38 [In a previous](https://talk.objc.io/episodes/S01E232-hstack-with-flexible-views?t=268) episode, we wrote the `measured` method, which wraps a view in a geometry reader. So to try out if `GeometryReader_` properly aligns its content, we can just call that method:

```swift
struct ContentView: View {
    // ...

    var sample: some View_ {
        Rectangle_()
            .foregroundColor(.gray)
            .frame(width: 100, height: 100)
            .measured
            .border(.red, width: 2)
            .frame(width: width.rounded(), height: 300, alignment: .center)
    }

    // ...
}
```

03:14 The text label displaying the view's measurements is correctly centered inside the geometry reader. We can also try customizing the center alignment guide of the geometry reader's content view:

```swift
extension View_ {
    var measured: some View_ {
        overlay(GeometryReader_ { size in
            Text_("\(Int(size.width))")
                .alignmentGuide(for: HorizontalAlignment_.center) { size in
                    0
                }
        })
    }
}
```

04:16 Now the leading edge of the text is centered in our implementation. But SwiftUI doesn't respect the custom alignment and still centers the text within the geometry reader. It also doesn't propagate any custom alignments out of a geometry reader. We should modify our implementation to mimic this behavior.

05:21 We go back to `GeometryReader_`, and instead of calling the `translation` helper, we manually calculate the translation for a `center` alignment:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    // ...

    func render(context: RenderingContext, size: CGSize) {
        let child = content(size)
        let childSize = child._size(proposed: ProposedSize(size))
        context.saveGState()
        let alignment = Alignment_.center
        let parentPoint = alignment.point(for: size)
        let childPoint = alignment.point(for: childSize)
        context.translateBy(x: parentPoint.x-childPoint.x, y: parentPoint.y-childPoint.y)
        child._render(context: context, size: childSize)
        context.restoreGState()
    }
    
    // ...
}
```

06:31 That's the first fatal error fixed.

## Alignment of Flexible Frames

06:51 The next one is in `FlexibleFrame`. Here, we need to fill in the `customAlignment` and `render` methods with the same implementation `FixedFrame` has. These two views have so much logic in common that we could think about merging them, but for now, we'll take the easy route and copy the two methods:

```swift
struct FlexibleFrame<Content: View_>: View_, BuiltinView {
    // ...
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

    func size(proposed p: ProposedSize) -> CGSize {
        // ...
    }
    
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

08:12 We wrap the bordered gray rectangle in a flexible frame with a maximum width of 200. We also modify the `center` alignment guide to return the rectangle's width, which should result in the rectangle's trailing edge being centered in the frame:

```swift
struct ContentView: View {
    // ...

    var sample: some View_ {
        Rectangle_()
            .foregroundColor(.gray)
            .frame(width: 100, height: 100)
            .frame(maxWidth: 200)
            .measured
            .border(.red, width: 2)
            .frame(width: width.rounded(), height: 300, alignment: .center)
    }

    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/234-1.png)

09:16 This seems to work. At some later point, we'll do more rigorous testing to make sure our implementation is correct. But let's first look at how alignment works in an `HStack`. 

## Custom Alignment Guides and HStack

09:26 We create a normal SwiftUI `HStack` in a separate project, and we insert a red and a green rectangle, both with a fixed width:

![](https://d2sazdeahkz1yk.cloudfront.net/images/234-2.png)

11:20 Just like we've seen before, we can modify the `center` alignment guide of one of the rectangles to change how it's aligned by the `HStack`:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            Rectangle()
                .fill(Color.red)
                .frame(width: 100, height: 50)
                .alignmentGuide(VerticalAlignment.center, computeValue: { dimension in
                    dimension.height
                })
            Rectangle()
                .fill(Color.green)
                .frame(width: 200)
        }
        .frame(height: 200)
    }
}
```

11:18 But instead of modifying an existing alignment guide, we can also create our own alignment guide. If we specify a custom alignment using our own alignment guide, then this alignment is propagated up the view tree. And we can use these custom alignment guides to build complicated and interesting layouts.

11:51 We create our own alignment guide by first conforming to `AlignmentID`:

```swift
enum MyLeading: AlignmentID {
    static func defaultValue(in context: ViewDimensions) -> CGFloat {
        0
    }
}
```

12:25 Then we add a static property on `HorizontalAlignment` that returns the custom alignment guide:

```swift
extension HorizontalAlignment {
    static let myLeading = HorizontalAlignment(MyLeading.self)
}
```

12:56 The following places the `myLeading` alignment guide at the trailing edge of the red rectangle, and this guide propagates up, so we can use it to align the `HStack` within another frame:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            Rectangle()
                .fill(Color.red)
                .frame(width: 100, height: 50)
                .alignmentGuide(.myLeading, computeValue: { dimension in
                    dimension.width
                })
            Rectangle()
                .fill(Color.green)
                .frame(width: 200)
        }
        .frame(width: 400, height: 200, alignment: Alignment(horizontal: .myLeading, vertical: .center))
    }
}
```

13:37 The red rectangle is drawn outside the outer frame because the stack view is positioned so that the rectangle's trailing edge is aligned with the outer frame's leading edge:

![](https://d2sazdeahkz1yk.cloudfront.net/images/234-3.png)

14:35 This behavior makes sense intuitively, but let's think about how we can implement it ourselves. First, we have to be able to distinguish between built-in and custom alignment guides, since only custom alignment guides propagate up the view tree. And then we need to figure out how to aggregate propagated values from multiple child views.

15:23 To see how multiple values of the same alignment guide are handled, we make both rectangles return their respective centers for the `myLeading` alignment:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            Rectangle()
                .fill(Color.red)
                .frame(width: 100, height: 50)
                .alignmentGuide(.myLeading, computeValue: { dimension in
                    dimension.width/2
                })
            Rectangle()
                .fill(Color.green)
                .frame(width: 100)
                .alignmentGuide(.myLeading, computeValue: { dimension in
                    dimension.width/2
                })
        }
        .frame(width: 400, height: 200, alignment: Alignment(horizontal: .myLeading, vertical: .center))
    }
}
```

16:26 The `HStack`'s center is aligned with the leading edge of the frame. So SwiftUI seems to take the average value from the children. To better see what's going on, we add a white border around the outer frame, and we add some padding around the white border. Then we add a third rectangle with the same alignment:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            Rectangle()
                .fill(Color.red)
                .frame(width: 100, height: 50)
                .alignmentGuide(.myLeading, computeValue: { dimension in
                    dimension.width/2
                })
            Rectangle()
                .fill(Color.green)
                .frame(width: 100)
                .alignmentGuide(.myLeading, computeValue: { dimension in
                    dimension.width/2
                })
            Rectangle()
                .fill(Color.blue)
                .frame(width: 100)
                .alignmentGuide(.myLeading, computeValue: { dimension in
                    dimension.width/2
                })
        }
        .frame(width: 400, height: 200, alignment: Alignment(horizontal: .myLeading, vertical: .center))
        .border(Color.white)
        .padding(100)
    }
}
```

18:18 The center of the stack is aligned with the leading edge of the frame, which could be the result of adding up the alignment values of all three rectangles and dividing the sum by three:

![](https://d2sazdeahkz1yk.cloudfront.net/images/234-4.png)

18:54 In practice, it might not make much sense for the stack to contain multiple instances of the same alignment guide, but `HStack` still needs to handle this situation, and it seems to do so by taking the average of the alignment values.

19:11 So to recap: in our implementation of `HStack_`, we have to distinguish between built-in and custom alignments. And for custom alignments, we have to propagate them up the view tree and average their values.

## Built-in Versus Custom Alignment Guides

19:48 In the `customAlignment` method of `HStack_`, we loop over the children and store their custom alignment values. If we don't find any values for the given custom alignment guide, we return `nil` as the stack's custom alignment value. But if we find one or more values, we return the average of these values:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    @LayoutState var sizes: [CGSize] = []
    
    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        var currentX: CGFloat = 0
        var values: [CGFloat] = []
        for idx in children.indices {
            let child = children[idx]
            let childSize = sizes[idx]
            if let value = child.customAlignment(for: alignment, in: childSize) {
                values.append(value + currentX)
            }
        }
        return values.average() ?? nil
    }

    // ...
}
```

22:30 We write a method, `average`, to calculate the average value from an array of `CGFloat`s. We let the method return `nil` if the array is empty:

```swift
extension Array where Element == CGFloat {
    func average() -> CGFloat? { 
        guard !isEmpty else { return nil }
        let factor = 1/CGFloat(count)
        return map { $0 * factor }.reduce(0,+)
    }
}
```

23:59 We recreate the sample view from before, and we update it to use our own types:

```swift
struct ContentView: View {
    // ...

    var sample: some View_ {
        HStack_(children: [
            AnyView_(Rectangle_().foregroundColor(NSColor.red).frame(width: 100, height: 50)
                        .alignmentGuide(for: .myLeading, computeValue: { dimension in
                            dimension.width/2
                        })),
            AnyView_(Rectangle_().foregroundColor(NSColor.green).frame(width: 100, height: 50)
                        .alignmentGuide(for: .myLeading, computeValue: { dimension in
                            dimension.width/2
                        })),
        ])
        .frame(width: 400, height: 200, alignment: Alignment_(horizontal: .leading, vertical: .center))
        .border(NSColor.white)
    }

    // ...
}
```

26:46 We also need the custom alignment guide to work with our SwiftUI implementation. So we conform the alignment identifier to both our version of `AlignmentID` and SwiftUI's version, and we add the static alignment property to `HorizontalAlignment_`:

```swift
enum MyLeading: AlignmentID, SwiftUI.AlignmentID {
    static func defaultValue(in context: ViewDimensions) -> CGFloat {
        0
    }
    
    static func defaultValue(in context: CGSize) -> CGFloat {
        0
    }
}

extension HorizontalAlignment_ {
    static let myLeading = HorizontalAlignment_(alignmentID: MyLeading.self, swiftUI: HorizontalAlignment(MyLeading.self))
}
```

29:20 SwiftUI does what we expect. Since each rectangle returns its center as its custom alignment value, the average alignment value lies in the center of the stack view, and so the stack view's center is aligned to the frame's leading edge: 

![](https://d2sazdeahkz1yk.cloudfront.net/images/234-5.png)

29:38 In our implementation, it looks like only the first rectangle's alignment value is used:

![](https://d2sazdeahkz1yk.cloudfront.net/images/234-6.png)

29:46 However, the issue is that the alignment values aren't yet translated to each child's position within the stack view. We fix this by adding up each child's `x` position and its alignment translation:

```swift
struct HStack_: View_, BuiltinView {
    // ...
    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        var currentX: CGFloat = 0
        var values: [CGFloat] = []
        for idx in children.indices {
            let child = children[idx]
            let childSize = sizes[idx]
            if let value = child.customAlignment(for: alignment, in: childSize) {
                values.append(value + currentX)
            }
            currentX += childSize.width
        }
        return values.average() ?? nil
    }
    // ...
}
```

## Built-in Alignment Guides

30:54 To finish the alignment behavior of `HStack_`, we have to return `nil` if the requested alignment guide is a built-in one, because stack views never propagate customized alignment values for built-in alignment guides.

31:41 So we either need a list of built-in alignment guides, or we need to add a property on each alignment guide indicating whether or not it's built in. We do the latter, and we set the property to `true` for each of the built-in alignments:

```swift
struct HorizontalAlignment_ {
    var alignmentID:  AlignmentID.Type
    var swiftUI: HorizontalAlignment
    var builtin: Bool
    static let leading = Self(alignmentID: HLeading.self, swiftUI: .leading, builtin: true)
    static let center = Self(alignmentID: HCenter.self, swiftUI: .center, builtin: true)
    static let trailing = Self(alignmentID: HTrailing.self, swiftUI: .trailing, builtin: true)
}

struct VerticalAlignment_ {
    var alignmentID:  AlignmentID.Type
    var swiftUI: VerticalAlignment
    var builtin: Bool
    static let top = Self(alignmentID: VTop.self, swiftUI: .top, builtin: true)
    static let center = Self(alignmentID: VCenter.self, swiftUI: .center, builtin: true)
    static let bottom = Self(alignmentID: VBottom.self, swiftUI: .bottom, builtin: true)
}
```

32:30 And we want to prevent custom alignment guides from being marked as built in, so we create public initializers that set the `builtin` property to `false`:

```swift
extension HorizontalAlignment_ {
    init(alignmentID: AlignmentID.Type, swiftUI: HorizontalAlignment) {
        self.init(alignmentID: alignmentID, swiftUI: swiftUI, builtin: false)
    }
}

extension VerticalAlignment_ {
    init(alignmentID: AlignmentID.Type, swiftUI: VerticalAlignment) {
        self.init(alignmentID: alignmentID, swiftUI: swiftUI, builtin: false)
    }
}
```

33:44 In `HStack_`, we check if the requested alignment is built in, and we return `nil` if it is:

```swift
struct HStack_: View_, BuiltinView {
    // ...
    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        if alignment.builtin { return nil }
        
        var currentX: CGFloat = 0
        var values: [CGFloat] = []
        for idx in children.indices {
            let child = children[idx]
            let childSize = sizes[idx]
            if let value = child.customAlignment(for: alignment, in: childSize) {
                values.append(value + currentX)
            }
            currentX += childSize.width
        }
        return values.average() ?? nil
    }
    // ...
}
```

34:08 Later on, we can add proper testing to verify that our implementation is correct, but based on trial and error — and on what Apple presented during the WWDC session about this topic — this is how alignment guides work in SwiftUI.

34:54 We're almost done reimplementing `HStack`, but one essential feature is missing, and that's layout priority. We'll look at this next time.
