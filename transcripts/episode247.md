00:06 Today, we'll improve our vector drawing app by adding the ability to decouple control points. So far, we've only supported path points without control points and path points that have two mirrored control points. The two mirrored control points make sure that the curve through the path point is smooth.

00:50 By making it possible to edit the control points individually, other kinds of paths can be drawn. We have to add a few new gestures to edit, remove, and recreate control points of an existing path point.

## Cleaning Up

01:27 But before we get started, let's clean up some stuff. Now that we're no longer using `Path` as our model, we don't need the `elements` array or the conformance of `Path.Element` to `Identifiable` anymore, so we can remove both these things:

```swift
extension Path {
    var elements: [Element] {
        var result: [Element] = []
        forEach { result.append($0) }
        return result
    }
}

extension Path.Element: Identifiable { // hack
    public var id: String { "\(self)" }
}
```

01:44 We'll be combining gestures later on, so it's a good idea to already pull the `DragGesture` value of the path point view out to a variable:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    
    func pathPoint(at: CGPoint) -> some View {
        let gesture = DragGesture(minimumDistance: 0, coordinateSpace: .local)
            .onChanged { state in
                element.move(to: state.location)
            }
        return Circle()
            .stroke(Color.black)
            .background(Circle().fill(Color.white))
            .padding(2)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
            .gesture(gesture)
    }

    // ...
}
```

02:12 And we apply each control point view's `DragGesture` inside the function that creates the views, passing the gesture's callback into the function as a parameter:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    
    func pathPoint(at: CGPoint) -> some View {
        // ...
    }

    func controlPoint(at: CGPoint, onDrag: @escaping (CGPoint) -> ()) -> some View {
        let drag = DragGesture(minimumDistance: 0, coordinateSpace: .local)
            .onChanged { state in
                onDrag(state.location)
            }
        return RoundedRectangle(cornerRadius: 2)
            .stroke(Color.black)
            .background(RoundedRectangle(cornerRadius: 2).fill(Color.white))
            .padding(4)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
            .gesture(drag)
    }

    var body: some View {
        if let cp = element.controlPoints {
            Path { p in
                p.move(to: cp.0)
                p.addLine(to: element.point)
                p.addLine(to: cp.1)
            }.stroke(Color.gray)
            controlPoint(at: cp.0, onDrag: { element.moveControlPoint1(to: $0) })
            controlPoint(at: cp.1, onDrag: { element.moveControlPoint2(to: $0) })
        }
        pathPoint(at: element.point)
    }
}
```

## Preparing the Model

05:00 Let's think about how we want to decouple control points. We want to keep the default behavior of creating mirrored control points, but if we hold down the option key while dragging one of the control points, the control points should be decoupled and moved individually. And once they're decoupled, control points can be moved independently, also without us holding down the option key.

06:14 The `secondaryPoint` property of `Drawing.Element` is the outgoing control point, i.e. the element's second control point when following the direction of the path. To allow for decoupled control points, we now also need to store an optional primary point:

```swift
struct Drawing {
    var elements: [Element] = []
    
    struct Element: Identifiable {
        let id = UUID()
        var point: CGPoint
        var primaryPoint: CGPoint?
        var secondaryPoint: CGPoint?
    }
}
```

07:14 As long as the control points are coupled, the `primaryPoint` remains set to `nil`, and we default to using a mirrored version of the secondary point instead. We can keep this logic inside the model by implementing `primaryPoint` as a computed property and by using a "private" property to store the primary control point if it's decoupled from the secondary one:

```swift
struct Drawing {
    var elements: [Element] = []
    
    struct Element: Identifiable {
        let id = UUID()
        var point: CGPoint
        var _primaryPoint: CGPoint?
        var secondaryPoint: CGPoint?

        var primaryPoint: CGPoint? {
            _primaryPoint ?? secondaryPoint?.mirrored(relativeTo: point)
        }
    }
}
```

08:54 We update the `controlPoints` property to unwrap and include `primaryPoint` in the returned tuple:

```swift
extension Drawing.Element {
    var controlPoints: (CGPoint, CGPoint)? {
        guard let s = secondaryPoint, let p = primaryPoint else { return nil }
        return (p, s)
    }
    
    // ...
}
```

09:13 Technically, this model allows for a primary point, but no secondary point, to exist. Perhaps it'd be better to have a data model that makes this unsupported situation impossible, but we can also avoid it by making sure to only access the control points through the `controlPoints` tuple.

09:31 Let's go through the other mutating methods on `Drawing.Element` to see what we need to change. In `move(to:)`, we have to move the primary point if it exists:

```swift
extension Drawing.Element {
    // ...
    
    mutating func move(to: CGPoint) {
        let diff = to - point
        point = to
        _primaryPoint = _primaryPoint.map { $0 + diff }
        secondaryPoint = secondaryPoint.map { $0 + diff }
    }
    
    // ...
}
```

10:06 In `moveControlPoint1(to:)`, we also need to move the primary point if it exists. But if we don't have a primary point, it means that the control points are coupled and we need to change the secondary point:

```swift
extension Drawing.Element {
    // ...
    
    mutating func moveControlPoint1(to: CGPoint) {
        if _primaryPoint != nil {
            _primaryPoint = to
        } else {
            secondaryPoint = to.mirrored(relativeTo: point)
        }
    }
    
    // ...
}
```

11:06 `moveControlPoint2(to:)` doesn't need any changes. We don't have to do anything with `_primaryPoint` here, because either it has a value and we shouldn't mutate it, or it's `nil`, in which case the `controlPoints` property automatically returns the mirrored version of the secondary point:

```swift
extension Drawing.Element {
    // ...
    
    mutating func moveControlPoint2(to: CGPoint) {
        secondaryPoint = to
    }
}
```

## Decoupling Control Points

12:02 Our model can now store decoupled control points; we just need a new gesture to actually decouple them: dragging while holding down the option key. We first add a Boolean parameter to `moveControlPoint1` to indicate the press of the option key. If option is pressed or if the control points are already decoupled, this method needs to set `_primaryPoint`:

```swift
extension Drawing.Element {
    // ...
    
    mutating func moveControlPoint1(to: CGPoint, option: Bool) {
        if option || _primaryPoint != nil {
            _primaryPoint = to
        } else {
            secondaryPoint = to.mirrored(relativeTo: point)
        }
    }
    
    // ...
}
```

14:18 We add the same parameter to `moveControlPoint2`. If it's set to `true` and we don't yet have a primary point, we need to store the current value of the primary control point to decouple the control points:

```swift
extension Drawing.Element {
    // ...
    
    mutating func moveControlPoint2(to: CGPoint, option: Bool) {
        if option && _primaryPoint == nil {
            _primaryPoint = primaryPoint
        }
        secondaryPoint = to
    }
}
```

15:19 Then we create a new drag gesture with the `.option` modifier, and we combine it with the plain drag gesture before adding it to the view:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    
    func pathPoint(at: CGPoint) -> some View {
        // ...
    }

    func controlPoint(at: CGPoint, onDrag: @escaping (CGPoint, _ option: Bool) -> ()) -> some View {
        let drag = DragGesture(minimumDistance: 0, coordinateSpace: .local)
            .onChanged { state in
                onDrag(state.location, false)
            }
        let optionDrag = DragGesture(minimumDistance: 0, coordinateSpace: .local)
            .onChanged { state in
                onDrag(state.location, true)
            }
            .modifiers(.option)
        let gesture = optionDrag.simultaneously(with: drag)
        return RoundedRectangle(cornerRadius: 2)
            .stroke(Color.black)
            .background(RoundedRectangle(cornerRadius: 2).fill(Color.white))
            .padding(4)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
            .gesture(gesture)
    }

    var body: some View {
        if let cp = element.controlPoints {
            Path { p in
                p.move(to: cp.0)
                p.addLine(to: element.point)
                p.addLine(to: cp.1)
            }.stroke(Color.gray)
            controlPoint(at: cp.0, onDrag: { element.moveControlPoint1(to: $0, option: $1) })
            controlPoint(at: cp.1, onDrag: { element.moveControlPoint2(to: $0, option: $1) })
        }
        pathPoint(at: element.point)
    }
}
```

16:14 Something is wrong with the code above, and we can see that when we run the app and drag a control point around; the control points get decoupled without us holding down the option key. This happens because we've defined the `onChanged` block before adding the `.option` modifier. The modifier actually creates a new gesture, and we need to attach our callback to this modified gesture instead:

```swift
let optionDrag = DragGesture(minimumDistance: 0, coordinateSpace: .local)
    .modifiers(.option)
    .onChanged { state in
        onDrag(state.location, true)
    }
```

17:11 Now the control points only get decoupled when we press the option key while dragging. Next, we want to think about how we can convert points back to having coupled control points, or no control points at all.

## Resetting Control Points

19:00 We want to add the ability to reset the control points of a path point by double-clicking on the path point. In the `PathPoint` view, we define a tap gesture with a count of two taps to detect double-clicks. In this gesture's `onEnded` callback, we call a method on the `Drawing.Element` to reset its control points. Then we combine the double-click and drag gestures:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    
    func pathPoint(at: CGPoint) -> some View {
        let drag = DragGesture(minimumDistance: 0, coordinateSpace: .local)
            .onChanged { state in
                element.move(to: state.location)
            }
        let doubleClick = TapGesture(count: 2)
            .onEnded {
                element.resetControlPoints()
            }
        let gesture = doubleClick.simultaneously(with: drag)
        return Circle()
            .stroke(Color.black)
            .background(Circle().fill(Color.white))
            .padding(2)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
            .gesture(gesture)
    }

    // ...
}
```

20:24 And we implement the mutating method that removes the control points:

```swift
extension Drawing.Element {
    // ...
    
    mutating func resetControlPoints() {
        _primaryPoint = nil
        secondaryPoint = nil
    }
}
```

20:44 Double-clicking a path point now removes the control points, but we notice that it sometimes also moves the point a tiny bit, because the drag gesture is active at the same time. We can avoid this unwanted effect by specifying a minimum distance of one point for the drag gesture:

```swift
let drag = DragGesture(minimumDistance: 1, coordinateSpace: .local)
    .onChanged { state in
        element.move(to: state.location)
    }
```

## Recreating Coupled Control Points

21:29 Finally, we want to be able to recreate coupled control points by option-dragging from a path point. We create another drag gesture with the `.option` modifier, and we combine it with the existing gestures:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    
    func pathPoint(at: CGPoint) -> some View {
        let drag = DragGesture(minimumDistance: 1, coordinateSpace: .local)
            .onChanged { state in
                element.move(to: state.location)
            }
        let optionDrag = DragGesture(minimumDistance: 1, coordinateSpace: .local)
            .modifiers(.option)
            .onChanged { state in
                element.setCoupledControlPoints(to: state.location)
            }
        let doubleClick = TapGesture(count: 2)
            .onEnded {
                element.resetControlPoints()
            }
        let gesture = doubleClick.simultaneously(with: optionDrag.simultaneously(before: drag))
        return Circle()
            .stroke(Color.black)
            .background(Circle().fill(Color.white))
            .padding(2)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
            .gesture(gesture)
    }

    // ...
}
```

22:41 In `Drawing.Element`, we write the method that's called by the option-drag gesture. In it, we store the secondary control point, and we set the primary point to `nil` to let it be computed from the secondary point:

```swift
extension Drawing.Element {
    // ...
    
    mutating func setCoupledControlPoints(to: CGPoint) {
        _primaryPoint = nil
        secondaryPoint = to
    }
}
```

23:14 We run the app, and we try to convert a normal path point into one with coupled control points by option-dragging, but we only manage to move the path point as if we weren't holding down the option key. This has to do with how we combine the two different drag gestures. We can tell SwiftUI that the option-drag is more important than the normal drag by combining the two gestures with `exclusively(before:)` instead of `simultaneously(with:)`:

```swift
let gesture = doubleClick.simultaneously(with: optionDrag.exclusively(before: drag))
```

24:21 We also combined the two drag gestures of the control point views using `simultaneously(with:)`, so we're curious to see how that works. We print a message in each gesture's callback:

```swift
struct PathPoint: View {
    // ...

    func controlPoint(at: CGPoint, onDrag: @escaping (CGPoint, _ option: Bool) -> ()) -> some View {
        let drag = DragGesture(minimumDistance: 0, coordinateSpace: .local)
            .onChanged { state in
                print("regular drag")
                onDrag(state.location, false)
            }
        let optionDrag = DragGesture(minimumDistance: 0, coordinateSpace: .local)
            .modifiers(.option)
            .onChanged { state in
                print("option drag")
                onDrag(state.location, true)
            }
        let gesture = optionDrag.simultaneously(with: drag)
        // ...
    }

    // ...
}
```

25:22 When we option-drag a control point, we get printed messages from both callbacks, which means they're both being executed. Apparently, we've just been lucky that the gestures' actions were run in the correct order and the option-drag's callback overwrites the effects of the normal drag gesture. We use `exclusively(before:)` again to make only one of the two gestures be recognized at a time:

```swift
let gesture = optionDrag.exclusively(before: drag)
```

## Next

26:20 We've now implemented all the gestures our path drawing app needs. In the next episode, we can look at generating SwiftUI code from the drawn path.
