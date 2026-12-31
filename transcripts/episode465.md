00:06 Today we want to add snapping to our node editor. This will behave similarly to the snapping we see in Keynote: when we resize a node, it should snap to familiar widths, and we should see a visual indicator for that. Besides the width, we could implement all kinds of snapping — e.g. to easily align nodes by their edges or centers, or to make the spacing between nodes equal — but we'll focus on width snapping as a clear example of how we approach this kind of feature.

00:41 When we drag a node's edge to resize it, we want a yellow indicator to appear above it showing its current width. When we drag close enough to the width of another node, the resizing should automatically snap to that width. Nodes with the same width should all show the yellow indicator.

## Shared Model

00:59 We need to decide how to manage our model data. One option is to propagate the current drag width up through a preference, read it in the model, and act on it there. That would also mean passing along which node is being resized. But instead of always pushing information up, we can also propagate the model down. This can include the entire graph model or just a part of it. Passing the entire model down as a binding lets child views read and update shared state directly, but it also means those views depend on the whole model and may redraw unnecessarily whenever anything changes. That's one tradeoff. The other is that views become tightly coupled with the model, which makes isolating and testing them more difficult.

02:22 Despite those tradeoffs, let's try passing the `EditableGraph` model down the view tree. This means that in `ResizeModifier`, we no longer need a separate frame binding, but we do need to know which node we're dealing with:

```swift
NodeView(node: node, isSelected: state.selection[contains: node.id])
    // ...
    .modifier(ResizeModifier(node: node.id, model: $state) {
        state.resizeStarted(node.id)
    })
    // ...
```

02:54 We can convert the `enabled` property into a computed one. Up to now, we passed this Boolean in to show or hide the handles depending on whether or not the node was selected, but we can now read this state directly from the model:

```swift
struct ResizeModifier: ViewModifier {
    var node: Node.ID
    @Binding var model: EditableGraph

    var onStart: () -> ()
    
    var enabled: Bool {
        model.selection[contains: node]
    }
    
    // ...
}
```

03:46 We still need a binding to the node's frame in the graph, and we can construct it as a local variable inside the `body` function:

```swift
struct ResizeModifier: ViewModifier {
    // ...

    func body(content: Content) -> some View {
        let frameBinding = $model.graph[node: node].frame
        content
            .overlay {
                if enabled {
                    ForEach(positions, id: \.self) { point in
                        ResizeHandle(frame: frameBinding, point: point, onStart: onStart)
                    }
                }
            }
    }
}
```

04:52 The issue of the resize handles not moving with the drag gesture is back because we used the wrong graph to construct the frame binding. We should use the translated graph instead:

```swift
let frameBinding = $model.translated[node: node].frame
```

05:11 The problem is that our computed `translated` property only has a getter. To make the binding work in both directions, we need to add a setter that reverses the transformation. That means we'll store the new translated graph and subtract the current drag translation from it to compute the original:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero
    var resizeStart: CGPoint? = nil

    // ...

    var translated: Graph {
        get {
            graph.translated(translation: dragTranslation, selection: selection)
        }
        set {
            graph = graph.translated(translation: -dragTranslation, selection: selection)
        }
    }
    // ...
}
```

06:18 Since `dragTranslation` is a `CGSize`, we need to implement the prefix `-` operator for that type in our helpers file, `Vector.swift`:

```swift
extension Vector2 {
    // ...

    static prefix func -(lhs: Self) -> Self {
        Self(x: -lhs.x, y: -lhs.y)
    }
}
```

07:11 Now the resize handles move together with the dragged node, but resizing still isn't functional. The issue is in the `translated` setter — we should be using `newValue` instead of the existing `graph`:

```swift
struct EditableGraph {
    // ...
    var translated: Graph {
        get {
            graph.translated(translation: dragTranslation, selection: selection)
        }
        set {
            graph = newValue.translated(translation: -dragTranslation, selection: selection)
        }
    }
    // ...
}
```

## Width Indicators

08:04 Next, we want to add a visual indicator showing the width of a node that's being resized. We add another overlay to `ResizeModifier` for the width indicator, and we give it a top alignment:

```swift
struct ResizeModifier: ViewModifier {
    // ...
    func body(content: Content) -> some View {
        let frameBinding = $model.translated[node: node].frame
        content
            .overlay {
                // ...
            }
            .overlay(alignment: .top) {
                WidthIndicator()
            }
    }
}
```

08:59 We can write `WidthIndicator` as a `Shape` and then draw it with a yellow stroke:

```swift
struct ResizeModifier: ViewModifier {
    // ...
    func body(content: Content) -> some View {
        let frameBinding = $model.translated[node: node].frame
        content
            .overlay {
                // ...
            }
            .overlay(alignment: .top) {
                WidthIndicator()
                    .stroke(.yellow, lineWidth: 1)
            }
    }
}

struct WidthIndicator: Shape {
    nonisolated func path(in rect: CGRect) -> Path {


    }
}
```

09:30 Inside the shape's path, we draw lines from the top-leading to the bottom-leading corner, from the leading edge to the trailing edge, and finally from the top-trailing to the bottom-trailing corner. The rect's unit point subscript helps to keep this kind of code readable:

```swift
struct WidthIndicator: Shape {
    nonisolated func path(in rect: CGRect) -> Path {
        Path { p in
            p.move(to: rect[.topLeading])
            p.addLine(to: rect[.bottomLeading])
            p.move(to: rect[.leading])
            p.addLine(to: rect[.trailing])
            p.move(to: rect[.topTrailing])
            p.addLine(to: rect[.bottomTrailing])
        }
    }
}
```

10:30 We give the indicator a fixed height of 10 points:

```swift
struct ResizeModifier: ViewModifier {
    // ...
    func body(content: Content) -> some View {
        let frameBinding = $model.translated[node: node].frame
        content
            .overlay {
                // ...
            }
            .overlay(alignment: .top) {
                WidthIndicator()
                    .stroke(.yellow, lineWidth: 1)
                    .frame(height: 10)
            }
    }
}
```

10:38 To position it correctly, we offset it upward so that it appears just above the node's top edge. But we also need to position the indicator here, because the node view's offset doesn't apply to it:

```swift
struct ResizeModifier: ViewModifier {
    // ...
    func body(content: Content) -> some View {
        let frameBinding = $model.translated[node: node].frame
        content
            .overlay {
                // ...
            }
            .overlay(alignment: .top) {
                WidthIndicator()
                    .stroke(.yellow, lineWidth: 1)
                    .frame(height: 10)
                    .offset(y: -10)
                    .position(frameBinding.wrappedValue[.top])
            }
    }
}
```

## Resizing Logic

12:54 Now let's work on the actual resizing behavior. We need to somehow keep track of whether or not we're resizing a node. To keep our code clean, we can start by moving the resizing logic out of the `ResizeHandle` and into the `ResizeModifier`. This allows us to detect when resizing starts and ends without having every handle store its own state. `ResizeHandle` can be purely focused on drawing the handles:

```swift
struct ResizeHandle: View {
    var body: some View {
        Rectangle()
            .fill(.white)
            .stroke(Color.black)
            .frame(width: 6, height: 6)
    }
}
```

13:42 The handle now takes no parameters. The modifier owns the start point and coordinates the gestures for all handles. We add a local variable, `frame`, because we access the binding's wrapped value in a few places:

```swift
struct ResizeModifier: ViewModifier {
    // ...
    func body(content: Content) -> some View {
        let frameBinding = $model.translated[node: node].frame
        let frame = frameBinding.wrappedValue
        content
            .overlay {
                if enabled {
                    ForEach(positions, id: \.self) { point in
                        ResizeHandle()
                            .position(frame[point])
                            .gesture(DragGesture(minimumDistance: 0).onChanged({ value in
                                guard let startPoint = model.resizeStart else {
                                    model.resizeStart = value.location
                                    onStart()
                                    return
                                }
                                frameBinding.wrappedValue[point] = startPoint + value.translation
                            }).onEnded { _ in
                                model.resizeStart = nil
                            })

                    }
                }
            }
            .overlay(alignment: .top) {
                WidthIndicator()
                    .stroke(.yellow, lineWidth: 1)
                    .frame(height: 10)
                    .offset(y: -10)
                    .position(frame[.top])
            }
    }
}
```

14:19 We can now move the resizing state into the model itself. We add a new property, `resizeStart`, to `EditableGraph`. When this value is non-`nil`, it means we're currently resizing:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero
    var resizeStart: CGPoint? = nil

    // ...
}
```

14:46 The modifier now checks `model.resizeStart` to determine whether resizing is happening. We could also move more of this logic, like the body of the `onEnded` closure, into methods on the model:

```swift
struct ResizeModifier: ViewModifier {
    var node: Node.ID
    @Binding var model: EditableGraph

    // ...

    func body(content: Content) -> some View {
        let frameBinding = $model.translated[node: node].frame
        let frame = frameBinding.wrappedValue
        content
            .overlay {
                if enabled {
                    ForEach(positions, id: \.self) { point in
                        ResizeHandle()
                            .position(frame[point])
                            .gesture(DragGesture(minimumDistance: 0).onChanged({ value in
                                guard let startPoint = model.resizeStart else {
                                    model.resizeStart = value.location
                                    onStart()
                                    return
                                }
                                frameBinding.wrappedValue[point] = startPoint + value.translation
                            }).onEnded { _ in
                                model.resizeStart = nil
                            })

                    }
                }
            }
            .overlay(alignment: .top) {
                // ...
            }
    }
}
```

15:15 Now that we know if we're resizing, we can let the model compute the width of the node currently being resized, making it available to every other node:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero
    var resizeStart: CGPoint? = nil

    var isDragging: Bool { dragTranslation != .zero }

    var currentResizeWidth: CGFloat? {
        resizeStart == nil ? nil : translated[node: selection.first!].frame.width
    }

    // ...
}
```

16:45 In `ResizeModifier`, we could now conditionally show the width indicator if the node's current width matches the model's tracked resize width (within 10 points difference):

```swift
struct ResizeModifier: ViewModifier {
    var node: Node.ID
    @Binding var model: EditableGraph

    // ...

    func body(content: Content) -> some View {
        let frameBinding = $model.translated[node: node].frame
        let frame = frameBinding.wrappedValue
        content
            .overlay {
                // ...
            }
            .overlay(alignment: .top) {
                if abs(frame.width - (model.currentResizeWidth ?? 0)) < 10 {
                    WidthIndicator()
                        .stroke(.yellow, lineWidth: 1)
                        .frame(height: 10)
                        .offset(y: -10)
                        .position(frame[.top])
                }
            }
    }
}
```

## Snapping

17:40 With the indicator working, we can add the snapping. We create a method on the model that returns all "snappable" widths. This method collects the widths of all other nodes except the currently selected one. When resizing, we can check whether the current width is close to one of these widths and snap to it:

```swift
struct EditableGraph {
    // ...
    func snappableWidths() -> [CGFloat] {
        graph.nodes
            .filter { !selection.contains($0.id) }
            .map(\.frame.width)
    }
    // ...
}
```

18:58 When updating the frame width in `ResizeModifier`, we call a helper, `snap(to:)`, passing in the array of widths:

```swift
// ...
ForEach(positions, id: \.self) { point in
    ResizeHandle()
        .position(frame[point])
        .gesture(DragGesture(minimumDistance: 0).onChanged({ value in
            // ...
            frameBinding.wrappedValue[point] = startPoint + value.translation
            frameBinding.wrappedValue.size.width.snap(to: model.snappableWidths())
        }).onEnded { _ in
            // ...
        })
}
// ...
```

19:45 We implement the `snap(to:)` helper in an extension of `CGFloat`. It compares the current value to an array of possible values, finds the nearest one, and updates the value to it:

```swift
extension CGFloat {
    mutating func snap(to values: [CGFloat], tolerance: CGFloat = 10) {
        let diffs = values.map { $0 - self }.sorted { abs($0) < abs($1) }
        self += diffs[0]
    }
}
```

21:36 Now the value will always snap to the nearest value from the array, but we only want this to happen if the nearest value is within a reasonable distance. So, we add a tolerance parameter with a default value of 10 points, and we check that the difference is below this tolerance before updating the current value:

```swift
extension CGFloat {
    mutating func snap(to values: [CGFloat], tolerance: CGFloat = 10) {
        let diff = values.map { $0 - self }.sorted { abs($0) < abs($1) }.first
        if let d = diff, d < tolerance {
            self += d
        }
    }
}
```

23:23 The snapping now only works in one direction because there's a mistake in our helper function. We need to check if the absolute difference is less than the tolerance to account for negative values:

```swift
extension CGFloat {
    mutating func snap(to values: [CGFloat], tolerance: CGFloat = 10) {
        let diff = values.map { $0 - self }.sorted { abs($0) < abs($1) }.first
        if let d = diff, abs(d) < tolerance {
            self += d
        }
    }
}
```

24:09 The snapping now feels good. When we resize a node to match another node's width, both show yellow indicators, and the dragged node snaps to the same width.

24:29 Looking at the code, we could do a similar refactoring to what we did in the previous episode — moving the resizing logic into the model. That would clean things up a lot. For now, though, it's fine to leave this inside the resize modifier, even if it's a bit harder to test.
