00:06 We thought we'd ended this series last week, but it turns out we can make the `MyLazyVStack` container a little bit more generic, and then it can work for any lazy vertical layout. Let's see what we have to change to allow for other layouts to be plugged into it.

## Making the Layout Configurable

00:51 We rename the view to `LazyVContainer` — the `V` stands for vertical, because we're working with the `maxY` of the scroll view bounds. This could be made configurable so that it can work along the horizontal axis too, but we won't focus on that today.

We also replace the `spacing` property with a `layout` property:

```swift
struct LazyVContainer<Content: View, L: Layout>: View {
    let layout: L
    @ViewBuilder var content: Content
    
    // ...
}
```

01:29 In `ContentView`, we now have to pass a layout value into the container, either specifying the spacing we want, or omitting the spacing parameter to get the automatic spacing by default:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            LazyVContainer(layout: MasonryLayout()) {
                Image(systemName: "globe")
                ForEach(0..<100) { ix in
                    Text("item \(ix)")
                        .border(Color.red)
                        .onAppear { print("onAppear", ix) }
                    Color.blue
                }
            }
        }
    }
}
```

## Masonry Layout

02:53 Now we want to create an alternative vertical layout that works with `LazyVContainer`. We've already covered building a flow layout a bunch of times, so let's pick something different and build a simple Pinterest-style, or masonry, layout, which divides subviews over multiple columns and always appends to the shortest column.

03:36 We'll need to figure out the frames of the subviews both to compute the overall size of the layout and to place the subviews, so we'll write this logic in a helper method, `rects`, which we can call from both methods of `MasonryLayout`.

04:06 The `rects` method receives the proposed size and the subviews, and it returns an array of `CGRect`s. At the start of the method, we create an array of current Y values — one per column:

```swift
struct MasonryLayout: Layout {
    var numberOfColumns = 2

    func rects(proposed: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        var columnYs = Array(repeating: CGFloat(0), count: numberOfColumns)

    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {


    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {


    }
}
```

04:56 Before we can map over the subviews to compute their rects, we need to calculate the width of one column. The width proposed to the layout might be `nil`, but we need a fixed width to be able to compute the height of our subviews, so we coalesce to a default 10 points if the proposal is `nil`:

```swift
struct MasonryLayout: Layout {
    var numberOfColumns = 2

    func rects(proposed: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        var columnYs = Array(repeating: CGFloat(0), count: numberOfColumns)
        var columnWidth = proposed.width.map { $0 / .init(numberOfColumns) } ?? 10

    }

    // ...
}
```

06:05 To find the index of the current column, we sort the indices of the `columnYs` array by their elements and we pick the first one:

```swift
struct MasonryLayout: Layout {
    var numberOfColumns = 2

    func rects(proposed: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        var columnYs = Array(repeating: CGFloat(0), count: numberOfColumns)
        var columnWidth = proposed.width.map { $0 / .init(numberOfColumns) } ?? 10

        return subviews.map { subview in
            let currentColumnIdx = columnYs.indices.sorted(by: { columnYs[$0] < columnYs[$1] }).first!

        }
    }

    // ...
}
```

06:59 From the column width, the current column index, and the `columnYs` array, we can compute the origin of each subview's rect:

```swift
struct MasonryLayout: Layout {
    var numberOfColumns = 2

    func rects(proposed: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        var columnYs = Array(repeating: CGFloat(0), count: numberOfColumns)
        var columnWidth = proposed.width.map { $0 / .init(numberOfColumns) } ?? 10

        return subviews.map { subview in
            let currentColumnIdx = columnYs.indices.sorted(by: { columnYs[$0] < columnYs[$1] }).first!
            let origin = CGPoint(x: columnWidth * .init(currentColumnIdx), y: columnYs[currentColumnIdx])

        }
    }

    // ...
}
```

07:28 To find the rect's size, we first have to propose a size to the subview. The proposed size's width is the column width, and its height is `nil`:

```swift
struct MasonryLayout: Layout {
    var numberOfColumns = 2

    func rects(proposed: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        var columnYs = Array(repeating: CGFloat(0), count: numberOfColumns)
        var columnWidth = proposed.width.map { $0 / .init(numberOfColumns) } ?? 10

        return subviews.map { subview in
            let currentColumnIdx = columnYs.indices.sorted(by: { columnYs[$0] < columnYs[$1] }).first!
            let origin = CGPoint(x: columnWidth * .init(currentColumnIdx), y: columnYs[currentColumnIdx])
            let size = subview.sizeThatFits(.init(width: columnWidth, height: nil))

        }
    }

    // ...
}
```

08:00 Before returning the rect, we modify the `currentYs` array — i.e. we increase the current column's value with the height of the current subview:

```swift
struct MasonryLayout: Layout {
    var numberOfColumns = 2

    func rects(proposed: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        var columnYs = Array(repeating: CGFloat(0), count: numberOfColumns)
        var columnWidth = proposed.width.map { $0 / .init(numberOfColumns) } ?? 10

        return subviews.map { subview in
            let currentColumnIdx = columnYs.indices.sorted(by: { columnYs[$0] < columnYs[$1] }).first!
            let origin = CGPoint(x: columnWidth * .init(currentColumnIdx), y: columnYs[currentColumnIdx])
            let size = subview.sizeThatFits(.init(width: columnWidth, height: nil))
            columnYs[currentColumnIdx] += size.height
            return CGRect(origin: origin, size: size)
        }
    }

    // ...
}
```

09:32 In `sizeThatFits`, we compute the union of the rects, and we return its size:

```swift
struct MasonryLayout: Layout {
    // ...

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        rects(proposed: proposal, subviews: subviews).reduce(CGRect.null, { $0.union($1) }).size
    }

    // ...
}
```

10:22 In `placeSubviews`, we compute the rects again, and we zip the rects with the subviews, so that we can iterate over pairs of rects and subviews. To place the subviews, we define the same size proposal as before — i.e. the column width and a `nil` height:

```swift
struct MasonryLayout: Layout {
    // ...

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let frames = rects(proposed: proposal, subviews: subviews)
        let childProposal = ProposedViewSize(width: proposal.width.map { $0 / .init(numberOfColumns) } ?? 10, height: nil)
        for (s, r) in zip(subviews, frames) {
            s.place(at: r.origin, proposal: childProposal)
        }
    }

    // ...
}
```

12:13 Using the rect's origin isn't completely correct, because we also have to consider the origin of the passed-in `bounds`. We add a helper to add two `CGPoint`s for this:

```swift
struct MasonryLayout: Layout {
    // ...

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let frames = rects(proposed: proposal, subviews: subviews)
        let childProposal = ProposedViewSize(width: proposal.width.map { $0 / .init(numberOfColumns) } ?? 10, height: nil)
        for (s, r) in zip(subviews, frames) {
            s.place(at: r.origin + bounds.origin, proposal: childProposal)
        }
    }

    // ...
}

extension CGPoint {
    static func +(lhs: CGPoint, rhs: CGPoint) -> CGPoint {
        CGPoint(x: lhs.x + rhs.x, y: lhs.y + rhs.y)
    }
}
```

## Testing Subviews of Various Heights

13:00 Now we can use `MasonryLayout`:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            LazyVContainer(layout: MasonryLayout()) {
                Image(systemName: "globe")
                ForEach(0..<100) { ix in
                    VStack {
                        Text("item \(ix)")
                            .border(Color.red)
                            .onAppear { print("onAppear", ix) }
                        Color.blue
                    }
                }
            }
        }
    }
}
```

13:19 In general, it seems to work, but a masonry layout works better with subviews of different sizes. So, we get rid of the blue rectangle, and we wrap the `VStack`s in frames whose heights cycle through values from 30 to 150 points in steps of 30 points:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            LazyVContainer(layout: MasonryLayout()) {
                Image(systemName: "globe")
                ForEach(0..<100) { ix in
                    VStack {
                        Text("item \(ix)")
                            .onAppear { print("onAppear", ix) }
                    }
                    .frame(height: 30 * .init((1 + ix % 5)))
                    .border(Color.red)
                }
            }
        }
    }
}
```

14:30 Running the app, we can see that the layout doesn't work perfectly, because our container only displays a few subviews. In the current setup, the fifth item is very tall and the sixth item is very short. We only increment the number of subviews when our layout changes, but when the sixth item is added, it doesn't make our layout taller, because the other column is longer.

The problem with this is that we only have one way of communicating back from the layout to the container view, and it's by a change in the layout's height; the container waits for the height change to decide if it should add another subview. But adding this last, tiny item doesn't change the layout, so nothing happens after that.

We need to somehow communicate back from the layout to our container that we might have more space available if more items are added. The only thing we can try is reporting a different size that triggers a response from the container to do what we want — we can return the least tall column as the layout's height, although it isn't correct, but at least we'd get more views into our layout.

17:04 In the `rects` method of `MasonryLayout`, we're going to return not just the array of rects, but also the smaller column height:

```swift
struct MasonryLayout: Layout {
    var numberOfColumns = 2

    func rects(proposed: ProposedViewSize, subviews: Subviews) -> ([CGRect], minColumnY: CGFloat) {
        var columnYs = Array(repeating: CGFloat(0), count: numberOfColumns)
        var columnWidth = proposed.width.map { $0 / .init(numberOfColumns) } ?? 10

        return (subviews.map { subview in
            let currentColumnIdx = columnYs.indices.sorted(by: { columnYs[$0] < columnYs[$1] }).first!
            let origin = CGPoint(x: columnWidth * .init(currentColumnIdx), y: columnYs[currentColumnIdx])
            let size = subview.sizeThatFits(.init(width: columnWidth, height: nil))
            columnYs[currentColumnIdx] += size.height
            return CGRect(origin: origin, size: size)
        }, columnYs.min() ?? 0)
    }

    // ...

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let (frames, _) = rects(proposed: proposal, subviews: subviews)
        // ...
    }
}
```

18:04 Then, in `sizeThatFits`, we want to override the height computed from the union of the rects with the smallest column height:

```swift
struct MasonryLayout: Layout {
    var numberOfColumns = 2

    // ...

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        var (frames, minY) = rects(proposed: proposal, subviews: subviews)
        var size = frames.reduce(CGRect.null, { $0.union($1) }).size
        if moreSubviewsAvailable {
            size.height = minY
        }
        return size
    }

    // ...
}
```

19:27 Now the container continues creating subviews, and we can scroll all the way to the bottom of the stack. But because the reported size is as tall as the shortest column, we can only scroll to the end of the shortest column and the other column draws out of bounds.

## Fixing the Scroll View's Bounds

19:53 To fix this, we need to be able to tell the layout if we have more items available for it. The layout can then do the hack and return the shortest column's height if there are more items available, but, once all items have been added, return its actual size.

20:17 We have to be able to update the layout from the container, and since the container is generic over any type of layout, we need to create a new protocol to define a new property. We call the protocol `LazyLayout`, we let it inherit from the `Layout` protocol, and we give it a writeable property called `moreSubviewsAvailable`:

```swift
protocol LazyLayout: Layout {
    var moreSubviewsAvailable: Bool { get set }
}
```

21:23 After conforming `MasonryLayout` to the protocol, we can use the `moreSubviewsAvailable` property in the `sizeThatFits` method — if more subviews are available, we modify the computed size to have the height of the shortest column, otherwise we return the size as-is:

```swift
struct MasonryLayout: LazyLayout {
    var numberOfColumns = 2
    var moreSubviewsAvailable: Bool = false

    // ...

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        var (frames, minY) = rects(proposed: proposal, subviews: subviews)
        var size = frames.reduce(CGRect.null, { $0.union($1) }).size
        if moreSubviewsAvailable {
            size.height = minY
        }
        return size
    }

    // ...
}
```

21:52 In `LazyVContainer`, we have to make a copy of the layout struct and update its `moreSubviewsAvailable` property before using it in the `body` view. We do this in a function to which we can pass the total number of subviews, and we call this function inside the view builder of the `Group` view:

```swift
struct LazyVContainer<Content: View, L: LazyLayout>: View {
    let layout: L
    @ViewBuilder var content: Content
    
    @State private var numberOfSubviewsVisible = 1
    @State private var maxY: CGFloat = 0
    @State private var currentHeight: CGFloat = 0

    func theLayout(numberOfSubviews: Int) -> L {
        var copy = layout
        copy.moreSubviewsAvailable = numberOfSubviewsVisible < numberOfSubviews
        return copy
    }

    var body: some View {
        Group(subviews: content) { coll in
            let l = theLayout(numberOfSubviews: coll.count)
            l {
                coll.prefix(numberOfSubviewsVisible)
            }
            // ...
        }
    }
}
```

## Conclusion

24:12 Now we can scroll down all the way to the correct spot — the masonry layout is no longer drawing out of the scroll view's bounds.

24:25 However, we could draw a border around our stack view inside the scroll view, and we'd see that the bottom of the frame doesn't always match up with the contents of the stack view when not all subviews have been placed yet; the tallest column sticks out further than the frame reported by our container:

```swift
struct LazyVContainer<Content: View, L: LazyLayout>: View {
    // ...
    var body: some View {
        Group(subviews: content) { coll in
            let l = theLayout(numberOfSubviews: coll.count)
            l {
                coll.prefix(numberOfSubviewsVisible)
            }
            // ...
            .border(Color.purple)
            .frame(minHeight: currentHeight / .init(numberOfSubviewsVisible) * .init(coll.count), alignment: .top)
        }
    }
}
```

27:03 In short, our implementation definitely isn't perfect yet. To really make this work, we'd have to have a way to communicate from the container view to the layout struct. But then again, we're nearly there, and if our company would depend on having a reliable lazy container view, it feels like we could make it work.

27:12 We're also not yet considering the safe area below the scroll view — we see subviews suddenly popping up when they come out of the safe area, while ideally, they would already be drawn before they reach the safe area. But out of everything that's wrong, this should easiest to fix.
