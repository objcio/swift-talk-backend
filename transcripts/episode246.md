00:06 In the current version of our path drawing app, we can append segments to the path, but we can't edit the path points that are already added to the path. The challenge in editing a point, e.g. moving it to another location, is that each point influences both segments it touches:

![](https://d2sazdeahkz1yk.cloudfront.net/images/246-1.png)

01:02 If we first draw a curve and then click to add a third point to the path, the app creates a smooth transition through the middle point. If we drag the middle path point around, we expect its two control points to move along with it. And since the second control point is also used for the next path segment, we also have to update that segment as well. Our code is already getting pretty difficult to read, and adding the editing behavior can make it even messier.

## Changing the Model

02:16 But we can improve this by changing our model. Currently, there's a discrepancy between our UI and the data model. The UI focuses more on the points and their control points, and not so much on the segments between the points, while our model consists of the path's elements, which describe the segments between the points. 

02:44 We can change our data structure to model the user's input more directly by recording clicks and drags. From this information, we can generate a path. This makes it easier to edit the underlying data of a path.

03:46 So, instead of working with a `Path`, we write a new type, `Drawing`. The elements of a `Drawing` each store a point (where we click or start dragging) and an optional secondary point (where we drag to):

```swift
struct Drawing {
    var elements: [Element] = []
    
    struct Element {
        var point: CGPoint
        var secondaryPoint: CGPoint?
    }
}
```

04:57 In an extension, we write a computed property that will come in handy later on when we need the two control points of an element. As long as we can't change individual control points, we can compute both by mirroring the element's secondary point:

```swift
extension Drawing.Element {
    var controlPoints: (CGPoint, CGPoint)? {
        guard let s = secondaryPoint else { return nil }
        return (s.mirrored(relativeTo: point), s)
    }
}
```

06:21 Then we want to generate a path from a `Drawing`. The logic for constructing a path is very similar to what we did in the `Path.update(for:)` extension we wrote earlier. If the drawing is empty, we can immediately return an empty path. Otherwise, we move the path to the first element, and we loop over the remaining elements to append path segments. We keep track of the previous element's outgoing control point to know if we should add a line, a curve, or a quad curve:

```swift
extension Drawing {
    var path: Path {
        var result = Path()
        guard let f = elements.first else { return result }
        result.move(to: f.point)
        var previousControlPoint: CGPoint? = nil
        
        for element in elements.dropFirst() {
            // add segment...

            previousControlPoint = element.secondaryPoint
        }
        return result
    }
}
```

08:08 Let's first think of the case where we don't have an outgoing control point from the previous element. If the current element also has control points, we use the first one to add a quad curve. Otherwise, we add a line to the path:

```swift
extension Drawing {
    var path: Path {
        var result = Path()
        guard let f = elements.first else { return result }
        result.move(to: f.point)
        var previousControlPoint: CGPoint? = nil
        
        for element in elements.dropFirst() {
            if let previousCP = previousControlPoint {
                
            } else {
                if let mirrored = element.controlPoints?.0 {
                    result.addQuadCurve(to: element.point, control: mirrored)
                } else {
                    result.addLine(to: element.point)
                }
            }
            previousControlPoint = element.secondaryPoint
        }
        return result
    }
}
```

09:38 In case we do have an outgoing control point of the previous element, we need to use it as the first control point of a cubic curve. The curve's second control point comes from the current drawing element — if this element also has control points, we use the primary one. Otherwise, we fall back to the element's `point` value:

```swift
extension Drawing {
    var path: Path {
        var result = Path()
        guard let f = elements.first else { return result }
        result.move(to: f.point)
        var previousControlPoint: CGPoint? = nil
        
        for element in elements.dropFirst() {
            if let previousCP = previousControlPoint {
                if let mirrored = element.controlPoints?.0 {
                    result.addCurve(to: element.point, control1: previousCP, control2: mirrored)
                } else {
                    result.addCurve(to: element.point, control1: previousCP, control2: element.point)
                }
            } else {
                if let mirrored = element.controlPoints?.0 {
                    result.addQuadCurve(to: element.point, control: mirrored)
                } else {
                    result.addLine(to: element.point)
                }
            }
            previousControlPoint = element.secondaryPoint
        }
        return result
    }
}
```

11:06 Since we call `addCurve` in both branches of the last code snippet, we can rewrite it in a simpler way using the ternary operator:

```swift
extension Drawing {
    var path: Path {
        var result = Path()
        guard let f = elements.first else { return result }
        result.move(to: f.point)
        var previousControlPoint: CGPoint? = nil
        
        for element in elements.dropFirst() {
            if let previousCP = previousControlPoint {
                let cp2 = element.controlPoints?.0 ?? element.point
                result.addCurve(to: element.point, control1: previousCP, control2: cp2)
            } else {
                if let mirrored = element.controlPoints?.0 {
                    result.addQuadCurve(to: element.point, control: mirrored)
                } else {
                    result.addLine(to: element.point)
                }
            }
            previousControlPoint = element.secondaryPoint
        }
        return result
    }
}
```

## Updating the Views

11:47 We'll need to update a `Drawing` value with an ongoing gesture, so we move the `update` method we wrote on `Path` to work on `Drawing`, and we can simplify it a lot. We only need to append a new element to the drawing, while checking if the gesture is a click or a drag, to set the element's secondary point to the appropriate value:

```swift
extension Drawing {
    mutating func update(for state: DragGesture.Value) {
        let isDrag = state.startLocation.distance(to: state.location) > 1
        elements.append(Element(point: state.startLocation, secondaryPoint: isDrag ? state.location : nil))
    }
}
```

13:31 In `DrawingView`, we now store a `Drawing` instead of a `Path`. We also replace the `livePath` property with a `liveDrawing` property:

```swift
struct DrawingView: View {
    @State var drawing = Drawing()
    @GestureState var currentDrag: DragGesture.Value? = nil
    
    var liveDrawing: Drawing {
        var copy = drawing
        if let state = currentDrag {
            copy.update(for: state)
        }
        return copy
    }
    
    // ...
}
```

13:59 In the view's body, we need a path for drawing and passing to the `Points` view, and we get this path from the live drawing:

```swift
struct DrawingView: View {
    // ...
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
            liveDrawing.path.stroke(Color.black, lineWidth: 2)
            Points(path: liveDrawing.path)
        }.gesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .local)
                .updating($currentDrag, body: { (value, state, _) in
                    state = value
                })
                .onEnded { state in
                    drawing.update(for: state)
                }
        )
    }
}
```

14:40 If we change the `Points` view to take a `Drawing` instead of a `Path`, we can simplify things even further down the view tree:

```swift
struct DrawingView: View {
    // ...
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
            liveDrawing.path.stroke(Color.black, lineWidth: 2)
            Points(drawing: liveDrawing)
        }.gesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .local)
                .updating($currentDrag, body: { (value, state, _) in
                    state = value
                })
                .onEnded { state in
                    drawing.update(for: state)
                }
        )
    }
}
```

```swift
struct Points: View {
    var drawing: Drawing
    var body: some View {
        ForEach(drawing.elements) { element in
            PathPoint(element: element)
        }
    }
}
```

15:02 To use the drawing's elements in a `ForEach`, we need to conform `Drawing.Element` to `Identifiable`. This will also be helpful later on when we're going to edit individual elements:

```swift
struct Drawing {
    var elements: [Element] = []
    
    struct Element: Identifiable {
        let id = UUID()
        var point: CGPoint
        var secondaryPoint: CGPoint?
    }
}
```

15:43 The `PathPoint` view now draws a `Drawing.Element`, which means we can get rid of a large switch statement used to draw various types of path elements:

```swift
struct PathPoint: View {
    var element: Drawing.Element
    
    func pathPoint(at: CGPoint) -> some View {
        // ...
    }

    func controlPoint(at: CGPoint) -> some View {
        // ...
    }

    var body: some View {
        if let cp = element.controlPoints {
            Path { p in
                p.move(to: cp.0)
                p.addLine(to: element.point)
                p.addLine(to: cp.1)
            }.stroke(Color.gray)
            controlPoint(at: cp.0)
            controlPoint(at: cp.1)
        }
        pathPoint(at: element.point)
    }
}
```

## Editing Path Points

17:11 To make a path point editable, we prefer to set up a drag gesture inside the point view directly. To allow the `PathPoint` view to change the point's position, we need to pass it a binding to a drawing element:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    
    // ...
}
```

17:52 That means the `Points` view also needs a binding to a drawing:

```swift
struct Points: View {
    @Binding var drawing: Drawing
    // ...
}
```

18:02 And to create a binding to each drawing's element, we zip the elements with their indices. By zipping, we can reference the element's `id` property to make the `ForEach` work, and we can use the element's index to subscript into the drawing binding:

```swift
struct Points: View {
    @Binding var drawing: Drawing
    var body: some View {
        ForEach(Array(zip(drawing.elements, drawing.elements.indices)), id: \.0.id) { element in
            PathPoint(element: $drawing.elements[element.1])
        }
    }
}
```

19:20 In `DrawingView`, we now need to construct a binding to the live drawing that we can pass into the `Points` view:

```swift
struct DrawingView: View {
    @State var drawing = Drawing()
    @GestureState var currentDrag: DragGesture.Value? = nil
    
    var liveDrawing: Drawing {
        var copy = drawing
        if let state = currentDrag {
            copy.update(for: state)
        }
        return copy
    }
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
            liveDrawing.path.stroke(Color.black, lineWidth: 2)
            Points(drawing: Binding(get: { liveDrawing }, set: { drawing = $0 }))
        }.gesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .local)
                .updating($currentDrag, body: { (value, state, _) in
                    state = value
                })
                .onEnded { state in
                    drawing.update(for: state)
                }
        )
    }
}
```

20:12 With access to a binding, the `PathPoint` view can add a drag gesture with an `onChanged` callback to move the path point:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    
    func pathPoint(at: CGPoint) -> some View {
        Circle()
            .stroke(Color.black)
            .background(Circle().fill(Color.white))
            .padding(2)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
            .gesture(
                DragGesture(minimumDistance: 0, coordinateSpace: .local)
                    .onChanged { state in
                        element.move(to: state.location)
                    }
            )
    }

    // ...
}
```

21:26 We keep the logic of moving a point inside our model layer by writing a mutating method on `Drawing.Element`. This method moves the element's point and its secondary point:

```swift
extension Drawing.Element {
    mutating func move(to: CGPoint) {
        let diff = to - point
        point = to
        secondaryPoint = secondaryPoint.map { $0 + diff }
    }
}
```

## Dragging Control Points

22:56 We also add drag gestures to the two control point views:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    
    // ...

    var body: some View {
        if let cp = element.controlPoints {
            Path { p in
                p.move(to: cp.0)
                p.addLine(to: element.point)
                p.addLine(to: cp.1)
            }.stroke(Color.gray)
            controlPoint(at: cp.0)
                .gesture(
                    DragGesture(minimumDistance: 0, coordinateSpace: .local)
                        .onChanged { state in
                            element.moveControlPoint1(to: state.location)
                        }
                )
            controlPoint(at: cp.1)
                .gesture(
                    DragGesture(minimumDistance: 0, coordinateSpace: .local)
                        .onChanged { state in
                            element.moveControlPoint2(to: state.location)
                        }
                )
        }
        pathPoint(at: element.point)
    }
}
```

24:10 Again, we implement the mutating methods in the model. This way, the view doesn't need to know that the primary control point is currently just a mirrored copy of the secondary control point:

```swift
extension Drawing.Element {
    // ...
    
    mutating func moveControlPoint1(to: CGPoint) {
        secondaryPoint = to.mirrored(relativeTo: point)
    }
    
    mutating func moveControlPoint2(to: CGPoint) {
        secondaryPoint = to
    }
}
```

## Discussion

25:14 The data structure change is key to keeping our code understandable. In preparing this series, we also tried to implement the same editing feature using `Path` directly, and that resulted in difficult-to-understand code. By working with the intermediate `Drawing` type, we've made it trivial to edit path points and their control points.

25:40 On top of that, it should now also be easy to implement other features, like dragging control points independently from each other and double-clicking to remove the control points from a path point. We'll look at these things next time.
