00:06 Today we'll add support for layout priorities to our `HStack` implementation.

00:48 In SwiftUI, we can define any view's layout priority. When stack views like `HStack` are calculating their layout, they group their children by priority, order the groups from highest to lowest priority, and offer the available space to the children of the group with the highest priority first. After laying out one group, the remaining space is offered to the next group.

01:29 To calculate the available space in an `HStack`, the stack view first subtracts the sum of minimum widths of lower-priority views from the proposed width. By reserving the minimum width needed for lower-priority views, the stack view tries to not grow out of bounds, while allowing any extra space to be used up by views with the highest priority.

## Setting a Layout Priority

02:21 Let's first make it possible to specify a view's layout priority. If we had a preference system like SwiftUI has, we could use it to propagate layout priorities from child views to the stack view. Instead, we add a new property to the `BuiltinView` protocol:

```swift
protocol BuiltinView {
    func render(context: RenderingContext, size: CGSize)
    func size(proposed: ProposedSize) -> CGSize
    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat?
    var layoutPriority: Double { get }
    typealias Body = Never
}
```

02:44 Like we did with other built-in requirements, we add a property on `View_` that mirrors the built-in property:

```swift
extension View_ {
    var _layoutPriority: Double {
        if let builtin = self as? BuiltinView {
            return builtin.layoutPriority
        } else {
            return body._layoutPriority
        }
    }
}
```

03:49 Now we have to implement the `layoutPriority` property on the built-in views. Leaf views, like `ShapeView` and `Text`, don't have any children, so they can return the default value, `0`:

```swift
struct ShapeView<S: Shape_>: BuiltinView, View_ {
    var shape: S

    var layoutPriority: Double { 0 }

    // ...
}
```

05:41 Views that have a single child view, such as `Overlay`, `FixedFrame`, and `FlexibleFrame`, each forward the layout priority value of their child:

```swift
struct Overlay<Content: View_, O: View_>: View_, BuiltinView {
    let content: Content
    let overlay: O
    let alignment: Alignment_
    
    var layoutPriority: Double {
        content._layoutPriority
    }

    // ...
}
```

06:00 The geometry reader probably needs to return `0`. For any other value, it would have to look into its content by executing the `content` closure. We'll test to verify that this is the correct behavior later on:

```swift
struct GeometryReader_<Content: View_>: View_, BuiltinView {
    let content: (CGSize) -> Content

    var layoutPriority: Double { 0 }
    
    // ...
}
```

06:50 `HStack_` uses the layout priorities of its children to lay them out, but the stack's own layout priority is the default, `0`:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    @LayoutState var sizes: [CGSize] = []
    
    var layoutPriority: Double { 0 }

    // ...
}
```

07:34 After updating all existing views, we write one special view that stores a custom layout priority value:

```swift
struct LayoutPriority<Content: View_>: View_, BuiltinView {
    var content: Content
    var layoutPriority: Double
    
    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        content._customAlignment(for: alignment, in: size)
    }
    
    func render(context: RenderingContext, size: CGSize) {
        content._render(context: context, size: size)
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        content._size(proposed: proposed)
    }
    
    var swiftUI: some View {
        content.swiftUI.layoutPriority(layoutPriority)
    }
}
```

08:53 And we add a method on `View_` that lets us define the layout priority of a view by wrapping the view in a `LayoutPriority` view:

```swift
extension View_ {
    func layoutPriority(_ value: Double) -> some View_ {
        LayoutPriority(content: self, layoutPriority: value)
    }
}
```

## Effects of Layout Priorities

09:23 Let's see what happens if a stack view contains two views with different layout priorities:

```swift
struct ContentView: View {
    // ...
    
    var sample: some View_ {
        HStack_(children: [
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.red)
            ),
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.green)
                        .layoutPriority(2)
            )
        ])
        .frame(width: 400, height: 200, alignment: .leading)
        .border(NSColor.white)
    }

    // ...
}
```

10:06 SwiftUI allows the green rectangle with the higher priority to take up the entire width because there are no views with a minimum width in the lower-priority group.

10:44 When we display the view's sizes by calling our `measured` helper and we add a blue rectangle with the same high priority, we can see that the full width of the stack view is evenly distributed over the two high-priority views.

11:12 And when we give the lower-priority view a minimum width, the other two rectangles divide the remaining width:

```swift
struct ContentView: View {
    // ...
    
    var sample: some View_ {
        HStack_(children: [
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.red)
                        .frame(minWidth: 50)
                        .measured
            ),
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.green)
                        .layoutPriority(2)
                        .measured
            ),
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.blue)
                        .layoutPriority(2)
                        .measured
            )
        ])
        .frame(width: 400, height: 200, alignment: .leading)
        .border(NSColor.white)
    }
    
    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/235-1.png)

11:59 To implement this, we need to group the stack's children by their layout priority and go through these groups one by one, highest to lowest priority. Within one group of views with equal priority, we should lay the views out from least flexible to most flexible.

## Handling Priorities

12:28 In the `layout` method of `HStack_`, we already compute the flexibility of the stack's children for sorting. We now need to calculate a few other things as well, so we define a new `LayoutInfo` struct that can hold these values, i.e. a view's minimum and maximum width, its index in the stack's array of children, and its layout priority:

```swift
struct LayoutInfo {
    var minWidth: CGFloat
    var maxWidth: CGFloat
    var idx: Int
    var priority: Double
}
```

14:19 We make the struct conform to `Comparable` so that we can sort values first in order of descending priority, and then from least to most flexible:

```swift
extension LayoutInfo: Comparable {
    static func <(_ l: LayoutInfo, _ r: LayoutInfo) -> Bool {
        if l.priority > r.priority { return true }
        if r.priority > l.priority { return false }
        return l.flexibility < r.flexibility
    }
    
    var flexibility: CGFloat {
        maxWidth - minWidth
    }
}
```

16:57 In `HStack_.layout`, we construct `LayoutInfo` values for the stack's children, and we sort the values:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    // ...
    
    func layout(proposed: ProposedSize) {
        let flexibility: [LayoutInfo] = children.indices.map { idx in
            let child = children[idx]
            let lower = child.size(proposed: ProposedSize(width: 0, height: proposed.height)).width
            let upper = child.size(proposed: ProposedSize(width: .greatestFiniteMagnitude, height: proposed.height)).width
            return LayoutInfo(minWidth: lower, maxWidth: upper, idx: idx, priority: child.layoutPriority)
        }.sorted()

        // ...
    }
    
    // ...
}
```

17:46 We group the `LayoutInfo` values by their priority using a helper we wrote. This helper loops over the array and checks if consecutive elements have different values for a given key path to determine where one group ends and the next one starts, and it returns an array of arrays, with each nested array being a group of `LayoutInfo`s that have the same priority:

```swift
var groups = flexibility.group(by: \.priority)
```

19:08 Then we loop over these groups to propose sizes to views in order of their priority. To lay out each priority group, we have to subtract the minimum widths of groups with lower priorities from the remaining space. We achieve this by first subtracting the minimum widths of all views from the proposed width to find the total remaining space, and before laying out each group, we add back the minimum widths of the views in that group:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    @LayoutState var sizes: [CGSize] = []
    
    // ...
    
    func layout(proposed: ProposedSize) {
        let flexibility: [LayoutInfo] = children.indices.map { idx in
            let child = children[idx]
            let lower = child.size(proposed: ProposedSize(width: 0, height: proposed.height)).width
            let upper = child.size(proposed: ProposedSize(width: .greatestFiniteMagnitude, height: proposed.height)).width
            return LayoutInfo(minWidth: lower, maxWidth: upper, idx: idx, priority: child.layoutPriority)
        }.sorted()
        var groups = flexibility.group(by: \.priority)
        var sizes: [CGSize] = Array(repeating: .zero, count: children.count)
        let allMinWidths = flexibility.map(\.minWidth).reduce(0,+)
        var remainingWidth = proposed.width! - allMinWidths // TODO force unwrap
        
        while !groups.isEmpty {
            let group = groups.removeFirst()
            remainingWidth += group.map(\.minWidth).reduce(0,+)
            
            var remainingIndices = group.map { $0.idx }
            while !remainingIndices.isEmpty {
                let width = remainingWidth / CGFloat(remainingIndices.count)
                let idx = remainingIndices.removeFirst()
                let child = children[idx]
                let size = child.size(proposed: ProposedSize(width: width, height: proposed.height))
                sizes[idx] = size
                remainingWidth -= size.width
                if remainingWidth < 0 { remainingWidth = 0 }
            }
        }
        self.sizes = sizes
    }
    
    // ...
}
```

22:33 After calculating the remaining space for a single group, we can lay out the group's views like we did before: we propose a portion of the width to each view, subtracting the view's resulting width from the remaining width, and we do this until we've computed a size for all views.

23:02 When running this, we see that we've successfully produced the same layout as SwiftUI. 

## Testing Combinations

Let's try adding a few more constraints to see if we can break anything. We add a minimum width to one of the higher-priority views, and we add another view with a flexible frame:

```swift
struct ContentView: View {
    // ...
    
    var sample: some View_ {
        HStack_(children: [
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.red)
                        .frame(minWidth: 50)
                        .measured
            ),
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.green)
                        .frame(minWidth: 30)
                        .layoutPriority(2)
                        .measured
            ),
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.blue)
                        .layoutPriority(2)
                        .measured
            ),
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.orange)
                        .frame(minWidth: 100, maxWidth: 120)
                        .measured
            )
        ])
        .frame(width: 400, height: 200, alignment: .leading)
        .border(NSColor.white)
    }
    
    // ...
}
```

24:12 The layout looks correct:

![](https://d2sazdeahkz1yk.cloudfront.net/images/235-2.png)

24:28 We give the green rectangle a fixed frame. We also add a view with a priority of `1`, which creates a new intermediate priority group:

```swift
struct ContentView: View {
    // ...
    
    var sample: some View_ {
        HStack_(children: [
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.red)
                        .frame(minWidth: 50)
                        .measured
            ),
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.green)
                        .frame(width: 30)
                        .layoutPriority(2)
                        .measured
            ),
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.yellow)
                        .frame(minWidth: 50)
                        .layoutPriority(1)
                        .measured
            ),
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.blue)
                        .layoutPriority(2)
                        .measured
            ),
            AnyView_(Rectangle_()
                        .foregroundColor(NSColor.orange)
                        .frame(minWidth: 100, maxWidth: 120)
                        .measured
            )
        ])
        .frame(width: 400, height: 200, alignment: .leading)
        .border(NSColor.white)
    }
    
    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/235-3.png)

25:09 We're now testing with a combination of flexible frames, fixed frames, and completely flexible views, and it seems to work fine. But it's hard to tell if this setup really covers every edge case.

25:42 Next time, we'll look into a way to automate this testing. By generating lots of random views and checking their layouts, we should be able to quickly determine if anything is broken.
