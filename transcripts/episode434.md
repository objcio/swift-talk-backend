00:06 In the previous episode, we implemented the first part of the layout system — the proposal step — using the attribute graph. In the end, we were able to compute the size of our sample `HStack`. But what's missing still is the positioning of views, because if we want to build up a layout like SwiftUI does, we need a list of frames of the views to draw, and not just their sizes.

00:49 SwiftUI's attribute graph produces, among other things, something called the display list. How we understand it from looking at diagrams output by some debugging tools, the attribute graph for an `HStack` with two child views contains three nodes: one for the stack and one for each of the child views. The `HStack` node is dependent on the other two nodes. From the `HStack`'s layout computer, a node containing child geometries is created — we can think of this as an array of `CGRect`s describing the frames of the stack's child views. And from that node, individual geometry nodes and display lists are created. Finally, the display list nodes are merged into a single display list describing the entire view hierarchy.

01:49 We can try to recreate a structure like that. We could probably do something simpler as well, but let's stick to the structure used by SwiftUI, because it'll prove useful down the line.

## Cleaning Up the Graph

02:09 Because the graph is going to get more and more complicated, we should do some cleaning up first. We can make the nodes more compact by making them rectangular instead of oval:

```swift
extension NodeValue {
    public var dot: String {
        "\(id.dotID) [label=\"\(name) (\(value.escaped))\", style=\(potentiallyDirty ? "filled" : "solid"), shape=rect]"
    }
}
```

02:42 We can also remove a lot of unnecessary text from the description of each layout computer node by overriding it with an empty string:

```swift
struct LayoutComputer: CustomStringConvertible {
    let sizeThatFits: (ProposedViewSize) -> CGSize

    var description: String = ""
}
```

That looks much better:

![](https://d2sazdeahkz1yk.cloudfront.net/images/434-1.jpg)

## Placing Views

03:14 Then, we expand `LayoutComputer` with a `place` function, keeping in parallel with the two methods of the `Layout` protocol, `sizeThatFits` and `placeSubviews`. We already implemented `sizeThatFits`, which returns a size for a given proposal, and now we'll add `place`, which receives a rect for the view to place itself in:

```swift
struct LayoutComputer: CustomStringConvertible {
    let sizeThatFits: (ProposedViewSize) -> CGSize
    let place: (CGRect) -> ()

    var description: String = ""
}
```

04:03 Perhaps `LayoutComputer` most closely resembles the `LayoutSubview` struct, which is used by the `Layout` protocol as a proxy for a subview. A layout implementation that handles this struct doesn't know what kind of view is represented by the proxy; it can only ask it for its size and assign a frame to it by placing it in the layout.

04:37 For our implementations, we can start by throwing fatal errors in the `place` closures:

```swift
let redLayoutComputer = graph.rule(name: "red layoutComputer") {
    LayoutComputer { proposedSize in
        proposedSize.replacingUnspecifiedDimensions()
    } place: { rect in
        fatalError()
    }
}

let nestedLayoutComputer = graph.rule(name: "nested layoutComputer") {
    let toggleSP = toggleStateProp.wrappedValue
    return LayoutComputer { proposedSize in
        let width: CGFloat = toggleSP ? 50 : 100
        let height = proposedSize.height ?? 10
        return CGSize(width: width, height: height)
    } place: { rect in
        fatalError()
    }
}

let hstackLayoutComputer = graph.rule(name: "hstack layoutComputer") {
    let nestedLC = nestedLayoutComputer.wrappedValue
    let redLC = redLayoutComputer.wrappedValue
    return LayoutComputer { proposal in
        var remainder = proposal.width! // todo
        let childProposal = CGSize(width: remainder/2, height: proposal.height!)
        let nestedSize = nestedLC.sizeThatFits(.init(childProposal))
        remainder -= nestedSize.width
        let childProposal2 = CGSize(width: remainder, height: proposal.height!)
        let redResult = redLC.sizeThatFits(.init(childProposal2))
        let result = CGSize(width: redResult.width + nestedSize.width, height: max(redResult.height, nestedSize.height))
        return result
    } place: { rect in
        fatalError()
    }
}
```

06:00 Let's first implement the red shape's `place` closure. We can't do that much with the received rect — all we know is we ultimately want to read out the rect as the red rectangle's frame. To get access to the frame later on, we store the rect in a local variable in the `sample` function. And since we have two child views, we hardcode an array containing two frames, and we assign the red shape's frame to the first element of the array (because the red shape is the stack's first child view):

```swift
func sample() -> [GraphValue] {
    // ...
    var frames: [CGRect] = [.null, .null]

    let redLayoutComputer = graph.rule(name: "red layoutComputer") {
        LayoutComputer { proposedSize in
            proposedSize.replacingUnspecifiedDimensions()
        } place: { rect in
            frames[0] = rect
        }
    }
    // ...
}
```

07:23 We store the nested view's frame as the second element of the `frames` array:

```swift
func sample() -> [GraphValue] {
    // ...
    let nestedLayoutComputer = graph.rule(name: "nested layoutComputer") {
        let toggleSP = toggleStateProp.wrappedValue
        return LayoutComputer { proposedSize in
            let width: CGFloat = toggleSP ? 50 : 100
            let height = proposedSize.height ?? 10
            return CGSize(width: width, height: height)
        } place: { rect in
            frames[1] = rect
        }
    }
    // ...
}
```

08:05 In the `place` closure of the `hstackLayoutComputer`, we have almost the same thing as we do in the proposal step, i.e. its `sizeThatFits` closure. We divide the rect passed to the stack view into rects for its child views so that we can call `place` on their respective layout computers:

```swift
func sample() -> [GraphValue] {
    // ...
    let hstackLayoutComputer = graph.rule(name: "hstack layoutComputer") {
        let nestedLC = nestedLayoutComputer.wrappedValue
        let redLC = redLayoutComputer.wrappedValue
        return LayoutComputer { proposal in
            var remainder = proposal.width! // todo
            let childProposal = CGSize(width: remainder/2, height: proposal.height!)
            let nestedSize = nestedLC.sizeThatFits(.init(childProposal))
            remainder -= nestedSize.width
            let childProposal2 = CGSize(width: remainder, height: proposal.height!)
            let redResult = redLC.sizeThatFits(.init(childProposal2))
            let result = CGSize(width: redResult.width + nestedSize.width, height: max(redResult.height, nestedSize.height))
            return result
        } place: { rect in
            var remainder = rect.width
            let childProposal = CGSize(width: remainder/2, height: rect.height)
            let nestedSize = nestedLC.sizeThatFits(.init(childProposal))
            remainder -= nestedSize.width
            let childProposal2 = CGSize(width: remainder, height: rect.height)
            let redResult = redLC.sizeThatFits(.init(childProposal2))

        }
    }
    // ...
}
```

10:05 We have to pass a rect to the `place` method of each layout computer, which means we need to compute the origins for the subviews. We start with a `currentPosition` equal to the origin of the passed-in rect. Then, we place the first subview, the red rectangle:

```swift
func sample() -> [GraphValue] {
    // ...
    let hstackLayoutComputer = graph.rule(name: "hstack layoutComputer") {
        let nestedLC = nestedLayoutComputer.wrappedValue
        let redLC = redLayoutComputer.wrappedValue
        return LayoutComputer { proposal in
            // ...
        } place: { rect in
            var remainder = rect.width
            let childProposal = CGSize(width: remainder/2, height: rect.height)
            let nestedSize = nestedLC.sizeThatFits(.init(childProposal))
            remainder -= nestedSize.width
            let childProposal2 = CGSize(width: remainder, height: rect.height)
            let redResult = redLC.sizeThatFits(.init(childProposal2))
            var currentPoint = rect.origin
            redLC.place(.init(origin: currentPoint, size: redResult))

        }
    }
    // ...
}
```

11:10 Next, we adjust the current point by incrementing its `x` position by the width of the red rectangle. Finally, we `place` the nested view:

```swift
func sample() -> [GraphValue] {
    // ...
    let hstackLayoutComputer = graph.rule(name: "hstack layoutComputer") {
        let nestedLC = nestedLayoutComputer.wrappedValue
        let redLC = redLayoutComputer.wrappedValue
        return LayoutComputer { proposal in
            // ...
        } place: { rect in
            var remainder = rect.width
            let childProposal = CGSize(width: remainder/2, height: rect.height)
            let nestedSize = nestedLC.sizeThatFits(.init(childProposal))
            remainder -= nestedSize.width
            let childProposal2 = CGSize(width: remainder, height: rect.height)
            let redResult = redLC.sizeThatFits(.init(childProposal2))
            var currentPoint = rect.origin
            redLC.place(.init(origin: currentPoint, size: redResult))
            currentPoint.x += redResult.width
            nestedLC.place(.init(origin: currentPoint, size: nestedSize))
        }
    }
    // ...
}
```

11:31 After placing both subviews, their frames are stored in the `frames` array.

## Geometries

11:42 Now that the `place` functions are implemented, we have to create the geometry nodes by first placing the `HStack` and then reading out the `frames` array. We place the `HStack` at origin `.zero`, and we use the size computed by the `hstackSize` node:

```swift
func sample() -> [GraphValue] {
    // ...
    let hstackSize = graph.rule(name: "hstack size") {
        return hstackLayoutComputer.wrappedValue.sizeThatFits(.init(inputSize.wrappedValue))
    }

    let childGeometries = graph.rule(name: "child geometries") {
        let lc = hstackLayoutComputer.wrappedValue
        lc.place(.init(origin: .zero, size: hstackSize.wrappedValue))
        return frames
    }
    // ...
}
```

12:56 This places our views at the top-leading corner instead of centering them in the screen, but it's fine for now.

13:11 To resolve the graph for snapshots, we should now access the value of `childGeometries`:

```swift
func sample() -> [GraphValue] {
    // ...

    var result: [GraphValue] = []
    result.append(graph.snapshot())

    let _ = childGeometries.wrappedValue
    result.append(graph.snapshot())

    toggleStateProp.wrappedValue.toggle()
    result.append(graph.snapshot())

    let _ = childGeometries.wrappedValue
    result.append(graph.snapshot())

    inputSize.wrappedValue.width = 300
    result.append(graph.snapshot())

    let _ = childGeometries.wrappedValue
    result.append(graph.snapshot())

    return result
}
```

13:52 After the first computation, the child geometries node shows the correct subview frames — both being 100 points wide:

![](https://d2sazdeahkz1yk.cloudfront.net/images/434-2.jpg)

14:01 Then we hit the toggle, which invalidates all layout computers, except the one for the red rectangle, because it doesn't depend on the toggle:

![](https://d2sazdeahkz1yk.cloudfront.net/images/434-3.jpg)

14:17 After recomputing the child geometries, the red rectangle is 150 points wide, and the nested view is 50 points wide:

![](https://d2sazdeahkz1yk.cloudfront.net/images/434-4.jpg)

14:32 The frames also update correctly after the input size is changed. So now, we can move on to creating individual child geometry nodes and display lists.

## Display List

15:01 A display list is an array of items with a name and a frame:

```swift
struct DisplayList {
    var items: [Item]

    struct Item {
        var name: String
        var frame: CGRect
    }
}
```

15:42 Eventually, `DisplayList` will contain all the information needed to draw a view — it'll use some kind of tree structure to store nested items, and it'll know how to draw rectangles, custom shapes, text, and any other component a SwiftUI view consists of.

16:17 Next, we create a geometry node for each subview, making sure we reference the `childGeometries` node to create a dependency in the graph:

```swift
func sample() -> [GraphValue] {
    // ...
    let redGeometry = graph.rule(name: "red geometry") {
        childGeometries.wrappedValue[0]
    }

    let nestedGeometry = graph.rule(name: "nested geometry") {
        childGeometries.wrappedValue[1]
    }
    // ...
}
```

17:14 It feels like overkill to create separate nodes for all these steps, but it does make sense when we consider that the whole goal of the attribute graph is to minimize updates. We haven't built this part yet, but at some point, we'll compare values and avoid recomputing a node when nothing changes. So, if we have an `HStack` and only one of its frames changes, then we don't want to propagate the updates to the other frames, and that's what we achieve by separating these geometry nodes.

17:58 We can now create a display list from the red rectangle's geometry and one from the nested view's geometry:

```swift
func sample() -> [GraphValue] {
    // ...
    let redDisplayList = graph.rule(name: "red display list") {
        DisplayList(items: [.init(name: "red", frame: redGeometry.wrappedValue)])
    }

    let nestedDisplayList = graph.rule(name: "nested display list") {
        DisplayList(items: [.init(name: "nested", frame: nestedGeometry.wrappedValue)])
    }
    // ...
}
```

18:47 Finally, we can merge the display lists into one:

```swift
func sample() -> [GraphValue] {
    // ...
    let displayList = graph.rule(name: "display list") {
        DisplayList(items: redDisplayList.wrappedValue.items + nestedDisplayList.wrappedValue.items)
    }
    // ...
}
```

19:14 If we print the actual attribute graph to the console, we can see that to combine these two display lists, SwiftUI uses something called a `PairPreferenceCombiner`, which suggests that display lists are preferences. And that makes a lot of sense: the display list is synthesized from values propagating up the view tree.

19:38 We aren't evaluating the display list node yet, which results in the nodes not being connected to the rest of the graph:

![](https://d2sazdeahkz1yk.cloudfront.net/images/434-5.jpg)

19:55 Let's fix that:

```swift
func sample() -> [GraphValue] {
    // ...

    var result: [GraphValue] = []
    result.append(graph.snapshot())

    let _ = displayList.wrappedValue
    result.append(graph.snapshot())

    toggleStateProp.wrappedValue.toggle()
    result.append(graph.snapshot())

    let _ = displayList.wrappedValue
    result.append(graph.snapshot())

    inputSize.wrappedValue.width = 300
    result.append(graph.snapshot())

    let _ = displayList.wrappedValue
    result.append(graph.snapshot())

    return result
}
```

20:08 We now get a crash because we're using quote characters in the display list's object identifier. We can fix this by escaping the quotes:

```swift
extension String {
    var escaped: String {
        replacing("\"", with: "\\\"")
    }
}

extension NodeValue {
    public var dot: String {
        "\(id.dotID) [label=\"\(name) (\(value.escaped))\", style=\(potentiallyDirty ? "filled" : "solid"), shape=rect]"
    }
}
```

21:41 We now render a huge tree, because the display list nodes generate very long descriptions. Let's make those more compact by returning a custom string that concatenates the descriptions of the list's items:

```swift
struct DisplayList: CustomStringConvertible {
    var items: [Item]

    struct Item {
        var name: String
        var frame: CGRect
    }

    var description: String {
        items.map { "\($0) "}.joined(separator: ", ")
    }
}
```

22:55 We can also slightly shorten the description of each item:

```swift
struct DisplayList: CustomStringConvertible {
    var items: [Item]

    struct Item: CustomStringConvertible {
        var name: String
        var frame: CGRect

        var description: String {
            "\(name): \(frame)"
        }
    }

    var description: String {
        items.map { "\($0) "}.joined(separator: ", ")
    }
}
```

23:15 Now we can see how we arrive at the final display list. One thing that stands out is the edge between the `hstackLayoutComputer` node and the `childGeometries` node, which could be removed if we compute the `HStack` size in the `childGeometries` node directly:

![](https://d2sazdeahkz1yk.cloudfront.net/images/434-6.jpg)

24:03 After we flip the toggle, everything is invalidated and then recomputed:

![](https://d2sazdeahkz1yk.cloudfront.net/images/434-7.jpg)

![](https://d2sazdeahkz1yk.cloudfront.net/images/434-8.jpg)

24:10 When the input size is changed, none of the layout computers are invalidated, but the display list nodes are:

![](https://d2sazdeahkz1yk.cloudfront.net/images/434-9.jpg)

24:38 We can imagine how, in addition to this layout graph, there might be a completely separate graph to keep track of the gestures of the view, and perhaps one for the accessibility layer. And at the same time, seeing the graph raises so many questions — for example, how does animation work in a graph? And how does SwiftUI make sure no cycles are created? We can take a look at the latter in the next episode.
