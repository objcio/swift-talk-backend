00:06 Today we'll continue with our `HStack_` implementation. The first thing we have to do is fix the alignment of the stack view's subviews. After that, we'll add support for subviews with flexible frames.

## Aligning Subviews

00:19 Since we're running on macOS and we aren't translating the rendering context, we're aligning all child views to the bottom by default — ignoring the stack view's alignment parameter. To fix this, we need to calculate the alignment points of the stack view and each subview and subtract these points to find the translation of the rendering context.

01:05 We begin by calculating a `y` value for the `HStack_` itself:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    
    func render(context: RenderingContext, size: CGSize) {
        let stackY = alignment.alignmentID.defaultValue(in: size)
        // ...
    }

    // ...
}
```

01:34 And we have to do the same thing for each child view and translate the context to align the child's `y` with the stack's `y`:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    
    func render(context: RenderingContext, size: CGSize) {
        let stackY = alignment.alignmentID.defaultValue(in: size)
        let sizes = layout(proposed: ProposedSize(size))
        var currentX: CGFloat = 0
        for idx in children.indices {
            let child = children[idx]
            let childSize = sizes[idx]
            let childY = alignment.alignmentID.defaultValue(in: childSize)
            context.saveGState()
            context.translateBy(x: currentX, y: stackY-childY)
            child.render(context: context, size: childSize)
            context.restoreGState()
            currentX += childSize.width
        }
    }

    // ...
}
```

02:46 This way, the two rectangles are rendered with the correct alignment. But that was the easy part. Now on to flexible frames.

## Flexible Frames

03:14 Let's see what happens when the red rectangle has a flexible frame with a maximum width of 100, and the blue one has a fixed width of 50:

```swift
struct ContentView: View {
    // ...
    var sample: some View_ {
        HStack_(children: [
            AnyView_(
                Rectangle_()
                    .frame(maxWidth: 100)
                    .foregroundColor(.red)
            ),
            AnyView_(
                Rectangle_()
                    .frame(maxWidth: 50)
                    .foregroundColor(.blue)
            ),
        ], alignment: .center)
        .frame(width: width.rounded(), height: 100)
        
    }
    // ...
}
``` 

04:08 In SwiftUI, the red rectangle becomes 100 points wide and the blue one 50:

![](https://d2sazdeahkz1yk.cloudfront.net/images/232-1.png)

04:28 But it's hard to see what's going on in our implementation, so before we continue, we add an extension that lets us easily display the measurements of a view:

```swift
extension View_ {
    var measured: some View_ {
        overlay(GeometryReader_ { size in
            Text_("\(Int(size.width))")
        })
    }
}
```

05:27 We call `measured` on both rectangles:

```swift
struct ContentView: View {
    // ...
    var sample: some View_ {
        HStack_(children: [
            AnyView_(
                Rectangle_()
                    .frame(maxWidth: 100)
                    .foregroundColor(.red)
                    .measured
            ),
            AnyView_(
                Rectangle_()
                    .frame(maxWidth: 50)
                    .foregroundColor(.blue)
                    .measured
            ),
        ], alignment: .center)
        .frame(width: width.rounded(), height: 100)
        
    }
    // ...
}
```

05:50 Now we can see that our red rectangle is 75 points wide and the blue one is 50 points wide:

![](https://d2sazdeahkz1yk.cloudfront.net/images/232-2.png)

06:09 How did this happen? The proposed width of the entire stack view is 300. In its `size` method, the stack first proposes half this width (150) to the red rectangle. The red rectangle has a maximum width of 100 and it reports this back to the stack view. The stack view then proposes the remaining width of 200 to the blue rectangle, which reports back its fixed width of 50. The stack view now reports a total width of 150 points.

06:51 And then we call `layout` again in the `render` method, this time with the calculated width of 150. Half this width is proposed to the red rectangle, which then takes on a width of 75, and the blue rectangle keeps its fixed width of 50.

07:34 In SwiftUI's real implementation, the calculated sizes of the stack's children are probably stored between the calls to `size` and `render`, and we should store them there as well.

08:11 We create a property wrapper to store the calculated sizes without mutating the view itself:

```swift
@propertyWrapper
final class LayoutState<A> {
    var wrappedValue: A
    init(wrappedValue: A) {
        self.wrappedValue = wrappedValue
    }
}
```

09:12 In `render`, instead of calling `layout`, we use the stored `sizes` array:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    @LayoutState var sizes: [CGSize] = []
    
    func render(context: RenderingContext, size: CGSize) {
        let stackY = alignment.alignmentID.defaultValue(in: size)
        var currentX: CGFloat = 0
        for idx in children.indices {
            let child = children[idx]
            let childSize = sizes[idx]
            let childY = alignment.alignmentID.defaultValue(in: childSize)
            context.saveGState()
            context.translateBy(x: currentX, y: stackY-childY)
            child.render(context: context, size: childSize)
            context.restoreGState()
            currentX += childSize.width
        }
    }
    // ...
}
```

09:23 And we make the `layout` function store the computed sizes in the `sizes` property:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    @LayoutState var sizes: [CGSize] = []
    
    // ...
    
    func size(proposed: ProposedSize) -> CGSize {
        layout(proposed: proposed)
        let width: CGFloat = sizes.reduce(0) { $0 + $1.width }
        let height: CGFloat = sizes.reduce(0) { max($0, $1.height) }
        return CGSize(width: width, height: height)
    }
    
    func layout(proposed: ProposedSize) {
        // ...
        self.sizes = sizes
    }
    
    // ...
}
```

09:44 The property wrapper lets us avoid having a `mutating` property for the array of computed sizes, since we're storing the array inside an instance of the `LayoutState` class.

## Sorting by Flexibility

09:57 We eliminated the previous discrepancy between our layout system and SwiftUI's, but now we stumble upon another one. Our layout differs from SwiftUI again if the stack view's proposed width is somewhere in the range of 50–100. When we set the proposed width to 120, our red rectangle becomes 60 points wide, while the one in SwiftUI is 50 points wide.

10:50 We now have to think about the order in which we propose sizes to the child views. Because we first propose half the width (60) to the first rectangle, it becomes 60 points wide, since its only constraint is a maximum width of 100. But SwiftUI seems to first propose a size to the second rectangle, which has a fixed width of 50 points, resulting in a remainder of 70 points for the first rectangle.

11:40 There isn't much documentation of this behavior, but the above seems to be in line with a [WWDC session about SwiftUI](https://developer.apple.com/videos/play/wwdc2019/237/?time=876), which covers proposing sizes for the least flexible children first.

12:22 The red rectangle's frame with the maximum width is more flexible than the fixed frame of the blue rectangle. But how can we determine this flexibility when we're computing a layout?

13:25 By first proposing a width of `0` to a view, we can see how small it can get, and by proposing `.greatestFiniteMagnitude`, we can see how large it can get. Then we can use this range of sizes to determine in which order to propose the actual width to the subviews. If the lower bound of a view's size range is equal to the upper bound, then we know the view has a fixed frame and it should be laid out first.

14:26 We add a struct to store the lower and upper bounds of a view's size range:

```swift
struct LayoutInfo {
    var lower: CGFloat
    var upper: CGFloat
}
```

15:09 Then we map over the stack view's children, and we compute each child's size range by first proposing a width of `0` and then a width of `.greatestFiniteMagnitude`:

```swift
struct HStack_: View_, BuiltinView {
    // ...
    
    func layout(proposed: ProposedSize) {
        let info: [LayoutInfo] = children.map { child in
            let lSize = child.size(proposed: ProposedSize(width: 0, height: proposed.height))
            let uSize = child.size(proposed: ProposedSize(width: .greatestFiniteMagnitude, height: proposed.height))
            return LayoutInfo(lower: lSize.width, upper: uSize.width)
        }
        print(info)
        // ...
    }
    
    // ...
}
```

16:20 When we print out the layout info, we see we've correctly computed a range between 0 and 100 for the first rectangle, and that the second rectangle's minimum and maximum width are both 50 points.

17:07 Now we want to sort the children to give fixed size children priority over children with a maximum width:

```swift
let remainingIndices = children.indices.sorted { l, r in
    info[l] < info[r]
}
```

18:26 By conforming `LayoutInfo` to the `Comparable` protocol, we can add the sorting logic to the type itself. As a first step, we check if the left-hand side value describes a fixed frame — i.e. if its lower bound is equal to its upper bound — and if so, we return `true` to sort it before we sort non-fixed frames:

```swift
struct LayoutInfo: Comparable {
    static func < (lhs: LayoutInfo, rhs: LayoutInfo) -> Bool {
        if lhs.isFixed { return true }
        return false
    }
    
    var lower: CGFloat
    var upper: CGFloat
    
    var isFixed: Bool {
        lower == upper
    }
}
```

19:31 In the `layout` method, we sort the subviews by their `LayoutInfo` values so that we propose a size to the child views with a fixed frame first:

```swift
struct HStack_: View_, BuiltinView {
    // ...
    
    func layout(proposed: ProposedSize) {
        let info: [LayoutInfo] = children.map { child in
            let lSize = child.size(proposed: ProposedSize(width: 0, height: proposed.height))
            let uSize = child.size(proposed: ProposedSize(width: .greatestFiniteMagnitude, height: proposed.height))
            return LayoutInfo(lower: lSize.width, upper: uSize.width)
        }
        var remainingIndices = children.indices.sorted { l, r in
            info[l] < info[r]
        }
        var remainingWidth = proposed.width! // TODO
        var sizes: [CGSize] = Array(repeating: .zero, count: children.count)
        while !remainingIndices.isEmpty {
            let width = remainingWidth / CGFloat(remainingIndices.count)
            let idx = remainingIndices.removeFirst()
            let child = children[idx]
            let size = child.size(proposed: ProposedSize(width: width, height: proposed.height))
            sizes[idx] = size
            remainingWidth -= size.width
            // todo check what happens when remaining width < 0
        }
        self.sizes = sizes
    }
    
    // ...
}
```

21:14 Now our implementation does the same thing as SwiftUI, but only as long as the proposed width is large enough to fit all subviews, which brings us back to an earlier to-do. If the total width of the subviews is larger than the proposed width of the stack view, we have to make sure we don't end up with a negative width:

```swift
struct HStack_: View_, BuiltinView {
    // ...
    
    func layout(proposed: ProposedSize) {
        // ...
        while !remainingIndices.isEmpty {
            let width = remainingWidth / CGFloat(remainingIndices.count)
            let idx = remainingIndices.removeFirst()
            let child = children[idx]
            let size = child.size(proposed: ProposedSize(width: width, height: proposed.height))
            sizes[idx] = size
            remainingWidth -= size.width
            if remainingWidth < 0 { remainingWidth = 0 }
        }
        self.sizes = sizes
    }
    
    // ...
}
```

## Minimum and Maximum

22:52 In another configuration where we give the first rectangle a maximum width and the second one a minimum width, our layout stays the same as the SwiftUI version. However, if we swap the two subviews and make the rectangle with a minimum width the first child, we get a different layout from SwiftUI:

```swift
struct ContentView: View {
    // ...
    var sample: some View_ {
        HStack_(children: [
            AnyView_(
                Rectangle_()
                    .frame(minWidth: 150)
                    .foregroundColor(.blue)
                    .measured
            ),
            AnyView_(
                Rectangle_()
                    .frame(maxWidth: 100)
                    .foregroundColor(.red)
                    .measured
            ),
        ], alignment: .center)
        .frame(width: width.rounded(), height: 100)
        
    }
    // ...
}
```

24:13 In our version, the blue rectangle receives a proposed width of 150, which is half of the 300 points proposed to the stack view. The blue rectangle's only constraint is a maximum width of 100, so it becomes 150 wide. The red rectangle's maximum width is 100, so 50 points are left unused.

24:57 In SwiftUI, the red rectangle is proposed a width of 150 first, and it only takes on a width of 100, so the remaining 200 points can be used by the blue rectangle.

25:13 From this, we can deduct that views with a maximum width take priority over views with a minimum width. And it makes sense, because the size of a view with a minimum width can vary between that minimum and infinity, while a view with a maximum width is only flexible between zero and its maximum.

26:08 With this conclusion in mind, we can improve our comparison of `LayoutInfo` values. If one of these values has a maximum — i.e. if the upper bound is less than the greatest finite magnitude — it should come first:

```swift
struct LayoutInfo: Comparable {
    static func < (lhs: LayoutInfo, rhs: LayoutInfo) -> Bool {
        if lhs.isFixed { return true }
        if rhs.isFixed { return false }
        
        if lhs.hasMax { return true }
        if rhs.hasMax { return false }
        
        return false
    }
    
    var lower: CGFloat
    var upper: CGFloat
    
    var hasMax: Bool {
        upper != .greatestFiniteMagnitude
    }
    
    var isFixed: Bool {
        lower == upper
    }
}
```

27:16 This results in proposing a size to fixed frame views first, then to views with a maximum size, and finally to all other views.

## A Simpler Sorting

28:37 We could keep going with trying to find new edge cases and adjusting our sorting logic, but it turns out we can write a much simpler algorithm. After lots of testing, we think SwiftUI literally measures a view's flexibility as the difference between the lower and upper bounds of its range of sizes. If we sort views this way, our layouts are most consistent with SwiftUI:

```swift
struct LayoutInfo: Comparable {
    static func < (lhs: LayoutInfo, rhs: LayoutInfo) -> Bool {
        lhs.upper-lhs.lower < rhs.upper-rhs.lower
    }
    
    var lower: CGFloat
    var upper: CGFloat
}
```

30:45 The sorting of subviews is now simple enough to not need the `LayoutInfo` struct:

```swift
struct HStack_: View_, BuiltinView {
    // ...
    
    func layout(proposed: ProposedSize) {
        let flexibility: [CGFloat] = children.map { child in
            let lower = child.size(proposed: ProposedSize(width: 0, height: proposed.height)).width
            let upper = child.size(proposed: ProposedSize(width: .greatestFiniteMagnitude, height: proposed.height)).width
            return upper-lower
        }
        var remainingIndices = children.indices.sorted { l, r in
            flexibility[l] < flexibility[r]
        }
        // ...
    }
    
    // ...
}
```

32:24 We can illustrate that this is how SwiftUI prioritizes the layout of views by having two views with the same size range, even though one only has a maximum width and the other has a minimum and a maximum. In this case, the order of the subviews matters because their flexibility is calculated to be equal:

```swift
struct ContentView: View {
    // ...
    var sample: some View_ {
        HStack_(children: [
            AnyView_(
                Rectangle_()
                    .frame(minWidth: 150, maxWidth: 250)
                    .foregroundColor(.blue)
                    .measured
            ),
            AnyView_(
                Rectangle_()
                    .frame(maxWidth: 100)
                    .foregroundColor(.red)
                    .measured
            ),
        ], alignment: .center)
        .frame(width: width.rounded(), height: 100)
        
    }
    // ...
}
```

34:17 We obviously can't guarantee that this is how SwiftUI's `HStack` actually works, but in our testing, this implementation produces the most consistent results in comparing layouts. And it matches with (our interpretation of) what's said in the WWDC session about this topic.

34:48 We won't build `VStack_` on-camera, because it's only a matter of translating the logic of `HStack_` to work on the vertical axis instead of the horizontal one. But we'll probably look into implementing `ZStack_`, because that works a little bit differently.
