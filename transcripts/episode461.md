00:06 After our longest break ever, we're back and healthy again. We continue with our node editor, where we already support dragging nodes, drawing connection lines, and managing focus state. We can move nodes around and tab through elements, seeing focus rings appear. Lines still show the standard focus indicator, while nodes show a blue rectangle with resize handles. These handles don’t do anything yet, so we want to change that. Right now, dragging inside a node moves it, but dragging a handle does nothing.

## ResizeHandle

00:51 So we could start by updating the resize modifier, and we give it a binding to a `CGRect` to start with:

```swift
struct ResizeModifier: ViewModifier {
    var enabled: Bool
    @Binding var frame: CGRect
    var positions: [UnitPoint] = [
        .topLeading, .top, .topTrailing,
        .leading, .trailing,
        .bottomLeading, .bottom, .bottomTrailing
    ]

    func body(content: Content) -> some View {
        // ...
    }
}
```

01:08 And then let’s see what breaks. Where we pass a node's frame into the modifier; we now have to put a dollar sign in front of it, which creates a binding:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focus: Focus?

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
            ForEach($graph.nodes) { $node in
                NodeView(node: node)
                    // ...
                    .modifier(ResizeModifier(enabled: focus == .node(node.id), frame: $node.frame))
            }
        }
        // ...
    }
}
```

01:16 Then we go to the `ResizeModifier`, where we draw the little rectangles for the handles. It makes sense to extract this rectangle into a `ResizeHandle` view, which takes a `UnitPoint` for the handle position and, since we want to modify it, a binding to the frame:

```swift
struct ResizeHandle: View {
    @Binding var frame: CGRect
    var point: UnitPoint

    var body: some View {
        Rectangle()
            .fill(.white)
            .stroke(Color.black)
            .frame(width: 6, height: 6)
            .position(frame[point])
    }
}
```

01:53 We can now replace the inline rectangles with a `ResizeHandle` for each unit point. The unit point expresses the handle’s relative position inside the frame — values like (0, 0), (0.5, 0), or (1, 1):

```swift
struct ResizeModifier: ViewModifier {
    var enabled: Bool
    @Binding var frame: CGRect
    var positions: [UnitPoint] = [
        .topLeading, .top, .topTrailing,
        .leading, .trailing,
        .bottomLeading, .bottom, .bottomTrailing
    ]

    func body(content: Content) -> some View {
        content
            .overlay {
                if enabled {
                    ForEach(positions, id: \.self) { point in
                        ResizeHandle(frame: $frame, point: point)
                    }
                }
            }
    }
}
```

01:59 Everything still compiles, but the handles aren't yet interactive. The next step is adding a drag gesture to each handle. Dragging a handle should resize the frame in a way that depends on which handle we're moving. For example, dragging a right-side handle only changes the frame's width, while dragging a left-side handle moves the origin and changes the width. The same logic applies for top and bottom edges — we have to cover all those cases.

02:57 We already position the resize handle using our `CGRect` subscript helper, which converts a `UnitPoint` to a concrete point inside the rect. If we want the handles to be draggable, we have to make that subscript settable as well.

## Dragging Handles

03:27 We also need to add a drag gesture to the handle. In the gesture's `onChanged` closure, we mutate the frame based on the gesture's current translation:

```swift
struct ResizeHandle: View {
    @Binding var frame: CGRect
    var point: UnitPoint
    
    var body: some View {
        Rectangle()
            .fill(.white)
            .stroke(Color.black)
            .frame(width: 6, height: 6)
            .position(frame[point])
            .gesture(DragGesture().onChanged({ value in
                frame[point] += value.translation
            }))
    }
}
```

05:01 This doesn't work yet, because the `CGRect` subscript to which we're trying to assign a new value only has a getter and no setter. We're also missing a `+=` operator for a point and a size, but we can easily add that to our vector helpers:

```swift
extension Vector2 {
    // ...

    static func += (lhs: inout Self, rhs: some Vector2) {
        lhs.x += rhs.x
        lhs.y += rhs.y
    }

    // ...
}
```

06:31 With the operator implemented, the compiler error changes: now the issue is the immutability of the subscript. So, we have to add a setter to it and think about how we should interpret a new value assignment in combination with the given unit point:

```swift
extension CGRect {
    subscript(_ point: UnitPoint) -> CGPoint {
        get {
            return .init(x: minX + point.x * width, y: minY + point.y * height)
        }
        set {


        }
    }
}
```

Writing a setter for a subscript can be a bit confusing; we have the type on which we define the subscript, `CGRect`, we have a `UnitPoint` parameter, and we have a `newValue` of the return type, `CGPoint`.

07:46 The `CGPoint` is most important; we have to reason about either of its components to decide how we should mutate the frame. If the unit point's X component is equal to `1`, we're dealing with a right-side handle, so we have to adjust the rect's width. We ignore all other cases for now:

```swift
extension CGRect {
    subscript(_ point: UnitPoint) -> CGPoint {
        get {
            return .init(x: minX + point.x * width, y: minY + point.y * height)
        }
        set {
            switch point.x {
            case 1:
                size.width += newValue.x - maxX
            default:
                ()
            }
        }
    }
}
```

08:34 Dragging a right-side handle changes the width, but the effect is wildly amplified. The problem is that we're repeatedly applying the gesture's entire translation. To fix this, we have to store a start point when the drag gesture begins and use that to calculate the handle's correct location:

```swift
struct ResizeHandle: View {
    @Binding var frame: CGRect
    @State var startPoint: CGPoint? = nil
    var point: UnitPoint
    
    var body: some View {
        Rectangle()
            .fill(.white)
            .stroke(Color.black)
            .frame(width: 6, height: 6)
            .position(frame[point])
            .gesture(DragGesture().onChanged({ value in
                guard let startPoint else {
                    startPoint = value.location
                    return
                }
                frame[point] = startPoint + value.translation
            }).onEnded { _ in
                startPoint = nil
            })
    }
}
```

10:43 That's much better. There's a small initial delay for the drag, but we fix it by setting the gesture's minimum distance to zero. Now the drag starts smoothly:

```swift
struct ResizeHandle: View {
    @Binding var frame: CGRect
    @State var startPoint: CGPoint? = nil
    var point: UnitPoint
    
    var body: some View {
        Rectangle()
            .fill(.white)
            .stroke(Color.black)
            .frame(width: 6, height: 6)
            .position(frame[point])
            .gesture(DragGesture(minimumDistance: 0).onChanged({ value in
                guard let startPoint else {
                    startPoint = value.location
                    return
                }
                frame[point] = startPoint + value.translation
            }).onEnded { _ in
                startPoint = nil
            })
    }
}
```

11:11 Dragging the three right-side handles works, but the handles on the left do nothing. The middle handles don't have to change the rect horizontally, so we only have to have the cases where the unit point's X is equal to `0`. We'll handle `0` and `1` for the Y component in a similar way later on.

11:52 We first add a case to the switch statement to move the frame's origin if `point.x` is `0`:

```swift
extension CGRect {
    subscript(_ point: UnitPoint) -> CGPoint {
        get {
            return .init(x: minX + point.x * width, y: minY + point.y * height)
        }
        set {
            switch point.x {
            case 1:
                size.width += newValue.x - maxX
            case 0:
                origin.x = newValue.x
            default:
                ()
            }
        }
    }
}
```

12:14 Now the origin moves, but the width doesn’t update, so it looks like the entire node moves. We correct the formula so that the right-hand side stays fixed while adjusting the left:

```swift
extension CGRect {
    subscript(_ point: UnitPoint) -> CGPoint {
        get {
            return .init(x: minX + point.x * width, y: minY + point.y * height)
        }
        set {
            switch point.x {
            case 1:
                size.width += newValue.x - maxX
            case 0:
                let newWidth = maxX - newValue.x
                origin.x = newValue.x
                size.width = newWidth
            default:
                ()
            }
        }
    }
}
```

14:15 This improves the behavior, but dragging the left handle past the right edge creates a negative width, which we have to prevent. As a boundary, we can check that the new width is at least 50 points; otherwise, we revert to the old value:

```swift
extension CGRect {
    subscript(_ point: UnitPoint) -> CGPoint {
        get {
            return .init(x: minX + point.x * width, y: minY + point.y * height)
        }
        set {
            var oldValue = self
            switch point.x {
            case 1:
                size.width += newValue.x - maxX
            case 0:
                let newWidth = maxX - newValue.x
                origin.x = newValue.x
                size.width = newWidth
            default:
                ()
            }
            if width < 50 {
                self = oldValue
            }
        }
    }
}
```

Now the handle stops when the width reaches the minimum. But if we drag even further beyond the other edge, the rect jumps around. The issue is that `CGRect.width` never becomes negative — it gets normalized, causing the rect to flip unexpectedly. To fix this, we should compare `size.width` instead of `width`. Unlike `width`, the `size` property can have negative components, so we get the correct behavior:

```swift
extension CGRect {
    subscript(_ point: UnitPoint) -> CGPoint {
        get {
            return .init(x: minX + point.x * width, y: minY + point.y * height)
        }
        set {
            var oldValue = self
            switch point.x {
            // ...
            }
            if size.width < 50 {
                self = oldValue
            }
        }
    }
}
```

16:37 Now we can drag properly in either direction. With this fixed, we can apply the same logic to the unit point's Y.

## Vertical Mutations

17:16 We add a switch over `point.y`. If it’s `1`, we adjust the bottom handles, updating the rect's height. If it’s `0`, we adjust the top handles by moving the origin and changing the height. Otherwise, we do nothing. We also add the same boundary check for the height:

```swift
extension CGRect {
    subscript(_ point: UnitPoint) -> CGPoint {
        get {
            return .init(x: minX + point.x * width, y: minY + point.y * height)
        }
        set {
            var oldValue = self
            switch point.x {
            case 1:
                size.width += newValue.x - maxX
            case 0:
                let newWidth = maxX - newValue.x
                origin.x = newValue.x
                size.width = newWidth
            default:
                ()
            }
            if size.width < 50 {
                self = oldValue
            }

            switch point.y {
            case 1:
                size.height += newValue.y - maxY
            case 0:
                let newHeight = maxY - newValue.y
                origin.y = newValue.y
                size.height = newHeight
            default: ()
            }
            if size.height < 50 {
                self = oldValue
            }
        }
    }
}
```

17:58 This mostly works, but we realize the `oldValue` we use for height checks must be updated after applying the X changes. Otherwise, we'd be reverting the width as well as the height once we reach the minimum height:

```swift
extension CGRect {
    subscript(_ point: UnitPoint) -> CGPoint {
        get {
            return .init(x: minX + point.x * width, y: minY + point.y * height)
        }
        set {
            var oldValue = self
            switch point.x {
            case 1:
                size.width += newValue.x - maxX
            case 0:
                let newWidth = maxX - newValue.x
                origin.x = newValue.x
                size.width = newWidth
            default:
                ()
            }
            if size.width < 50 {
                self = oldValue
            }
            oldValue = self
            switch point.y {
            case 1:
                size.height += newValue.y - maxY
            case 0:
                let newHeight = maxY - newValue.y
                origin.y = newValue.y
                size.height = newHeight
            default: ()
            }
            if size.height < 50 {
                self = oldValue
            }
        }
    }
}
```

18:41 Now we can drag vertically and horizontally with correct boundary behavior. When one dimension reaches its minimum, the other still updates smoothly. This separates X and Y boundaries correctly.

## Discussion

19:01 Sizing turns out to be tricky to get right. The good thing is that once we try it, problems become obvious immediately. This reminds us of when we worked on text selection, which was also easy to test, but difficult to implement.

19:20 We wonder if the resize handles themselves should be focusable, but that's for another time. We're also still lacking text editing inside the nodes, multi-node selection and dragging, and a proper distinction between focus and selection. It'd also be nice to look at styling and animation. Lots to do next week!
