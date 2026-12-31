00:06 Today, we want to explore how focus works in our graph editor. We can sometimes confuse focus and selection, but it does make sense when we think about it: we can only focus a single element or view tree, whereas selection can include multiple elements. In graph editors like this, focusing a node typically also selects it. However, in an app like Finder, you might select files while focus is somewhere else, like on a toolbar element.

00:48 We want to allow focusing both nodes and edges. When a node is focused, it should get a blue outline and show resize handles. Edges should be focusable as well, and we want to be able to delete them when they're focused.

## Focus and Visual Feedback

01:08 Let's try making `NodeView` focusable and see what happens. By applying the `focusable` modifier, we should get the system's default focus appearance when we tap a node. Using the Tab key, we can also cycle through focusable elements. Since we want to draw our own visuals instead, we can disable the default focus effect with the `focusEffect` modifier:

```swift
struct NodeView: View {
    var node: Node

    var body: some View {
        Rectangle()
            .fill(.background)
            .stroke(Color.primary, lineWidth: 2)
            .frame(width: node.frame.width, height: node.frame.height)
            .overlay { Text(node.title) }
            .focusable()
            .focusEffectDisabled()
    }
}
```

01:37 At this point, there's no visible effect, but the view still receives focus. By accessing the focus state with an `@FocusState` property, we can conditionally set the stroke color:

```swift
struct NodeView: View {
    var node: Node
    @FocusState var isFocused: Bool

    var body: some View {
        Rectangle()
            .fill(.background)
            .stroke(isFocused ? Color.accentColor : .primary, lineWidth: 2)
            .frame(width: node.frame.width, height: node.frame.height)
            .overlay { Text(node.title) }
            .focusable()
            .focusEffectDisabled()
    }
}
```

01:54 `isFocused` doesn't update automatically — we need to bind the view’s focus state by calling `focused` on the view as well:

```swift
struct NodeView: View {
    var node: Node
    @FocusState var isFocused: Bool

    var body: some View {
        Rectangle()
            .fill(.background)
            .stroke(isFocused ? Color.accentColor : .primary, lineWidth: 2)
            .frame(width: node.frame.width, height: node.frame.height)
            .overlay { Text(node.title) }
            .focusable()
            .focused($isFocused)
            .focusEffectDisabled()
    }
}
```

02:18 Now we see a blue border when the node is focused. Tabbing between views works too.

02:28 If we try using `@State` instead of `@FocusState` for the state property, it won’t compile. It has to be `@FocusState` because SwiftUI tracks focus centrally and propagates it across the view tree, because there can only ever be one element with focus — essentially like a "first responder."

03:01 Now that we can focus nodes by clicking or tabbing, we can do a few things. One option is to show resize handles when the node has focus. That’s something we’ll want for sure.

## Tracking Focus

03:29 It'd also be useful to know which node is currently focused from outside the node view — for example, to display it in an inspector panel. Let’s do that first — see how we can access the focused node.

03:49 If we go one level up, to the `GraphView`, we can use the variant of `focused` that takes a binding and a hashable value. This will update the binding with the value when the view, or any subview of it, gets focused. Thus, we can define an `@FocusState` property that stores an optional node ID:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focusedNode: Node.ID?

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
            ForEach(graph.edges) { edge in
                let resolved = graph.resolve(edge)
                Edgeview(edge: resolved)
            }
            ForEach($graph.nodes) { $node in
                NodeView(node: node)
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .modifier(DragModifier(location: $node.frame.origin))
                    .focused($focusedNode, equals: node.id)
            }
        }
    }
}
```

05:22 To help verify which node is focused, we can overlay a `Text` view showing the current `focusedNode` value:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focusedNode: Node.ID?

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
        }
        .overlay {
            Text("\(focusedNode)")
        }
    }
}
```

05:38 We now see that the first node is focused by default, and the overlaid UUID updates as we switch focus. Let’s extend this so that edges can be focused too. We mark the edge views as focusable:

```swift
// ...
Edgeview(edge: resolved)
    .focusable()
// ...
```

06:11 Now we can tap on edges — though it requires a lot of precision, which we can look at later. When we focus on an edge, the `focusedNode` variable becomes `nil`, but if we change the property to store an enum of either a node ID or an edge ID, we can track either element type being focused. In each node and edge view, we assign the appropriate case to the `focused` modifier:

```swift
enum Focus: Hashable {
    case node(Node.ID)
    case edge(Edge.ID)
}

struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focus: Focus?

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
            ForEach(graph.edges) { edge in
                let resolved = graph.resolve(edge)
                Edgeview(edge: resolved)
                    .focusable()
                    .focused($focus, equals: .edge(edge.id))
            }
            ForEach($graph.nodes) { $node in
                NodeView(node: node)
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .modifier(DragModifier(location: $node.frame.origin))
                    .focused($focus, equals: .node(node.id))
            }
        }
        .overlay {
            Text("\(focus)")
        }
    }
}
```

07:20 This works — we can now see whether a node or edge is focused. We can even tab through them. To allow clearing focus, we add a content shape and a tap gesture to the background layer:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focus: Focus?

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
                .contentShape(.rect)
                .onTapGesture {
                    focus = nil
                }
            // ...
        }
        // ...
    }
}
```

## Resize Handles

07:52 Next, we want to show resize handles when a node is focused. We could build this directly into `NodeView`, but a reusable `ResizeModifier` sounds cleaner. This view modifier can take a Boolean flag to indicate whether it's enabled. Inside, we apply an overlay in which we'll display resize handles at each relevant point on the edge of the frame — `.topLeading`, `.top`, `.topTrailing`, etc. For now, we pass in a static frame, but eventually this will need to be a binding so that we can update the model:

```swift
struct ResizeModifier: ViewModifier {
    var enabled: Bool
    var frame: CGRect

    func body(content: Content) -> some View {
        content
            .overlay {

            }
    }
}
```

09:25 We define an array of `UnitPoint` values representing the positions of the handles, and we loop over these points to draw handles for them. Each handle is a rectangle filled with white and outlined, and we give it a small frame. We use the `position` modifier to place each handle — this places the center of the view at the given point in the parent's coordinate space. For the points, we use the unit point subscript helper on `CGRect` that we added earlier:

```swift
struct ResizeModifier: ViewModifier {
    var enabled: Bool
    var frame: CGRect
    let positions: [UnitPoint] = [
        .topLeading, .top, .topTrailing,
        .leading, .trailing,
        .bottomLeading, .bottom, .bottomTrailing
    ]

    func body(content: Content) -> some View {
        content
            .overlay {
                ForEach(positions, id: \.self) { point in
                    Rectangle()
                        .fill(.white)
                        .stroke(Color.black)
                        .frame(width: 6, height: 6)
                        .position(frame[point])
                }
            }
    }
}
```

11:42 Now, let’s apply the modifier to our nodes. We could do this inside `NodeView`, but it might be cleaner to apply it from the outside, in `GraphView`, where we also have the `DragModifier`:

```swift
struct GraphView: View {
    @Binding var graph: Graph
    @FocusState private var focus: Focus?

    var body: some View {
        ZStack(alignment: .topLeading) {
            // ...
            ForEach($graph.nodes) { $node in
                NodeView(node: node)
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .modifier(DragModifier(location: $node.frame.origin))
                    .focused($focus, equals: .node(node.id))
                    .modifier(ResizeModifier(enabled: focus == .node(node.id), frame: node.frame))
            }
        }
        .overlay {
            Text("\(focus)")
        }
    }
}
```

12:44 We forgot to check if the modifier is enabled, so the handles are showing up on every node. We fix that by wrapping the overlay logic in an if state, so now only the focused node gets resize handles:

```swift
struct ResizeModifier: ViewModifier {
    var enabled: Bool
    var frame: CGRect
    let positions: [UnitPoint] = [
        .topLeading, .top, .topTrailing,
        .leading, .trailing,
        .bottomLeading, .bottom, .bottomTrailing
    ]

    func body(content: Content) -> some View {
        content
            .overlay {
                if enabled {
                    ForEach(positions, id: \.self) { point in
                        Rectangle()
                            .fill(.white)
                            .stroke(Color.black)
                            .frame(width: 6, height: 6)
                            .position(frame[point])
                    }
                }
            }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/460-1.jpg)

13:20 Clicking edges and tabbing works as expected. This was quite easy to implement. The trickiest part is knowing to use `focused` on a view that's `focusable`.

## Focus and View Subtrees

13:38 Before wrapping up, we want to see what happens if we add a text field inside the node view. We replace the `Text` with a `TextField`, passing in a constant title:

```swift
struct NodeView: View {
    var node: Node
    @FocusState var isFocused: Bool

    var body: some View {
        Rectangle()
            .fill(.background)
            .stroke(isFocused ? Color.accentColor : .primary, lineWidth: 2)
            .frame(width: node.frame.width, height: node.frame.height)
            .overlay {
//                Text(node.title)
                TextField("Title", text: .constant(node.title))
            }
            .focusable()
            .focused($isFocused)
            .focusEffectDisabled()
    }
}
```

14:02 Now we can focus on the node and also focus directly into the text field. Interestingly, the node remains focused when the text field is focused because it’s part of the same responder chain. SwiftUI's `focused` modifier asks whether any view in the subtree is focused, and since the text field lives inside the node view, the node view also keeps focus and shows resize handles.

14:57 Eventually, we'll want to be able to move a focused node with the arrow keys, and we might want to be able to focus on the resize handles as well. We'll see. We also still have to implement the actual resizing behavior.
