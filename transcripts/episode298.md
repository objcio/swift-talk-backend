00:06 Today we'll continue implementing our sequence CRDT. What's still missing is the most important part: merging.

00:21 Let's write a test before implementing the merge operation. First, we set the test up by creating two `RSeq` values. We insert the characters `a` and `b` into the first sequence, and then we merge it into the second sequence. Next, we assert that the sequences contain the same elements after this merge:

```swift
class RSeqTests: XCTestCase {
    // ...

    func testMerge() {
        var siteA = RSeq<Character>(siteID: "siteA")
        siteA.insert("a", at: 0)
        siteA.insert("b", at: 1)

        var siteB = RSeq<Character>(siteID: "siteB")
        siteB.merge(siteA)
        XCTAssertEqual(siteA.elements, siteB.elements)

    }
}
```

01:26 Now, we add two characters to both sequences. After merging these changes, the end result should contain the two new characters from one site, followed by the two characters from the other site:

```swift
class RSeqTests: XCTestCase {
    // ...

    func testMerge() {
        var siteA = RSeq<Character>(siteID: "siteA")
        siteA.insert("a", at: 0)
        siteA.insert("b", at: 1)

        var siteB = RSeq<Character>(siteID: "siteB")
        siteB.merge(siteA)
        XCTAssertEqual(siteA.elements, siteB.elements)

        siteA.insert("c", at: 2)
        siteA.insert("d", at: 3)

        siteB.insert("e", at: 2)
        siteB.insert("f", at: 3)

        XCTAssertEqual(String(siteA.merged(siteB).elements), "abcdef")
    }
}
```

03:04 The order in which the edits are merged depends on how we decide to sort the site IDs. The end result could be `abcdef` or `abefcd` — it doesn't really matter, as long as the order is deterministic so that the result is the same on all sites.

## Merging Sequences

03:17 The `root` property on `RSeq` contains an array of root nodes, with each node being a tree of elements. When merging two sequences, we need to compare these root node arrays. If the same node appears in both arrays, we'll merge the nodes. If we find a node that's only present in one array, it needs to be inserted into the other:

```swift
public struct RSeq<A>: Mergable {
    var siteID: SiteID
    var root: [Node<A>] = []
    var clock = 0

    // ...

    public mutating func merge(_ other: RSeq<A>) {
        for el in other.root {
            if let idx = root.firstIndex(where: { $0.id == el.id }) {
                root[idx].merge(el)
            } else {
                // insert into root
            }
        }
        clock = Swift.max(clock, other.clock)
    }
}
```

06:29 In addition to the `root` arrays, we also need to merge the `clock` properties of the sequences. We do so by taking the maximum value of the two clocks. It's important we don't add an extra tick to the merged clock just to be safe that it's larger, because we'd lose the idempotence of the merge operation. In other words, the result of merging a sequence with itself would no longer be equal to the sequence itself.

08:09 Next, we have to figure out where to insert a node that only exists in the other sequence.

08:45 The only way a node can be added to the `root` array is if it's inserted before the first node. In other words, the later a node is added, the closer to the front of the array it is. Node IDs contain the time at which they're created, so we can use this to sort nodes in reverse chronological order:

```swift
public struct RSeq<A>: Mergable {
    // ...

    public mutating func merge(_ other: RSeq<A>) {
        for el in other.root {
            if let idx = root.firstIndex(where: { $0.id == el.id }) {
                root[idx].merge(el)
            } else {
                root.append(el)
            }
        }
        root.sort(by: { $0.id > $1.id })
        clock = Swift.max(clock, other.clock)
    }
}
```

10:30 We implement the `<` function on `NodeID` to conform the type to `Comparable`. We first compare values by their `time` properties. If the times are equal, we use the site ID to order deterministically:

```swift
struct NodeID: Equatable, Comparable {
    var time: Int
    var siteID: SiteID

    static func <(_ lhs: Self, _ rhs: Self) -> Bool {
        if lhs.time < rhs.time { return true }
        if lhs.time > rhs.time { return false }
        return lhs.siteID < rhs.siteID
    }
}
```

## Merging Nodes

12:50 When merging node children, we should verify that we're working with two copies of the same node. We can't equate nodes directly because we don't know if their values are `Equatable`, but since we don't support mutation of the values, we can rely on equating their IDs:

```swift
public struct Node<A> {
    var id: NodeID
    var value: A
    var children: [Node<A>] =  []

    mutating func insert(_ node: Self, after parentID: NodeID) {
        // ...
    }

    mutating func merge(_ other: Node<A>) {
        assert(id == other.id)
        
    }
}
```

13:32 If we're dealing with the same node, we can merge the children. And that's exactly the same operation as merging the root nodes of two sequences, so we pull that operation out to a free function that mutates an `inout` node array:

```swift
private func mergeNodes<A>(lhs: inout [Node<A>], rhs: [Node<A>]) {
    for el in rhs {
        if let idx = lhs.firstIndex(where: { $0.id == el.id }) {
            lhs[idx].merge(el)
        } else {
            lhs.append(el)
        }
    }
    lhs.sort(by: { $0.id > $1.id })
}

public struct RSeq<A>: Mergable {
    // ...
    public mutating func merge(_ other: RSeq<A>) {
        mergeNodes(lhs: &root, rhs: other.root)
        clock = Swift.max(clock, other.clock)
    }
}
```

14:51 Now we can use the same function to merge the children of two nodes:

```swift
public struct Node<A> {
    // ...

    mutating func merge(_ other: Node<A>) {
        assert(id == other.id)
        mergeNodes(lhs: &children, rhs: other.children)
    }
}
```

15:11 Our test fails because the merged result is `abefcd` instead of `abcdef`. This has to do with how we order site IDs when comparing `NodeID`s. Since this order doesn't matter, we can flip it. After doing so, the test passes:

```swift
struct NodeID: Equatable, Comparable {
    var time: Int
    var siteID: SiteID

    static func <(_ lhs: Self, _ rhs: Self) -> Bool {
        if lhs.time < rhs.time { return true }
        if lhs.time > rhs.time { return false }
        return lhs.siteID > rhs.siteID
    }
}
```

## Randomized Tests

15:34 Lastly, we want to randomize our testing and make sure `RSeq` adheres to the CRDT laws. We create a sequence, `siteA`, with a random mutation, which we merge into the sequences `siteB` and `siteC`. All three sites should now be in sync. Then we randomly mutate sites B and C, and we test the merge functionality for commutativity, associativity, and idempotence. We wrap the entire test in a loop of 1,000 iterations:

```swift
class RSeqTests: XCTestCase {
    // ...

    func testRandom() {
        for _ in 0..<1000 {
            var siteA = RSeq<Character>(siteID: "siteA")
            siteA.randomMutation()

            var siteB = RSeq<Character>(siteID: "siteB")
            siteB.merge(siteA)
            XCTAssertEqual(siteA.elements, siteB.elements)

            var siteC = RSeq<Character>(siteID: "siteC")
            siteC.merge(siteA)

            siteB.randomMutation()
            siteC.randomMutation()

            XCTAssertEqual(siteA.merged(siteB).elements, siteB.merged(siteA).elements)
            XCTAssertEqual(siteA.merged(siteB).merged(siteC).elements, siteA.merged(siteB.merged(siteC)).elements)
            XCTAssertEqual(siteA.merged(siteA).elements, siteA.elements)
        }
    }
}
```

18:17 The one thing still missing is the helper to randomly mutate a sequence. In this function, we add five random characters at random positions:

```swift
extension RSeq where A == Character {
    mutating func randomMutation() {
        for _ in 0..<5 {
            let randomChar = Character(UnicodeScalar(UInt8.random(in: 65...90)))
            let randomPos = Int.random(in: 0...(elements.count))
            insert(randomChar, at: randomPos)
        }
    }
}
```

19:54 The test passes, so our replicated sequence type seems to work. It's still not very performant, but at least it's simple enough to understand how it works.

20:14 Next, we should add support for some basic operations, such as deleting elements from a sequence. We'll also make `RSeq` perform better by using a different data structure so that it becomes useable for a larger sequence, like a document. After that, we could consider conforming `RSeq` to `Collection` to get a lot of functionality for free.
