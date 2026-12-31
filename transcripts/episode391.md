00:06 Today, we'll improve the layout of our legend so that the labels align with the views they describe. We also want to add some interactivity to the legend by highlighting a view when we hover over its label.

00:27 First, we give our `HStack` a more sensible size using a fixed-sized frame. We also draw a bezel around it by adding some padding and overlaying it with a rounded rectangle:

```swift
struct ContentView: View {
    var body: some View {
        let spacer =  Rectangle()
            .fill(DiagonalStripes())
            .frame(width: 8)
            .border(Color.primary)

        HStack(spacing: 0) {
            Color.blue
                .legend("Blue Rectangle", index: 0)
            spacer
                .legend("Spacer", index: 1)
            Text("Hello, world")
            spacer
            Color.green
        }
        .frame(width: 250, height: 80)
        .padding(40)
        .overlay {
            RoundedRectangle(cornerRadius: 25)
                .stroke(Color.black, lineWidth: 8)
        }
        .drawLegend()
        .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/391-1.png)

## Aligning Labels and Legend Items

01:31 In the design of this view, the lines of the legend's labels are evenly spaced out by 20 points and centered to their views, but it can't always work out this way when we allow for flexible widths. So the plan is to center the first label to its view, and then move 20 points to the right and see if the next label fits in the bounds of its view. If it doesn't, we'll keep moving the label to the right until it's centered to its view.

02:39 The first thing we can do is align the stack view with the labels to the leading edge of the `HStack`. This will make it easier to compute the correct positions for the labels:

```swift
struct Legend: ViewModifier {
    @State private var items: [LegendValue] = []

    func body(content: Content) -> some View {
        VStack(alignment: .leading) {
            content
                .onPreferenceChange(LegendValue.self) { value in
                    self.items = value
                }
            VStack(alignment: .leading) {
                ForEach(Array(items.enumerated().reversed()), id: \.element.index) { (index, item) in
                    // ...
                }
            }
        }
    }
}
```

03:37 We need a geometry reader to resolve the anchors of the legend items and compute the X positions for the labels. We can place this geometry reader in an overlay over the `content` view, i.e. the `HStack`. It's possible to use the X positions, which are resolved in the coordinate space of the `content` view, because the legend view is leading-aligned to `content`, which means the horizontal origins of the views match up.

05:50 We map over the legend items, resolving each item's anchor using the geometry proxy. This gives us an array of rects. Then we use a `Color.clear` view to call `onChange(of:)` with the bounds so that we can store them in a state property:

```swift
struct Legend: ViewModifier {
    @State private var items: [LegendValue] = []
    @State private var resolvedBounds: [CGRect] = []
    
    func body(content: Content) -> some View {
        VStack(alignment: .leading) {
            content
                .onPreferenceChange(LegendValue.self, perform: { value in
                    self.items = value
                })
                .overlay {
                    GeometryReader { proxy in
                        let bounds = items.map { proxy[$0.bounds] }
                        Color.clear.onChange(of: bounds, initial: true) {
                            resolvedBounds = bounds
                        }
                    }
                }
            VStack(alignment: .leading) {
                // ...
            }
        }
    }
}
```

08:06 We now have an array of legend items and an array of bounds, but we don't necessarily know the association between the elements of these two arrays, especially if we're going to sort the labels by their X positions. Perhaps it makes sense to create a separate function in which we compute pairs of legend items and X positions:

```swift
struct Legend: ViewModifier {
    // ...

    func computeItems() -> [(LegendValue, x: CGFloat)] {
        

    }

    // ...
}
```

09:39 The function also takes a geometry proxy so that it can resolve the anchors of the legend items. We zip the sorted items and the `midX` positions of their resolved bounds:

```swift
struct Legend: ViewModifier {
    @State private var items: [LegendValue] = []
    @State private var resolvedBounds: [(LegendValue, x: CGFloat)] = []

    func computeItems(proxy: GeometryProxy) -> [(LegendValue, x: CGFloat)] {
        let sorted = items.sorted { $0.index < $1.index }
        let resolved = sorted.map { proxy[$0.bounds].midX }
        return Array(zip(sorted, resolved))
    }

    // ...
}
```

11:14 In the body view, we have an opportunity to simplify things. Instead of storing the legend items in an `onPreferenceChange` call and then computing X positions in an `overlay` call, we can combine these steps in one call to `overlayPreferenceValue`. This also lets us remove the `items` state property:

```swift
struct Legend: ViewModifier {
    @State private var resolvedBounds: [(LegendValue, x: CGFloat)] = []

    func body(content: Content) -> some View {
        VStack(alignment: .leading) {
            content
                .overlayPreferenceValue(LegendValue.self) { value in
                    GeometryReader { proxy in
                        Color.clear.onChange(of: value, initial: true) {
                            resolvedBounds = computeItems(items: value, proxy: proxy)
                        }
                    }
                }
            VStack(alignment: .leading) {
                // ...
            }
        }
    }
}
```

14:26 Now that we have the combined legend items and X positions, we can use them to position the labels in the legend view. Later on, we'll expand the logic to not just center labels to their views, but also check that the labels are 20 points apart.

15:41 We offset each label with the computed X position. This isn't exactly right, as it centers the leading edge of the small circle to the legend item's view. We can still adjust the offset to align the circle's center to the view, but this is a minor detail:

```swift
struct Legend: ViewModifier {
    @State private var resolvedBounds: [(LegendValue, x: CGFloat)] = []

    // ...

    func body(content: Content) -> some View {
        VStack(alignment: .leading) {
            // ...
            VStack(alignment: .leading) {
                ForEach(resolvedBounds.reversed(), id: \.0.id) { (item, x) in
                    HStack {
                        // ...
                    }
                    .offset(x: x)
                }
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/391-2.png)

## Adding Insets

16:38 In the design, there's a small difference between the line pointing at the `HStack` itself and the lines for the rectangles. The lines for the rectangles are a bit longer, so that they go past the edge of the view.

17:09 It should be simple to add a property to `LegendValue` that lets us specify a vertical inset for the line:

```swift
struct LegendValue: PreferenceKey, Equatable {
    var bounds: Anchor<CGRect>
    var yInset: CGFloat = 0
    var label: String
    var index: Int

    // ...
}
```

17:38 We also add a `yInset` parameter to the `legend` helper, and we pass its value to the `LegendValue` we propagate from this view:

```swift
extension View {
    func legend(_ label: String, index: Int, yInset: CGFloat = 0) -> some View {
        transformAnchorPreference(key: LegendValue.self, value: .bounds, transform: { previous, anchor in
            previous.append(LegendValue(bounds: anchor, yInset: yInset, label: label, index: index))
        })
    }
}
```

17:57 While we're at it, we also want to make `LegendValue` conform to `Identifiable`, using the index as the ID. This makes it explicit that the index should be unique:

```swift
struct LegendValue: PreferenceKey, Equatable, Identifiable {
    var bounds: Anchor<CGRect>
    var yInset: CGFloat = 0
    var label: String
    var index: Int

    var id: Int {
        index
    }

    // ...
}
```

18:16 We can now use the `id` property for the `ForEach` in the legend view:  

```swift
ForEach(resolvedBounds.reversed(), id: \.0.id) { (item, x) in
    // ...
}
```

18:25 We specify an inset for the blue rectangle's legend item:

```swift
Color.blue
    .legend("Blue Rectangle", index: 0, yInset: 10)
```

18:42 To make it work, we add the inset to the height of the `Rectangle` that makes up the line:

```swift
struct Legend: ViewModifier {
    // ...

    func body(content: Content) -> some View {
        VStack(alignment: .leading) {
            // ...
            VStack(alignment: .leading) {
                ForEach(resolvedBounds.reversed(), id: \.0.id) { (item, x) in
                    HStack {
                        Circle()
                            .frame(width: 3, height: 3)
                            .overlay {
                                GeometryReader { proxy in
                                    let f = proxy.frame(in: .local)
                                    let itemF = proxy[item.bounds]
                                    let height = f.midY - itemF.maxY + item.yInset
                                    Rectangle()
                                        .frame(width: 1)
                                        .frame(height: height)
                                        .offset(y: -height)
                                }
                                .frame(width: 1, height: 1)
                            }
                        Text(item.label)
                    }
                    .offset(x: x)
                }
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/391-3.png)

## Improved Layout

19:02 Let's try to finish the horizontal layout of the legend view. We add a few more legend items to work with:

```swift
struct ContentView: View {
    var body: some View {
        let spacer =  Rectangle()
            .fill(DiagonalStripes())
            .frame(width: 8)
            .border(Color.primary)

        HStack(spacing: 0) {
            Color.blue
                .legend("Blue Rectangle", index: 0, yInset: 10)
            spacer
                .legend("Spacer 1", index: 1)
            Text("Hello, world")
            spacer
                .legend("Spacer 2", index: 3)
            Color.green
                .legend("Green Rectangle", index: 4, yInset: 10)
        }
        .frame(width: 250, height: 80)
        .legend("HStack", index: 2)
        .padding(40)
        .overlay {
            RoundedRectangle(cornerRadius: 25)
                .stroke(Color.black, lineWidth: 8)
        }
        .drawLegend()
        .padding()
    }
}
```

20:45 The `computeItems` method builds up an array of combined legend items and X positions, so this is where we need to determine the positions one by one. Instead of always using the `midX` of each view's bounds, we want to start with the `midX` of the first view, and then try to place each subsequent label 20 points to the right of the preceding label. If this means a label is placed outside the bounds of its view, we go back to using the `midX`.

21:39 In code, this looks like the following. We start with the `midX` of the first view. Then we loop over the indices of the remaining resolved anchors. For each index, we check if the position with the previous index, incremented by 20 points, is within the resolved bounds. If it is, we add this position to the array. Otherwise, we append the `midX` of the bounds:

```swift
struct Legend: ViewModifier {
    @State private var resolvedBounds: [(LegendValue, x: CGFloat)] = []

    func computeItems(items: [LegendValue], proxy: GeometryProxy) -> [(LegendValue, x: CGFloat)] {
        guard !items.isEmpty else { return [] }
        let sorted = items.sorted { $0.index < $1.index }
        let resolved = sorted.map { proxy[$0.bounds] }
        var result: [CGFloat] = [resolved[0].midX]
        for idx in resolved.dropFirst().indices {
            var next = result[idx-1] + 20
            let bounds = resolved[idx]
            if next < bounds.minX || next > bounds.maxX {
                next = bounds.midX
            }
            result.append(next)
        }
        return Array(zip(sorted, result))
    }

    func body(content: Content) -> some View {
        // ...
    }
}
```

24:39 It's debatable if this results in a better layout, but at least it does what it's supposed to do:

![](https://d2sazdeahkz1yk.cloudfront.net/images/391-4.png)

24:55 It depends on the examples we want to use this view for. We can either find an algorithm that works, or just keep it manual. We could also add a horizontal offset to the `legend` API to manually position things if the automatic layout doesn't look right.

We'll just keep it this way for now, and next time, we can look into highlighting views when we hover over the legend items.
