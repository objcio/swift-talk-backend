00:06 We ended the last episode with a failing test, so let's try to fix that now by reevaluating the nodes and edges that are marked as dirty or pending.

00:27 Before we begin, we slightly reorganize our test to reflect the sequence of events as they occur when we mutate an input value. After the input is changed, we first check that the correct nodes and edges are marked as dirty:

```swift
@Test func example() async throws {
    let graph = AttributeGraph()
    let a = graph.input(name: "A", 10)
    let b = graph.input(name: "B", 20)
    let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
    let d = graph.rule(name: "D") { c.wrappedValue * 2 }
    #expect(d.wrappedValue == 60)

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

    // ...
}
```

00:42 Then we check that node D evaluates to the correct value, and that the diagram is clean again after the evaluation:

```swift
@Test func example() async throws {
    // ...

    #expect(d.wrappedValue == 120)

    let str3 = """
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
    #expect(str3 == graph.graphViz())
}
```

## Recomputing if Needed

01:04 Now, let's work on reevaluating a node. Currently, we never recompute a node if its `_cachedValue` is non-`nil`. We could just execute the node's `rule` whenever we need the node's value, but our goal is to avoid any unnecessary computations. So, we have to look at a node's `potentiallyDirty` flag and its incoming edges to determine whether or not the node should be reevaluated. 

01:59 If any of the node's incoming edges is marked as pending, we have to reevaluate the node. But if we look at our graph, we can see that, after changing node A, node D is potentially dirty, but its only incoming edge isn't pending. This means we have to recursively work our way back along the incoming edges to see if any of D's dependencies are potentially dirty. Conversely, if a node isn't marked potentially dirty, and if it already has a `_cachedValue`, we don't have to do anything.

03:12 Let's start writing some of this down in code. In `recomputeIfNeeded`, we can return if the node isn't potentially dirty and it has a cached value. And we still want to record a dependency on this node, so we return after doing so:

```swift
final class Node<A>: AnyNode {
    // ...
    func recomputeIfNeeded() {
        // record dependency
        if let c = graph.currentNode {
            let edge = Edge(from: self, to: c)
            outgoingEdges.append(edge)
            c.incomingEdges.append(edge)
        }

        if !potentiallyDirty && _cachedValue != nil { return }

        // ...
    }
    // ...
}
```

03:42 After the return statement, we know the node is potentially dirty. To determine whether or not the node is actually dirty — and if we have to reexecute its rule — we can loop over the incoming edges and call `recomputeIfNeeded` on each of the node's dependencies:

```swift
final class Node<A>: AnyNode {
    // ...
    func recomputeIfNeeded() {
        // record dependency
        // ...
        
        if !potentiallyDirty && _cachedValue != nil { return }
        
        for edge in incomingEdges {
            edge.from.recomputeIfNeeded()
        }
        
        // ...
    }
    // ...
}
```

04:38 If one of those dependencies actually needs to recompute, it marks its edge to the current node as pending, so we check if we now have a pending edge:

```swift
final class Node<A>: AnyNode {
    // ...
    func recomputeIfNeeded() {
        // record dependency
        // ...
        
        if !potentiallyDirty && _cachedValue != nil { return }
        
        for edge in incomingEdges {
            edge.from.recomputeIfNeeded()
        }
        
        let hasPendingIncomingEdge = incomingEdges.contains(where: \.pending)

        
        // ...
    }
    // ...
}
```

04:53 To call `recomputeIfNeeded` on the edge's type-erased `from` node, we have to add the method to the protocol:

```swift
protocol AnyNode: AnyObject {
    var name: String { get }
    var outgoingEdges: [Edge] { get }
    var incomingEdges: [Edge] { get set }
    var potentiallyDirty: Bool { get set }

    func recomputeIfNeeded()
}
```

05:03 Before reexecuting `rule`, we first verify that the node actually has a rule; otherwise, we never have to reevaluate it:

```swift
final class Node<A>: AnyNode {
    // ...
    func recomputeIfNeeded() {
        // record dependency
        if let c = graph.currentNode {
            let edge = Edge(from: self, to: c)
            outgoingEdges.append(edge)
            c.incomingEdges.append(edge)
        }
        
        guard let rule else { return }
        
        if !potentiallyDirty && _cachedValue != nil { return }
        
        for edge in incomingEdges {
            edge.from.recomputeIfNeeded()
        }
        
        let hasPendingIncomingEdge = incomingEdges.contains(where: \.pending)
        // ...
    }
    // ...
}
```

05:40 Finally, we reexecute the rule if the `hasPendingIncomingEdge` flag is set to `true`, or if we don't yet have a `_cachedValue`:

```swift
final class Node<A>: AnyNode {
    // ...
    func recomputeIfNeeded() {
        // ...
        
        if hasPendingIncomingEdge || _cachedValue == nil {
            let previousNode = graph.currentNode
            defer { graph.currentNode = previousNode }
            graph.currentNode = self
            _cachedValue = rule()
        }
    }
    // ...
}
```

## Marking Dependents Dirty

05:49 Our test is still failing because node D evaluates to its old value, and the graph visualization string we render contains some double edges:

![](https://d2sazdeahkz1yk.cloudfront.net/images/431-1.jpg)

06:48 When we execute a node's rule and the resulting value is different from the previous value, we have to propagate the change to the dependent nodes by marking the edges to those nodes as pending. For now, we can mark the edges as pending whenever we execute the rule, because checking if the value has changed will involve some more work:

```swift
final class Node<A>: AnyNode {
    // ...
    func recomputeIfNeeded() {
        // record dependency
        if let c = graph.currentNode {
            let edge = Edge(from: self, to: c)
            outgoingEdges.append(edge)
            c.incomingEdges.append(edge)
        }
        
        guard let rule else { return }
        
        if !potentiallyDirty && _cachedValue != nil { return }
        
        for edge in incomingEdges {
            edge.from.recomputeIfNeeded()
        }
        
        let hasPendingIncomingEdge = incomingEdges.contains(where: \.pending)
        
        if hasPendingIncomingEdge || _cachedValue == nil {
            let previousNode = graph.currentNode
            defer { graph.currentNode = previousNode }
            graph.currentNode = self
            _cachedValue = rule()
            // TODO only if _cachedValue has changed
            for o in outgoingEdges {
                o.pending = true
            }
        }
    }
    // ...
}
```

07:32 Let's think about what happens when we ask for D's value. Node D will see that it's potentially dirty, so it will recompute the nodes of the incoming edges. Then, it will notice that it has a pending incoming edge, which triggers a recomputation of the value.

08:06 Finally, when we recompute the node's value, we can reset its `potentiallyDirty` flag to `false`:

```swift
final class Node<A>: AnyNode {
    // ...
    func recomputeIfNeeded() {
        // ...
        potentiallyDirty = false
    }
    // ...
}
```

08:49 The test still fails because we haven't fixed the double edges yet, but we're now correctly recomputing the value of node D.

## Initial Computations

09:02 And we have another problem: more edges are being set to pending when we access the value of node D, even if it's the initial calculation of the value. We fix this by checking if `_cachedValue` is `nil` before executing the `rule`, and if it is, we skip marking the outgoing edges as pending:

```swift
final class Node<A>: AnyNode {
    // ...
    func recomputeIfNeeded() {
        // ...
        
        if hasPendingIncomingEdge || _cachedValue == nil {
            let previousNode = graph.currentNode
            defer { graph.currentNode = previousNode }
            graph.currentNode = self
            let isInitial = _cachedValue == nil
            _cachedValue = rule()
            // TODO only if _cachedValue has changed
            if !isInitial {
                for o in outgoingEdges {
                    o.pending = true
                }
            }
        }
    }
    // ...
}
```

12:18 Most of the test's expectation are now met — the graph is correctly marked dirty after the input change and the value of D gets recomputed correctly — but instead of ending up with a clean graph, we see the old edges still in there.

## Resetting Edges

12:44 We add edges each time we access a dependency while executing a node's rule, but we never remove them, and this is probably the issue. Just before we execute the rule, we should remove the node's incoming edges. We write a helper method for this, in which we can clear the `incomingEdges` array of the current node, and we also remove the same edges from the `outgoingEdges` arrays of the node's dependencies:

```swift
final class Node<A>: AnyNode {
    unowned var graph: AttributeGraph
    var name: String
    var rule: (() -> A)?
    var incomingEdges: [Edge] = []
    var outgoingEdges: [Edge] = []
    // ...

    func recomputeIfNeeded() {
        // record dependency
        if let c = graph.currentNode {
            let edge = Edge(from: self, to: c)
            outgoingEdges.append(edge)
            c.incomingEdges.append(edge)
        }
        // ...

        if hasPendingIncomingEdge || _cachedValue == nil {
            let previousNode = graph.currentNode
            defer { graph.currentNode = previousNode }
            graph.currentNode = self
            let isInitial = _cachedValue == nil
            removeIncomingEdges()
            _cachedValue = rule()
            // TODO only if _cachedValue has changed
            if !isInitial {
                for o in outgoingEdges {
                    o.pending = true
                }
            }
        }
    }

    func removeIncomingEdges() {
        for e in incomingEdges {
            e.from.outgoingEdges.removeAll(where: { $0 === e })
        }
        incomingEdges = []
    }

    // ...
}
```

13:59 Now the test passes.

## Another Node

14:18 Next, we want to see what happens if we add another variable, so we add a node E that doubles the value of node A:

```swift
@Test func example() async throws {
    let graph = AttributeGraph()
    let a = graph.input(name: "A", 10)
    let b = graph.input(name: "B", 20)
    let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
    let d = graph.rule(name: "D") { c.wrappedValue * 2 }
    let e = graph.rule(name: "E") { a.wrappedValue * 2 }
    #expect(d.wrappedValue == 60)
    #expect(e.wrappedValue == 20)

    // ...
}
```

14:45 This should add node E and an edge from A to E to the graph visualization string:

```swift
@Test func example() async throws {
    // ...

    let str = """
    digraph {
    A
    B
    C
    D
    E
    A -> C
    B -> C
    C -> D
    A -> E
    }
    """
    #expect(str == graph.graphViz())

    // ...
}
```

14:50 If we paste this string into Graphviz, we can see our old graph with the addition of a new output node, E, which is only dependent on A:

![](https://d2sazdeahkz1yk.cloudfront.net/images/431-2.jpg)

15:14 When A's value is changed, node E should be marked potentially dirty, and the edge from A to E should be marked pending:

```swift
@Test func example() async throws {
    // ...

    a.wrappedValue = 40

    let str2 = """
    digraph {
    A
    B
    C [style=dashed]
    D [style=dashed]
    E [style=dashed]
    A -> C [style=dashed]
    B -> C
    C -> D
    A -> E [style=dashed]
    }
    """
    #expect(str2 == graph.graphViz())

    // ...
}
```

15:36 In the end, after we've reevaluated node D, node E should still be potentially dirty, and the edge from A to E should still be pending, because we haven't accessed E's value:

```swift
@Test func example() async throws {
    // ...

    #expect(d.wrappedValue == 120)

    let str3 = """
    digraph {
    A
    B
    C
    D
    E [style=dashed]
    A -> C
    B -> C
    C -> D
    A -> E [style=dashed]
    }
    """
    #expect(str3 == graph.graphViz())
}
```

15:51 It almost works — only the order of the edges is wrong. Our method of testing the graph is brittly, because the order of the nodes and edges shouldn't matter, but we change our expectation to match the sequence of the nodes and the result of removing old edges and appending new ones:

```swift
@Test func example() async throws {
    let graph = AttributeGraph()
    let a = graph.input(name: "A", 10)
    let b = graph.input(name: "B", 20)
    let c = graph.rule(name: "C") { a.wrappedValue + b.wrappedValue }
    let d = graph.rule(name: "D") { c.wrappedValue * 2 }
    let e = graph.rule(name: "E") { a.wrappedValue * 2 }
    #expect(d.wrappedValue == 60)
    #expect(e.wrappedValue == 20)

    let str = """
    digraph {
    A
    B
    C
    D
    E
    A -> C
    A -> E
    B -> C
    C -> D
    }
    """
    #expect(str == graph.graphViz())

    a.wrappedValue = 40

    let str2 = """
    digraph {
    A
    B
    C [style=dashed]
    D [style=dashed]
    E [style=dashed]
    A -> C [style=dashed]
    A -> E [style=dashed]
    B -> C
    C -> D
    }
    """
    #expect(str2 == graph.graphViz())

    #expect(d.wrappedValue == 120)

    let str3 = """
    digraph {
    A
    B
    C
    D
    E [style=dashed]
    A -> E [style=dashed]
    A -> C
    B -> C
    C -> D
    }
    """
    #expect(str3 == graph.graphViz())
}
```

16:34 Now the test passes, and we can visualize the final state of the graph:

![](https://d2sazdeahkz1yk.cloudfront.net/images/431-3.jpg)

## Discussion

17:10 In the test, when we access D's value, the graph recomputes everything it needs for that. But this doesn't include node E, so the edge from A to E and the node E itself aren't reevaluated, which is why they're still pending and potentially dirty, respectively.

17:37 If we would now access E's value, the node would be reevaluated by calling `recomputeIfNeeded` on its dependency, A. But A is already evaluated, so it doesn't have to execute its rule.

18:10 In a way, this feels like SwiftUI — i.e. only the parts of the view tree that actually need to be reevaluated are. And as we said in the first episode of this series, the graph is pull-based; it pulls from the bottom when it needs to return a result, only reevaluating the dependencies that need to be reevaluated.

19:20 Something we haven't seen in action, but that should already work, is that the edges in the graph can change dynamically. If one of the nodes conditionally uses another node's value, it will change the layout of the graph itself. For example, node C might use node B's value only if node A's value is larger than 10, and otherwise it uses a constant. That would mean the edge between B and C can be added or removed each time we evaluate node C.

19:51 Next time, let's come up with some concrete applications of our graph to see how it works in the context of SwiftUI view trees.
