00:06 Today, we'll continue working on the layout of our tree diagram. The goal is to improve the alignment of nodes on each level so that the tree's shape makes sense.

00:22 Currently, a root node is placed in a `VStack` with an `HStack` for the row of its child nodes. By default, the `VStack` aligns the center of the root node to the center of the stack below:

![](https://d2sazdeahkz1yk.cloudfront.net/images/292-1.png)

01:20 We want to make the connecting lines symmetrical by aligning the root node's center to the midpoint of the center points of the two child nodes. To do this, we need to create a custom alignment guide. For the guide's default value, we return a frame's horizontal center:

```swift
struct NodeCenter: AlignmentID {
    static func defaultValue(in context: ViewDimensions) -> CGFloat {
        context[HorizontalAlignment.center]
    }
}
```

02:18 We add a static instance of this alignment guide to `HorizontalAlignment` to make it easier to apply the alignment guide to a view:

```swift
extension HorizontalAlignment {
    static let nodeCenter = Self(NodeCenter.self)
}
```

02:32 Unlike built-in alignment guides, the modified alignment values of a custom alignment guide are propagated out of a stack view. This means we can use the custom alignment guide to align other views to the contents of a stack view.

02:58 We should now be able to align the contents of the `VStack` using this guide:

```swift
struct Diagram<A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (A) -> Node
    
    let coordinateSpace = "diagram"
    
    var body: some View {
        VStack(alignment: .nodeCenter, spacing: 20) {
            node(tree.value)
                .measureFrame(in: .named(coordinateSpace), id: tree.id)
            HStack(spacing: 20) {
                ForEach(tree.children) { child in
                    Diagram(tree: child, node: node)
                        .measureFrame(in: .named(coordinateSpace), id: child.id)
                }
            }
        }
        // ...
    }
}
```

Specifying the alignment alone doesn't change anything. The `VStack` asks its children for their center points, but none of the children define a custom value for the `NodeCenter` alignment guide, so they return their centers by default, which are defined as the default value. This results in the root node still being aligned to the center of the `HStack`.

03:46 By defining the following value for the custom alignment guide of the child nodes, both children propagate their center points up to the `HStack`:

```swift
struct Diagram<A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (A) -> Node
    
    let coordinateSpace = "diagram"
    
    var body: some View {
        VStack(alignment: .nodeCenter, spacing: 20) {
            node(tree.value)
                .measureFrame(in: .named(coordinateSpace), id: tree.id)
            HStack(spacing: 20) {
                ForEach(tree.children) { child in
                    Diagram(tree: child, node: node)
                        .alignmentGuide(.nodeCenter) {
                            $0[HorizontalAlignment.center]
                        }
                        .measureFrame(in: .named(coordinateSpace), id: child.id)
                }
            }
        }
        // ...
    }
}
```

The `HStack` then takes the average of these points and reports it as its value for the `NodeCenter` alignment. And because the root node still implicitly returns its center point for the alignment, we get the layout we want:

![](https://d2sazdeahkz1yk.cloudfront.net/images/292-2.png)

04:13 The fact that the stack view takes the average of the alignment values from its children is undocumented behavior. It works well to position a root node above two children, but let's see what happens when we add a third child node:

```swift
let sample = Tree("Root", children: [
    Tree("First Child With Some More Text"),
    Tree("Second"),
    Tree("Third"),
])
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/292-3.png)

05:11 It still works, but we want to do something different when there's an odd number of children: it's visually most pleasing to center the root node above the middle child. And if there's an even number of children, we should probably place the alignment guides on the middle two children.

06:10 Rather than setting an alignment guide on all child nodes, we want to do so selectively. In the `ForEach` loop, we store a child node's subtree in a variable so that we can conditionally apply the custom alignment guide:

```swift
struct Diagram<A, Node: View>: View {
    // ...
    
    var body: some View {
        VStack(alignment: .nodeCenter, spacing: 20) {
            node(tree.value)
                .measureFrame(in: .named(coordinateSpace), id: tree.id)
            HStack(spacing: 20) {
                ForEach(tree.children) { child in
                    let subtree = Diagram(tree: child, node: node)
                        .measureFrame(in: .named(coordinateSpace), id: child.id)
                    if ... {
                        subtree.alignmentGuide(.nodeCenter) { $0[HorizontalAlignment.center] }
                    } else {
                        subtree
                    }
                }
            }
        }
        // ...
    }
}
```

07:06 In a computed property, we prepare a set of IDs of the nodes that should be used for alignment. We divide the number of children by `2` to get the index of the middle child. In case we have an even number of children, we also have to add the ID of the child at the preceding index:

```swift
struct Diagram<A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (A) -> Node
    
    let coordinateSpace = "diagram"
    
    var guideIDs: Set<UUID> {
        var ids: Set<UUID> = []
        let centerIdx = tree.children.count/2
        ids.insert(tree.children[centerIdx].id)
        if tree.children.count.isMultiple(of: 2) {
            ids.insert(tree.children[centerIdx - 1].id)
        }
        return ids
    }
    
    var body: some View {
        // ...
    }
}
```

10:04 While looping over child nodes, we can check if the current child's ID is contained in `guideIDs` before adding the alignment guide:

```swift
struct Diagram<A, Node: View>: View {
    // ...
    
    var body: some View {
        VStack(alignment: .nodeCenter, spacing: 20) {
            node(tree.value)
                .measureFrame(in: .named(coordinateSpace), id: tree.id)
            HStack(spacing: 20) {
                ForEach(tree.children) { child in
                    let subtree = Diagram(tree: child, node: node)
                        .measureFrame(in: .named(coordinateSpace), id: child.id)
                    if guideIDs.contains(child.id) {
                        subtree.alignmentGuide(.nodeCenter) { $0[HorizontalAlignment.center] }
                    } else {
                        subtree
                    }
                }
            }
        }
        // ...
    }
}
```

10:32 This works nicely for nodes with two, three, or four children:

![](https://d2sazdeahkz1yk.cloudfront.net/images/292-4.png)
![](https://d2sazdeahkz1yk.cloudfront.net/images/292-5.png)
![](https://d2sazdeahkz1yk.cloudfront.net/images/292-6.png)

## Improvements

10:59 There are a few improvements to make. First, we should cache the `guideIDs` set and reuse it, rather than recomputing it for each child:

```swift
struct Diagram<A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (A) -> Node
    
    let coordinateSpace = "diagram"
    
    func computeGuideIDs() -> Set<UUID> {
        var ids: Set<UUID> = []
        let centerIdx = tree.children.count/2
        ids.insert(tree.children[centerIdx].id)
        if tree.children.count.isMultiple(of: 2) {
            ids.insert(tree.children[centerIdx - 1].id)
        }
        return ids
    }
    
    var body: some View {
        let guideIDs = computeGuideIDs()
        // ...
    }
}
```

11:41 Calling the `computeGuideIDs` crashes if there are no children. So we add a condition before doing so, and this also allows us to skip adding an empty `HStack`, including its spacing, to the view:

```swift
struct Diagram<A, Node: View>: View {
    // ...
    
    var body: some View {
        VStack(alignment: .nodeCenter, spacing: 20) {
            node(tree.value)
                .measureFrame(in: .named(coordinateSpace), id: tree.id)
            if !tree.children.isEmpty {
                let guideIDs = computeGuideIDs()
                HStack(spacing: 20) {
                    ForEach(tree.children) { child in
                        let subtree = Diagram(tree: child, node: node)
                            .measureFrame(in: .named(coordinateSpace), id: child.id)
                        if guideIDs.contains(child.id) {
                            subtree.alignmentGuide(.nodeCenter) { $0[HorizontalAlignment.center] }
                        } else {
                            subtree
                        }
                    }
                }
            }
        }
        // ...
    }
}
```

12:25 Another improvement is to get rid of the if statement around adding the custom alignment guide to a child node. Rather than returning an entirely different view for each child node when the number of children changes, we only want to change the view's alignment:

```swift
struct Diagram<A, Node: View>: View {
    // ...
    
    var body: some View {
        VStack(alignment: .nodeCenter, spacing: 20) {
            node(tree.value)
                .measureFrame(in: .named(coordinateSpace), id: tree.id)
            if !tree.children.isEmpty {
                let guideIDs = computeGuideIDs()
                HStack(spacing: 20) {
                    ForEach(tree.children) { child in
                        let subtree = Diagram(tree: child, node: node)
                            .measureFrame(in: .named(coordinateSpace), id: child.id)
                        let alignment: HorizontalAlignment = guideIDs.contains(child.id) ? .nodeCenter : .center
                        subtree.alignmentGuide(alignment) { $0[HorizontalAlignment.center] }
                    }
                }
            }
        }
        // ...
    }
}
```

13:27 This way, a particular node's view stays in the view tree even if the number of children changes over time. Only its alignment is updated. Before, we'd replace it with a different view, thereby resetting any state and triggering any transition animations associated with the view.

## Another Level

14:39 Our tree looks good, but some issues arise when we add a third level by giving one of the child nodes some children of its own:

```swift
let sample = Tree("Root", children: [
    Tree("First Child With Some More Text"),
    Tree("Second"),
    Tree("Third"),
    Tree("A fourth child", children: [
        Tree("Level 3 One"),
        Tree("Level 3 Two"),
    ]),
])
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/292-7.png)

15:25 One obvious issue we can fix right away is the vertical alignment of the `HStack`. Child trees should be top-aligned instead of vertically centered:

```swift
struct Diagram<A, Node: View>: View {
    // ...
    
    var body: some View {
        VStack(alignment: .nodeCenter, spacing: 20) {
            node(tree.value)
                .measureFrame(in: .named(coordinateSpace), id: tree.id)
            if !tree.children.isEmpty {
                let guideIDs = computeGuideIDs()
                HStack(alignment: .top, spacing: 20) {
                    ForEach(tree.children) { child in
                        let subtree = Diagram(tree: child, node: node)
                            .measureFrame(in: .named(coordinateSpace), id: child.id)
                        let alignment: HorizontalAlignment = guideIDs.contains(child.id) ? .nodeCenter : .center
                        subtree.alignmentGuide(alignment) { $0[HorizontalAlignment.center] }
                    }
                }
            }
        }
        // ...
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/292-8.png)

15:43 And then there's the alignment issue. The second row contains four nodes, so we expect the root node to be centered above the middle two children, but it's positioned farther to the right. The problem is that all children, including the nodes on the third row, propagate their alignment values up. The two children of the root's fourth child node also influence the layout of the root node. This becomes even clearer when we add more nodes to the bottom row:

```swift
let sample = Tree("Root", children: [
    Tree("First Child With Some More Text"),
    Tree("Second"),
    Tree("Third"),
    Tree("A fourth child", children: [
        Tree("Level 3 One"),
        Tree("Level 3 Two"),
        Tree("Level 3 Two"),
        Tree("Level 3 Two"),
    ]),
])
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/292-9.png)

Next week, we need to change this so that only direct children are considered for a node's alignment. And to iterate faster, it'd be cool to make the diagram interactive so that we can quickly add and remove children at any node.
