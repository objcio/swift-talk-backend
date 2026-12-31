00:06 We're back after moving into a new studio, because the water damage in the old place still hasn't been fixed. After half a year, we're high and dry again, so let's continue our work on our bento box layout.

00:35 While running the app, we can tap a subview to remove it from the layout, and the remaining subviews slide into their new spots with a nice animation. As we keep removing subviews, the app crashes when there are more split items than subviews.

## Fixing the Crash

00:56 In computing rects for subviews, we calculate the end index with which we subscript into the subviews collection by adding the number of layout slots to the start index. The problem is that this end index can end up being higher than the number of subviews. We have to make sure to cap the calculated end index to the collection's end index before we subscript into the collection:

```swift
let endIndex = min(remainingSubviews.endIndex, remainingSubviews.startIndex+child.numberOfChildren)
let childSubviews = remainingSubviews[remainingSubviews.startIndex..<endIndex]
```

01:28 We now crash in a different place. When we're at a leaf node of the split item definition, we need to check if we have a subview before asking it for its size. Or, taking one step back, we can already guard against an empty subviews collection at the start of the method, because if there are no views left, we can return an empty array of rects:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis, origin: CGPoint) -> [CGRect] {
    guard !subviews.isEmpty else { return [] }
    // ...
}
```

02:10 We still have a crash. And now that we've limited the end index of the range of subviews we're processing to stay in bounds, we also have to pay attention to the number of elements we remove from `remainingSubviews` after we compute the rects. So, rather than using the number of children in the current split item — i.e. the number of slots in the layout — we have to remove the number of actual subviews for which we've computed rects:

```swift
remainingSubviews.removeFirst(childSubviews.count)
```

03:00 Now the app doesn't crash anymore; we can keep removing subviews until they're all gone.

## Spacing

03:25 Next, we want to add spacing to the bento box layout. This can be quite complex, depending on how we want to implement it. Whereas an `HStack` or a grid view uses constant spacing, a `VStack` — if we don't specify any spacing — actually applies dynamic spacing based on the types of views it contains. For example, two adjacent `Text` views get a spacing of 2 points on iOS and 0 points on macOS. But between a `Rectangle` and a `Text`, there can be an odd spacing of 5.7 points. Views are automatically given the appropriate spacing, depending on what looks good in each context.

04:25 This dynamic spacing makes sense for a vertical layout like a `VStack`, but for a grid-like layout like our bento box, we actually just want to get the grid as we specify it, so we probably want the spacing to be constant. We can define the spacing parameter as an optional or as a `CGFloat` that can be zero.

05:16 First, we add a parameter to the `rects` method, and we pass it on to the recursive call:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis, origin: CGPoint, spacing: CGFloat) -> [CGRect] {
    guard !subviews.isEmpty else { return [] }
    if item.children.isEmpty {
        return [.init(origin: origin, size: subviews[0].sizeThatFits(proposal))]
    }
    var result: [CGRect] = []
    // ...
    for child in item.children {
        // ...
        let childRects = rects(item: child, proposal: childProposal, subviews: childSubviews, axis: axis.other, origin: currentPosition, spacing: spacing)
        // ...
    }
    return result
}
```

05:46 We also add a spacing parameter to `BentoLayout`, and we give it a default value of eight points. We update the calls to `rect` from both the `sizeThatFits` method and the `placeSubviews` method:

```swift
struct BentoLayout: Layout {
    var split: SplitItem
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let allRects = rects(item: split, proposal: proposal, subviews: subviews[...], axis: .vertical, origin: .zero, spacing: spacing)
        // ...
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let allRects = rects(item: split, proposal: proposal, subviews: subviews[...], axis: .vertical, origin: bounds.origin, spacing: spacing)
        // ...
    }
}
```

06:13 Then we have to update the computations in `rects`. The spacing needs to be subtracted from the proposed size before dividing the size into child proposals. To make this easier, we write another method in the extension of `ProposedViewSize` so that we can use the `-` operator to subtract a `CGFloat` from both components of the proposal:

```swift
extension ProposedViewSize {
    static func /(lhs: Self, rhs: CGFloat) -> Self {
        .init(width: lhs.width.map { $0 / rhs }, height: lhs.height.map { $0 / rhs })
    }

    static func -(lhs: Self, rhs: CGFloat) -> Self {
        .init(width: lhs.width.map { $0 - rhs }, height: lhs.height.map { $0 - rhs })
    }
}
```

07:38 To calculate the total spacing that should be subtracted from the proposed size, we multiply the passed-in spacing by the number of children minus one. We subtract one from the factor because if we have a single child, there's no spacing, if we have two children, there's one space, and so on:

```swift
let totalSpacing = spacing * .init(item.children.count - 1)
let dividedProposal = (proposal - totalSpacing) / .init(item.children.count)
```

08:26 That should be all we have to do to propose the correct sizes to the subviews, but we also have to consider the spacing when we modify the origin, i.e. `currentPosition`, after each computed rect:

```swift
func rects(item: SplitItem, proposal: ProposedViewSize, subviews: Layout.Subviews.SubSequence, axis: Axis, origin: CGPoint, spacing: CGFloat) -> [CGRect] {
    // ...
    var currentPosition = origin
    for child in item.children {
        let endIndex = min(remainingSubviews.endIndex, remainingSubviews.startIndex+child.numberOfChildren)
        let childSubviews = remainingSubviews[remainingSubviews.startIndex..<endIndex]
        let childRects = rects(item: child, proposal: childProposal, subviews: childSubviews, axis: axis.other, origin: currentPosition, spacing: spacing)
        result.append(contentsOf: childRects)
        remainingSubviews.removeFirst(childSubviews.count)
        if axis == .vertical {
            let actualHeight = childRects.map { $0.height }.max() ?? .zero
            currentPosition.y += actualHeight + spacing
        } else {
            let actualWidth = childRects.map { $0.width }.max() ?? .zero
            currentPosition.x += actualWidth + spacing
        }
    }
    return result
}
```

08:46 That looks good:

TODO screenshot at 08:51 

08:57 And if we want to go back to having no spacing, we have to specify a spacing of 0 points when we create the `BentoLayout`:

```swift
struct ContentView: View {
    @State var items = sampleColors.map { Item(color: $0) }

    var body: some View {
        BentoLayout(split: sample, spacing: 0) {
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

## Exercise

09:23 There's a bunch more stuff we could do, but we'll end the series here. Maybe one thing left to try, as an exercise for the viewer, is to switch between different split layouts while keeping the same subviews. So, the content stays the same, but the views should animate to different bento box configurations.
