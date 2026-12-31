00:06 Our gradient descent implementation from last time has a couple of issues that are easy to fix, but we also have to find a different approach to backpropagation. Let's start with the simple issues.

## Fixing the Log Derivative

00:37 The first bug is in the `backprop` method of the `Log` operator. The derivative of the natural log of a given `x` is `1/x`. But in our code, we're accidentally computing `1/log(x)` by dividing by `value`, which gives completely wrong gradients:

```swift
class Log: Value {
    let input: Value

    init(input: Value) {
        self.input = input
        super.init(Foundation.log(input.value))
    }

    override func backprop() {
        input.gradient += gradient * 1/value
        input.backprop()
    }

    // ...
}
```

00:57 The fix is straightforward — we need to replace `value` with `input.value`:

```swift
class Log: Value {
    // ...
    override func backprop() {
        input.gradient += gradient * 1/input.value
        input.backprop()
    }
    // ...
}
```

01:13 After we make that change, the loss starts moving down correctly, but then it rises again, which is the same behavior we saw before. So the log derivative was wrong, but fixing it doesn't solve our deeper problem. That tells us we have another structural bug in our implementation, so let's write a small, focused test for it and then try to fix it.

## The Shared-Node Problem

02:02 Our suspicion is that when an expression reuses the same node in multiple places, we process parts of the graph twice or in the wrong order. This can happen in expressions like `a * b + a * b`, where one value appears in multiple paths:

```swift
@Test func broken1() async throws {
    let a = Constant(3)
    let b = Constant(2)
    let prod = a * b
    let exp = prod + prod

    exp.resetGradient()
    exp.gradient = 1
    exp.backprop()
    #expect(exp.gradient == 1)

}
```

03:30 The gradient of the final expression should stay `1`, because that's what we set it to. We can rewrite `a * b + a * b` as `2 * a * b`. If we change the order to `a * 2b`, it's easy to see that the derivative of the expression with respect to `a` is equal to `2b`, and vice versa:

```swift
@Test func broken1() async throws {
    // ...
    #expect(a.gradient == 2*b.value)
    #expect(b.gradient == 2*a.value)
}
```

04:34 When we run the test, the results come out exactly double: `a.gradient = 8` and `b.gradient = 12`. That makes sense if we think about the graph structure of this expression — both edges of the addition share the same `product` node, so we traverse that shared edge twice and accumulate the same contribution twice.

05:09 There's another ordering problem lurking in expressions like `a + a * b`. If we process one child before all parent contributions are ready — e.g. we process `a` before the `*` node has been visited — we distribute an incomplete gradient downstream. Off-camera, we drew lots of small graph diagrams of different expressions, and that helped us see where the ordering breaks and why we now need a different approach.

## Redesigning Backprop with Topological Sort

06:30 Right now, our `backprop` logic is recursive. When we encounter an operation like `Log`, we compute its input node's gradient and then directly call `backprop` on its input. With binary operations like addition, we call `backprop` on the `left` and `right` input nodes. This recursive traversal only works correctly if every node's gradient is already correct and final — but in graphs with shared nodes, that isn't true unless all parent nodes have already contributed.

07:14 In an expression like `a * a + b`, the node `a` has two parents that need to contribute before we can propagate further. If we process one parent first, we distribute an incomplete gradient and get the wrong answer downstream. In short, we need to ensure parents are always processed before children.

07:44 That means we have to process the graph in topological order. We rename the recursive `backprop` method to `propagate`, and we modify it to just update child gradients without recursion:

```swift
class Value {
    var value: Double
    var gradient: Double = 0

    init(_ value: Double) {
        self.value = value
    }

    func propagate() { }

    func resetGradient() {
        gradient = 0
    }
}

class Mul: Value {
    // ...
    override func propagate() {
        left.gradient += gradient * right.value
        right.gradient += gradient * left.value
    }
    // ...
}

class Log: Value {
    // ...
    override func propagate() {
        input.gradient += gradient * 1/input.value
    }
    // ...
}

// ...
```

09:04 We move the full traversal logic into a single global `backprop` pass that gathers all nodes, sorts them topologically to guarantee parents come before children, and then calls `propagate` on each one in order:

```swift
extension Value {
    func topological() -> [Value] {


    }

    func backprop() {
        for node in topological() {
            node.propagate()
        }
    }
}
```

09:33 To gather nodes generically, each node type needs a uniform `children` property. Right now, we have child references under different names like `left`, `right`, or `input`, so we start by adding a consistent `children` property to each subclass. For the multiplication node, that means exposing both `left` and `right` as children; for division the same; for log and other unary operations, just the `input`:

```swift
class Value {
    var value: Double
    var children: [Value] = []
    var gradient: Double = 0

    // ...
}

class Mul: Value {
    let left: Value
    let right: Value
    init(left: Value, right: Value) {
        self.left = left
        self.right = right
        super.init(left.value * right.value)
        self.children = [left, right]
    }
    // ...
}

class Log: Value {
    let input: Value
    init(input: Value) {
        self.input = input
        super.init(Foundation.log(input.value))
        self.children = [input]
    }
    // ...
}

// ...
```

10:37 Now we can implement the topological sort itself. We adapt the same depth-first traversal idea from Andrej Karpathy's Python code: we write a helper `build` function that visits the children of the current node first, appends the current node, and then reverses the result so parents end up before children:

```swift
extension Value {
    func topological() -> [Value] {
        var out: [Value] = []
        func build(node: Value) {
            for c in node.children {
                build(node: c)
            }
            out.append(node)
        }
        build(node: self)
        return out.reversed()
    }
    // ...
}
```

12:31 There's a subtlety though: we might process a child twice if we don't track which nodes we've already visited. Since nodes are objects, we can store a set of `ObjectIdentifier`s, using an `id` helper property to create these identifiers. With the set in place, we guard against revisiting shared nodes by returning early if we've already added them to `seen`:

```swift
extension Value {
    var id: ObjectIdentifier {
        ObjectIdentifier(self)
    }

    func topological() -> [Value] {
        var out: [Value] = []
        var seen: Set<ObjectIdentifier> = []
        func build(node: Value) {
            guard !seen.contains(node.id) else { return }
            seen.insert(node.id)
            for c in node.children {
                build(node: c)
            }
            out.append(node)
        }
        build(node: self)
        return out.reversed()
    }
    // ...
}
```

13:54 With that in place, we run the tests. We immediately catch a small syntax error and fix it. We run the simpler focused test first before the full suite, and most tests pass now except the `digrams` test, which crashes by overflowing the stack as our recursive topological sort hits recursion limits on larger graphs.

## Converting to Iterative Traversal

15:00 To keep moving forward, we can see what happens if we reduce the dataset size to a prefix of just 20 names and increase the learning rate. With these parameters, 100 iterations run smoothly and the loss moves down steadily. When we try increasing the prefix to 100 names, processing becomes slower, but it still works. If we keep increasing the dataset, we'll eventually hit the limit of the stack.

16:11 Even though topological ordering first felt unintuitive, drawing and hand-computing shared graphs confirms it's necessary for correct results. The issue we have now is just an implementation detail: the recursive traversal will always hit stack limits for sufficiently large graphs, so we'll have to rewrite the topological sort to work iteratively. For a production implementation, we'd probably want to take a step back and rethink building up a computational graph in the first place.

17:24 To rewrite `topological` without recursion, we can keep a stack or queue of nodes to process. Instead of calling `build`, we'll add a node to the queue. But since we also want to keep track of nodes we have to append to the result array, we'll use `(Value, shouldAppend: Bool)` tuples — if `shouldAppend` is true, it means we want to append the node to the result; if it's false, we want to process the node:

```swift
func topological() -> [Value] {
    var out: [Value] = []
    var seen: Set<ObjectIdentifier> = []
    var queue: [(Value, shouldAppend: Bool)] = []
    queue.append((self, false))
    while let (node, shouldAppend) = queue.popLast() {


    }
    return out.reversed()
}
```

18:19 We pop elements from the end of the `queue` array so this acts as a stack. If `shouldAppend` is true, we append the node to `out` and we move on to the next element. Then we check if the node is already seen, and if so, we also move on. After these checks, we know we have to process the current node, i.e. push the current node for appending and then push the node's children to the queue for processing. Since we pop from the back, we'll process the child nodes before appending the parent node:

```swift
func topological() -> [Value] {
    var out: [Value] = []
    var seen: Set<ObjectIdentifier> = []
    var queue: [(Value, shouldAppend: Bool)] = []
    queue.append((self, false))
    while let (node, shouldAppend) = queue.popLast() {
        if shouldAppend {
            out.append(node)
            continue
        }
        guard !seen.contains(node.id) else { continue }
        seen.insert(node.id)
        queue.append((node, true))
        for c in node.children.reversed() { // reversed is unnecessary
            queue.append((c, false))
        }

    }
    return out.reversed()
}
```

## Results and Performance Reflections

20:44 Once we increase the data back to 300 samples, the loss trends downward, sometimes oscillating before continuing to descend. That pattern now looks like natural optimization behavior rather than a bug. The implementation is still very slow because we reconstruct the entire computational graph (only reusing adjusted weight values) and we re-sort it topologically on every epoch. Building in release mode currently fails due to a `@testable import` issue in Xcode, but the core algorithm is now correct.

22:19 Many of our implementation details are less than ideal in terms of performance. Building up the computational graph served as a tool to understand what happens in a neural network, but it's not the way to go if we want to write efficient code.

22:41 Conceptually, the performance limitations come from how we've structured everything. For each cell in the output matrix of our matrix multiplication, we build a separate `Value` node. Every scalar multiplication and addition becomes its own node. Even a simple operation creates a massive graph. A production library like PyTorch or MLX would represent that same matrix multiplication as a single operation.

23:25 We can take a look at some optimizations next time, but in principle, this is how a language model might work, although we haven't battle-tested our implementation.
