00:06 Today we'll look more at folds together with Wouter. Last week we researched [linked lists and how they fold](https://talk.objc.io/episodes/S01E150-the-origins-of-reduce), and this time we'll expand our view to other data structures, beginning with binary trees.

00:25 A binary tree is an enum with cases for a leaf, which contains an element, and a node, which contains two subtrees:

```swift
indirect enum Tree<Element> {
    case leaf(Element)
    case node(Tree<Element>, Tree<Element>)
}
```

00:53 To warm up, let's define some recursive functions on trees, starting with the sum of the elements of any `Tree<Int>`. We calculate the sum by switching over the tree. If we find a leaf, we return the integer stored in the associated value. If we find a node, we recursively get the sum of both the left and right subtree, and we add them up:

```swift
extension Tree where Element == Int {
    func sum() -> Int {
        switch self {
        case let .leaf(x): return x
        case let .node(l, r): return l.sum() + r.sum()
        }
    }
}
```

01:37 Finding the height of a tree is also easy. We switch over the tree again, and if we find a leaf, we return zero. For a node, we return the maximum of the heights of the left and right tree, adding one:

```swift
extension Tree {
    func height() -> Int {
        switch self {
        case .leaf: return 0
        case let .node(l, r): return 1 + max(l.height(), r.height())
        }
    }
}
```

02:37 Now let's verify that both functions work correctly:

```swift
let sample = Tree<Int>.node(.node(.leaf(1), .leaf(2)), .leaf(3))
sample.sum() // 6
sample.height() // 2
```

## Conforming Tree to Sequence

03:30 Next, we want to write an iterator for `Tree` so that we can visit each of its elements one at a time. For this, we conform to `Sequence` and implement the `makeIterator` method, which needs to return a `next` function that returns elements one by one.

04:19 We create a stack of `Tree` values for the iterator, and we begin by putting `self` on that stack. In the `next` function, we check that we can take a `Tree` from the stack. If the stack is empty, it means we've processed the entire tree, so we return `nil`:

```swift
extension Tree: Sequence {
    func makeIterator() -> AnyIterator<Element> {
        var stack: [Tree<Element>] = [self]
        return AnyIterator {
            guard let next = stack.popLast() else {
                return nil
            }
            // ...
        }
    }
}
```

05:10 If we can take a `Tree` from the stack, we switch over it. In the `.leaf` case, we return its element. And in the `.node` case, we add both subtrees to the stack. Because we want to iterate through the tree from left to right and we always take the last tree off the stack, we first append the right tree and then the left tree:

```swift
extension Tree: Sequence {
    func makeIterator() -> AnyIterator<Element> {
        var stack: [Tree<Element>] = [self]
        return AnyIterator {
            guard let next = stack.popLast() else {
                return nil
            }
            switch next {
            case let .leaf(el):
                return el
            case let .node(l, r):
                stack.append(r)
                stack.append(l)
            }
            // missing return...
        }
    }
}
```

06:36 We should change our logic slightly, because right now we aren't returning an element if we encounter a `.node`. By changing the `guard let` into a while loop, we make sure to always return an element (as long as we haven't yet processed them all):

```swift
extension Tree: Sequence {
    public func makeIterator() -> AnyIterator<Element> {
        var stack: [Tree<Element>] = [self]
        return AnyIterator {
            while let next = stack.popLast() {
                switch next {
                case let .leaf(el):
                    return el
                case let .node(l, r):
                    stack.append(r)
                    stack.append(l)
                }
            }
            return nil
        }
    }
}
```

07:21 This way, in each iteration, we keep pushing subtrees onto the stack until the subtree we pushed on is a leaf, at which point we return its element. If no leaves are left, we return `nil`.

08:06 Now that `Tree` is a `Sequence`, we have to specify the correct overload of the `max` function we mean to use within the `height` function — i.e. `Swift.max` instead of the `max` function on `Sequence`:

```swift
extension Tree {
    func height() -> Int {
        switch self {
        case let .leaf: return 0
        case let .node(l, r): return 1 + Swift.max(l.height(), r.height())
        }
    }
}
```

08:36 With the conformance to `Sequence`, we can very easily convert a `Tree` into an `Array`. And when we do, the order of elements in the array proves that we visit the tree from left to right:

```swift
Array(sample) // [1, 2, 3]
```

08:49 We also get to `reduce` the sample tree:

```swift
sample.reduce(0, +) // 6
```

## Tree.fold

09:01 We can't, however, calculate the tree's height using `reduce`. The problem with `reduce` is that we only visit one element at a time. We can't deduce the height of the tree from an individual element, because an element doesn't tell us anything about the structure of the tree. This is where `fold` comes in.

09:37 Let's try to define `fold` on `Tree`. Like we saw last week, `fold` takes arguments that closely correspond to the cases of the enum it operates on. For the `leaf` case, it takes a function that maps an element to a result. And when `fold` has to process a `node` case, it receives the results from the node's two subtrees, so the `nodeCase` function goes from two results to one result:

```swift
extension Tree {
    func fold<Result>(_ leafCase: (Element) -> Result, _ nodeCase: (Result, Result) -> Result) -> Result {
        // ...
    }
}
```

10:41 Given this signature, the function almost writes itself. As a first step, there's nothing else to do but switch over the tree. In the `.leaf` case, we use the `leafCase` function to convert the leaf's element into a result. In the `.node` case, we recursively fold over the left and right subtree to get two result values out, which we then combine into a single result using the `nodeCase` function:

```swift
extension Tree {
    func fold<Result>(_ leafCase: (Element) -> Result, _ nodeCase: (Result, Result) -> Result) -> Result {
        switch self {
        case let .leaf(value):
            return leafCase(value)
        case let .node(l, r):
            return nodeCase(l.fold(leafCase, nodeCase), r.fold(leafCase, nodeCase))
        }
    }
}
```

11:49 Now we can use `fold` to implement a new version of the `sum` function. For the `leafCase` function, we pass in the identity function because we want to return the integer element itself. For the `nodeCase` function that combines two results, we use the plus operator:

```swift
extension Tree where Element == Int {
    func sum() -> Int {
        return fold({ $0 }, +)
    }
}
```

12:40 We also can convert the `height` function to use `fold`. It's almost a mechanical process to convert the switch statement into arguments for `fold`. For the `leafCase` function, we want to always return zero. In the `nodeCase` function, we take the maximum of the two values that get passed in, adding one:

```swift
extension Tree {
    func height() -> Int {
        return fold({ _ in 0 }, { 1 + Swift.max($0, $1)})
    }
}
```

13:44 The recursion is hidden away in the `fold` function now. In order to implement functions like `sum` and `length`, we only have to think about what operations to use to process leaves and to combine the recursive calls.

## Tree.map

14:04 Because `Tree` is generic, we can also define `map`. Let's first implement `map` in the way we're used to, by switching over `self`:

```swift
extension Tree {
    func map<B>(_ transform: (Element) -> B) -> Tree<B> {
        switch self {
        case let .leaf(x):
            return .leaf(transform(x))
        case let .node(l, r):
            return .node(l.map(transform), r.map(transform))
        }
    }
}
```

15:26 The implementation of `map` follows the same pattern that we've seen over and over by now: we process a leaf, or we use recursion on a node. In converting `map` to use `fold`, we strip out the recursion and we supply the operations to process a leaf and to combine two processed subtrees:

```swift
extension Tree {
    func map<B>(_ transform: (Element) -> B) -> Tree<B> {
        return fold({ Tree<B>.leaf(transform($0)) }, { Tree<B>.node($0, $1)})
    }
}
```

16:17 Let's check if `map` works by doubling the elements and converting them to strings:

```swift
sample.map { "\($0 * 2)" }

// Tree<String>.node(.node(.leaf("2"), .leaf("4")), .leaf("6"))
```

## Folding Result and Optional

17:03 We can define `fold` for every enum, including the built-in `Result` enum:

```swift
extension Result {
    func fold<R>(_ successCase: (Success) -> R, _ failureCase: (Failure) -> R) -> R {
        switch self {
        case .success(let x): return successCase(x)
        case .failure(let x): return failureCase(x)
        }
    }
}
```

18:43 This operation is perhaps not so interesting, because it doesn't involve recursion. This implementation of `fold` wraps the switching over a `Result`, and we can use `fold` to convert a `Result<Int, Error>` value into a `String` describing either the success case or the failure case.

19:31 As a last fun exercise, we can also implement `fold` for `Optional`:

```swift
extension Optional {
    func fold<R>(_ nilCase: R, _ someCase: (Wrapped) -> R) -> R {
        return map(someCase) ?? nilCase
    }
}
```

Instead of switching, we use the `Optional`'s `map` to transform its wrapped value to a result, followed by the `nil`-coalescing operator to supply the `nilCase` result value. This is a pattern that we apply in our everyday code a lot.

20:48 If we squint, the `fold` function on `Optional` almost looks like `reduce`. Both take an initial "empty" result. But the second argument of `fold` here is a transforming function rather than a combining function. We could say that since `Optional` only stores a single value, its `fold` and `reduce` operations coincide, given the fact that `fold` and `reduce` only differ when the order of processing the elements of a data structure matters.

## Discussion

21:28 We can find `map` and `reduce` being used in many cases where a larger collection of data is chunked up into parts to be processed and then aggregated into a result. For these functions to work, it's important that the order in which chunks are processed doesn't matter for the reducing operation. This property, which describes the way data needs to be chunked up in order to get the expected result, is called associativity.

22:35 When adding integers, changing the order of the integers doesn't change the end result, so adding is associative. But an operation like subtracting isn't associative, because `(x – y) – z` is not equal to `x – (y – z)`. The associativity of an operation dictates whether or not we can use it for reducing.

23:12 There's more to explore in this area, so we'll continue with this next week.
