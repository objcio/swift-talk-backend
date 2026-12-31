00:06 Today we want to take a look at multi-select in our node editor. So far, we’ve used the app’s focus to tab through the elements and show the resize controls for the focused node. But now we want to be able to select multiple nodes.

00:35 When we tap or drag a node, it currently gains focus. But we want to support shift-click to select multiple nodes at once, and not just the last one. Focus cannot do this because it only supports a single target. Or rather, focus follows a path up the view hierarchy: if we focus a text field inside a node, the node itself is also focused, and then the parent container is, and so on. But we cannot apply focus to multiple node views — i.e. sibling views — at the same time.

## Selection State

01:28 To start, we add a `selection` property. On a shift-click, we can add the node to that selection. In `GraphView`, we add a state variable to hold a set of node IDs (for now, we only make the nodes selectable, not the edges):

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focus: Focus?
    @State private var selection: Set<Node.ID> = []

    // ...
}
```

01:54 When tapping the clear background layer, we reset the selection to empty:

```swift
struct GraphView: View {
    // ...

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
                .contentShape(.rect)
                .onTapGesture {
                    selection = []
                }
            // ...
        }
    }
}
```

02:03 In `GraphView`, instead of following focus to modify the selection, we add a tap gesture to the node view, so that we can explicitly set the selection to a node:

```swift
struct GraphView: View {
    // ...

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
            ForEach($graph.nodes) { $node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .modifier(DragModifier(location: $node.frame.origin))
                    .focused($focus, equals: .node(node.id))
                    .modifier(ResizeModifier(enabled: focus == .node(node.id), frame: $node.frame))
                    .onTapGesture {
                        selection = [node.id]
                    }
            }
        }
    }
}
```

02:24 This resets the selection each time, but it's a good first step. Next, we connect the highlighted stroke color to the selected state. We also remove the `focused` call we used to set the view's focus state:

```swift
struct NodeView: View {
    var node: Node
    var isSelected: Bool

    var body: some View {
        Rectangle()
            .fill(.background)
            .stroke(isSelected ? Color.accentColor : .primary, lineWidth: 2)
            .frame(width: node.frame.width, height: node.frame.height)
            .overlay {
                TextField("Title", text: .constant(node.title))
            }
            .focusable()
            .focusEffectDisabled()
    }
}
```

03:19 We now need to pass `isSelected` into each `NodeView`, for which we'll write a handy subscript on `Set`:

```swift
struct GraphView: View {
    // ...
    @State private var selection: Set<Node.ID> = []

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
            ForEach($graph.nodes) { $node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    // ...
            }
        }
    }
}
```

```swift
extension Set {
    subscript(contains el: Element) -> Bool {
        get {
            contains(el)
        }
        set {
            if newValue {
                insert(el)
            } else {
                remove(el)
            }
        }
    }
}
```

04:05 Adding and removing elements of a set in this way seems unusual, but it'll be helpful once we start using this subscript to create bindings.

04:25 Currently the resize handles appear when a node has focus. We change that so the handles are enabled when a node is selected instead:

```swift
struct GraphView: View {
    // ...

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
            ForEach($graph.nodes) { $node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    // ...
                    .modifier(ResizeModifier(enabled: selection[contains: node.id], frame: $node.frame))
                    .onTapGesture {
                        selection = [node.id]
                    }
            }
        }
    }
}
```

05:10 Now when we press Tab, the first node receives focus. We add a subtle overlay, so that focus and selection are separately visualized:

```swift
struct GraphView: View {
    // ...

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
            ForEach($graph.nodes) { $node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    .overlay {
                        if focus == .node(node.id) {
                            Color.red.opacity(0.2)
                        }
                    }
                    // ...
            }
        }
    }
}
```

05:41 With the overlay, we can see how the selection remains stable while the focus moves with the Tab key. This feels wrong; selection should generally follow focus. And from a user perspective, the focus concept should remain more or less invisible, as the user only cares about selection. Focus is more of an internal concept describing how events flow through the interface.

## Selecting Multiple Nodes

06:20 To add support for multi-select, we track changes to the modifier keys, and we store the active modifiers in a state property:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
            ForEach($graph.nodes) { $node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    // ...
                    .onTapGesture {
                        selection = [node.id]
                    }
            }
        }
        .onModifierKeysChanged { old, new in
            modifiers = new
        }
    }
}
```

07:28 If Shift isn't held down during a tap, we clear the selection before adding the tapped node to it:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
            ForEach($graph.nodes) { $node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    // ...
                    .onTapGesture {
                        if !modifiers.contains(.shift) {
                            selection.removeAll()
                        }
                        selection.insert(node.id)
                    }
            }
        }
        .onModifierKeysChanged { old, new in
            modifiers = new
        }
    }
}
```

08:01 The tap gesture used to select a node doesn't block the focus. Because the node view is still focusable, it automatically receives focus when it's tapped. But now we can also click to select a single node, or shift-click to select multiple nodes.

08:47 But then we have to think about how shifting the focus with the tab key should interact with our selection. Currently, we can select two nodes, and then press Tab to move the focus to the third node, but it feels weird that the selection doesn't move together with the focus.

09:11 Perhaps we can fix this by detecting focus changes and updating our selection. Using `onChange(of: focus)`, we can make sure that a newly focused node also becomes the sole selection:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focus: Focus?
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
        }
        .onModifierKeysChanged { old, new in
            modifiers = new
        }
        .onChange(of: focus) { oldValue, newValue in
            guard case let .node(id) = newValue else { return }
            selection = [id]
        }
    }
}
```

10:41 Now the selection changes along with the focus, but multi-selection is broken, because we immediately reset the selection as soon as a node receives focus. And we can't fix this by always adding the newly focused node to the selection:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focus: Focus?
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
        }
        .onModifierKeysChanged { old, new in
            modifiers = new
        }
        .onChange(of: focus) { oldValue, newValue in
            guard case let .node(id) = newValue else { return }
            selection.insert(id)
        }
    }
}
```

11:40 Now we have the problem that the selection only extends. As we tab, more and more nodes get selected, which isn't what we want. However, we can apply the same logic as in the tap gesture and clear the selection if the Shift key isn't held:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focus: Focus?
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
        }
        .onModifierKeysChanged { old, new in
            modifiers = new
        }
        .onChange(of: focus) { oldValue, newValue in
            guard case let .node(id) = newValue else { return }
            if !modifiers.contains(.shift) {
                selection.removeAll()
            }
            selection.insert(id)
        }
    }
}
```

12:03 We can now use Tab to shift the focus, and we can shift-click to select multiple nodes, but we have a new problem: we can no longer press Shift-Tab to move the focus in the opposite direction without automatically extending the selection.

12:21 The main problem is that focus is the wrong tool for multi-select. Focus represents a single active target in the UI, while selection is a separate concept that can contain many elements. Rather than continue fighting the focus system, we should move to handling selection ourselves.

13:30 For example, we can capture tab presses ourselves by using `onKeyPress` and updating our selection without relying on the system's focus shifts:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focus: Focus?
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
        }
        .onModifierKeysChanged { old, new in
            modifiers = new
        }
        .onKeyPress { press in
            if press.key == .tab {
                print("Tab handled ourselves")
                return .handled
            }
            return .ignored
        }
        .onChange(of: focus) { oldValue, newValue in
            guard case let .node(id) = newValue else { return }
            selection = [id]
        }
    }
}
```

13:58 We see the print statements happening as we press Tab, which means we have full control over which node should become focused and/or selected next. Because we're returning `.handled` from the key-press closure, the tab is no longer handled by the system, and we have to take care of changing focus ourselves. This gives us more control over how we want the interface to behave.

## Removing Focus Logic

15:06 Generally speaking, focus should determine which single element of our UI is active — like a text field, a toggle, etc. For a custom view supporting a selection of multiple elements, it's better to implement the selection logic explicitly, rather than trying to tie into the focus system.

15:35 So we remove the `.onChange(of: focus)` call and anything else having to do with focus. After doing so, we can tab directly between the text fields without extra keystrokes, and selection and multi-select continue to work as implemented.

17:53 One thing we can quickly add is support for deselecting via Shift-click. With our `contains` subscript, we can easily toggle a node's membership in the `selection` set, so that pressing Shift-click on an already selected node removes that node from the selection:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
            ForEach($graph.nodes) { $node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .modifier(DragModifier(location: $node.frame.origin))
                    .modifier(ResizeModifier(enabled: selection[contains: node.id], frame: $node.frame))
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

## Handling Tab Presses

18:18 With selection and modifier tracking in place, we should now implement tab navigation explicitly. When we detect a Tab key press, we can ask the graph for the next node after the current selection and make that the new selection:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
                .contentShape(.rect)
                .onTapGesture {
                    selection = []
                }
            ForEach(graph.edges) { edge in
                let resolved = graph.resolve(edge)
                Edgeview(edge: resolved)
//                    .focusable()
//                    .focused($focus, equals: .edge(edge.id))
            }
            ForEach($graph.nodes) { $node in
                NodeView(node: node, isSelected: selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .modifier(DragModifier(location: $node.frame.origin))
                    .modifier(ResizeModifier(enabled: selection[contains: node.id], frame: $node.frame))
                    .onTapGesture {
                        if !modifiers.contains(.shift) {
                            selection.removeAll()
                        }
                        selection[contains: node.id].toggle()
                    }
            }
        }
        .onModifierKeysChanged { old, new in
            modifiers = new
        }
        .onKeyPress { press in
            if press.key == .tab {
                selection = graph.node(after:selection)
                return .handled
            }
            return .ignored
        }
    }
}
```

20:23 First, we can check if there's an element in the selection at all. If nothing is selected, we can just return the first node:

```swift
struct Graph {
    var nodes: [Node]
    var edges: [Edge]

    // ...

    func node(after selection: Set<Node.ID>) -> Node.ID? {
        guard !selection.isEmpty else {
            return nodes.first?.id
        }
        fatalError()
    }
}
```

21:10 At this stage, things feel awkward because the selection is stored in a set — which is unsorted by definition — and we now need to find the next node after that selection. One approach is to duplicate the nodes array, remove all currently selected ones, and then return the first remaining node's ID:

```swift
struct Graph {
    // ...

    func node(after selection: Set<Node.ID>) -> Node.ID? {
        guard !selection.isEmpty else {
            return nodes.first?.id
        }
        var n = nodes
        n.removeAll { selection.contains($0.id) }
        return n.first?.id
    }
}
```

22:18 The helper method above returns an optional result, so we can use a guard let to unwrap the result. If there's no node ID available, we return `.ignored`. Otherwise, we take that ID and update the selection with it:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @State private var selection: Set<Node.ID> = []
    @State private var modifiers: EventModifiers = []

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
        }
        .onModifierKeysChanged { old, new in
            modifiers = new
        }
        .onKeyPress { press in
            if press.key == .tab {

                guard let nodeID = graph.node(after: selection) else { return .ignored}
                selection = [nodeID]
                return .handled
            }
            return .ignored
        }
    }
}
```

23:19 Trying this out, we can see that the selection jumps to the first available element. Regular selection by clicking is still fine. However, when we press Tab, we can never reach the last element — we always jump to the first node, unless that one is already selected. To fix this, we need to look for the index after the current selection.

24:06 When tabbing, we want to advance to the element that comes after the selected node in the array, so we need to find the indices of the selected nodes. After we map the selection into indices of the nodes array, we can find the maximum index from that set:

```swift
struct Graph {
    // ...

    func node(after selection: Set<Node.ID>) -> Node.ID? {
        guard !selection.isEmpty else {
            return nodes.first?.id
        }
        let ixs = nodes.indices { selection.contains($0.id) }
        let maxIdx = ixs.ranges.map { $0.max()! }.max()

    }
}
```

28:18 With the maximum index identified, we can return the first index after it. But we have to make sure we stay within bounds of the nodes array. If we're already at the end of the array, we return the first node's ID. Otherwise, we return the ID of the node at `maxIdx + 1`:

```swift
struct Graph {
    // ...

    func node(after selection: Set<Node.ID>) -> Node.ID? {
        guard !selection.isEmpty else {
            return nodes.first?.id
        }
        let ixs = nodes.indices { selection.contains($0.id) }
        guard let maxIdx = ixs.ranges.map({ $0.max()! }).max(),
            maxIdx < nodes.endIndex
        else { return nodes.first?.id }
        return nodes[maxIdx + 1].id
    }
}
```

30:22 Testing this shows that selection works, but when we press Tab a few times, the app crashes, so we need to adjust the condition. We have to make sure the maximum index is less than `endIndex - 1` to avoid returning a next index that's beyond the end index. With that fix, we now cycle through the nodes correctly when we keep pressing Tab:

```swift
struct Graph {
    // ...

    func node(after selection: Set<Node.ID>) -> Node.ID? {
        guard !selection.isEmpty else {
            return nodes.first?.id
        }
        let ixs = nodes.indices { selection.contains($0.id) }
        guard let maxIdx = ixs.ranges.map({ $0.max()! }).max(),
            maxIdx < nodes.endIndex - 1
        else { return nodes.first?.id }
        return nodes[maxIdx + 1].id
    }
}
```

30:58 Now the behavior looks good: if two nodes are selected, pressing Tab jumps to the next one. If the first two are selected, it correctly moves to the third. If all nodes are selected, it loops back to the first. This feels natural, so a good next step could be to also implement Shift-Tab along these lines.

31:26 There's definitely room to clean up our code, but the behavior is already much better than before. It takes some effort, but we now have a foundation to control exactly how navigation works in our custom editor. Let's see how we can build upon this next time.
