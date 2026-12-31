00:06 Today we'll enhance our vector drawing app with the ability to snap to a grid.

## Drawing a Grid

00:20 Before we work on the actual snapping, let's focus on storing a grid size, making the grid toggleable, and drawing the grid in the background if it's turned on.

00:52 It makes sense to store the grid size in our model, i.e. the `Drawing` struct. We assign a default size of 50 by 50 points. And we make the property optional so that we can set it to `nil` to turn the grid off:

```swift
struct Drawing {
    var elements: [Element] = []
    var selection: Set<Element.ID> = []
    var grid: CGSize? = CGSize(width: 50, height: 50)

    struct Element: Identifiable {
        // ...
    }
}
```

02:04 We'll create a new shape, `GridShape`, to draw the grid. If the grid size property isn't `nil`, we add this shape to the stack of `DrawingView`, passing in the grid size, and giving the shape a stroke:

```swift
struct DrawingView: View {
    // ...

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
                .focusable()
                .opacity(0)
                .onMoveCommand(perform: { drawing.moveKeyCommand($0, shiftPressed: flags.contains(.shift)) })
                .onDeleteCommand { drawing.delete() }
            Color.white
            if let grid = drawing.grid {
                GridShape(grid: grid)
                    .stroke(lineWidth: 1)
                    .foregroundColor(Color(NSColor.windowBackgroundColor))
            }
            liveDrawing.path.stroke(Color.black, lineWidth: 2)
            Points(drawing: Binding(get: { liveDrawing }, set: { drawing = $0 }))
        }
        .gesture(
            // ...
        )
    }
}
```

03:59 We conform `GridShape` to `Shape` by implementing the `path(in:)` method. This method is called with the frame in which the grid needs to be drawn. Going from the top edge of the frame to the bottom, we draw a horizontal line at every increment of the grid's height. And then we do the same thing on the other axis to draw the grid's vertical lines:

```swift
struct GridShape: Shape {
    var grid: CGSize

    func path(in rect: CGRect) -> Path {
        Path { p in
            for y in stride(from: 0, to: rect.maxY, by: grid.height) {
                p.move(to: CGPoint(x: rect.minX, y: y))
                p.addLine(to: CGPoint(x: rect.maxX, y: y))
            }
            for x in stride(from: 0, to: rect.maxX, by: grid.width) {
                p.move(to: CGPoint(x: x, y: rect.minY))
                p.addLine(to: CGPoint(x: x, y: rect.maxY))
            }
        }
    }
}
```

06:32 When we launch the app, we notice that the stroke color is a bit too dark against the white background, so we replace `NSColor.windowBackgroundColor` with a lighter gray:

```swift
if let grid = drawing.grid {
    GridShape(grid: grid)
        .stroke(lineWidth: 1)
        .foregroundColor(Color(white: 0.9))
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/251-1.png)

## Snapping to the Grid

07:12 The grid looks good now, but there's no snapping yet. We have to touch lots of places in the app to make that work, and the first place is where we add a new point after a click. There, we need to adjust the location if it's close enough to the grid:

```swift
extension Drawing {
    // ...
    mutating func update(for state: DragGesture.Value) {
        let isDrag = state.startLocation.distance(to: state.location) > 1
        var point = state.startLocation
        if let g = grid {
            point.snap(to: g)
        }

        elements.append(Element(point: point, secondaryPoint: isDrag ? state.location : nil))
    }
    // ...
}
```

09:07 In `snap(to:)`, we compute the distance between the point's `x` position and the nearest grid line. If the distance is below 10 points, we update the point's `x` position to the grid line:

```swift
extension CGPoint {
    mutating func snap(to grid: CGSize) {
        let diffX = x.truncatingRemainder(dividingBy: grid.width)
        if diffX < 10 || grid.width - diffX < 10 {
            x = (x / grid.width).rounded() * grid.width
        }

    }
}
```

12:14 And then we need to do the same for the point's `y` position. We pull the snapping operation out into a mutating method on `CGFloat` so that we can reuse it for both axes:

```swift
extension CGFloat {
    mutating func snap(to width: CGFloat) {
        let diff = truncatingRemainder(dividingBy: width)
        if diff < 10 || width-diff < 10 {
            self = (self / width).rounded() * width
        }
    }
}

extension CGPoint {
    mutating func snap(to grid: CGSize) {
        x.snap(to: grid.width)
        y.snap(to: grid.height)
    }
}
```

13:28 Now, if we click near a grid line (or near the intersection of two lines), the newly created point snaps to the grid. The next step is to also make a point snap when we drag it around.

## Updating Points with Snapping

13:45 To make a point snap while moving it, we need to know the grid size inside the `move(to:)` method of `Drawing.Element`:

```swift
extension Drawing.Element {
    // ...
    mutating func move(to: CGPoint, grid: CGSize?) {
        var t = to
        if let g = grid {
            t.snap(to: g)
        }
        t = t.rounded()
        let diff = t - point
        point = t
        secondaryPoint = secondaryPoint.map { $0 + diff }
    }
    // ...
}
```

15:46 We also need to add a `grid` parameter to the `move(by:)` method on `Drawing.Element` so that we can pass the value on to `move(to:)`:

```swift
extension Drawing.Element {
    // ...
    mutating func move(by amount: CGPoint, grid: CGSize?) {
        move(to: point + amount, grid: grid)
    }
    // ...
}
```

16:08 Finally, `Drawing` passes its `grid` value into the above method:

```swift
extension Drawing {
    // ...
    mutating func move(by amount: CGPoint) {
        let ixs = elements.indices.filter { idx in
            selection.contains(elements[idx].id)
        }
        for ix in ixs {
            elements[ix].move(by: amount, grid: grid)
        }
    }
    // ...
}
```

16:21 Because we're constantly updating and showing the `liveDrawing` when a drag gesture is in progress, points don't just snap to the grid after we release them; we can actually see (and feel) the snapping while we move them around.

![](https://d2sazdeahkz1yk.cloudfront.net/images/251-2.png)

## Fixing Arrow Keys

16:48 There's one problem though: when a point is snapped to the grid, we can no longer move it using the arrow keys. When we press an arrow key, we try to move the selection by one point, but this puts the path point within 10 points of the grid, so it immediately snaps back.

17:13 We want to disable snapping for movements triggered from the `moveKeyCommand` method:

```swift
extension Drawing {
    // ...
    mutating func move(by amount: CGPoint, snap: Bool) {
        let ixs = elements.indices.filter { idx in
            selection.contains(elements[idx].id)
        }
        for ix in ixs {
            elements[ix].move(by: amount, grid: snap ? grid : nil)
        }
    }

    mutating func moveKeyCommand(_ direction: MoveCommandDirection, shiftPressed: Bool) {
        var point = CGPoint.zero
        let step: CGFloat = shiftPressed ? 10 : 1
        switch direction {
        case .up:
            point.y = -step
        case .down:
            point.y = step
        case .left:
            point.x = -step
        case .right:
            point.x = step
        @unknown default:
            ()
        }
        move(by: point, snap: false)
    }
    // ...
}
```

17:45 But we still allow snapping when dragging with the mouse:

```swift
struct Points: View {
    @Binding var drawing: Drawing

    var body: some View {
        let lastId = drawing.elements.last?.id
        ForEach(Array(zip(drawing.elements, drawing.elements.indices)), id: \.0.id) { pair in
            let element = pair.0
            let id = element.id
            let selected = drawing.selection.contains(id)
            let drawControlPoints = (id == lastId && drawing.selection.isEmpty) || selected
            PathPoint(element: $drawing.elements[pair.1], selected: selected, drawControlPoints: drawControlPoints, select: { exclusive in
                drawing.select(id, exclusive: exclusive)
            }, move: { to in
                let rel = to - element.point
                drawing.move(by: rel, snap: true)
            })
        }
    }
}
```

## Snapping Control Points

18:08 The last thing we need to do is make control points snap to the grid. The methods on `Drawing.Element` that move the two control points need to receive the grid size to add the snapping:

```swift
extension Drawing.Element {
    // ...
    mutating func moveControlPoint1(to: CGPoint, grid: CGSize?, option: Bool) {
        var t = to
        if let g = grid {
            t.snap(to: g)
        }
        t = t.rounded()
        if option || _primaryPoint != nil {
            _primaryPoint = t
        } else {
            secondaryPoint = t.mirrored(relativeTo: point)
        }
    }

    mutating func moveControlPoint2(to: CGPoint, grid: CGSize?, option: Bool) {
        var t = to
        if let g = grid {
            t.snap(to: g)
        }
        t = t.rounded()
        if option && _primaryPoint == nil {
            _primaryPoint = secondaryPoint?.mirrored(relativeTo: point)
        }
        secondaryPoint = t
    }
    // ...
}
```

19:56 The `PathPoint` view now needs a `grid` property so that it can pass the grid size to the two methods above:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    var selected: Bool
    var drawControlPoints: Bool
    var grid: CGSize?
    var select: (_ exclusively: Bool) -> ()
    var move: (CGPoint) -> ()

    func pathPoint(at: CGPoint) -> some View {
        // ...
    }

    func controlPoint(at: CGPoint, move: @escaping (CGPoint, _ option: Bool) -> ()) -> some View {
        // ...
    }

    var body: some View {
        if let cp = element.controlPoints, drawControlPoints {
            Path { p in
                p.move(to: cp.0)
                p.addLine(to: element.point)
                p.addLine(to: cp.1)
            }.stroke(Color.gray)
            controlPoint(at: cp.0) { p, option in
                element.moveControlPoint1(to: p, grid: grid, option: option)
            }
            controlPoint(at: cp.1) { p, option in
                element.moveControlPoint2(to: p, grid: grid, option: option)
            }
        }
        pathPoint(at: element.point)
    }
}
```

20:32 One level up, in the `Points` view — where `PathPoint` views are created — we pass in the grid size of the `Drawing`:

```swift
struct Points: View {
    @Binding var drawing: Drawing

    var body: some View {
        let lastId = drawing.elements.last?.id
        ForEach(Array(zip(drawing.elements, drawing.elements.indices)), id: \.0.id) { pair in
            let element = pair.0
            let id = element.id
            let selected = drawing.selection.contains(id)
            let drawControlPoints = (id == lastId && drawing.selection.isEmpty) || selected
            PathPoint(element: $drawing.elements[pair.1], selected: selected, drawControlPoints: drawControlPoints, grid: drawing.grid, select: { exclusive in
                drawing.select(id, exclusive: exclusive)
            }, move: { to in
                let rel = to - element.point
                drawing.move(by: rel, snap: true)
            })
        }
    }
}
```

20:47 Control points now also snap to the grid when we drag them around, but they don't when we first create them. We create a control point in the drag gesture that adds a new point to the path — here we need to give `secondaryPoint` the same treatment as `point`:

```swift
extension Drawing {
    // ...
    mutating func update(for state: DragGesture.Value) {
        let isDrag = state.startLocation.distance(to: state.location) > 1
        var point = state.startLocation
        var secondary = isDrag ? state.location : nil
        if let g = grid {
            point.snap(to: g)
            secondary?.snap(to: g)
        }

        elements.append(Element(point: point, secondaryPoint: secondary))
    }
    // ...
}
```

22:13 Now everything snaps to the grid. It would make sense to add a menu option to toggle the grid on and off, and then we should also change the way we store the grid size. By replacing the optional grid size with the combination of a Boolean and a non-optional grid size, the grid may be disabled, while the grid size stays around for when the grid is reenabled. Let's look at this next time.
