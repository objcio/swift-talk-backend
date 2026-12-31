00:06 Today we continue working on multi-selection. One of the issues in our graph editor is that we can select multiple nodes, but we can't drag them all at once yet. At the moment, the drag gesture is handled inside each node view, so it can only update a single node. To make multiple nodes move, we need to pull that logic one level higher so that we can update every selected node.

## Translation

00:45 Looking at how we currently handle this, we store a start point when dragging begins, and then apply the translation as the drag changes:

```swift
struct DragModifier: ViewModifier {
    @Binding var location: CGPoint
    @State private var startPoint: CGPoint?
    
    func body(content: Content) -> some View {
        content
            .gesture(DragGesture().onChanged({ value in
                if startPoint == nil {
                    startPoint = location
                }
                location = startPoint! + value.translation
            }).onEnded({ _ in
                startPoint = nil
            }))
    }
}
```

While doing this, we directly modify the graph data itself. Because we pass in a binding to the node’s location, we end up mutating the real model data continuously as the drag happens.

01:15 One possible improvement would be to propagate the translation out of this drag modifier, so that on a higher level, we can create a temporary copy of the graph, apply the translation to the selected nodes, and render the result during the drag gesture. That way, we only have to update the actual graph data when the gesture ends.

01:59 So, we change the binding to represent the drag gesture's translation. We no longer need the starting point, and we can skip the `onEnded` closure for now:

```swift
struct DragModifier: ViewModifier {
    @Binding var translation: CGSize
    
    func body(content: Content) -> some View {
        content
            .gesture(DragGesture().onChanged({ value in
                translation = value.translation
            }).onEnded({ _ in

            }))
    }
}
```

02:22 In `GraphView`, we add a state variable for the drag translation, and we derive a binding from it to pass to the drag modifier:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []
    @State private var dragTranslation: CGSize = .zero

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
                .contentShape(.rect)
                .onTapGesture {
                    selection = []
                }
            ForEach(tempGraph.edges) { edge in
                let resolved = tempGraph.resolve(edge)
                Edgeview(edge: resolved)
            }
            ForEach(tempGraph.nodes) { node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .modifier(DragModifier(translation: $dragTranslation))
                    // ...
            }
        }
        // ...
    }
}
```

02:41 At first, this only stores the translation value locally without visibly doing anything. But now we can extend `Graph` with a method that applies the translation to the selected nodes. In this method, we copy `self`, loop through the selection, and update each node’s frame origin by the translation. Finally, we return the copy:

```swift
extension Graph {
    func translated(translation: CGSize, selection: Set<Node.ID>) -> Self {
        var copy = self
        for node in selection {
            let ix = nodes.firstIndex { $0.id == node }!
            copy.nodes[ix].frame.origin += translation
        }
        return copy
    }
}
```

04:20 Now we should be able to select multiple nodes, drag them, and see them move. But we're still rendering the original graph, so we don't see anything changing yet. To make the graph update as we drag, we need to work with a translated copy of the graph. Back in `GraphView`, we take our current graph, we apply the translation, and we render that temporary graph instead of the original:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []
    @State private var dragTranslation: CGSize = .zero

    var body: some View {
        let tempGraph = graph.translated(translation: dragTranslation, selection: selection)
        ZStack(alignment: .topLeading) {
            Color.clear
                .contentShape(.rect)
                .onTapGesture {
                    selection = []
                }
            ForEach(tempGraph.edges) { edge in
                let resolved = tempGraph.resolve(edge)
                Edgeview(edge: resolved)
            }
            ForEach(tempGraph.nodes) { node in
                let nodeBinding = isDragging ? .constant(node) : $graph[node: node.id]
                NodeView(node: node, isSelected: selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .modifier(DragModifier(translation: $dragTranslation))
//                    .modifier(ResizeModifier(enabled: selection[contains: node.id], frame: $node.frame))
                    .onTapGesture {
                        if !modifiers.contains(.shift) {
                            selection.removeAll()
                        }
                        selection[contains: node.id].toggle()
                    }
            }
        }
        // ...
    }
}
```

05:45 The binding-based `ForEach` doesn't work with the temporary graph, so we comment out the resize handles for now and focus on getting drag working.

06:20 Everything looks OK now, so let's give it another try. When we drag multiple selected nodes, they move together, so that works. But as soon as we start another drag, the nodes jump back to their original positions. This happens because we never commit the translated graph back to our data model; we need to handle the drag end and assign the translated graph back to `graph`. 

Our existing drag modifier isn't very helpful anymore, since all it does is forward the translation. We'd have to introduce a function parameter to handle the end of the gesture, but then we'd basically be replicating `DragGesture` with our modifier. So, we can remove the modifier and handle the drag directly in `GraphView`:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []
    @State private var dragTranslation: CGSize = .zero

    var body: some View {
        let tempGraph = graph.translated(translation: dragTranslation, selection: selection)
        ZStack(alignment: .topLeading) {
            Color.clear
                .contentShape(.rect)
                .onTapGesture {
                    selection = []
                }
            ForEach(tempGraph.edges) { edge in
                let resolved = tempGraph.resolve(edge)
                Edgeview(edge: resolved)
            }
            ForEach(tempGraph.nodes) { node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .gesture(DragGesture().onChanged({ value in
                        dragTranslation = value.translation
                    }).onEnded({ _ in
                        graph = tempGraph
                        dragTranslation = .zero
                    }))
                    // ...
            }
        }
        // ...
    }
}
```

08:10 In the gesture's `onChanged` closure, we update `dragTranslation` with the gesture value. In `onEnded`, we write the translated graph to the model, and we reset `dragTranslation` so the next drag starts cleanly.

## Fixing the Selection

09:10 Let’s see if that improves things. Now dragging selected nodes works across multiple drags. But dragging an unselected node does nothing, because only selected nodes move. Previously, this wasn’t an issue, since dragging a node directly changed it. To fix this, we should automatically select a node when we start dragging it:

```swift
struct GraphView: View {
    // ...
    var body: some View {
        let tempGraph = graph.translated(translation: dragTranslation, selection: selection)
        ZStack(alignment: .topLeading) {
            // ...
            ForEach(tempGraph.nodes) { node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .gesture(DragGesture().onChanged({ value in
                        if !selection.contains(node.id) {
                            selection = [node.id]
                        }
                        dragTranslation = value.translation
                    }).onEnded({ _ in
                        graph = tempGraph
                        dragTranslation = .zero
                    }))
                    // ...
            }
        }
        // ...
    }
}
```

10:12 This way, if multiple nodes are selected, dragging one of them works as expected. And if we drag an unselected node, it takes over the selection and it immediately moves with the drag gesture.

10:34 Dragging and selection now behave correctly. Next, we need to bring back the resize handles we commented out earlier.

## Fixing the Resize Handles

10:55 For the resize handles, the issue is that they expect a binding, but we no longer have bindings when rendering from a temporary graph. One option is to keep a binding to the original node in the original graph. It'd be nice if we could create a binding to a node using a custom subscript on `Graph`:

```swift
// ...
.modifier(
    ResizeModifier(
        enabled: selection[contains: node.id],
        frame: $graph[node: node.id].frame
    )
)
// ...
```

11:42 To make this possible, we add a subscript to `Graph` that returns a node by its ID, with both a getter and a setter. The getter finds the index for the ID and returns the node, while the setter assigns a new value to it:

```swift
struct Graph {
    var nodes: [Node]
    var edges: [Edge]

    func node(with id: Node.ID) -> Node {
        nodes.first { $0.id == id }!
    }

    subscript(node node: Node.ID) -> Node {
        get {
            nodes.first { $0.id == node }!
        }
        set {
            let ix = nodes.firstIndex { $0.id == node }!
            nodes[ix] = newValue
        }
    }

    // ...
}
```

12:29 We can now also delete the `node(with:)` helper function and replace it with this new subscript:

```swift
struct Graph {
    var nodes: [Node]
    var edges: [Edge]

    subscript(node node: Node.ID) -> Node {
        // ...
    }

    func resolve(_ edge: Edge) -> ResolvedEdge {
        let s = self[node: edge.source]
        let d = self[node: edge.destination]
        let sPoint = s.frame[.trailing]
        let dPoint = d.frame[.leading]
        return ResolvedEdge(from: sPoint, to: dPoint)
    }
    // ...
}
```

12:59 Now the resize handles appear again, but they don’t move along with the node we drag. This happens because we render nodes from the translated graph, but the resize handles still read from the original graph. This wouldn't necessarily be a problem, because resizing and dragging don’t happen simultaneously, but it doesn't look right that the handles lag behind when we drag.

13:50 At this point, we’re stacking up more special cases: handling shift, tab, single vs. multi-select, or dragging unselected nodes. The logic is becoming complicated and deeply embedded in the view. But before rethinking the bigger structure, let’s first fix the resize handle positions.

14:22 A temporary solution is to provide `.constant` bindings to translated nodes when dragging. If `isDragging` is `true`, we bind to the translated node instead of to the original. Otherwise, we keep the normal binding:

```swift
struct GraphView: View {
    // ...

    var body: some View {
        let tempGraph = graph.translated(translation: dragTranslation, selection: selection)
        ZStack(alignment: .topLeading) {
            // ...
            ForEach(tempGraph.nodes) { node in
                let nodeBinding = isDragging ? .constant(node) : $graph[node: node.id]
                NodeView(node: node, isSelected: selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .gesture(DragGesture().onChanged({ value in
                        if !selection.contains(node.id) {
                            selection = [node.id]
                        }
                        dragTranslation = value.translation
                    }).onEnded({ _ in
                        graph = tempGraph
                        dragTranslation = .zero
                    }))
                    .modifier(
                        ResizeModifier(
                            enabled: selection[contains: node.id],
                            frame: nodeBinding.frame
                        )
                    )
                    // ...
            }
        }
        // ...
    }
}
```

15:15 To track `isDragging`, we can check whether `dragTranslation` is non-zero:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []
    @State private var dragTranslation: CGSize = .zero

    var isDragging: Bool { dragTranslation != .zero }

    var body: some View {
        // ...
    }
}
```

15:29 This approach feels a bit hacky, but the resize handles now move with the nodes during a drag.

## Simplifying the View

15:47 Taking a step back, it would be nice if we could rethink the architecture of our app. Right now, everything — graph data, selection, drag state, modifier keys — is scattered across the view. A cleaner approach would be to keep `Graph` as pure model data and wrap something around it that holds both the graph and the view state. That wrapper could expose methods like `tabPressed` or `nodeTapped` to handle the view logic in a testable manner.

16:20 We can see the need for this if we just look at our view: we have four properties (for the graph, selection, drag translation, and key modifiers) that are tightly coupled, and they don't make much sense without each other. Grouping them into a single struct would simplify the view:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []
    @State private var dragTranslation: CGSize = .zero

    // ...
}
```

16:48 It would also make our code easier to analyze. Right now we can write it, but reading it again in a month from now would be difficult. That's where we can continue next time.
