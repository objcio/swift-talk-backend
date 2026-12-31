00:06 After four episodes, we'll finally get into a more SwiftUI-related example of our attribute graph today. So far, we've made it possible to add input statements, e.g. `x = 5`, and rules, e.g. `y = x * 2`, and we made sure the graph updates when one of the dependencies changes. Or rather, the dependencies are recomputed in a lazy way when we want to read a node's value, which is a major difference from some of the other approaches we've discussed, like reactive programming and incremental programming, in which we update everything when a value changes — a more push-based approach.

00:58 So, now that we have a general-purpose mechanism of constructing graphs with lazily recomputed values, the question is how do we fit the SwiftUI view tree into it? Let's start with a simple example by modeling how an `HStack` distributes the proposed width over two subviews.

## HStack Layout

01:27 Before constructing a graph, we can type out the first subview of the stack. This `Nested` view has a Boolean state property, and it renders a blue rectangle whose width depends on the Boolean. We could also add a tap gesture to toggle the state, but we'll skip that for now:

```swift
struct Nested: View {
    @State var toggle = false
    var body: some View {
        Color.blue.frame(width: toggle ? 50 : 100)
    }
}
```

02:09 We wrap a red rectangle and a `Nested` view in an `HStack`:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            Color.red
            Nested()
        }
    }
}
```

02:36 In laying out its subviews, the `HStack` first proposes half of its proposed width to the least flexible subview: the `Nested` view. The `Nested` view reports a size back, and the `HStack` subtracts the reported width from the remaining width. Then it proposes the remainder of the space to the red shape. Finally, the stack reports the sum of the widths of its two subviews as its own width. We can write this process down in pseudocode:

```swift
var toggleStateProp = false
var proposedWidth = 200
var remainder = proposedWidth
var nestedWidth = toggleStateProp ? 50 : 100
remainder -= nestedWidth
var redWidth = remainder
var hStackWidth = nestedWidth + redWidth
```

03:57 Looking at this layout algorithm, with its inputs and dependencies, we can imagine how it can be mapped into a graph-like structure — i.e. the `HStack`'s layout depends on its proposed size and on the layout of its children.

## Creating a Graph

05:09 So let's try to convert the pseudocode into inputs and rules of an `AttributeGraph`. The first input nodes represent the `toggle` state property of `Nested` and the overall width proposed to the stack view: 

```swift
let graph = AttributeGraph()
let toggleStateProp = graph.input(name: "toggle", false)
let width = graph.input(name: "width", CGFloat(200))
```

06:37 We add a rule-based node for the width of the nested view, which depends on the value of `toggleStateProp`:

```swift
let nested = graph.rule(name: "Nested") {
    toggleStateProp.wrappedValue ? 50 : 100
}
```

07:35 We don't need a separate node for the red rectangle, because it will take on any size the `HStack` proposes to it, so we can continue with a node for the `HStack` itself. In its rule, we start by assigning the proposed width to a `remainder` variable. We then subtract the `nested` width from it (for now, we're skipping the proposal step and pretending like we can just read out the nested view's width):

```swift
let hstack = graph.rule(name: "HStack") {
    var remainder = width.wrappedValue
    remainder -= nested.wrappedValue
    
}
```

09:12 The red rectangle takes the remainder of the available width and, to represent the stack's total size, we return an array containing the widths of the subviews:

```swift
let hstack = graph.rule(name: "HStack") {
    var remainder = width.wrappedValue
    let nestedW = nested.wrappedValue
    remainder -= nestedW
    let redW = remainder
    return [redW, nestedW]
}
```

## Displaying Snapshots

10:18 We can now take a snapshot of the graph and return it in a `result` array so that we can add a few more snapshots later on. At first, the graph will show nodes without any edges, because we aren't yet reading any of the nodes' values:

```swift
func sample() -> [GraphValue] {
    /*
    struct Nested: View {
        @State var toggle = false
        var body: some View {
            Color.blue.frame(width: toggle ? 50 : 100)
        }
    }

    struct ContentView: View {
        var body: some View {
            HStack {
                Color.red
                Nested()
            }
        }
    }
    */
    let graph = AttributeGraph()
    let toggleStateProp = graph.input(name: "toggle", false)
    let width = graph.input(name: "width", CGFloat(200))
    let nested = graph.rule(name: "Nested") {
        toggleStateProp.wrappedValue ? 50 : 100
    }
    let hstack = graph.rule(name: "HStack") {
        var remainder = width.wrappedValue
        let nestedW = nested.wrappedValue
        remainder -= nestedW
        let redW = remainder
        return [redW, nestedW]
    }
    var result: [GraphValue] = []
    result.append(graph.snapshot())
    return result
}
```

11:09 We call the `sample` function, and we populate the snapshots array of our `Sample` view with the result so that we can step through the various states of the attribute graph when we run the app:

```swift
struct Sample: View {
    @State var snapshots: [GraphValue] = []
    @State var index: Int = 0

    var body: some View {
        VStack {
            if index >= 0, index < snapshots.count {
                Graphviz(dot: snapshots[index].dot)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                Stepper(value: $index, label: {
                    Text("Step \(index + 1)/\(snapshots.count)")
                })
            }
        }
        .padding()
        .onAppear {
            snapshots = sample()
        }
    }
}
```

11:28 Running this, we see the nodes without edges:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-1.jpg)

11:38 By reading the value of the `hstack` node, the graph captures the dependencies between the nodes. After changing the value of `toggleStateProp`, most of the graph should be marked as potentially dirty:

```swift
func sample() -> [GraphValue] {
    // ...
    var result: [GraphValue] = []
    result.append(graph.snapshot())
    let _ = hstack.wrappedValue
    result.append(graph.snapshot())
    toggleStateProp.wrappedValue.toggle()
    result.append(graph.snapshot())
    let _ = stack.wrappedValue
    result.append(graph.snapshot())
    return result
}
```

12:27 We can look at these snapshots by running the app. After accessing the value of `hstack`, we can see that `hstack` is dependent on the `width` input and on `nested`, and `nested` is dependent on the toggle node:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-2.jpg)

12:39 In the next snapshot, the toggle is flipped, which marks one edge as pending and all dependent nodes as potentially dirty:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-3.jpg)

12:47 By accessing `hstack`, the graph reevaluates the node's two dependencies. The `width` node isn't potentially dirty, so nothing has to be done there, but the `nested` node has to be reexecuted. After doing so, we see new widths in the value of the `hstack` node:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-4.jpg)

## Layout Computers

13:05 The graph will become more complicated if we want to more accurately model SwiftUI's layout algorithm. We don't know how that actually works, but we can put some puzzle pieces together from blog posts and the OpenSwiftUI project, which does a lot of reverse engineering by looking at interface files. It seems that for every node in our tree, there's a layout computer. In our case, there would be a layout computer for `Nested` and one for the red shape. These layout computers first determine the size of the `HStack`, and in the next layout pass, the same layout computers are used to place the views. In placing the views, they're given frames, and from those frames, the individual sizes of the views can be obtained.

14:18 Let's take some inspiration from this and expand our layout algorithm. We keep the `toggleStateProp`, and we convert the `width` node into a node that contains a `CGSize`:

```swift
let graph = AttributeGraph()
let toggleStateProp = graph.input(name: "toggle", false)
let inputSize = graph.input(name: "inputSize", CGSize(width: 200, height: 100))
```

14:45 We can define a `LayoutComputer` struct as a wrapper around a function from `ProposedViewSize` to `CGSize`:

```swift
struct LayoutComputer {
    let sizeThatFits: (ProposedViewSize) -> CGSize
}
```

15:06 Ultimately, all layout computers will be attributes in the graph, so we create a node for the layout computer of the `red` node:

```swift
let redLayoutComputer = graph.rule(name: "red layoutComputer") {
    return LayoutComputer { proposedSize in
        proposedSize.replacingUnspecifiedDimensions()
    }
}
```

16:11 The layout computer for the `nested` node depends on the value of `toggleStateProp` for the width. The height of the nested view will be the proposed height, or `10` points if the height component of the proposed size is unspecified:

```swift
let nestedLayoutComputer = graph.rule(name: "nested layoutComputer") {
    return LayoutComputer { proposedSize in
        let width: CGFloat = toggleStateProp.wrappedValue ? 50 : 100
        let height = proposedSize.height ?? 10
        return CGSize(width: width, height: height)
    }
}
```

17:09 We move the computation of the child sizes into an `hstackLayoutComputer` node, replacing the static width values with results from calling the layout computers of the child views. This is still a simplified version of the layout algorithm, for one because we're ignoring the alignment of the stack view in computing the stack's height:

```swift
let hstackLayoutComputer = graph.rule(name: "hstack layoutComputer") {
    return LayoutComputer(sizeThatFits: { proposal in
        var remainder = proposal.width! // todo
        let childProposal = CGSize(width: remainder/2, height: proposal.height!)
        let nestedSize = nestedLayoutComputer.wrappedValue.sizeThatFits(.init(childProposal))
        remainder -= nestedSize.width
        let childProposal2 = CGSize(width: remainder, height: proposal.height!)
        let redResult = redLayoutComputer.wrappedValue.sizeThatFits(.init(childProposal2))
        let result = CGSize(width: redResult.width + nestedSize.width, height: max(redResult.height, nestedSize.height))
        return result
    })
}
```

19:37 We need an extra node for the size of the `HStack`, which calls the `hstackLayoutComputer` to get the size that fits the `inputSize` proposal:

```swift
let hstackSize = graph.rule(name: "hstack size") {
    return hstackLayoutComputer.wrappedValue.sizeThatFits(.init(inputSize.wrappedValue))
}
```

20:45 By reading the value of this node, the dependency on the input size is established:

```swift
func sample() -> [GraphValue] {
    // ...
    let hstackSize = graph.rule(name: "hstack size") {
        return hstackLayoutComputer.wrappedValue.sizeThatFits(.init(inputSize.wrappedValue))
    }

    var result: [GraphValue] = []
    result.append(graph.snapshot())

    let _ = hstackSize.wrappedValue
    result.append(graph.snapshot())

    return result
}
```

21:05 It looks like something's wrong when we run this — after computing the value of `hstackSize`, the node seems to be dependent on all other nodes:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-5.jpg)

## Fixing the Dependencies

21:24 The graph's connections are established when a node's `rule` closure accesses other nodes, but those accesses are now deferred to the `LayoutComputer` closure. We need to adjust the `hstackLayoutComputer` node so that we access the `wrappedValue`s of the other layout computers when the node's `rule` executes:

```swift
func sample() -> [GraphValue] {
    // ...
    let hstackLayoutComputer = graph.rule(name: "hstack layoutComputer") {
        let nestedLC = nestedLayoutComputer.wrappedValue
        let redLC = redLayoutComputer.wrappedValue
        return LayoutComputer(sizeThatFits: { proposal in
            var remainder = proposal.width! // todo
            let childProposal = CGSize(width: remainder/2, height: proposal.height!)
            let nestedSize = nestedLC.sizeThatFits(.init(childProposal))
            remainder -= nestedSize.width
            let childProposal2 = CGSize(width: remainder, height: proposal.height!)
            let redResult = redLC.sizeThatFits(.init(childProposal))
            let result = CGSize(width: redResult.width + nestedSize.width, height: max(redResult.height, nestedSize.height))
            return result
        })
    }
    // ...
}
```

22:46 That's better:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-6.jpg)

23:04 Now, the `redLayoutComputer` and the `nestedLayoutComputer` nodes are both dependencies of the `hstackLayoutComputer` node, which in turn is a dependency of the `hStackSize` node. That makes sense.

23:32 But we also see that the toggle node is a dependency of the `hstackSizeNode`, which doesn't make sense. It turns out, we have the same problem as before — the toggle node should be accessed from the `nestedLayoutComputer` node, but we only access it from the `LayoutComputer`'s closure. We pull that access out to the `rule` closure:

```swift
func sample() -> [GraphValue] {
    // ...
    let nestedLayoutComputer = graph.rule(name: "nested layoutComputer") {
        let toggleSP = toggleStateProp.wrappedValue
        return LayoutComputer { proposedSize in
            let width: CGFloat = toggleSP ? 50 : 100
            let height = proposedSize.height ?? 10
            return CGSize(width: width, height: height)
        }
    }
    // ...
}
```

24:15 This looks better. Now, the toggle is a dependency of the `nestedLayoutComputer` node:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-7.jpg)

24:31 From here, we can see what happens when we change the toggle's value and then change the input size:

```swift
func sample() -> [GraphValue] {
    // ...

    toggleStateProp.wrappedValue.toggle()
    result.append(graph.snapshot())

    let _ = hstackSize.wrappedValue
    result.append(graph.snapshot())

    inputSize.wrappedValue.width = 300
    result.append(graph.snapshot())

    let _ = hstackSize.wrappedValue
    result.append(graph.snapshot())

    return result
}
```

25:15 Let's run this. We start with a flat list of nodes, and after reading the `hstackSize` node's value, we see the connected graph, as before. After changing the toggle, the edge from the toggle to the `nestedLayoutComputer` node is marked pending and everything downstream is potentially dirty:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-8.jpg)

25:39 Then we read the value again, and the child sizes change from 200 × 100 to 150 × 100, which means something must be wrong in our layout algorithm:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-9.jpg)

25:55 Taking one more step, the input size is changed to 300 × 100, which makes the edge to `hstackSize` pending, and the node itself potentially dirty:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-10.jpg)

26:04 In the last step, the stack view's size changes to 200 × 100:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-11.jpg)

26:08 So, we're almost there, but something's wrong in our `HStack` algorithm. Xcode was already giving a warning about this — we're not using the `childProposal2` variable for the red shape's size proposal, but we're accidentally reusing `childProposal`:

```swift
func sample() -> [GraphValue] {
    // ...
    let hstackLayoutComputer = graph.rule(name: "hstack layoutComputer") {
        let nestedLC = nestedLayoutComputer.wrappedValue
        let redLC = redLayoutComputer.wrappedValue
        return LayoutComputer(sizeThatFits: { proposal in
            var remainder = proposal.width! // todo
            let childProposal = CGSize(width: remainder/2, height: proposal.height!)
            let nestedSize = nestedLC.sizeThatFits(.init(childProposal))
            remainder -= nestedSize.width
            let childProposal2 = CGSize(width: remainder, height: proposal.height!)
            let redResult = redLC.sizeThatFits(.init(childProposal2))
            let result = CGSize(width: redResult.width + nestedSize.width, height: max(redResult.height, nestedSize.height))
            return result
        })
    }
    // ...
}
```

26:37 Now the size of the stack view remains at 200 × 100 points. And we don't visualize it yet, but inside the stack, the child views change sizes when we flip the toggle.

27:23 When we change the input size, the `hstackSize` node is marked potentially dirty. Interestingly, we don't have to recompute any of the layout computer nodes — instead, their `sizeThatFits` functions will return different values based on the input size:

![](https://d2sazdeahkz1yk.cloudfront.net/images/433-12.jpg)

27:56 Next week, we'll compute the actual frames, i.e. the positions and final sizes, for the two subviews of the stack.
