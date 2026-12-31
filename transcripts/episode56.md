00:06 In [last week's episode](https://talk.objc.io/episodes/S01E55-sorted-arrays-with-binary-search), Károly showed us an implementation of `SortedArray` that was backed by a simple `Array`. Today we want to implement binary search trees and see how they benchmark against `SortedArray`.

01:01 We set up a new enum type, `BinaryTree`. In most programming languages, classes or structs would be more conventional types. But in Swift, enums are very powerful and they turn out to be a good fit for our tree structure.

01:43 `BinaryTree` has a generic element type, and it makes sense for this element type to be `Comparable`, since we're sorting these elements. A tree can be empty or it can start with a node at its top. Each node of a binary tree has two children, a left tree and a right tree:

```swift
enum BinaryTree<Element: Comparable> {
    case empty
    indirect case node(Element, left: BinaryTree<Element>, right: BinaryTree<Element>)
}
```

03:18 The compiler forces us to mark the node case as `indirect` because our enum is a recursive data structure, which means it could contain copies of itself. In other words, if it were represented inline internally, the compiler wouldn't be able to calculate a constant size for the enum. By adding the `indirect` keyword, the `node` case is boxed up, allocated in the heap, and used by reference, which makes it constant size.

## Benchmarking insert

04:08 The structure is already defined now, so we can continue with implementing the logic. We start by writing an insert method. It's easiest to begin with a non-mutating version.

05:40 Inserting an element into an `.empty` tree is straightforward — we simply return a `.node` with the new element and two empty subtrees:

```swift
extension BinaryTree {
    func inserting(_ newElement: Element) -> BinaryTree<Element> {
        switch self {
        case .empty:
            return .node(newElement, left: .empty, right: .empty)
        case let .node(element, left, right):
            // ...
        }
    }
}
```

06:13 If a node already exists in the tree, we have to insert the new element in one of the two subtrees. Every value in the left subtree has to be less than the node's element, and every value in the right one has to be greater.

07:00 By comparing a node's element and the new element we need to insert, we can decide into which of the two subtrees the new element should be recursively inserted:

```swift
extension BinaryTree {
    func inserting(_ newElement: Element) -> BinaryTree<Element> {
        switch self {
        case .empty:
            return .node(newElement, left: .empty, right: .empty)
        case let .node(element, left, right):
            if element < newElement {
                return .node(element, left: left, right: right.inserting(newElement))
            } else {
                return .node(element, left: left.inserting(newElement), right: right)
            }
        }
    }
}
```

08:01 On a side note, we're not worrying about duplicate values in this case.

08:32 What we're doing in this implementation is making a copy of the root node and adjusting the child values.

08:40 Let's try it out and construct a tree. Because the `inserting` method returns a new tree, we can chain some calls together:

```swift
let tree = BinaryTree<Int>.empty
tree.inserting(3).inserting(5).inserting(2)
```

09:17 If we dump the result to the console, we can see the top node with the element `3`, a left subtree with one node containing `2`, and a right subtree with one node containing `5`. This is exactly what we expect.

10:00 We can print a clearer description of a `BinaryTree` value by conforming to `CustomStringConvertible`. We represent the tree structure with nested parentheses:

```swift
extension BinaryTree: CustomStringConvertible {
    var description: String {
        switch self {
        case .empty:
            return "()"
        case let .node(element, left, right):
            return "(\(left) \(element) \(right))"
        }
    }
}

let tree = BinaryTree<Int>.empty
dump(tree.inserting(3).inserting(5).inserting(2))
// prints: ((() 2 ()) 3 (() 5 ()))
```

11:57 To declutter this a bit, we can skip the empty parentheses if both children of a node are empty, and we can use Swift's pattern matching to write the following additional case:

```swift
extension BinaryTree: CustomStringConvertible {
    var description: String {
        switch self {
        case .empty:
            return "()"
        case let .node(element, .empty, .empty):
            return "(\(element))"
        case let .node(element, left, right):
            return "(\(left) \(element) \(right))"
        }
    }
}
```

12:54 This prints our test tree as a more readable line:

```
((2) 3 (5))
```

13:01 To prepare the benchmark, we copy the code into last week's Attabench project. We also add a benchmark task for `BinaryTree.insert`:

```swift
func sampleBenchmark() -> BenchmarkProtocol {
    let benchmark = Benchmark(title: "Insertion", inputGenerator: randomArrayGenerator)
    
    // ...

    benchmark.addSimpleTask(title: "BinaryTree.insert") { input in
        var tree = BinaryTree<Int>.empty
        for value in input {
            tree.insert(value)
        }
    }
    
    return benchmark
}
```

14:18 We haven't actually implemented the mutating `insert` method yet, so we should go back to our code. We can simply call on the non-mutating version:

```swift
extension BinaryTree {
    // ...
    mutating func insert(_ newElement: Element) {
        self = inserting(newElement)
    }
}
```

15:19 With this in place, we can run the benchmark to compare the insert implementations of `BinaryTree` and `SortedArray`:

![](https://d2sazdeahkz1yk.cloudfront.net/images/binary-tree-insertion.png)

15:40 We see three curves. The yellow one describes the new `BinaryTree` implementation. It appears that the `SortedArray` insertions are still faster for sizes smaller than around 300 elements. It's a fact that, in most cases, algorithms using a small continuous buffer — like `SortedArray` does — win.

16:55 To let the benchmark continue a bit faster, we disable the slowest implementation of `SortedArray`. We finally see the lines cross where `BinaryTree` becomes faster, after around 50,000 inserted elements — a remarkably high number. Before that point, `BinaryTree` is an order of magnitude slower.

## Benchmarking contains

18:28 We also write a `contains` implementation to compare against last week's version.

19:09 In the simple case of an empty tree, we can return `false`. In case of a node, we compare its element to the one we're looking for. If they're equal, we've found our element and we can return `true`. If the node's element is less than the one we're looking for, we can continue looking in the right tree. Otherwise, we check the left tree:

```swift
extension BinaryTree {
    func contains(_ element: Element) -> Bool {
        switch self {
        case .empty:
            return false
        case let .node(member, left, right):
            if member == element {
                return true
            } else if member < element {
                return right.contains(element)
            } else {
                return left.contains(element)
            }
        }
    }
}
```

20:52 This works:

```swift
let t = tree.inserting(3).inserting(5).inserting(2)
t.contains(2) // true
t.contains(1) // false
```

21:40 We plug the `contains` implementation into the benchmark project and we add a task:

```swift
func containsBenchmark() -> BenchmarkProtocol {
    let benchmark = Benchmark(title: "Contains", inputGenerator: randomArrayGenerator)
    
    // ...

    benchmark.addTask(title: "BinaryTree.contains") { input in
        var tree = BinaryTree<Int>.empty
        for value in input {
            tree.insert(value)
        }
        return { timer in
            timer.measure {
                for value in input {
                    if !tree.contains(value) { fatalError() }
                }
            }
        }
    }

    return benchmark
}
```

23:13 By inserting the input elements one by one, we're not being efficient about initializing the tree. The order in which elements are inserted into the tree matters a lot in the case of our implementation, but the benchmark will still work, so we won't bother improving this. Let's look at the benchmark results:

![](https://d2sazdeahkz1yk.cloudfront.net/images/binary-tree-contains.png)

24:21 That's kind of disappointing. `BinaryTree` is about 10 times slower than the binary search algorithm of `SortedArray`, and we can't optimize `BinaryTree` any further.

## Conclusion

25:00 We were able to speed up insertions with the algorithm of `BinaryTree`, but it came at the cost of the speed of finding elements in it.

25:22 The reasoning behind this is complicated: we're no longer working with a continuous `Array`. Instead, the tree's nodes are allocated all over the heap. This means that by traversing our data structure, we're randomly accessing memory — and that's much slower than looking up values in an `Array`.

25:52 On top of that, we go through `BinaryTree` using recursion, which is slower than iterating an array in a for-loop.

26:03 In the end, we'll have to look at each use case — the size of our data and the most frequently performed operations — to decide which algorithm's tradeoff is optimal. On one hand, sorted arrays are inconvenient and slow if we need to modify the data structure a lot. On the other hand, they're more efficient than binary tree-based algorithms for read-only operations.

26:40 Károly's new book, [*Optimizing Collections*](https://www.objc.io/books/optimizing-collections), discusses many more benchmarks, and it offers great insight into how to optimize algorithms.