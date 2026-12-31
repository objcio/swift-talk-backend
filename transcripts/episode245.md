00:06 In [the previous episode](https://talk.objc.io/episodes/S01E244-swiftui-path-builder-detecting-taps), we started building a SwiftUI path editor. So far, we can only draw line segments, but today we want to make it possible to draw curves as well.

00:25 Currently, we add a line to our path after each click. But we now have to distinguish between clicks and drags. To draw a curve, we'll place a path point at the starting position of a drag gesture and a control point at its ending position. This follows the conventional way of drawing a path that's also seen in tools like Sketch and Adobe Illustrator.

## Drawing Curves

01:08 We're already using a drag gesture to detect clicks, so when this gesture ends, we should check if the user has dragged farther than a certain minimum distance to determine whether the gesture is a click or a drag. It would be nice if we didn't have to implement this logic and the system would tell us if the user is clicking or dragging, but unfortunately, SwiftUI doesn't give us this information (yet). 

02:23 If we detect a drag, we add a quadratic Bézier curve (quad curve) to the path, using the gesture's start location — i.e. where the user clicks — as the curve's end point, and the gesture's end location — i.e. where the drag is released — as the curve's control point:

```swift
struct Drawing: View {
    @State var path = Path()
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
            path.stroke(Color.black, lineWidth: 2)
            Points(path: path)
        }
        .gesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .local)
                .onEnded { state in
                    if path.isEmpty {
                        path.move(to: state.startLocation)
                    } else {
                        let isDrag = state.startLocation.distance(to: state.location) > 1
                        if isDrag {
                            path.addQuadCurve(to: state.startLocation, control: state.location)
                        } else {
                            path.addLine(to: state.startLocation)
                        }
                    }
                }
        )
    }
}
```

02:44 The `distance(to:)` method called above is one of the `CGPoint` helpers we copied into the project to enable us to easily subtract, add up, and calculate the distance between two points.

03:23 Now when we click and drag, a quad curve segment is appended to the path. But the curve bends in the opposite direction from what we expect. We get more intuitive and conventional behavior if we mirror the control point in relation to the path point:

```swift
let control = state.location.mirrored(relativeTo: state.startLocation)
path.addQuadCurve(to: state.startLocation, control: control)
```

05:10 We write a function, `mirrored`, that computes the vector from the `self` point to the point `p` — in which we want to mirror `self` — and subtracts this vector from `self` to find the mirrored point:

```swift
extension CGPoint {
    func mirrored(relativeTo p: CGPoint) -> CGPoint {
        let relative = self - p
        return p - relative
    }
}
```

06:20 Now the quad curve bends how we expect when we're drawing the path. But it's hard to follow what's going on without seeing the new curve appear before the drag gesture ends. So we'll need to draw the path points and control points of curved segments, and we also want to see live updates to the path during a drag gesture.

## Drawing Control Points

06:35 Let's first draw the points of the path's quad curve elements. In the `PathPoint` view, we pull the point drawing code out to a function that can be used both for line and curve elements:

```swift
struct PathPoint: View {
    var element: Path.Element
    
    func pathPoint(at: CGPoint) -> some View {
        Circle()
            .stroke(Color.black)
            .background(Circle().fill(Color.white))
            .padding(2)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
    }

    var body: some View {
        switch element {
        case let .line(point),
             let .move(point):
            pathPoint(at: point)
        case let .quadCurve(to, control):
            pathPoint(at: to)
        default:
            EmptyView()
        }
    }
}
```

07:52 We also draw the curve's control point and its mirrored version using a smaller rounded rectangle to differentiate these points from path points:

```swift
struct PathPoint: View {
    // ...

    func controlPoint(at: CGPoint) -> some View {
        RoundedRectangle(cornerRadius: 2)
            .stroke(Color.black)
            .background(RoundedRectangle(cornerRadius: 2).fill(Color.white))
            .padding(4)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
    }

    var body: some View {
        switch element {
        case let .line(point),
             let .move(point):
            pathPoint(at: point)
        case let .quadCurve(to, control):
            let mirrored = control.mirrored(relativeTo: to)
            pathPoint(at: to)
            controlPoint(at: control)
            controlPoint(at: mirrored)
        default:
            EmptyView()
        }
    }
}
```

09:25 Finally, we draw a path from the control point to the path point, and from the path point to the mirrored control point:

```swift
struct PathPoint: View {
    // ...

    var body: some View {
        switch element {
        case let .line(point),
             let .move(point):
            pathPoint(at: point)
        case let .quadCurve(to, control):
            let mirrored = control.mirrored(relativeTo: to)
            Path { p in
                p.move(to: control)
                p.addLine(to: to)
                p.addLine(to: mirrored)
            }.stroke(Color.gray)
            pathPoint(at: to)
            controlPoint(at: control)
            controlPoint(at: mirrored)
        default:
            EmptyView()
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/245-1.png)

## Live Updates

10:20 Next, we want to show live updates to the path while a drag gesture is in progress. 

We use the `@GestureState` property wrapper, along with the `updating` callback, to store the gesture's state in the view:

```swift
struct Drawing: View {
    @State var path = Path()
    @GestureState var currentDrag: DragGesture.Value? = nil
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
            path.stroke(Color.black, lineWidth: 2)
            Points(path: path)
        }
        .gesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .local)
                .updating($currentDrag, body: { (value, state, _) in
                    state = value
                })
                .onEnded { state in
                    // ...
                }
        )
    }
}
```

The `@GestureState` wrapper automatically resets the property to its initial value when the gesture ends. This prevents us from having to manually update the state with a combination of `onChanged` and `onEnded` blocks.

11:51 Now we can compute the live path by updating the `path` with information from the `currentDrag` state. For this, we first pull the updating code from the drag gesture's `onEnded` block out to a mutating method on `Path`:

```swift
extension Path {
    mutating func update(for state: DragGesture.Value) {
        if isEmpty {
            move(to: state.startLocation)
        } else {
            let isDrag = state.startLocation.distance(to: state.location) > 1
            if isDrag {
                let control = state.location.mirrored(relativeTo: state.startLocation)
                addQuadCurve(to: state.startLocation, control: control)
            } else {
                addLine(to: state.startLocation)
            }
        }
    }
}

struct Drawing: View {
    @State var path = Path()
    @GestureState var currentDrag: DragGesture.Value? = nil
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
            path.stroke(Color.black, lineWidth: 2)
            Points(path: path)
        }
        .gesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .local)
                .updating($currentDrag, body: { (value, state, _) in
                    state = value
                })
                .onEnded { state in
                    path.update(for: state)
                }
        )
    }
}
```

14:02 And then we construct a live path by combining `path` with the current drag gesture state:

```swift
struct Drawing: View {
    @State var path = Path()
    @GestureState var currentDrag: DragGesture.Value? = nil
    
    var livePath: Path {
        var copy = path
        if let state = currentDrag {
            copy.update(for: state)
        }
        return copy
    }
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
            livePath.stroke(Color.black, lineWidth: 2)
            Points(path: livePath)
        }
        .gesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .local)
                .updating($currentDrag, body: { value, state, _ in
                    state = value
                })
                .onEnded { state in
                    path.update(for: state)
                }
        )
    }
}
```

Now when we click and drag, the new curve segment appears, and it changes as we drag around, making it easier to draw the curve we want.

![](https://d2sazdeahkz1yk.cloudfront.net/images/245-2.gif)

## Smooth Curves

15:00 Something that's still not quite right about how we draw curves is how segments are connected. If we turn off the points layer, we clearly see small bumps where two curves meet.

![](https://d2sazdeahkz1yk.cloudfront.net/images/245-3.png)

When adding a curve segment, most vector drawing apps automatically adjust the previous curve segment to smoothen the transition between the two curves.

16:06 To make this possible, we have to figure out whether or not the previous path segment is a curve, and if it is, we'll use its control point in the next segment. In the path's `update` method, we use an if-let statement to unwrap the last path element:

```swift
extension Path {
    mutating func update(for state: DragGesture.Value) {
        if !isEmpty, let previous = elements.last {
            let isDrag = state.startLocation.distance(to: state.location) > 1
            if isDrag {
                let control = state.location.mirrored(relativeTo: state.startLocation)
                addQuadCurve(to: state.startLocation, control: control)
            } else {
                addLine(to: state.startLocation)
            }
        } else {
            move(to: state.startLocation)
        }
    }
}
```

Note that we also need to keep checking the path's `isEmpty` property, because an empty path still returns some elements that we should ignore.

17:10 If the last element is a curve, we need to extract its outgoing control and mirror it for the next line segment:

```swift
extension Path {
    mutating func update(for state: DragGesture.Value) {
        if !isEmpty, let previous = elements.last {
            var control1: CGPoint? = nil
            switch previous {
            case let .quadCurve(to, control), let .curve(to, _, control):
                control1 = control.mirrored(relativeTo: to)
            default:
                ()
            }
            // ...
        } else {
            move(to: state.startLocation)
        }
    }
}
```

19:10 We now have an optional control point for the start of the new segment. If it exists, and if the user clicks to add the new segment, we add a cubic Bézier curve (by calling `addCurve`) to the click location instead of a line. Of the cubic curve's two control points, we set the first one to the mirrored control point of the previous segment, and we set the second one to be equal to the path point (i.e. the click location):

```swift
extension Path {
    mutating func update(for state: DragGesture.Value) {
        if !isEmpty, let previous = elements.last {
            var control1: CGPoint? = nil
            switch previous {
            case let .quadCurve(to, control), let .curve(to, _, control):
                control1 = control.mirrored(relativeTo: to)
            default:
                ()
            }
            let isDrag = state.startLocation.distance(to: state.location) > 1
            if isDrag {
                // ...
            } else {
                if let c1 = control1 {
                    addCurve(to: state.startLocation, control1: c1, control2: state.startLocation)
                } else {
                    addLine(to: state.startLocation)
                }
            }
        } else {
            move(to: state.startLocation)
        }
    }
}
```

21:24 After we add the `.curve` case to the switch statement used to draw the points, we can see what it looks like to follow a segment with a click:

```swift
struct PathPoint: View {
    // ...

    var body: some View {
        switch element {
        case let .line(point), let .move(point):
            pathPoint(at: point)
        case let .quadCurve(to, control), let .curve(to, _, control):
            let mirrored = control.mirrored(relativeTo: to)
            Path { p in
                p.move(to: control)
                p.addLine(to: to)
                p.addLine(to: mirrored)
            }.stroke(Color.gray)
            pathPoint(at: to)
            controlPoint(at: control)
            controlPoint(at: mirrored)
        default:
            EmptyView()
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/245-4.png)

22:17 Finally, we implement the branch where we follow a curve segment with a drag gesture. In such a case, we need to transition from the previous curve into the next one. We add a cubic curve instead of a quad curve so that we can incorporate the previous segment's control point:

```swift
extension Path {
    mutating func update(for state: DragGesture.Value) {
        if !isEmpty, let previous = elements.last {
            var control1: CGPoint? = nil
            switch previous {
            case let .quadCurve(to, control), let .curve(to, _, control):
                control1 = control.mirrored(relativeTo: to)
            default:
                ()
            }
            let isDrag = state.startLocation.distance(to: state.location) > 1
            if isDrag {
                let control = state.location.mirrored(relativeTo: state.startLocation)
                if let c1 = control1 {
                    addCurve(to: state.startLocation, control1: c1, control2: control)
                } else {
                    addQuadCurve(to: state.startLocation, control: control)
                }
            } else {
                if let c1 = control1 {
                    addCurve(to: state.startLocation, control1: c1, control2: state.startLocation)
                } else {
                    addLine(to: state.startLocation)
                }
            }
        } else {
            move(to: state.startLocation)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/245-5.png)

Now the path smoothly transitions from one curve to the next.

## Coming Up

23:15 Next time, we'll add support for selecting and editing path points. We'll also make sure to only show the control points of selected path points.
