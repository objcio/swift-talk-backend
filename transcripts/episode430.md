00:06 Today, we want to add dependencies to our attribute graph — perhaps the most important part, because the reason for building a graph is that we know which nodes depend on each other, and which parts of the graph need to be invalidated when an input value changes. We've already started to lay the groundwork for this by writing an `Edge` class and adding incoming and outgoing edges to `Node`. Now it's time to create edge values.

## Rendering Edges

00:37 First, we can fix our graph simulation by actually mapping over the outgoing edges of the nodes and rendering a string for each edge:

```swift
final class AttributeGraph {
    var nodes: [AnyNode] = []

    // ...

    func graphViz() -> String {
        let nodesStr = nodes.map(\.name).joined(separator: "\n")
        let edges = nodes.flatMap(\.outgoingEdges).map {
            "\($0.from.name) -> \($0.to.name)"
        }.joined(separator: "\n")
        return """
        digraph {
        \(nodesStr)
        \(edges)
        }
        """
    }
}
```

01:24 To access the outgoing edges, we have to add the property to the `AnyNode` protocol:

```swift
protocol AnyNode: AnyObject {
    var name: String { get }
    var outgoingEdges: [Edge] { get }
}
```

## Capturing Dependencies

01:34 We don't actually have any edges yet, but now we should be rendering them into the graph visualization string as soon as we do. We want to generate the edges automatically when we access the values of other nodes. For example, node C is constructed with a rule that adds up the values from node A and node B, so executing C's rule should automatically add incoming edges from A and B to C.

02:19 To know we're in the process of executing C when we access the value of A or B, we need to keep track of the node we're currently evaluating. The `AttributeGraph` is a logical place to store this piece of state. That means nodes need access to the graph, so we add an unowned `graph` reference to `Node`:

```swift
final class Node<A>: AnyNode {
    unowned var graph: AttributeGraph
    var name: String
    var rule: (() -> A)?
    var incomingEdges: [Edge] = []
    var outgoingEdges: [Edge] = []

    // ...

    init(name: String, in graph: AttributeGraph, wrappedValue: A) {
        self.name = name
        self.graph = graph
        self._cachedValue = wrappedValue
    }

    init(name: String, in graph: AttributeGraph, rule: @escaping () -> A) {
        self.name = name
        self.graph = graph
        self.rule = rule
    }
}
```

```swift
final class AttributeGraph {
    var nodes: [AnyNode] = []

    func input<A>(name: String, _ value: A) -> Node<A> {
        let n = Node(name: name, in: self, wrappedValue: value)
        nodes.append(n)
        return n
    }

    func rule<A>(name: String, _ rule: @escaping () -> A) -> Node<A> {
        let n = Node(name: name, in: self, rule: rule)
        nodes.append(n)
        return n
    }

    func graphViz() -> String {
        // ...
    }
}
```

03:59 In the graph, we add a property to store a node currently being evaluated:

```swift
final class AttributeGraph {
    var nodes: [AnyNode] = []
    var currentNode: AnyNode?

    // ...
}
```

04:33 We want to set this current node just before we execute a rule, which we do in the getter of `wrappedValue`. Before we set the node, we take a copy of the property's current value so that we can set it back to that value when we're done executing the rule:

```swift
inal class Node<A>: AnyNode {
    // ...
    var wrappedValue: A {
        get {
            if _cachedValue == nil, let rule {
                let previousNode = graph.currentNode
                defer { graph.currentNode = previousNode }
                graph.currentNode = self
                _cachedValue = rule()
            }
            return _cachedValue!
        }
        set {
            assert(rule == nil)
            _cachedValue = newValue
        }
    }
    // ...
}
```

05:57 Now, when we access a node's `wrappedValue` and the graph's `currentNode` holds a value, it means the node is a dependency of `currentNode`, and we can create an `Edge` between these two nodes:

```swift
final class Node<A>: AnyNode {
    // ...
    var incomingEdges: [Edge] = []
    var outgoingEdges: [Edge] = []
    // ...
    var wrappedValue: A {
        get {
            if let c = graph.currentNode {
                let edge = Edge(from: self, to: c)
                outgoingEdges.append(edge)
            }
            if _cachedValue == nil, let rule {
                let previousNode = graph.currentNode
                defer { graph.currentNode = previousNode }
                graph.currentNode = self
                _cachedValue = rule()
            }
            return _cachedValue!
        }
        set {
            assert(rule == nil)
            _cachedValue = newValue
        }
    }
    // ...
}

```

08:12 We also want to store the edge in the incoming edges of `currentNode`, so we have to add the `incomingEdges` property to the `AnyNode` protocol, and it needs to be settable:

```swift
protocol AnyNode: AnyObject {
    var name: String { get }
    var outgoingEdges: [Edge] { get }
    var incomingEdges: [Edge] { get set }
}

// ...

final class Node<A>: AnyNode {
    // ...
    var wrappedValue: A {
        get {
            if let c = graph.currentNode {
                let edge = Edge(from: self, to: c)
                outgoingEdges.append(edge)
                c.incomingEdges.append(edge)
            }
            // ...
        }
        set {
            assert(rule == nil)
            _cachedValue = newValue
        }
    }
    // ...
}
```

08:44 The getter of `wrappedValue` is becoming quite gnarly, so let's pull some of its logic out to a method:

```swift
final class Node<A>: AnyNode {
    // ...

    var wrappedValue: A {
        get {
            recomputeIfNeeded()
            return _cachedValue!
        }
        set {
            assert(rule == nil)
            _cachedValue = newValue
        }
    }

    func recomputeIfNeeded() {
        if let c = graph.currentNode {
            let edge = Edge(from: self, to: c)
            outgoingEdges.append(edge)
            c.incomingEdges.append(edge)
        }
        if _cachedValue == nil, let rule {
            let previousNode = graph.currentNode
            defer { graph.currentNode = previousNode }
            graph.currentNode = self
            _cachedValue = rule()
        }
    }

    // ...
}
```

09:23 Our test now passes, which means we're generating the graph's edges by executing the rule of node C:

```swift
@Test func example() async throws {
    let graph = AttributeGraph()
    let a = graph.input(name: "A", 10)
    let b = graph.input(name: "B", 20)
    let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
    #expect(c.wrappedValue == 30)

    let str = """
    digraph {
    A
    B
    C
    A -> C
    B -> C
    }
    """
    #expect(str == graph.graphViz())
}
```

## Invalidation

09:49 What doesn't yet work is the reevaluation of nodes when an input changes. We expand our test to check that C's value updates when we assign a new value to A:

```swift
@Test func example() async throws {
    let graph = AttributeGraph()
    let a = graph.input(name: "A", 10)
    let b = graph.input(name: "B", 20)
    let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
    #expect(c.wrappedValue == 30)

    // ...

    a.wrappedValue = 40
    #expect(c.wrappedValue == 60)
}

```

10:08 Currently, this doesn't work, because when we read the value of node C, we get its `_cachedValue`, which is only computed the first time we access `wrappedValue`.

10:42 One way of fixing this is by looking at the graph's edges and recomputing every node connected to the changed input node by following all the outgoing edges from that node. But the paper on which we're basing this series describes a different algorithm. When one node's value changes, we mark every node that's directly or indirectly dependent on the changed node as potentially invalid, and we mark the outgoing edges of the changed node as pending. This is a relatively cheap operation, because no other nodes are recomputed yet. Only when the value of a potentially dirty node is requested do we recompute the node's dependencies.

11:54 We can adjust our test to reflect these steps — i.e. after updating node A to `40`, the outgoing edges of A are marked as pending, and A's dependents are marked as potentially dirty:

```swift
@Test func example() async throws {
    let graph = AttributeGraph()
    let a = graph.input(name: "A", 10)
    let b = graph.input(name: "B", 20)
    let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
    #expect(c.wrappedValue == 30)

    let str = """
    digraph {
    A
    B
    C
    A -> C
    B -> C
    }
    """
    #expect(str == graph.graphViz())

    a.wrappedValue = 40
//    #expect(c.wrappedValue == 60)

    let str2 = """
    digraph {
    A
    B
    C [dirty=true]
    A -> C [pending=true]
    B -> C
    }
    """
    #expect(str2 == graph.graphViz())
}
```

## Pending Edges

12:51 Let's implement this. First, we add a `pending` property to `Edge`:

```swift
final class Edge {
    unowned var from: AnyNode
    unowned var to: AnyNode
    var pending = false

    init(from: AnyNode, to: AnyNode) {
        self.from = from
        self.to = to
    }
}
```

13:16 Then, for the scenario where we manually write a new value to a node, we mark the node's outgoing edges as pending:

```swift
final class Node<A>: AnyNode {
    // ...
    var wrappedValue: A {
        get {
            recomputeIfNeeded()
            return _cachedValue!
        }
        set {
            assert(rule == nil)
            _cachedValue = newValue
            for e in outgoingEdges {
                e.pending = true
            }
        }
    }
    // ...
}
```

14:30 Then we have to take the `pending` property into account when generating the graph visualization string. Xcode's autocompletion suggests we use the more common attribute, `style=dashed`, instead of `pending=true`, which is a good idea, because it tells Graphviz to render the edge with a dashed line:

```swift
final class AttributeGraph {
    // ...
    func graphViz() -> String {
        let nodesStr = nodes.map(\.name).joined(separator: "\n")
        let edges = nodes.flatMap(\.outgoingEdges).map {
            "\($0.from.name) -> \($0.to.name)\($0.pending ? " [style=dashed]" : "")"
        }.joined(separator: "\n")
        return """
        digraph {
        \(nodesStr)
        \(edges)
        }
        """
    }
}
```

## Dirty Nodes

16:08 Then we have to do something similar with `Node` and add a property to mark it as potentially dirty:

```swift
final class Node<A>: AnyNode {
    unowned var graph: AttributeGraph
    var name: String
    var rule: (() -> A)?
    var incomingEdges: [Edge] = []
    var outgoingEdges: [Edge] = []
    var potentiallyDirty: Bool = false
    // ...
}
```

16:25 In looping over a mutated node's outgoing edges, we can now also mark the dependent nodes as potentially dirty:

```swift
final class Node<A>: AnyNode {
    // ...
    var wrappedValue: A {
        get {
            recomputeIfNeeded()
            return _cachedValue!
        }
        set {
            assert(rule == nil)
            _cachedValue = newValue
            for e in outgoingEdges {
                e.pending = true
                e.to.potentiallyDirty = true
            }
        }
    }
    // ...
}
```

17:13 To access the `potentiallyDirty` property, we have to add it to the protocol:

```swift
protocol AnyNode: AnyObject {
    var name: String { get }
    var outgoingEdges: [Edge] { get }
    var incomingEdges: [Edge] { get set }
    var potentiallyDirty: Bool { get set }
}
```

17:22 We don't want to only mark the directly dependent nodes as dirty, but also every node that depends on those nodes. So, in the `didSet` property observer of `potentiallyDirty`, we check if it was just set to `true` to recursively call, and if it was, we want to do the same for every node that depends on this one:

```swift
final class Node<A>: AnyNode {
    unowned var graph: AttributeGraph
    var name: String
    var rule: (() -> A)?
    var incomingEdges: [Edge] = []
    var outgoingEdges: [Edge] = []
    var potentiallyDirty: Bool = false {
        didSet {
            guard potentiallyDirty, potentiallyDirty != oldValue else { return }
            for e in outgoingEdges {
                e.to.potentiallyDirty = true
            }
        }
    }
    // ...
}
```

18:46 Finally, we update the string rendering to add the dashed attribute for potentially dirty nodes:

```swift
final class AttributeGraph {
    // ...
    func graphViz() -> String {
        let nodesStr = nodes.map {
            "\($0.name)\($0.potentiallyDirty ? " [style=dashed]" : "")"
        }.joined(separator: "\n")
        let edges = nodes.flatMap(\.outgoingEdges).map {
            "\($0.from.name) -> \($0.to.name)\($0.pending ? " [style=dashed]" : "")"
        }.joined(separator: "\n")
        return """
        digraph {
        \(nodesStr)
        \(edges)
        }
        """
    }
}
```

19:32 After we adapt our test with these new attributes, it passes:

```swift
@Test func example() async throws {
    let graph = AttributeGraph()
    let a = graph.input(name: "A", 10)
    let b = graph.input(name: "B", 20)
    let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
    #expect(c.wrappedValue == 30)

    let str = """
    digraph {
    A
    B
    C
    D
    A -> C
    B -> C
    C -> D
    }
    """
    #expect(str == graph.graphViz())

    a.wrappedValue = 40
//    #expect(c.wrappedValue == 60)

    let str2 = """
    digraph {
    A
    B
    C [style=dashed]
    A -> C [style=dashed]
    B -> C
    }
    """
    #expect(str2 == graph.graphViz())
}
```

## One More Node

19:45 Maybe we can do one more check with an extra node just to see that we correctly implemented the algorithm of invalidating nodes and edges. We add a node D that multiplies the value of C by 2:

```swift
@Test func example() async throws {
    let graph = AttributeGraph()
    let a = graph.input(name: "A", 10)
    let b = graph.input(name: "B", 20)
    let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
    let d = graph.rule(name: "D") { c.wrappedValue * 2 }
    #expect(d.wrappedValue == 60)

    // ...
}
```

20:17 The rendered string should now include both the node D and the edge from C to D:

```swift
@Test func example() async throws {
    // ...

    let str = """
    digraph {
    A
    B
    C
    D
    A -> C
    B -> C
    C -> D
    }
    """
    #expect(str == graph.graphViz())

    // ...
}
```

20:26 After we mutate the input, we expect D to be marked as potentially dirty, but the edge from C to D shouldn't be pending yet:

```swift
@Test func example() async throws {
    // ...

    a.wrappedValue = 40
//    #expect(d.wrappedValue == 120)

    let str2 = """
    digraph {
    A
    B
    C [style=dashed]
    D [style=dashed]
    A -> C [style=dashed]
    B -> C
    C -> D
    }
    """
    #expect(str2 == graph.graphViz())
}
```

20:39 We only mark the edges as pending one level deep, because we want to check if a potentially dirty node has actually changed before recomputing its dependents. This will probably involve checking at runtime if a node's value type is `Equatable`, which is a challenge we faced before, when we reimplemented parts of SwiftUI.

21:23 Next week, we'll start reevaluating nodes, rather than just using their cached values. If we do this correctly, we'll make the test pass again, including the added expectation of node D's value:

```swift
@Test func example() async throws {
    let graph = AttributeGraph()
    let a = graph.input(name: "A", 10)
    let b = graph.input(name: "B", 20)
    let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
    let d = graph.rule(name: "D") { c.wrappedValue * 2 }
    #expect(d.wrappedValue == 60)

    // ...

    a.wrappedValue = 40
    #expect(d.wrappedValue == 120)

    // ...
}
```
