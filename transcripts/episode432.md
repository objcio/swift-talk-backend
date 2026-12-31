00:06 Last episode, we made sure our attribute graph invalidates and recomputes the correct parts when an input value changes, but writing the tests that confirm this is somewhat messy. So far, we've written our tests using "dot" syntax to represent graphs, but it'd be easier to see what's going on if we could use that syntax to actually render the graphs.

00:43 Initially, we wanted to draw the graphs ourselves, but that turned out to be a deeper rabbit hole than we thought. So instead, we're going to render graphs using a method that wraps the Graphviz command-line tool.

01:10 It'll allow us to visualize what we're doing in a test — not only will we see the nodes and edges, but we'll also see how they're invalidated and recomputed. This will involve taking snapshots of the graph at various steps.

01:36 The attribute graph, its nodes, and its edges are all objects at this point, because we need the reference semantics provided by objects. But if we want to step through snapshots of the graph, it'd be handy if we could make a value clone from the graph, so let's take a look at that first.

## Graphviz Wrapper

02:13 Since the previous episode, we've added an app target to our package and, in it, we've wrapped the `dot` command-line tool with a `graphViz` function that generates an `NSImage` from a [dot-syntax](https://graphviz.org/doc/info/lang.html) string:

```swift
import AppKit

func graphViz(dot: String) -> NSImage {
    let p = Process()
    let stdIn = Pipe()
    let stdOut = Pipe()
    let stdErr = Pipe()
    p.standardInput = stdIn
    p.standardOutput = stdOut
    p.standardError = stdErr
    p.executableURL = URL(fileURLWithPath: "/opt/homebrew/bin/dot")
    p.arguments = ["-Tpdf"]
    stdIn.fileHandleForWriting.write(dot.data(using: .utf8)!)
    stdIn.fileHandleForWriting.closeFile()
    try! p.run()
    let data = stdOut.fileHandleForReading.readDataToEndOfFile()
    let errData = stdErr.fileHandleForReading.readDataToEndOfFile()
    if !errData.isEmpty {
        print(String(decoding: errData, as: UTF8.self))
    }

    let image = NSImage(data: data)!
    return image
}
```

02:26 We can give it a spin by constructing a view that uses the function above to visualize a directed graph with edges from A to B, B to C, and A to C:

```swift
@main struct MyApp: App {
    // ...
    
    var body: some Scene {
        WindowGroup {
            Graphviz(dot: """
            digraph {
                A -> B
                B -> C
                A -> C
            }
            """)
        }
    }
}
```

02:51 The `Graphviz` view calls the `graphViz` function with the passed-in `dot` string, and it wraps the resulting `NSImage` in an `Image`:

```swift
struct Graphviz: View {
    let dot: String
    
    var body: some View {
        Image(nsImage: graphViz(dot: dot))
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/432-1.jpg)

## Snapshot Values

03:32 We now have a working wrapper around the `dot` command-line tool, and we can use it to visualize our graphs. For this, we want to create a value representation of the `AttributeGraph` class, consisting of an array of nodes and an array of edges. In the `AttributeGraph` package, we create a separate file in which we define structs for the various parts of the graph:

```swift
public struct GraphValue {
    public var nodes: [NodeValue]
    public var edges: [EdgeValue]
}

public struct NodeValue {

}

public struct EdgeValue {

}
```

05:17 We use reference semantics to store the relations between `Node` and `Edge` instances, but we need a different solution to connect these new struct values — they need to have IDs. We can define a type alias for this ID and use `ObjectIdentifier` for now. Having the type alias makes it easy to switch to a different type at some point in the future if, say, we want to use incrementing numerical IDs instead:

```swift
public typealias NodeID = ObjectIdentifier
```

06:18 Now we can conform `Node` to `Identifiable` by giving it an `id` property:

```swift
public final class Node<A>: AnyNode, Identifiable {
    // ...
    public var id: NodeID { ObjectIdentifier(self) }
    // ...
}
```

06:39 The `AnyNode` protocol needs to define an `id` as well:

```swift
protocol AnyNode: AnyObject {
    var name: String { get }
    var outgoingEdges: [Edge] { get set }
    var incomingEdges: [Edge] { get set }
    var potentiallyDirty: Bool { get set }
    var id: NodeID { get }

    func recomputeIfNeeded()
}
```

06:50 Now we can use IDs in `EdgeValue`:

```swift
public struct EdgeValue {
    public var from: NodeID
    public var to: NodeID
    public var pending: Bool
}
```

07:04 For `NodeValue`, we need to store an ID, a name, the dirty flag, and a value string:

```swift
public struct NodeValue {
    public var id: NodeID
    public var name: String
    public var potentiallyDirty: Bool
    public var value: String
}
```

07:40 We construct a `GraphValue` snapshot in a method on `AttributeGraph`. We map the graph's nodes to `NodeValue`s:

```swift
public final class AttributeGraph {
    var nodes: [AnyNode] = []
    // ...

    public func snapshot() -> GraphValue {
        GraphValue(
            nodes: nodes.map { NodeValue(id: $0.id, name: $0.name, potentiallyDirty: $0.potentiallyDirty, value: $0.debugValue)},
            edges: // ...
        )
    }
}
```

09:10 The node is generic over its value's type, so we have to write a `debugValue` helper that uses string interpolation to wrap the node's `_cachedValue` in a string — or, if the value is `nil`, we simply return `"<nil>"`:

```swift
public final class Node<A>: AnyNode, Identifiable {
    // ...

    var debugValue: String {
        _cachedValue.map { "\($0)" } ?? "<nil>"
    }
    
    private var _cachedValue: A?
    // ...
}
```

10:05 We also add a getter for `debugValue` to the protocol:

```swift
protocol AnyNode: AnyObject {
    var name: String { get }
    var outgoingEdges: [Edge] { get set }
    var incomingEdges: [Edge] { get set }
    var potentiallyDirty: Bool { get set }
    var id: NodeID { get }
    var debugValue: String { get }

    func recomputeIfNeeded()
}
```

10:17 For the edges, we `flatMap` over the outgoing edges of the graph's nodes, converting them into `EdgeValue`s:

```swift
public final class AttributeGraph {
    // ...
    public func snapshot() -> GraphValue {
        GraphValue(
            nodes: nodes.map { NodeValue(id: $0.id, name: $0.name, potentiallyDirty: $0.potentiallyDirty, value: $0.debugValue)},
            edges: nodes.flatMap { node in
                node.outgoingEdges.map {
                    EdgeValue(from: $0.from.id, to: $0.to.id, pending: $0.pending)
                }
            }
        )
    }
}
```

## Generating Dot Syntax

11:28 We now have a value clone of our graph, and if we can generate dot syntax from this clone, then we can snapshot the graph at any point in time. In an extension of `EdgeValue`, we add a `dot` helper to generate a string describing an edge, adding a style attribute to make the edge dashed if it's pending:

```swift
extension EdgeValue {
    public var dot: String {
        "\(from) -> \(to) [style=\(pending ? "dashed" : "solid")]"
    }
}
```

12:34 We extend `NodeValue` with a `dot` helper as well:

```swift
extension NodeValue {
    public var dot: String {
        "\(id) [label=\"\(name)\", style=\(potentiallyDirty ? "filled" : "solid")]"
    }
}
```

13:07 In the node's label, we also want to add the node's value in parentheses:

```swift
extension NodeValue {
    public var dot: String {
        "\(id) [label=\"\(name) (\(value))\", style=\(potentiallyDirty ? "filled" : "solid")]"
    }
}
```

## Sample Graph View

13:43 We write a new `Sample` view with a state property for an array of graph snapshots, along with one for the index of the currently selected snapshot:

```swift
import AttributeGraph
import SwiftUI

struct Sample: View {
    @State var snapshots: [GraphValue] = []
    @State var index: Int = 0

    var body: some View {
        
    }
}

```

14:24 We extend `GraphValue` with a `dot` helper:

```swift
extension GraphValue {
    public var dot: String {
        """
        digraph {
        \(nodes.map(\.dot).joined(separator: "\n"))
        \(edges.map(\.dot).joined(separator: "\n"))
        }
        """
    }
}
```

15:16 We add a `VStack` to `Sample`. In an `onAppear` block, we construct a sample graph with two nodes, and we take a snapshot of it:

```swift
struct Sample: View {
    @State var snapshots: [GraphValue] = []
    @State var index: Int = 0

    var body: some View {
        VStack {

        }
        .onAppear {
            let ag = AttributeGraph()
            let a = graph.input(name: "A", 100)
            ag.rule(name: "B") { a.wrappedValue * 2 }
            snapshots.append(ag.snapshot())
        }
    }
}
```

16:03 Then, if `index` contains a valid value, we can display the selected snapshot in a `Graphviz` view:

```swift
struct Sample: View {
    @State var snapshots: [GraphValue] = []
    @State var index: Int = 0

    var body: some View {
        VStack {
            if index >= 0, index < snapshots.count {
                Graphviz(dot: snapshots[index].dot)
            }
        }
        .onAppear {
            let ag = AttributeGraph()
            let a = graph.input(name: "A", 100)
            ag.rule(name: "B") { a.wrappedValue * 2 }
            snapshots.append(ag.snapshot())
        }
    }
}
```

16:29 We add `Sample` to the app's main scene:

```swift
@main struct MyApp: App {
    // ...

    var body: some Scene {
        WindowGroup {
            Sample()
        }
    }
}
```

16:45 We now get a crash in the `graphViz` wrapper function when we force-unwrap the `NSImage`. To see what's going on, we print the graph to the console:

```swift
func graphViz(dot: String) -> NSImage {
    // ...

    guard let image = NSImage(data: data) else {
        print("Error", dot)
        fatalError()
    }
    return image
}
```

17:07 The problem lies in the usage of `ObjectIdentifier`s, because they contain parentheses, which aren't supported by the `dot` tool. To fix this, we can filter out the unsupported characters when we generate the visualization strings:

```swift
extension ObjectIdentifier {
    var dotID: String {
        "\(self)".filter { $0.isLetter || $0.isNumber}
    }
}
```

18:51 We have to use `dotID` in three places — once in `NodeValue`, and twice in `EdgeValue`:

```swift
extension NodeValue {
    public var dot: String {
        "\(id.dotID) [label=\"\(name) (\(value))\", style=\(potentiallyDirty ? "filled" : "solid")]"
    }
}

extension EdgeValue {
    public var dot: String {
        "\(from.dotID) -> \(to.dotID) [style=\(pending ? "dashed" : "solid")]"
    }
}
```

19:09 Of course, we could also use the nodes' names instead of the object identifiers, but we have no guarantee that these names will be unique, which will be a problem later on, when we want to use this to visualize some SwiftUI examples.

19:21 When we run the app, we now see a tree containing two nodes. The first node has a value, while the second one doesn't. And there's no edge between the nodes, because we haven't read the value of the second node yet, and the graph's connections are established when we evaluate the nodes:

![](https://d2sazdeahkz1yk.cloudfront.net/images/432-2.jpg)

19:43 When we evaluate the second node, it pulls the value from the first node when its `rule` closure is executed, and that constructs an edge between the first and second node. We can take another snapshot after the evaluation:

```swift
struct Sample: View {
    @State var snapshots: [GraphValue] = []
    @State var index: Int = 0

    var body: some View {
        VStack {
            if index >= 0, index < snapshots.count {
                Graphviz(dot: snapshots[index].dot)
            }
        }
        .onAppear {
            let ag = AttributeGraph()
            let a = graph.input(name: "A", 100)
            let b = ag.rule(name: "B") { a.wrappedValue * 2 }
            snapshots.append(ag.snapshot())
            let _ = b.wrappedValue
            snapshots.append(ag.snapshot())
        }
    }
}
```

20:13 We add a stepper to the view, so that we can step through the snapshots. We wrap the rendered graph in a flexible frame to push the stepper down to the edge of the view, and we add some padding around the entire stack:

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
                })            }
        }
        .padding()
        .onAppear {
            let ag = AttributeGraph()
            let a = graph.input(name: "A", 100)
            let b = ag.rule(name: "B") { a.wrappedValue * 2 }
            snapshots.append(ag.snapshot())
            let _ = b.wrappedValue
            snapshots.append(ag.snapshot())
        }
    }
}
```

21:17 If we go to the second snapshot, we see that node B is evaluated and that we have an edge between the nodes:

![](https://d2sazdeahkz1yk.cloudfront.net/images/432-3.jpg)

## Playing with a Larger Graph

21:34 Let's take the example graph from our test and integrate it into this view:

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
            let graph = AttributeGraph()
            let a = graph.input(name: "A", 10)
            let b = graph.input(name: "B", 20)
            let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
            let d = graph.rule(name: "D") { c.wrappedValue * 2 }
            let e = graph.rule(name: "E") { a.wrappedValue * 2 }
            snapshots.append(graph.snapshot())
        }
    }
}

```

22:06 We also add snapshots after we evaluate node E and node D:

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
            let graph = AttributeGraph()
            let a = graph.input(name: "A", 10)
            let b = graph.input(name: "B", 20)
            let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
            let d = graph.rule(name: "D") { c.wrappedValue * 2 }
            let e = graph.rule(name: "E") { a.wrappedValue * 2 }
            snapshots.append(graph.snapshot())
            let _ = e.wrappedValue
            snapshots.append(graph.snapshot())
            let _ = d.wrappedValue
            snapshots.append(graph.snapshot())
        }
    }
}

```

22:34 Initially, only input nodes A and B have values, and there are no connections whatsoever:

![](https://d2sazdeahkz1yk.cloudfront.net/images/432-4.jpg)

22:45 After we evaluate E, which is dependent on A, we get an edge between those nodes:

![](https://d2sazdeahkz1yk.cloudfront.net/images/432-5.jpg)

22:50 After we evaluate D, which depends on C, which in turn depends on A and B, all the connections are established:

![](https://d2sazdeahkz1yk.cloudfront.net/images/432-6.jpg)

23:01 Now we can also see what happens when we change an input value. If B is changed, we expect the edge from B to C to be marked as pending, and nodes C and D should be marked potentially dirty. Nodes A and E shouldn't change, nor should the outgoing edges of A.

23:27 We change B's value, and we take another snapshot:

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
            let graph = AttributeGraph()
            let a = graph.input(name: "A", 10)
            let b = graph.input(name: "B", 20)
            let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
            let d = graph.rule(name: "D") { c.wrappedValue * 2 }
            let e = graph.rule(name: "E") { a.wrappedValue * 2 }
            snapshots.append(graph.snapshot())
            let _ = e.wrappedValue
            snapshots.append(graph.snapshot())
            let _ = d.wrappedValue
            snapshots.append(graph.snapshot())
            b.wrappedValue += 1
            snapshots.append(graph.snapshot())
        }
    }
}

```

![](https://d2sazdeahkz1yk.cloudfront.net/images/432-7.jpg)

23:59 We add steps to also change input node A and to evaluate D:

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
            let graph = AttributeGraph()
            let a = graph.input(name: "A", 10)
            let b = graph.input(name: "B", 20)
            let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
            let d = graph.rule(name: "D") { c.wrappedValue * 2 }
            let e = graph.rule(name: "E") { a.wrappedValue * 2 }
            snapshots.append(graph.snapshot())
            let _ = e.wrappedValue
            snapshots.append(graph.snapshot())
            let _ = d.wrappedValue
            snapshots.append(graph.snapshot())
            b.wrappedValue += 1
            snapshots.append(graph.snapshot())
            a.wrappedValue += 1
            snapshots.append(graph.snapshot())
            let _ = d.wrappedValue
            snapshots.append(graph.snapshot())
        }
    }
}

```

24:41 After changing node A, nodes C, D, and E are all potentially dirty:

![](https://d2sazdeahkz1yk.cloudfront.net/images/432-8.jpg)

24:54 We know that D might need to be reevaluated, but the edges are only marked pending one level deep, so the edge from C to D is still solid.

25:13 After evaluating node D, only E and its incoming edge are still pending:

![](https://d2sazdeahkz1yk.cloudfront.net/images/432-9.jpg)

26:11 The next step would be to think of a simple SwiftUI example and to see how we can represent a SwiftUI view tree in this graph.
