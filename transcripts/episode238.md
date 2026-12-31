00:06 Today we'll add support for flexible columns to our vertical grid view. 

The grid's columns will no longer be implicitly fixed size, so our first step is changing the `columns` property to store more than just `CGFloat`s. Instead, we store values of an enum we borrow from SwiftUI — `GridItem.Size` — which has cases for fixed, adaptive, and flexible items:

```swift
struct VGrid: BuiltinView, View_ {
    var columns: [GridItem.Size]
    var content: [AnyView_]

    // ...
}
```

00:51 We also update our sample view to use the updated `columns` type:

```swift
var sample: some View_ {
    VGrid(columns: [.fixed(100), .fixed(200)], content: [
        // ...
    ])
    .border(Color_.blue)
    .frame(width: width, height: 200)
    .border(Color_.red)
}
```

## Computing Column Widths

00:57 Calculating the grid's total width is now less straightforward than simply adding up column widths. The algorithm to do this works similar to how `VStack` lays out its subviews: we take the proposed size, reserve space for the fixed columns, and then calculate the width for each flexible column.

02:05 We'll implement a helper method that converts the column information into concrete width values. This helper is called from both the `size` and the `render` method:

```swift
struct VGrid: BuiltinView, View_ {
    var columns: [GridItem.Size]
    var content: [AnyView_]
    
    func layoutColumns(_ width: CGFloat) -> [CGFloat] {
        
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        let columnWidths = layoutColumns(proposed.orDefault.width)
        let width = columnWidths.reduce(0, +)
        var remainingViews = content
        var height: CGFloat = 0
        while !remainingViews.isEmpty {
            let lineViews = remainingViews.prefix(columns.count)
            remainingViews.removeFirst(lineViews.count)
            var lineHeight: CGFloat = 0
            for (column, view) in zip(columnWidths, lineViews) {
                lineHeight = max(lineHeight, view.size(proposed: ProposedSize(width: column, height: nil)).height)
            }
            height += lineHeight
        }
        return CGSize(width: max(proposed.orDefault.width, width), height: height)
    }
    
    func render(context: RenderingContext, size: CGSize) {
        let columnWidths = layoutColumns(size.width)
        var remainingViews = content
        var offsetY: CGFloat = 0
        while !remainingViews.isEmpty {
            var offsetX: CGFloat = 0
            let lineViews = remainingViews.prefix(columnWidths.count)
            remainingViews.removeFirst(lineViews.count)
            var lineHeight: CGFloat = 0
            for (column, view) in zip(columnWidths, lineViews) {
                lineHeight = max(lineHeight, view.size(proposed: ProposedSize(width: column, height: nil)).height)
            }
            for (column, view) in zip(columnWidths, lineViews) {
                let childSize = view.size(proposed: ProposedSize(width: column, height: lineHeight))
                context.saveGState()
                context.translateBy(x: offsetX, y: offsetY)
                view.render(context: context, size: childSize)
                context.restoreGState()
                offsetX += childSize.width
            }
            offsetY += lineHeight
        }
    }
    
    // ...
}
```

03:30 In the computed property `swiftUI`, we convert the `GridItem.Size` values into grid items for the `LazyVGrid`:

```swift
struct VGrid: BuiltinView, View_ {
    var columns: [GridItem.Size]
    var content: [AnyView_]
    
    // ...
    
    var swiftUI: some View {
        let items = columns.map { GridItem($0, spacing: 0, alignment: .leading)}
        return LazyVGrid(columns: items, alignment: .leading, spacing: 0, pinnedViews: []) {
            ForEach(content.indices, id: \.self) { idx in
                content[idx].swiftUI
            }
        }
    }
}
```

03:57 Let's implement `layoutColumns`. We want to reserve space for fixed-width columns, so we sort the indices of the `columns` array so that fixed-width columns are handled first, and flexible columns are handled last. By sorting the indices instead of the actual values, we preserve the order of the values in the `columns` array:

```swift
func layoutColumns(_ width: CGFloat) -> [CGFloat] {
    var remainingIndices = columns.indices.sorted { ix1, ix2 in
        if case .fixed = columns[ix1] { return true }
        if case .fixed = columns[ix2] { return false }
        return ix1 < ix2
    }
    
}
```

05:53 We prepopulate the result array with a zero for each column:

```swift
func layoutColumns(_ width: CGFloat) -> [CGFloat] {
    var remainingIndices = columns.indices.sorted { ix1, ix2 in
        if case .fixed = columns[ix1] { return true }
        if case .fixed = columns[ix2] { return false }
        return ix1 < ix2
    }
    var result: [CGFloat] = Array(repeating: 0, count: columns.count)
    
    return result
}
```

06:49 Now we can go over each column in order of the sorted indices and assign a portion of the proposed width to it. Similar to how `HStack` does it, we divide the remaining space over the remaining columns. For fixed-size columns, we ignore the proposed width and use the column's fixed width. For flexible columns, we clamp the proposed width between the column's minimum and maximum constraints:

```swift
func layoutColumns(_ width: CGFloat) -> [CGFloat] {
    var remainingIndices = columns.indices.sorted { ix1, ix2 in
        if case .fixed = columns[ix1] { return true }
        if case .fixed = columns[ix2] { return false }
        return ix1 < ix2
    }
    var result: [CGFloat] = Array(repeating: 0, count: columns.count)
    var remainingWidth = width
    while !remainingIndices.isEmpty {
        let proposed = remainingWidth / CGFloat(remainingIndices.count)
        let idx = remainingIndices.removeFirst()
        let columnWidth: CGFloat
        switch columns[idx] {
        case let .fixed(width): columnWidth = width
        case let .flexible(minimum, maximum): columnWidth = min(max(minimum, proposed), maximum)
        case let .adaptive(minimum, maximum): fatalError()
        @unknown default: fatalError()
        }
        result[idx] = columnWidth
        remainingWidth -= columnWidth
    }
    return result
}
```

10:40 After we compute a column's width, we store it in the result array, and we subtract it from the remaining width.

## Results

11:06 Let's give this a try by adding a flexible column to our sample view:

```swift
var sample: some View_ {
    VGrid(columns: [.flexible(minimum: 100, maximum: 200), .fixed(100), .fixed(200)], content: [
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.red)
                .measured
        ),
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.green)
                .frame(minHeight: 50)
                .measured
        ),
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.yellow)
                .measured
        ),
    ])
    .border(Color_.blue)
    .frame(width: width, height: 200)
    .border(Color_.red)
}
```

12:03 Our `VGrid` implementation produces the same layout as SwiftUI's version. If the proposed size is small, the flexible column uses its minimum width. As we increase the proposed width, the column grows until it hits its maximum:

![](https://d2sazdeahkz1yk.cloudfront.net/images/238-1.png)

12:50 We now understand that the minimum and maximum values of a flexible column are used to clamp the width that's available to the column. And the available width is calculated by dividing the remaining width by the remaining columns.

13:22 If there are multiple flexible columns, their order matters:

```swift
var sample: some View_ {
    VGrid(columns: [.fixed(100),
                    .flexible(minimum: 100, maximum: 200),
                    .flexible(minimum: 10, maximum: 50)], content: [
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.red)
                .measured
        ),
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.green)
                .frame(minHeight: 50)
                .measured
        ),
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.yellow)
                .measured
        ),
    ])
    .border(Color_.blue)
    .frame(width: width, height: 200)
    .border(Color_.red)
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/238-2.png)

14:37 Let's assume the grid view is proposed a width of 50 points. Starting with the fixed column, we subtract 100 points, which leaves us with -50 — a negative value for the remaining width. This causes the flexible columns to be clamped to their minimal widths (10 and 100 points respectively), so the grid view reports its total width as 210 points.

15:33 In the render pass, the fixed column takes up 100 points, so 110 points remain. Half of this remainder, 55 points, is offered to the second column, which becomes its maximum width of 50 points. The remainder for the third column is now 60 points, but its minimum width is 100 points, so the grid view becomes wider than the proposed size.

16:30 If we want to understand SwiftUI's layout system, it's important to remember the two-step process of first calculating a view's size and then rendering it. And like in the above case, the order in which we define elements can matter a lot: the sequence in which flexible columns are laid out determines the size they can become.

## Adaptive Columns

17:37 An adaptive column behaves a lot like a flexible column without any constraints — it adopts the size that's proposed to it. But then it also tries to fit in as many subcolumns as possible based on its minimum size. We discussed this behavior more in depth in our [SwiftUI's Grid Views](https://www.objc.io/blog/2020/11/23/grid-layout/) blog post.

18:35 Along with adaptive columns, we also skipped over the spacing and alignment properties of the grid view. But it's pretty obvious how these properties would affect the layout.
