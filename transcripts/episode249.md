00:06 Today we'll add point selection to our path drawing tool. The ability to select points is needed if we want to delete points or if we want to move multiple points all at once. 

00:25 Most real vector drawing applications use different modes for drawing and selecting points, but we're going to have a single mode in which we can click points to toggle their selected states. The downside of this single mode is that we can't deselect the current selection by clicking outside the path, as that click adds a new point to the path.

## Selecting a Point

00:45 Let's start by implementing the selection of a single point. We add a binding to `PathPoint` so that it can both read and change its selection state. And if the point is selected, we draw a thicker blue circle:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    @Binding var isSelected: Bool
    
    func pathPoint(at: CGPoint) -> some View {
        // ...
        return Circle()
            .stroke(isSelected ? Color.blue : .black, lineWidth: isSelected ? 2 : 1)
            .background(Circle().fill(Color.white))
            .padding(2)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
            .gesture(gesture)
    }

    // ...
}
```

01:58 One level up, in the `Points` view, we add a state variable to store the identifier of the currently selected element. This identifier is optional, as we don't always have a selection. Using this state variable, we can write a getter and setter to construct a binding for the `PathPoint` view:

```swift
struct Points: View {
    @Binding var drawing: Drawing
    @State var selection: Drawing.Element.ID?
    
    var body: some View {
        ForEach(Array(zip(drawing.elements, drawing.elements.indices)), id: \.0.id) { element in
            let id = element.0.id
            let isSelected = Binding(get: {
                selection == id
            }, set: { selected in
                selection = selected ? id : nil
            })
            PathPoint(element: $drawing.elements[element.1], isSelected: isSelected)
        }
    }
}
```

03:36 In `PathPoint`, we add a new tap gesture that toggles a point's selection state, and we combine it with the view's other existing gestures:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    var isSelected: Bool
    var drawControlPoints: Bool
    var onClick: (_ shiftPressed: Bool) -> ()
    var move: (_ to: CGPoint) -> ()
    
    func pathPoint(at: CGPoint) -> some View {
        let drag = DragGesture(minimumDistance: 1, coordinateSpace: .local)
            .onChanged { state in
                move(state.location)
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
        let click = TapGesture(count: 1)
            .onEnded { 
                isSelected.toggle()
            }
        let gesture = click.simultaneously(with: doubleClick.simultaneously(with: optionDrag.exclusively(before: drag)))
        return Circle()
            .stroke(isSelected ? Color.blue : .black, lineWidth: isSelected ? 2 : 1)
            .background(Circle().fill(Color.white))
            .padding(2)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
            .gesture(gesture)
    }

    // ...
}
```

04:28 Now we can click to select a single path point. When we click a second point, the selection changes to that one.

## Selecting Multiple Points

04:42 To enable the selection of multiple points, we convert `Points.selection` from an optional identifier into a set of identifiers:

```swift
struct Points: View {
    @Binding var drawing: Drawing
    @State var selection: Set<Drawing.Element.ID> = []
    
    var body: some View {
        ForEach(Array(zip(drawing.elements, drawing.elements.indices)), id: \.0.id) { element in
            let id = element.0.id
            let isSelected = Binding(get: {
                selection.contains(id)
            }, set: { selected in
                if selected {
                    selection.insert(id)
                } else {
                    selection.remove(id)
                }
            })
            PathPoint(element: $drawing.elements[element.1], isSelected: isSelected)
        }
    }
}
```

05:50 Now points can be added to the selection by clicking them, but that isn't quite right. Conventionally, we should overwrite the selection with a normal click and add points to the selection if the shift key is pressed while clicking.

06:12 For this, we need to differentiate between two gestures in `PathPoint`: a normal click and a shift-click. We also need to tell the `Points` view whether the shift key is pressed. The `isSelected` binding can't help us anymore, so we split it up into a plain Boolean property and a callback:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    var isSelected: Bool
    var onClick: (_ shiftPressed: Bool) -> ()
    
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
        let click = TapGesture(count: 1)
            .onEnded { onClick(false) }
        let shiftClick = TapGesture(count: 1)
            .modifiers(.shift)
            .onEnded { onClick(true) }
        let gesture = (shiftClick.exclusively(before: click)).simultaneously(with: doubleClick.simultaneously(with: optionDrag.exclusively(before: drag)))
        return Circle()
            .stroke(isSelected ? Color.blue : .black, lineWidth: isSelected ? 2 : 1)
            .background(Circle().fill(Color.white))
            .padding(2)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
            .gesture(gesture)
    }

    // ...
}
```

08:56 In the `onClick` callback, we remove all other points from the selection if the shift key is not pressed:

```swift
struct Points: View {
    @Binding var drawing: Drawing
    @State var selection: Set<Drawing.Element.ID> = []
    
    var body: some View {
        ForEach(Array(zip(drawing.elements, drawing.elements.indices)), id: \.0.id) { element in
            let id = element.0.id
            let isSelected = selection.contains(id)
            let onClick: (Bool) -> () = { shiftPressed in
                if shiftPressed {
                    if isSelected {
                        selection.insert(id)
                    } else {
                        selection.remove(id)
                    }
                } else {
                    selection = [id]
                }
            }
            PathPoint(element: $drawing.elements[element.1], isSelected: isSelected, onClick: onClick)
        }
    }
}
```

## Storing Selection in the Model

09:45 Selecting points now works the way we want, but it feels like too much logic is defined in the view. We can move it into the `Drawing` model instead.

10:22 To do so, we remove the `selection` property from the `DrawingView`, and we add it to `Drawing`. And we replace everything in the click handler with a call to a new method on `Drawing`:

```swift
struct Points: View {
    @Binding var drawing: Drawing
    
    var body: some View {
        ForEach(Array(zip(drawing.elements, drawing.elements.indices)), id: \.0.id) { element in
            let id = element.0.id
            let isSelected = drawing.selection.contains(id)
            let onClick: (Bool) -> () = { shiftPressed in
                drawing.select(id, shiftPressed: shiftPressed)
            }
            PathPoint(element: $drawing.elements[element.1], isSelected: isSelected, onClick: onClick)
        }
    }
}
```

11:21 We add the `selection` property and the `select` method to `Drawing`:

```swift
struct Drawing {
    var elements: [Element] = []
    var selection: Set<Drawing.Element.ID> = []

    struct Element: Identifiable {
        // ...
    }
}

extension Drawing {
    mutating func select(_ id: Element.ID, shiftPressed: Bool) {
        if shiftPressed {
            if selection.contains(id) {
                selection.remove(id)
            } else {
                selection.insert(id)
            }
        } else {
            selection = [id]
        }
    }
}
```

## Control Points Visibility

12:36 Now that we can select points, it makes sense to only show the control points of selected points. This removes a lot of visual noise from the UI, especially for larger drawings. And if no points are selected, we can show the control points of the path's last point.

13:14 While looping over the points in `Points`, we keep track of a variable, `drawControlPoints` — a Boolean set to `true` if the current point is selected or if there's no selection and the current point is the last one — and we pass it to `PathPoint`:

```swift
struct Points: View {
    @Binding var drawing: Drawing
    
    var body: some View {
        let lastID = drawing.elements.last?.id
        ForEach(Array(zip(drawing.elements, drawing.elements.indices)), id: \.0.id) { element in
            let id = element.0.id
            let isSelected = drawing.selection.contains(id)
            let onClick: (Bool) -> () = { shiftPressed in
                drawing.select(id, shiftPressed: shiftPressed)
            }
            let drawControlPoints = isSelected || drawing.selection.isEmpty && id == lastID
            PathPoint(element: $drawing.elements[element.1], isSelected: isSelected, drawControlPoints: drawControlPoints, onClick: onClick, move: move)
        }
    }
}
```

13:55 And we update `PathPoint` to check this variable to determine whether or not to draw the control points:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    var isSelected: Bool
    var drawControlPoints: Bool
    var onClick: (_ shiftPressed: Bool) -> ()
    
    func pathPoint(at: CGPoint) -> some View {
        // ...
    }

    func controlPoint(at: CGPoint, onDrag: @escaping (CGPoint, _ option: Bool) -> ()) -> some View {
        // ...
    }

    var body: some View {
        if drawControlPoints, let cp = element.controlPoints {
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

## Moving Selected Points

14:29 Another use for selecting points is that we can move them around as a group.

14:56 Instead of mutating a point directly, we'll use a new method on `Drawing`. When multiple points are selected, this method not only moves the given point, but also applies a relative offset to the other points in the selection:

```swift
extension Drawing {
    mutating func move(id: Element.ID, to: CGPoint) {
        let currentEl = elements.first { $0.id == id }!
        let rel = to - currentEl.point
        for id in selection {
            self[id].move(by: rel)
        }
    }
}
```

18:22 To make the above work, we write a subscript that gets and sets an element by its `id`:

```swift
extension Drawing {
    subscript(id: Element.ID) -> Element {
        get {
            elements.first { $0.id == id }!
        }
        set {
            let idx = elements.indices.first { elements[$0].id == id }!
            elements[idx] = newValue
        }
    }
}
```

21:01 And we also write a mutating method that moves an element by a relative amount:

```swift
extension Drawing.Element {
    mutating func move(by amount: CGPoint) {
        move(to: point + amount)
    }
}
```

21:34 Instead of updating the binding to the drawing element directly, `PathPoint` now calls a `move` callback. We define this callback in `Points`, where we can also add the point to the selection:

```swift
struct PathPoint: View {
    @Binding var element: Drawing.Element
    var isSelected: Bool
    var drawControlPoints: Bool
    var onClick: (_ shiftPressed: Bool) -> ()
    var move: (_ to: CGPoint) -> ()
    
    func pathPoint(at: CGPoint) -> some View {
        let drag = DragGesture(minimumDistance: 1, coordinateSpace: .local)
            .onChanged { state in
                move(state.location)
            }
        // ...
    }

    // ...
}

struct Points: View {
    @Binding var drawing: Drawing
    
    var body: some View {
        let lastID = drawing.elements.last?.id
        ForEach(Array(zip(drawing.elements, drawing.elements.indices)), id: \.0.id) { element in
            let id = element.0.id
            let isSelected = drawing.selection.contains(id)
            let onClick: (Bool) -> () = { shiftPressed in
                drawing.select(id, shiftPressed: shiftPressed)
            }
            let move: (CGPoint) -> () = { point in
                drawing.select(id, shiftPressed: false)
                drawing.move(id: id, to: point)
            }
            let drawControlPoints = isSelected || drawing.selection.isEmpty && id == lastID
            PathPoint(element: $drawing.elements[element.1], isSelected: isSelected, drawControlPoints: drawControlPoints, onClick: onClick, move: move)
        }
    }
}
```

23:42 But by always selecting the point being moved, other points get deselected and we can never move multiple points together. To fix this, we should only select the point if it's not yet selected:

```swift
let move: (CGPoint) -> () = { point in
    if !isSelected {
        drawing.select(id, shiftPressed: false)
    }
    drawing.move(id: id, to: point)
}
```

24:22 Now we can select two or more points and move them around together. And we can also move another point without selecting it first, as this automatically changes the selection to that point.

24:50 It's nice we were able to keep most logic inside our model. But the code in the `Points` view is still complicated and messy. We can look at cleaning this up in the future.
