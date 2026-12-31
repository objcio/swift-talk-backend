00:06 Today we want to refactor how we represent and manage the graph. Right now, a lot of view-specific logic — i.e. selection, dragging, and resizing — lives inside the `GraphView`. We also have a `Graph` struct that holds the data. What we want is an intermediate layer between the view and the data, where we can move all the handling of tapping, pressing, and dragging out of the view layer and into something more testable.

00:39 To do that, we look at the properties that currently live in the view and package them up in something like an `EditableGraph` model. We don’t want to mix this logic into `Graph` itself, since that struct should stay purely data. So we define a new type to hold both the data and the view-related state:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero

    var isDragging: Bool { dragTranslation != .zero }
}
```

01:09 Then we replace the multiple state properties in our view with a single binding to this `EditableGraph`. We also update the property references to go through `state`, like `state.isDragging`, `state.graph`, or `state.selection`. It looks messy for the moment, but we’re preparing for the next step when logic moves out of the view:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        // ...
    }
}
```

02:44 In `ContentView`, we now initialize an `EditableGraph` with our sample graph, and we pass it as a binding to `GraphView`:

```swift
struct ContentView: View {
    @State var graph = EditableGraph(graph: exampleGraph)
    
    var body: some View {
        GraphView(state: $graph)
            .padding()
    }
}
```

03:03 Everything still works as before: selection, dragging, and resizing all behave correctly. The only real change so far is that we’ve collapsed several view states into a single struct. From here, we can start pulling logic out of the view and into that struct.

## Extracting Logic

03:33 We start with an easy one: the key press handler. Currently, we check if the Tab key is pressed in the view, and we can move this entire check to `EditableGraph`, but we choose to write a simpler method — one that only deals with presses of the Tab key:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        // ...
        ZStack(alignment: .topLeading) {
            // ...
        }
        // ...
        .onKeyPress { press in
            if press.key == .tab {
                return state.tabPressed()
            }
            return .ignored
        }
    }
}
```

04:43 The `tabPressed` method updates the selection, and it returns an enum case indicating whether the event was handled. It must be marked `mutating` because it modifies the struct's state:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero

    var isDragging: Bool { dragTranslation != .zero }

    mutating func tabPressed() -> KeyPress.Result {
        guard let nodeID = graph.node(after: selection) else { return .ignored}
        selection = [nodeID]
        return .handled
    }
}
```

05:32 This compiles and works just like before. Pressing Tab cycles through the nodes, and the selection updates correctly. The event logic is now encapsulated in `EditableGraph`, and the view no longer needs to know what to do when it receives a Tab press — it just forwards the call.

05:57 That's basically what we're already doing in `onModifierKeysChanged`; we just forward the state to the struct:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        // ...
        ZStack(alignment: .topLeading) {
            // ...
        }
        .onModifierKeysChanged { old, new in
            state.modifiers = new
        }
        .onKeyPress { press in
            // ...
        }
    }
}
```

06:01 Next, we can look at the tap gesture. Each node tap currently modifies the selection logic in place, but that can also be moved into `EditableGraph`. We'll write a method called `tapped`, and we'll pass along the node's ID:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        // ...
        ZStack(alignment: .topLeading) {
            // ...
            ForEach(tempGraph.nodes) { node in
                let nodeBinding = state.isDragging ? .constant(node) : $state.graph[node: node.id]
                NodeView(node: node, isSelected: state.selection[contains: node.id])
                    // ...
                    .onTapGesture {
                        state.tapped(node: node.id)
                    }
            }
        }
        .onModifierKeysChanged { old, new in
            state.modifiers = new
        }
        .onKeyPress { press in
            if press.key == .tab {
                return state.tabPressed()
            }
            return .ignored
        }
    }
}
```

06:28 And we paste the handling code into the new mutating method:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero

    // ...

    mutating func tapped(node: Node.ID) {
        if !modifiers.contains(.shift) {
            selection.removeAll()
        }
        selection[contains: node].toggle()
    }
}
```

06:48 This approach keeps the tap logic in the view. We could go further and consolidate all gestures, but that'd mean we have to reimplementing hit testing ourselves. Keeping the tap gestures in the view still feels like the right balance — we leverage SwiftUI’s built-in hit testing while still having a testable state struct.

07:23 Next, we can move the drag gesture handling into the struct. A method on `EditableGraph` that handles drag updates would need to receive both the ID of the node we're dragging and the drag translation:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        // ...
        ZStack(alignment: .topLeading) {
            // ...
            ForEach(tempGraph.nodes) { node in
                let nodeBinding = state.isDragging ? .constant(node) : $state.graph[node: node.id]
                NodeView(node: node, isSelected: state.selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .gesture(DragGesture().onChanged({ value in
                        state.dragChanged(node: node.id, translation: value.translation)
                    }).onEnded({ _ in
                        // ...
                    }))
                    // ...
            }
        }
        // ...
    }
}
```

08:28 Inside that method, we ensure dragging an unselected node selects it, and we keep track of the ongoing drag gesture's translation:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero

    // ...

    mutating func dragChanged(node: Node.ID, translation: CGSize) {
        if !selection.contains(node) {
            selection = [node]
        }
        dragTranslation = translation
    }
}
```

09:03 Similarly, we call a method in the gesture's `onEnded` closure:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        let tempGraph = // ...
        ZStack(alignment: .topLeading) {
            // ...
            ForEach(tempGraph.nodes) { node in
                let nodeBinding = state.isDragging ? .constant(node) : $state.graph[node: node.id]
                NodeView(node: node, isSelected: state.selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .gesture(DragGesture().onChanged({ value in
                        state.dragChanged(node: node.id, translation: value.translation)
                    }).onEnded({ _ in
                        state.dragEnded()
                    }))
                    // ...
            }
        }
        // ...
    }
}
```

09:25 `EditableGraph` now handles the end of the drag by committing the translated graph back and clearing the temporary translation:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero

    // ...

    mutating func dragEnded() {
        graph = tempGraph
        dragTranslation = .zero
    }
}
```

09:36 We still need to move over `tempGraph` as well. This is currently a variable we compute in the view, but it can become a computed property on the struct:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        let tempGraph = state.translated
        ZStack(alignment: .topLeading) {
            // ...
        }
        // ...
    }
}
```

09:49 The computed property returns a graph that has the drag translation applied to it. It'll be used by both the view to display live updates and in `dragEnded` to commit the changes:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero

    // ...

    var translated: Graph {
        graph.translated(translation: dragTranslation, selection: selection)
    }

    mutating func dragEnded() {
        graph = translated
        dragTranslation = .zero
    }
}
```

10:31 The result is much cleaner: the view now only detects the input events we're interested in, and the `EditableGraph` owns all the logic. The same complexity still exists, but it’s now centralized, testable, and much easier to read without all the view code around it.

## Improving the Resize Behavior

11:26 Let's look at resize handling next. When multiple nodes are selected and one is resized, only that one should remain selected. For this, we can add an `onStart` callback to the resize handle. This gives us a hook when resizing begins:

```swift
struct ResizeHandle: View {
    @Binding var frame: CGRect
    @State var startPoint: CGPoint? = nil
    var point: UnitPoint
    var onStart: () -> ()
    
    var body: some View {
        // ...
    }
}
```

12:09 We also add the callback to the `ResizeModifier`, and we propagate calls from the resize handles:

```swift
struct ResizeModifier: ViewModifier {
    var enabled: Bool
    @Binding var frame: CGRect
    var onStart: () -> ()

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
                        ResizeHandle(frame: $frame, point: point, onStart: onStart)
                    }
                }
            }
    }
}
```

12:23 In the graph view, we can now use the new closure to update the selection when resizing starts:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        let tempGraph = state.translated
        ZStack(alignment: .topLeading) {
            // ...
            ForEach(tempGraph.nodes) { node in
                let nodeBinding = state.isDragging ? .constant(node) : $state.graph[node: node.id]
                NodeView(node: node, isSelected: state.selection[contains: node.id])
                    // ...
                    .modifier(ResizeModifier(enabled: state.selection[contains: node.id], frame: nodeBinding.frame) {
                        state.selection = [node.id]
                    })
                    // ...
            }
        }
        // ...
    }
}
```

12:44 The callback triggers when the drag gesture begins inside `ResizeHandle` at the same time as when we store the gesture's `startPoint`:

```swift
struct ResizeHandle: View {
    @Binding var frame: CGRect
    @State var startPoint: CGPoint? = nil
    var point: UnitPoint
    var onStart: () -> ()
    
    var body: some View {
        Rectangle()
            .fill(.white)
            .stroke(Color.black)
            .frame(width: 6, height: 6)
            .position(frame[point])
            .gesture(DragGesture(minimumDistance: 0).onChanged({ value in
                guard let startPoint else {
                    startPoint = value.location
                    onStart()
                    return
                }
                frame[point] = startPoint + value.translation
            }).onEnded { _ in
                startPoint = nil
            })
    }
}
```

13:05 Now, when we select multiple nodes and we start resizing one of them, the resized node becomes the only selected one.

13:15 Even though the updating of the selection is one line of code, it'd be cleaner to move this into `EditableGraph` as a method, so that we can have all selection logic in one place. We call this method, `resizeStarted`, from the modifier's `onStart` closure:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        let tempGraph = state.translated
        ZStack(alignment: .topLeading) {
            // ...
            ForEach(tempGraph.nodes) { node in
                let nodeBinding = state.isDragging ? .constant(node) : $state.graph[node: node.id]
                NodeView(node: node, isSelected: state.selection[contains: node.id])
                    // ...
                    .modifier(ResizeModifier(enabled: state.selection[contains: node.id], frame: nodeBinding.frame) {
                        state.resizeStarted(node.id)
                    })
                    // ...
            }
        }
        // ...
    }
}
```

14:31 And we add the corresponding method to `EditableGraph`:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero

    // ...

    mutating func resizeStarted(_ node: Node.ID) {
        selection = [node]
    }
}
```

14:57 This makes the resize logic consistent with the rest. It still binds directly to our data, which isn't a bad thing per se, but it might limit our options to do something else, e.g. handle the resizing of node groups. But for now, it’s a big improvement that all selection logic is isolated and easier to reason about. Let's see what else we can improve in the next episode.
