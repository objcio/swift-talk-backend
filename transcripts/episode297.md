00:06 Today we'll look into building a sequence that's a CRDT. Creating a custom sequence is easy, but allowing concurrent edits and being able to merge those in a sensible way can be tricky.

00:37 Let's say we have the string `"hello"`, and we append `" world"` in one site, and `" beautiful"` is appended in another site. When we merge those changes, we want to get either `"hello beautiful world"` or `"hello world beautiful"`, but we want to avoid results where the characters get intermingled, like `"hello  wboeraludtiful"`. So, rather than merging the characters one by one, we want to keep a series of edits together.

01:42 Sequences (or arrays) are primary building blocks for modeling data. Besides modeling a string (i.e. a sequence of characters), we use them to — for example — store the items for a table view. So this will be a valuable addition to our collection of CRDTs.

02:11 In this case, we're modeling a sequence of characters. But in other cases, we might use a sequence to back the items of a table view. The behavior where elements get intermingled can be fine for some use cases, but not for a sequence that represents the characters of a string.

02:44 If we have an array of 10 elements, it means we have 10 values in 10 positions. If we want to insert an element at a certain position, we normally use an index to specify where the element should be inserted. But this doesn't work for a distributed system — we may be trying to insert `"world"` after the letter `o` of `"hello"`, but we can't rely on position five because other edits that would invalidate that index may have occurred. Instead of working with indices, we need to uniquely identify each element in the array so that we can refer to an element by its ID.

03:58 And then we need to think of how to model the sequence itself. Eventually, we can make it work as a flat array, which will be great for performance. But we found it's easier to get an understanding of how the sequence works if we model it as a tree. In this tree, each subsequent character of the string is a child node of the character before it.

05:09 By modeling the sequence as a tree, we solve the problem of having interspersed characters when merging edits, because each insertion (or each word) is basically a subtree that gets inserted all at once.

## Replicated Sequence

05:36 Let's start writing the replicated sequence. To save some typing, we call it `RSeq`. And just like with the grow-only counter, we'll need to be able to distinguish between different sites, so we add a property to store a site ID:

```swift
public typealias SiteID = String

public struct RSeq<A> {
    var siteID: SiteID

    public init(siteID: SiteID) {
        self.siteID = siteID
    }
}
```

06:31 Since we want to build a tree, we need a node type. Each node has an ID (whose type we'll define shortly), a value, and an array of child nodes:

```swift
public struct Node<A> {
    var id: NodeID
    var value: A
    var children: [Node<A>] = []
}
```

07:01 For the root of the tree, we could store an optional node in `RSeq`. But if we want to insert another element before the first one, we'd have to replace the root node. It may be easier if we instead store an array of child nodes, essentially creating a root node without a value. An empty sequence can then be modeled as an `RSeq` with an empty `root` array:

```swift
public struct RSeq<A> {
    var siteID: SiteID
    var root: [Node<A>] = []

    public init(siteID: SiteID) {
        self.siteID = siteID
    }
}
```

08:09 For the node ID, we want to store a unique number and a site ID. The advantage of an auto-incrementing number (over something like a UUID) is that it gives us a chronological order for edits. This will help to not only find all edits after a certain revision, but also determine which edits should be merged first:

```swift
struct NodeID: Equatable {
    var time: Int
    var siteID: SiteID
}
```

09:28 A simple counter like this — an integer that's incremented with each edit — is sometimes called a [Lamport clock](https://en.wikipedia.org/wiki/Lamport_timestamp).

## Test

10:03 Before we continue with the implementation of `RSeq`, we write a test to describe how we want the sequence to work:

```swift
class RSeqTests: XCTestCase {
    func testSimple() {
        var seq = RSeq<Character>(siteID: "siteA")
        seq.insert("a", at: 0)
        seq.insert("b", at: 1)
        seq.insert("c", at: 1)
        XCTAssertEqual(seq.elements, ["a", "c", "b"])
    }
}
```

10:49 The test is set up with an empty sequence. We insert the character `a` at the first position, `b` at the second position, and `c` in between the two. Finally, we assert that the order of elements is as we'd expect: `a`, `c`, `b`.

12:40 To make the test compile, we have to create an `insert(_:at:)` method and a computed property called `elements`.

13:32 In the `insert` method, we first wrap the new value in a node. Then, we look at the position we need to insert the node at. If this is the first position, we prepend the node to the `root` array:

```swift
public struct RSeq<A> {
    var siteID: SiteID
    var root: [Node<A>] = []
    var clock = 0

    public init(siteID: SiteID) {
        self.siteID = siteID
    }

    public mutating func insert(_ value: A, at idx: Int) {
        clock += 1
        let node = Node(id: NodeID(time: clock, siteID: siteID), value: value)
        if idx == 0 {
            root.insert(node, at: 0)
        } else {

        }
    }

    public var elements: [A] {
        fatalError()
    }
}
```

It may be more efficient to reverse the elements in the `root` array, because appending elements is cheaper that prepending them. But let's go the more intuitive route and think of this implementation as a reference, and we can worry about optimization at a later stage.

15:56 When wrapping a value in a new node, we need to construct a new node ID, which we do using the site ID and the current time from the Lamport clock that's stored in `RSeq`. We also increment the clock by one.

## Conforming to Sequence

16:46 If the position we're inserting the new element at isn't zero, we have to defer the insertion to one of the nodes. We first need to figure out which node belongs to the given index. This would be easy if we can convert the tree into a flat array of nodes, because it enables us to read the ID of the node at the given index.

17:48 To convert the tree into a flat array, we extend `RSeq` to conform to `Sequence`. This means we have to create an iterator. To make things easy, we create an `AnyIterator`, which is initialized with a `next` function. 

18:16 When the iterator is created, we copy the `root` array into a local `remainder` array. And when the `next` function is called, we remove the first element from the remainder and return it. If this node has child nodes, we also prepend them to the remainder so that they'll be returned next:

```swift
extension RSeq: Sequence {
    public func makeIterator() -> AnyIterator<Node<A>> {
        var remainder = root

        return AnyIterator<Node> {
            guard !remainder.isEmpty else { return nil }
            let result = remainder.removeFirst()
            remainder.insert(contentsOf: result.children, at: 0)
            return result
        }
    }
}
```

20:01 Now we can implement `elements` by mapping the sequence of nodes to a sequence of values:

```swift
public struct RSeq<A> {
    // ...

    public var elements: [A] {
        map { $0.value }
    }
}
```

20:19 We still have to implement the `else` branch, but by running the test, we can already see that inserting an element at the first position works.

20:41 For the `else` branch of the `insert` method, we flatten the tree into an array and we look up the parent node's ID. We then call `insert` on all child trees, passing along the parent ID:

```swift
public struct RSeq<A> {
    var siteID: SiteID
    var root: [Node<A>] = []
    var clock = 0

    public init(siteID: SiteID) {
        self.siteID = siteID
    }

    public mutating func insert(_ value: A, at idx: Int) {
        clock += 1
        let node = Node(id: NodeID(time: clock, siteID: siteID), value: value)
        if idx == 0 {
            root.insert(node, at: 0)
        } else {
            let allNodes = Array(self)
            let parent = allNodes[idx-1]
            for i in root.indices {
                root[i].insert(node, after: parent.id)
            }
        }
    }

    public var elements: [A] {
        map { $0.value }
    }
}
```

22:16 In the node's `insert` method, we check if the given ID matches the node's own ID. If it does, the new node needs to be inserted directly after this one, so we prepend it to the node's `children`. If the ID doesn't match, we loop over the children, recursively calling `insert` on them, which will eventually reach the node whose ID does match:

```swift
public struct Node<A> {
    var id: NodeID
    var value: A
    var children: [Node<A>] = []

    mutating func insert(_ node: Self, after parentID: NodeID) {
        if id == parentID {
            children.insert(node, at: 0)
        } else {
            for i in children.indices {
                children[i].insert(node, after: parentID)
            }
        }
    }
}
```

24:31 This approach of inserting an element is definitely awkward: we have to go over each branch of the tree and mutate it. But remember that this implementation is temporary, because we'll refactor it in a later episode.

24:45 Our test now passes, which means we can create sequences modeled by trees, where all elements are uniquely identifiable. Next time, we'll look into merging two of these sequences.
