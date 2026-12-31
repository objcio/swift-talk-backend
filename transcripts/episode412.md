00:06 We built our bento box layout in the previous episodes by making a composition of `VStack` and `HStack` layouts. That's been working fine, but it also comes with some problems, as we'll see when we try to add animations to our view.

00:24 The identities of the views in our layout are based on their positions in the view tree. If a mutation changes anything in the structure of the view tree, e.g. we remove one of the views, the other subviews get new identities, and SwiftUI doesn't know how to animate a view to its new location — they're simply seen as new views.

## Removing a View

00:50 We can quickly see this in action after we make some changes to our view. First, we pull the colors out to an array, and we write an `Item` wrapper that conforms to `Identifiable` and `Equatable`:

```swift
let sampleColors = [
    Color.blue,
    Color.green,
    Color.yellow,
    Color.teal,
    Color.black,
    Color.blue,
    Color.green,
    Color.yellow,
    Color.teal,
    Color.black,
]

struct Item: Identifiable, Equatable {
    var id = UUID()
    var color: Color
}
```

01:25 Then, we initialize a state property with the array, mapping each color to an `Item`, so that we can iterate over them using a `ForEach`. We also add a tap gesture to remove individual views at runtime:

```swift
struct ContentView: View {
    @State var items = sampleColors.map { Item(color: $0) }

    var body: some View {
        Bento(split: sample) {
            ForEach(items) { item in
                item.color
                    .onTapGesture {
                        items.removeAll { $0.id == item.id }
                    }
            }
        }
    }
}
```

02:06 When we run this and we tap a colored rectangle, it disappears without any animations; the view is removed instantly, and the remaining views jump to their new positions in the layout. Adding an implicit animation doesn't change this:

```swift
struct ContentView: View {
    @State var items = sampleColors.map { Item(color: $0) }

    var body: some View {
        Bento(split: sample) {
            ForEach(items) { item in
                item.color
                    .onTapGesture {
                        items.removeAll { $0.id == item.id }
                    }
            }
        }
        .animation(.default.speed(0.2), value: items)
    }
}
```

02:36 And lacking animations isn't the only issue. When a view is taken out of the view hierarchy and inserted elsewhere, SwiftUI considers it to be a brand-new view, and any state connected to the view gets reset.

## Bento Layout

03:14 To fix these problems, we want to replace the nested stack views with a custom layout by using the `Layout` protocol. This should give us a stable list of views, which enables us to modify the list of views, or even switch between different layouts entirely, all without losing the identities of the subviews.

04:19 We name our new layout `BentoLayout`, and it needs to implement the two required methods of the `Layout` protocol:

```swift
struct BentoLayout: Layout {
    var split: SplitItem

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        fatalError()
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        fatalError()
    }
}
```

05:04 In both methods, we need to calculate an array of `CGRect`s — i.e. one rect per subview. We can put this calculation in a method of our layout struct, but since we'll be going through the split item recursively and we don't want to be confused with the struct's `split` property, we choose to write a global function instead.

05:57 This function, `rects`, needs parameters for a `SplitItem`, a slice of a subviews sequence, a proposed size, and an axis. Inside, we'll build up an array of `CGRect`s by iterating over the direct children of the split item:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis) -> [CGRect] {
    var result: [CGRect] = []
    for child in item.children {

    }
    return result
}
```

08:12 The children of the `SplitItem` represent the number of splits we have to create at this level of recursion — e.g. our sample layout, at its root level, splits the available space into three parts. For now, we'll just assume we're only dealing with the `.vertical` axis, so we divide the height of the proposed size by the number of children. And because the `height` of the proposal is optional, we perform this division in a `map`:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis) -> [CGRect] {
    var result: [CGRect] = []
    let rowHeight = proposal.height.map { $0 / .init(item.children.count) }
    for child in item.children {

    }
    return result
}
```

09:28 Inside the for loop, we recursively call `rects` with each child split item, passing in a proposal of the height we calculated above. For this recursive call, we take a slice out of the subviews sequence. This slice starts at the previous end index, and it spans the number of leaf nodes of each child split item:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis) -> [CGRect] {
    var result: [CGRect] = []
    let rowHeight = proposal.height.map { $0 / .init(item.children.count) }
    var remainingSubviews = subviews
    for child in item.children {
        let childSubviews = remainingSubviews[remainingSubviews.startIndex..<remainingSubviews.startIndex+child.numberOfChildren]
        let childRects = rects(item: child, proposal: .init(width: proposal.width, height: rowHeight), subviews: childSubviews, axis: .vertical)

    }
    return result
}
```

11:38 Then we add the computed child rects to the result array, and, to modify the `remainingSubviews` for the next iteration, we pull the calculation of the end index out to a variable and use it as the new start index:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis) -> [CGRect] {
    var result: [CGRect] = []
    let rowHeight = proposal.height.map { $0 / .init(item.children.count) }
    var remainingSubviews = subviews
    for child in item.children {
        let endIndex = remainingSubviews.startIndex+child.numberOfChildren
        let childSubviews = remainingSubviews[remainingSubviews.startIndex..<endIndex]
        let childRects = rects(item: child, proposal: .init(width: proposal.width, height: rowHeight), subviews: childSubviews, axis: .vertical)
        result.append(contentsOf: childRects)
        remainingSubviews = remainingSubviews[endIndex...]
    }
    return result
}
```

12:21 What's still missing is the case of the leaf node — if the split item has no children, we're dealing with a subview, and we want to return a single `CGRect`. So, we ask the first subview — and there should be exactly one subview in this case — for a size that fits the proposal:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis) -> [CGRect] {
    if item.children.isEmpty {
        return [.init(origin: .zero, size: subviews[0].sizeThatFits(proposal))]
    }
    var result: [CGRect] = []
    let rowHeight = proposal.height.map { $0 / .init(item.children.count) }
    var remainingSubviews = subviews
    for child in item.children {
        let endIndex = remainingSubviews.startIndex+child.numberOfChildren
        let childSubviews = remainingSubviews[remainingSubviews.startIndex..<endIndex]
        let childRects = rects(item: child, proposal: .init(width: proposal.width, height: rowHeight), subviews: childSubviews, axis: .vertical)
        result.append(contentsOf: childRects)
        remainingSubviews = remainingSubviews[endIndex...]
    }
    return result
}
```

13:02 Currently, we're using `.zero` for the rect's origin, but we should pass this value in as a parameter. Later on, we'll be modifying the origin as we iterate over the children of the split item:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis, origin: CGPoint) -> [CGRect] {
    if item.children.isEmpty {
        return [.init(origin: origin, size: subviews[0].sizeThatFits(proposal))]
    }
    // ...
}
```

13:27 The `sizeThatFits` method of `BentoLayout` needs to return a size. For this, we call `rects` to compute the rects for the entire subviews collection, and then we create a union of these rects to find out the size of the layout:

```swift
struct BentoLayout: Layout {
    var split: SplitItem

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let allRects = rects(item: split, proposal: proposal, subviews: subviews[...], axis: .vertical, origin: .zero)
        return allRects.reduce(CGRect.null, { $0.union($1) }).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        fatalError()
    }
}
```

14:14 In `placeSubviews`, we call `rects` again. We make sure to use the origin from the passed-in `bounds` rect this time. Then, we zip the subviews and the computed rects, so that we can place each subview in a rect:

```swift
struct BentoLayout: Layout {
    // ...

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let allRects = rects(item: split, proposal: proposal, subviews: subviews[...], axis: .vertical, origin: bounds.origin)
        for (view, rect) in zip(subviews, allRects) {
            view.place(at: rect.origin, proposal: .init(rect.size))
        }
    }
}
```

## Modifying the Origin

15:09 The subviews should now have the correct sizes, but they'll all be placed at the same location, because we're never modifying the origin we pass around. We're also not paying attention to the axis yet, but let's first focus on the origins.

15:40 Before the for loop, we assign the origin to a `currentPosition` variable. At the end of each iteration, we move the `currentPosition` down by the height of the current row, which we get by taking the maximum height of the computed rects:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis, origin: CGPoint) -> [CGRect] {
    if item.children.isEmpty {
        return [.init(origin: origin, size: subviews[0].sizeThatFits(proposal))]
    }
    var result: [CGRect] = []
    let rowHeight = proposal.height.map { $0 / .init(item.children.count) }
    var remainingSubviews = subviews
    var currentPosition = origin
    for child in item.children {
        let endIndex = remainingSubviews.startIndex+child.numberOfChildren
        let childSubviews = remainingSubviews[remainingSubviews.startIndex..<endIndex]
        let childRects = rects(item: child, proposal: .init(width: proposal.width, height: rowHeight), subviews: childSubviews, axis: .vertical, origin: origin)
        result.append(contentsOf: childRects)
        remainingSubviews = remainingSubviews[endIndex...]
        let actualHeight = childRects.map { $0.height }.max() ?? .zero
        currentPosition.y += actualHeight
    }
    return result
}
```

16:15 We calculate the actual height from the rects instead of reusing the proposed `rowHeight`, because we can't assume we're always dealing with flexible views, and so the actual size can be different from the proposed size.

16:43 Let's see what happens if we put `BentoLayout` to use:

```swift
struct ContentView: View {
    @State var items = sampleColors.map { Item(color: $0) }

    var body: some View {
        BentoLayout(split: sample) {
            ForEach(items) { item in
                item.color
                    .onTapGesture {
                        items.removeAll { $0.id == item.id }
                    }
            }
        }
        .animation(.default.speed(0.2), value: items)
    }
}
```

17:23 Our code crashes where we update the `remainingSubviews` slice, because subscripting with a range doesn't work if the slice is empty. Instead, we should call `removeFirst` with the number of views we've handled in the current iteration:

```swift
remainingSubviews.removeFirst(child.numberOfChildren)
```

17:55 Interestingly, we now see a black rectangle covering the entire view. The problem is that we're not placing every subview, because there are more views than slots in our layout:

![](https://d2sazdeahkz1yk.cloudfront.net/images/412-1.jpeg)

18:14 We comment out the last colors one by one, until we stop seeing a fullscreen color. At that point, we only see a green rectangle that's a third of the screen high. This is a position problem, and we notice that we're still using `origin` instead of `currentPosition` for the child rects:

```swift
let childRects = rects(item: child, proposal: childProposal, subviews: childSubviews, axis: .vertical, origin: currentPosition)
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/412-2.jpeg)

18:47 Now we see some blue, green, and teal, but the other colors are missing, and the colors we do see aren't laid out correctly. Perhaps it's time to move on to handling more than one layout axis.

## Flipping the Axis

20:00 For the recursive call of `rects`, we use our previously written helper, `axis.other`, to flip the axis for the children of the current split item:

```swift
let childRects = rects(item: child, proposal: childProposal, subviews: childSubviews, axis: axis.other, origin: currentPosition)
```

20:19 And instead of only computing the current row's height proposal, we want to divide both components of the proposed size by the number of children. For this, we write a division method in an extension of `ProposedViewSize`:

```swift
extension ProposedViewSize {
    static func /(lhs: Self, rhs: CGFloat) -> Self {
        .init(width: lhs.width.map { $0 / rhs }, height: lhs.height.map { $0 / rhs })
    }
}
```

21:14 Now we can divide the proposed size by the number of children in the split item and compute the proposal for the children by looking at the axis and taking either the width or the height from the divided size:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis, origin: CGPoint) -> [CGRect] {
    // ...
    let dividedProposal = proposal / .init(item.children.count)
    let childProposal = axis == .vertical ? ProposedViewSize(width: proposal.width, height: dividedProposal.height) : .init(width: dividedProposal.width, height: proposal.height)
    // ...
}
```

23:13 We also have to change the way we modify the `currentPosition` origin, depending on the axis. If the axis is vertical, we move the origin down by the height of the tallest child rect. If the axis is horizontal, we move the origin to the right by the width of the widest child rect:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis, origin: CGPoint) -> [CGRect] {
    // ...
    for child in item.children {
        let endIndex = remainingSubviews.startIndex+child.numberOfChildren
        let childSubviews = remainingSubviews[remainingSubviews.startIndex..<endIndex]
        let childRects = rects(item: child, proposal: childProposal, subviews: childSubviews, axis: axis.other, origin: currentPosition)
        result.append(contentsOf: childRects)
        remainingSubviews.removeFirst(child.numberOfChildren)
        if axis == .vertical {
            let actualHeight = childRects.map { $0.height }.max() ?? .zero
            currentPosition.y += actualHeight
        } else {
            let actualWidth = childRects.map { $0.width }.max() ?? .zero
            currentPosition.x += actualWidth
        }
    }
    return result
}
```

24:16 Now things are looking much better:

![](https://d2sazdeahkz1yk.cloudfront.net/images/412-3.jpeg)

24:29 The tap gesture to remove a view is still in place, but if we try tapping a view, we get another crash. This happens when there aren't enough subviews to fill the layout. Let's bring back the colors we commented out before.

25:08 Now we see the array's last color overlaid on everything else, because it doesn't get placed by `BentoLayout`. After going through the layout, we should do something with the extra views that are still in `remainingSubview`. For example, we could place them at the origin with a proposed size of `.zero`:

```swift
struct BentoLayout: Layout {
    var split: SplitItem

    // ...

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let allRects = rects(item: split, proposal: proposal, subviews: subviews[...], axis: .vertical, origin: bounds.origin)
        for (view, rect) in zip(subviews, allRects) {
            view.place(at: rect.origin, proposal: .init(rect.size))
        }
        for view in subviews.dropFirst(split.numberOfChildren) {
            view.place(at: .zero, proposal: .init(.zero))
        }
    }
}
```

25:44 This will work fine for our current setup, because colors are infinitely flexible views, and they'll shrink down to a size of zero, but less flexible views will still show up at the origin.

26:00 But at least the views now animate when we tap to remove one of the colors. We can also see that this opens up a spot in the layout for the next color, which comes flying in from the top-left corner, because that's where we've placed the extra views.

## Still to Do

26:12 There's still the issue that we may not have enough views for the layout, because when we keep removing colors, we get another crash. That's something we have to fix.

26:18 Besides fixing the crash, there are still many possible improvements. We might want to add spacing, for example. It'd also be interesting to see what happens if we can modify the `SplitItem` to move the subviews around. Or, we could swap out the `BentoLayout` entirely and switch to a `VStackLayout`, and we should get the animation for free. Let's take a stab at some of these things next time.
