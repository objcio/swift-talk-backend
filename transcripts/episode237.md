00:06 We'll implement one last SwiftUI view in this series: the grid view. Grid views come in a horizontal or vertical variant, and we'll be implementing the vertical one. 

00:29 When configuring a vertical grid view, SwiftUI lets us specify not only the number, but also the type of columns we want. These can be fixed, flexible, or adaptive columns. Fixed columns are always given the fixed width they specify. Flexible columns are constrained between a minimum and maximum width. Adaptive columns have no width constraints, but they create additional subcolumns if there's enough space in the grid view.

01:05 Another interesting aspect we'll see is that the vertical grid view only proposes a height to its content views — it doesn't consult the content views for their widths. The grid's horizontal layout is based solely on the information from the columns specification.

01:45 We'll need two episodes to implement the grid view. Today we'll start with the basic infrastructure by building a grid with fixed-width columns.

## Grid View

02:06 We first create a new file, and we set up the skeleton of the grid view:

```swift
struct VGrid: BuiltinView, View_ {

    func size(proposed: ProposedSize) -> CGSize {
        return .zero
    }
    
    func render(context: RenderingContext, size: CGSize) {
        
    }
    
    func customAlignment(for alignment: HorizontalAlignment_, in size: CGSize) -> CGFloat? {
        return nil
    }
    
    var layoutPriority: Double { 0 }
    
    var swiftUI: some View {
        
    }
}
```

03:27 A vertical grid in SwiftUI has a `columns` property, which is an array of `GridItem`s. Each grid item contains all the information about a single column: its type, spacing, and alignment. For now, we'll ignore spacing and alignment and only support fixed columns. So all we need is an array of `CGFloat`s to represent the configuration of fixed-width columns:

```swift
struct VGrid: BuiltinView, View_ {
    var columns: [CGFloat]
    
    // ...
}

```

04:24 We also need a property for the grid's content. SwiftUI uses a view builder to construct the content, but for this demo, it's easier to pass the content views in as an array of `AnyView_`s, just like we do in our [`HStack` implementation](https://talk.objc.io/episodes/S01E231-hstack-with-fixed-views):

```swift
struct VGrid: BuiltinView, View_ {
    var columns: [CGFloat]
    var content: [AnyView_]
    
    // ...
}
```

04:54 The `swiftUI` property needs to return the SwiftUI version of the grid view — i.e. a `LazyVGrid`. For this, we convert the fixed widths of the `columns` property into `GridItem` values, and we choose zero spacing and leading alignment for both the grid items and the grid itself:

```swift
struct VGrid: BuiltinView, View_ {
    var columns: [CGFloat]
    var content: [AnyView_]
    
    // ...
    
    var swiftUI: some View {
        let items = columns.map { GridItem(.fixed($0), spacing: 0, alignment: .leading)}
        return LazyVGrid(columns: items, alignment: .leading, spacing: 0, pinnedViews: []) {
            ForEach(content.indices, id: \.self) { idx in
                content[idx].swiftUI
            }
        }
    }
}
```

## Grid Size

06:22 Next, we have to implement `size` by computing the grid view's size based on the size proposed to it. Since we only have fixed-sized columns without spacing, the grid's width is equal to the sum of the column widths:

```swift
struct VGrid: BuiltinView, View_ {
    var columns: [CGFloat]
    var content: [AnyView_]
    
    func size(proposed: ProposedSize) -> CGSize {
        let width = columns.reduce(0, +)
        
    }
    
    // ...
}
```

06:58 To find the grid's height, we have to add up the heights of all lines, where each line takes on the height of its tallest view. So, we have to group the views of each line and propose a size to these views. The size we propose to a view uses the width of the column the view will be in, and we propose `nil` for the height:

```swift
struct VGrid: BuiltinView, View_ {
    var columns: [CGFloat]
    var content: [AnyView_]
    
    func size(proposed: ProposedSize) -> CGSize {
        let width = columns.reduce(0, +)
        var remainingViews = content
        var height: CGFloat = 0
        while !remainingViews.isEmpty {
            let lineViews = remainingViews.prefix(columns.count)
            remainingViews.removeFirst(lineViews.count)
            var lineHeight: CGFloat = 0
            for (column, view) in zip(columns, lineViews) {
                lineHeight = max(lineHeight, view.size(proposed: ProposedSize(width: column, height: nil)).height)
            }
            height += lineHeight
        }
        return CGSize(width: width, height: height)
    }
    
    // ...
}
```

10:40 We aren't yet rendering the grid view, but we can already check to see if the size is computed correctly by creating a sample grid view and running the app:

```swift
var sample: some View_ {
    VGrid(columns: [100, 200], content: [
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.red)
                .measured
        ),
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.green)
                .frame(minWidth: 74)
                .measured
        ),
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.yellow)
                .frame(maxWidth: 23)
                .measured
        ),
    ])
    .border(Color_.blue)
    .frame(width: width, height: 200)
    .border(Color_.red)
}
```

11:31 The blue border around our grid view matches up with the border around SwiftUI's version. The rectangles in the grid view get the default height of 10 points, but we can see what happens if we constrain one of the rectangles to have a minimum height of 50 points:

```swift
var sample: some View_ {
    VGrid(columns: [100, 200], content: [
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.red)
                .measured
        ),
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.green)
                .frame(minWidth: 74, minHeight: 50)
                .measured
        ),
        AnyView_(
            Rectangle_()
                .foregroundColor(Color_.yellow)
                .frame(maxWidth: 23)
                .measured
        ),
    ])
    .border(Color_.blue)
    .frame(width: width, height: 200)
    .border(Color_.red)
}
```

11:57 Now the line containing the green rectangle gets a height of 50 points, whereas the second line's height is still 10 points because that's the maximum height of its views:

![](https://d2sazdeahkz1yk.cloudfront.net/images/237-1.png)

## Rendering the Grid

12:18 Finally, we have to render the grid view. In the example above, we see that the red rectangle gets the same height as the green rectangle, which indicates that the grid first calculates each line's height and then proposes that height to the views on that line. This means we need to know the height of the line a view is on before we can render the view.

12:59 We loop over each line's views to compute the line's height in the same way as we do in the `size` method. We keep a running `offsetY` variable, which we can update with each line's height after having laid out the line, as well as an `offsetX` variable to keep track of the position for each view on a single line:

```swift
struct VGrid: BuiltinView, View_ {
    var columns: [CGFloat]
    var content: [AnyView_]
    
    // ...
    
    func render(context: RenderingContext, size: CGSize) {
        var remainingViews = content
        var offsetY: CGFloat = 0
        while !remainingViews.isEmpty {
            var offsetX: CGFloat = 0
            let lineViews = remainingViews.prefix(columns.count)
            remainingViews.removeFirst(lineViews.count)
            var lineHeight: CGFloat = 0
            for (column, view) in zip(columns, lineViews) {
                lineHeight = max(lineHeight, view.size(proposed: ProposedSize(width: column, height: nil)).height)
            }
            
            offsetY += lineHeight
        }
    }
    
    // ...
}
```

14:35 And then we loop over the same views again, this time asking each view for its size given the column's width and the line's height, and rendering the view at that size. We also translate the context to render the view at the correct `x` position:

```swift
struct VGrid: BuiltinView, View_ {
    var columns: [CGFloat]
    var content: [AnyView_]
    
    // ...
    
    func render(context: RenderingContext, size: CGSize) {
        var remainingViews = content
        var offsetY: CGFloat = 0
        while !remainingViews.isEmpty {
            var offsetX: CGFloat = 0
            let lineViews = remainingViews.prefix(columns.count)
            remainingViews.removeFirst(lineViews.count)
            var lineHeight: CGFloat = 0
            for (column, view) in zip(columns, lineViews) {
                lineHeight = max(lineHeight, view.size(proposed: ProposedSize(width: column, height: nil)).height)
            }
            for (column, view) in zip(columns, lineViews) {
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

16:31 When we run the app, we can see the grid's subviews being rendered. Our implementation produces the same layouts as SwiftUI does, except when the proposed width is larger than needed by the grid. In SwiftUI, the grid view adopts the maximum of the proposed width and the total width of its columns. We update our implementation to do the same:

```swift
struct VGrid: BuiltinView, View_ {
    // ...

    func size(proposed: ProposedSize) -> CGSize {
        let width = columns.reduce(0, +)
        var remainingViews = content
        var height: CGFloat = 0
        while !remainingViews.isEmpty {
            // ...
        }
        return CGSize(width: max(proposed.orDefault.width, width), height: height)
    }
    
    // ...
}
```

## To Be Continued

18:14 Next time, we'll add support for columns other than fixed ones. For this, we'll replace the `CGFloat` array with grid items, and then we'll look into how the grid view computes a column layout based on these items.
