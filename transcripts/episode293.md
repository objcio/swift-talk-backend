00:06 Today, we'll finish working on our tree diagram. Off-camera, we've made the tree interactive so that we can click a node to add a child to it. This will make it easier to demonstrate what needs to be fixed: line drawing and node positioning.

00:32 Using a custom alignment ID, we've already managed to lay out a tree with one or two levels. If a node has an odd number of children, we center it above its middle child, and if there's an even number of children, we center the node above its middle two children:

![](https://d2sazdeahkz1yk.cloudfront.net/images/293-1.png)
![](https://d2sazdeahkz1yk.cloudfront.net/images/293-2.png)

00:57 But when we add more levels to the tree and we make the tree unbalanced, not every parent node is positioned correctly — not every node is centered above its middle children. There's also something funny going on with the lines between nodes — the lines from some nodes are no longer symmetrical:

![](https://d2sazdeahkz1yk.cloudfront.net/images/293-3.png)

01:33 We can make it easier to see what's going wrong by drawing a border around each subtree:

```swift
struct Diagram<A, Node: View>: View {
    // ...
    var body: some View {
        VStack(alignment: .nodeCenter, spacing: 20) {
            node(tree)
                .measureFrame(in: .named(coordinateSpace), id: tree.id)
            if !tree.children.isEmpty {
                let guideIDs = computeGuideIDs()
                HStack(alignment: .top, spacing: 20) {
                    ForEach(tree.children) { child in
                        let subtree = Diagram(tree: child, node: node)
                            .measureFrame(in: .named(coordinateSpace), id: child.id)
                        let alignment: HorizontalAlignment = guideIDs.contains(child.id) ? .nodeCenter : .center
                        subtree
                            .alignmentGuide(alignment) { $0[HorizontalAlignment.center] }
                            .border(Color.green)
                    }
                }
            }
        }
        // ...
    }
}
```

02:07 The line from the root node to its first child goes to the center of the entire left subtree, instead of to the center of the first child itself:

![](https://d2sazdeahkz1yk.cloudfront.net/images/293-4.png)

02:19 This happens because we're measuring the frame of the subtree, including children. We do this because we only looked at a single level and we wanted to draw the lines from the level's root node to the child nodes. But this doesn't work if child nodes have children of their own.

03:11 We should simplify our logic by propagating all frames of the individual nodes up to the root level and then drawing all lines at once. That way, we can keep using a single coordinate space for measuring and drawing instead of having to create a different coordinate space for each level of the tree.

## Fixing Line Drawing

04:07 We start by removing the measurement from subtrees, renaming the `Diagram` view to `DiagramHelper`, and creating a new `Diagram` view, the latter of which defines a coordinate space for the entire tree:

```swift
let coordinateSpaceName = "diagram"

struct Diagram<A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (Tree<A>) -> Node
    
    var body: some View {
        DiagramHelper(tree: tree, node: node)
            .coordinateSpace(name: coordinateSpaceName)
    }
}

struct DiagramHelper<A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (Tree<A>) -> Node
    
    // ...
    
    var body: some View {
        VStack(alignment: .nodeCenter, spacing: 20) {
            node(tree)
                .measureFrame(in: .named(coordinateSpaceName), id: tree.id)
            if !tree.children.isEmpty {
                let guideIDs = computeGuideIDs()
                HStack(alignment: .top, spacing: 20) {
                    ForEach(tree.children) { child in
                        let alignment: HorizontalAlignment = guideIDs.contains(child.id) ? .nodeCenter : .center
                        DiagramHelper(tree: child, node: node)
                            .alignmentGuide(alignment) { $0[HorizontalAlignment.center] }
                            .border(Color.green)
                    }
                }
            }
        }
    }
}
```

06:05 Next, we remove the line-drawing code from `DiagramHelper`, because we want to draw all lines in one go in the `Diagram` view. Since we want to draw the lines recursively for each level of the tree, we create a new `Vertices` view that takes a tree and the measured frames:

```swift
struct Diagram<A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (Tree<A>) -> Node
    
    var body: some View {
        DiagramHelper(tree: tree, node: node)
            .coordinateSpace(name: coordinateSpaceName)
            .backgroundPreferenceValue(FrameKey.self) { frames in
                Vertices(tree: tree, frames: frames)
            }
    }
}

struct Vertices<A>: View {
    var tree: Tree<A>
    var frames: [UUID: CGRect]
    
    var body: some View {
        ZStack {
            let rootFrame = frames[tree.id]!
            let childFrames: [(UUID, CGRect)] = frames.filter { $0.key != tree.id }
            ForEach(childFrames) { (_, childFrame) in
                Line(from: rootFrame[.bottom], to: childFrame[.top])
                    .stroke(lineWidth: 1)
            }
        }
    }
}
```

Now, the `Vertices` view draws a line from the root node to every other node:

![](https://d2sazdeahkz1yk.cloudfront.net/images/293-5.png)

07:57 Instead of looping over child frames, we should be looping over the children of the given tree. We then take each child's frame and draw a line to it. Finally, we add a `Vertices` view for the child tree:

```swift
struct Vertices<A>: View {
    var tree: Tree<A>
    var frames: [UUID: CGRect]
    
    var body: some View {
        ZStack {
            let rootFrame = frames[tree.id]!
            ForEach(tree.children) { child in
                let childFrame = frames[child.id]!
                Line(from: rootFrame[.bottom], to: childFrame[.top])
                    .stroke(lineWidth: 1)
                Vertices(tree: child, frames: frames)
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/293-6.png)

08:50 We still have the problem of misaligned parent nodes, but at least the lines are now drawn correctly.

## Fixing Alignment

09:06 If a tree is unbalanced, we can see that the parent node isn't correctly centered above its children:

![](https://d2sazdeahkz1yk.cloudfront.net/images/293-7.png)

09:23 On each level of the tree, we're setting our custom alignment guide on the root node and on its one or two middle child nodes. This causes the root node to be centered to the middle child or between the middle two children, because alignment guides take the average value of all instances. But if one of the child nodes also has children, then their alignment values also propagate up and are considered, messing up our layout. To prevent this, we need a different alignment guide for each level.

10:19 We need to fix this on the type level, because an alignment guide is a type construct. So we remove the `nodeCenter` helper, because we'll be creating different guides — one per level:

```swift
extension HorizontalAlignment {
    static let nodeCenter = Self(NodeCenter.self)
}
```

11:11 To dynamically create new alignment guides, we add a type parameter, `Level`, to our alignment guide:

```swift
struct NodeCenter<Level>: AlignmentID {
    static func defaultValue(in context: ViewDimensions) -> CGFloat {
        context[HorizontalAlignment.center]
    }
}
```

11:46 For this type parameter, we can construct different types by nesting a zero type in any number of successor types. This is a strange way of counting, but it works:

```swift
enum Zero { }
enum Suc<A> { }
```

12:37 In `Diagram`, we specify `Zero` as the type parameter for the alignment guide of the first level:

```swift
struct Diagram<A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (Tree<A>) -> Node
    
    var body: some View {
        DiagramHelper<Zero, A, Node>(tree: tree, node: node, isMiddleChild: true)
            .coordinateSpace(name: coordinateSpaceName)
            .backgroundPreferenceValue(FrameKey.self) { frames in
                Vertices(tree: tree, frames: frames)
            }
    }
}
```

12:53 In `DiagramHelper`, we need to construct the alignment guide using the passed-in `Level` type:

```swift
struct DiagramHelper<Level, A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (Tree<A>) -> Node

    // ...
    
    var body: some View {
        VStack(alignment: HorizontalAlignment(NodeCenter<Level>.self), spacing: 20) {
            // ...
        }
    }
}
```

13:21 Within the `VStack`, we need to do things a little bit differently. Instead of setting an alignment guide on a subtree, we need to set it on the root node. But we only want to do so if this node is one of the middle children of its parent node, so we also need to pass in a Boolean indicating whether this is the case:

```swift
struct DiagramHelper<Level, A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (Tree<A>) -> Node
    var isMiddleChild: Bool
    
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
        VStack(alignment: HorizontalAlignment(NodeCenter<Level>.self), spacing: 20) {
            node(tree)
                .measureFrame(in: .named(coordinateSpaceName), id: tree.id)
                .alignmentGuide(isMiddleChild ? HorizontalAlignment(NodeCenter<Level>.self) : .center, computeValue: {
                    $0[HorizontalAlignment.center]
                })
            if !tree.children.isEmpty {
                let guideIDs = computeGuideIDs()
                HStack(alignment: .top, spacing: 20) {
                    ForEach(tree.children) { child in
                        let isMiddleChild = guideIDs.contains(child.id)
                        DiagramHelper(tree: child, node: node, isMiddleChild: isMiddleChild)
                    }
                }
            }
        }
    }
}
```

In `Diagram`, it doesn't really matter how we set the first node's `isMiddleChild` value, but we'll pass in `true`:

```swift
struct Diagram<A, Node: View>: View {
    var tree: Tree<A>
    @ViewBuilder var node: (Tree<A>) -> Node
    
    var body: some View {
        DiagramHelper<Zero, A, Node>(tree: tree, node: node, isMiddleChild: true)
            .coordinateSpace(name: coordinateSpaceName)
            .backgroundPreferenceValue(FrameKey.self) { frames in
                Vertices(tree: tree, frames: frames)
            }
    }
}
```

15:54 This compiles, but it isn't correct yet. We're setting an alignment guide on the root node using the `Level` parameter, but the `VStack` should align the node and its children using the alignment guide of one level further down the tree. So we specify the successor of the current level for the alignment of the `VStack`:

```swift
struct DiagramHelper<Level, A, Node: View>: View {
    // ...
    
    var body: some View {
        VStack(alignment: HorizontalAlignment(NodeCenter<Suc<Level>>.self), spacing: 20) {
            node(tree)
                .measureFrame(in: .named(coordinateSpaceName), id: tree.id)
                .alignmentGuide(isMiddleChild ? HorizontalAlignment(NodeCenter<Level>.self) : .center, computeValue: {
                    $0[HorizontalAlignment.center]
                })
            if !tree.children.isEmpty {
                // ...
            }
        }
    }
}
```

17:34 Finally, we need to increase the level as we recursively move down the tree, which we do by specifying the successor of the current level for the alignment of the child trees:

```swift
struct DiagramHelper<Level, A, Node: View>: View {
    // ...
    
    var body: some View {
        VStack(alignment: HorizontalAlignment(NodeCenter<Level>.self), spacing: 20) {
            node(tree)
                .measureFrame(in: .named(coordinateSpaceName), id: tree.id)
                .alignmentGuide(isMiddleChild ? HorizontalAlignment(NodeCenter<Level>.self) : .center, computeValue: {
                    $0[HorizontalAlignment.center]
                })
            if !tree.children.isEmpty {
                let guideIDs = computeGuideIDs()
                HStack(alignment: .top, spacing: 20) {
                    ForEach(tree.children) { child in
                        let isMiddleChild = guideIDs.contains(child.id)
                        DiagramHelper<Suc<Level>, A, Node>(tree: child, node: node, isMiddleChild: isMiddleChild)
                    }
                }
            }
        }
    }
}
```

18:13 This looks much better. We're now correctly centering a node above its middle child or its middle two children:

![](https://d2sazdeahkz1yk.cloudfront.net/images/293-8.png)

## Conclusion

18:38 This involved some very tricky code. It might be a good idea to package this up into a library so that we no longer need to think about the implementation. The API of `Diagram` is still very simple: we just need to give it a tree and specify how a node should be created. 

19:05 We could also allow the user to define how vertices should be created by passing in a function that receives two points. That way, something fancier than drawing a simple line could be done.

19:22 Beyond this project, the technique of creating alignment IDs that we discussed may be useful whenever we need to generate a random number of distinct alignment guides at runtime and we don't know up front how many we need.

19:46 Something that's hard to do with the current setup is to compress the diagram. Sometimes, there's unnecessary space between sibling subtrees, because the stack views we use for subtrees always sit next to each other. But we've been able to get far using standard SwiftUI components. Next time, we'll focus on a new topic.
