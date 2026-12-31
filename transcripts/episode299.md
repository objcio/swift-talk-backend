00:06 Today, we'll take last week's tree-based replicated sequence and reimplement it as a linear array. Thanks to its linear, contiguous memory, the new implementation will be much faster.

00:35 When reading about CRDTs, a tree is often used as an example, because it helps to explain how the data can be modeled. But a tree isn't very efficient for storing or reading a larger sequence, such as a document.

01:09 A linear array is better for this, but inserting new elements and merging sequences is slightly more complicated, because this is when we need to find the right position for elements. And since the array still represents a tree structure, we also need to store parent-child relations for the array's elements.

## LSeq

02:21 We create a new type for the linear sequence: `LSeq`. It's generic over the type of its elements, and it stores both a site ID (i.e. a string) and an array of nodes:

```swift
public struct LSeq<Element> {
    public init(siteID: SiteID) {
        self.siteID = siteID
    }
    
    var siteID: SiteID
    var _elements: [LSeqNode<Element>] = []
    var clock: Int = 0
}
```

03:03 Like many CRDTs, `LSeq` also keeps track of a `clock`. This value is incremented with each mutation, and it can be used to create new node IDs.

03:22 The nodes in the array are wrappers around the actual values stored in the sequence. Each node has an ID (a combination of a time and a site ID), and it stores an optional ID of a parent node. The parent ID is optional because if we insert a node at the beginning of the sequence, it won't have a parent:

```swift
struct LSeqNode<Element> {
    var parentID: NodeID?
    var id: NodeID
    var value: Element
}

struct NodeID: Equatable, Comparable {
    var time: Int
    var siteID: SiteID

    static func <(_ lhs: Self, _ rhs: Self) -> Bool {
        // ...
    }
}
```

## Inserting Elements

04:09 Before implementing any logic, we write a test for inserting elements into `LSeq`. We assert that we can insert characters into a sequence, and that the sequence returns those same characters as its elements:

```swift
class LSeqTests: XCTestCase {
    func testInsert() {
        var siteA = LSeq<Character>(siteID: "a")
        siteA.insert("a", at: 0)
        siteA.insert("b", at: 1)
        siteA.insert("c", at: 2)
        XCTAssertEqual(siteA.elements, ["a", "b", "c"])
    }
}
```

06:27 The `elements` property is easy to implement — we just return the array of nodes mapped to an array of their values:

```swift
public struct LSeq<Element>: Mergable {
    // ...
    var siteID: SiteID
    var _elements: [LSeqNode<Element>] = []
    var clock: Int = 0

    mutating public func insert(_ value: Element, at idx: Int) {
        
    }

    public var elements: [Element] {
        _elements.map { $0.value }
    }
}
```

06:59 In the `insert` method, we receive an element and an index. We need to wrap the element in a new node and insert it into the `_elements` array. For the new node, we create an ID using the sequence's `clock` and `siteID` properties.

For the node's optional `parentID`, we have to look at the index passed into the method. If this is `0`, the new node has no parent, so the parent ID is `nil`. If the index is greater than `0`, we subscript into the `_elements` array, and we take the ID from the node at the position before the index:

```swift
public struct LSeq<Element>: Mergable {
    // ...
    var siteID: SiteID
    var _elements: [LSeqNode<Element>] = []
    var clock: Int = 0

    mutating public func insert(_ value: Element, at idx: Int) {
        let parentID = idx > 0 ? _elements[idx-1].id : nil
        let newID = NodeID(time: clock, siteID: siteID)
        let node = LSeqNode(parentID: parentID, id: newID, value: value)
        
        clock += 1
    }

    public var elements: [Element] {
        _elements.map { $0.value }
    }
}
```

09:31 Now that we've constructed a node, we should insert it into the `_elements` array at the given index, thus placing it directly after its parent:

```swift
public struct LSeq<Element>: Mergable {
    // ...
    var siteID: SiteID
    var _elements: [LSeqNode<Element>] = []
    var clock: Int = 0

    mutating public func insert(_ value: Element, at idx: Int) {
        let parentID = idx > 0 ? _elements[idx-1].id : nil
        let newID = NodeID(time: clock, siteID: siteID)
        let node = LSeqNode(parentID: parentID, id: newID, value: value)
        _elements.insert(node, at: idx)
        clock += 1
    }

    public var elements: [Element] {
        _elements.map { $0.value }
    }
}

```

11:22 The first test now succeeds. But it's very simple, because we're only inserting three characters at the end of the sequence. We can refine the test a little by doing random insertions and repeating this 1,000 times.

To verify the results, we create a control array into which we insert the same characters. If the `LSeq` value and the control array contain the same elements in the end, our inserting logic should be correct:

```swift
class LSeqTests: XCTestCase {
    func testInsert() {
        for _ in 0...1000 {
            var siteA = LSeq<Character>(siteID: "a")
            var control: [Character] = []
            for _ in 1...Int.random(in: 1...10) {
                let randomChar = Character(UnicodeScalar(UInt8.random(in: 65...90)))
                let randomPos = Int.random(in: 0...(control.count))
                control.insert(randomChar, at: randomPos)
                siteA.insert(randomChar, at: randomPos)
            }
            XCTAssertEqual(siteA.elements, control)
        }
    }
}
```

## Merging Sequences

15:11 For our second test, we want to define how merging sequences should work. We create two sequences: site A and site B. We insert a character into site A, we merge site A into site B, and we check if the elements of the two sequences are now the same:

```swift
class LSeqTests: XCTestCase {
    // ...
    func testMerge() {
        var siteA = LSeq<Character>(siteID: "a")
        var siteB = LSeq<Character>(siteID: "b")
        siteA.insert("a", at: 0)
        siteB.merge(siteA)
        XCTAssertEqual(siteA.elements, siteB.elements)
        
    }
}
```

16:26 Then, we insert characters at the same position in both sites. After merging these changes, we expect both new characters to appear in the result. This is a basic test of the merge operation. Later, we'll add more extensive testing of the CRDT laws:

```swift
class LSeqTests: XCTestCase {
    // ...
    func testMerge() {
        var siteA = LSeq<Character>(siteID: "a")
        var siteB = LSeq<Character>(siteID: "b")
        siteA.insert("a", at: 0)
        siteB.merge(siteA)
        XCTAssertEqual(siteA.elements, siteB.elements)
        siteA.insert("b", at: 1)
        siteB.insert("c", at: 1)
        siteA.merge(siteB)
        XCTAssertEqual(siteA.elements, ["a", "b", "c"])
    }
}
```

18:05 The logic for inserting new elements is rather simplistic. If we wrote another, private method for inserting an `LSeqNode` that checks whether the node is already present or if it needs to be inserted, then we could call it from both `insert` and `merge`.

18:41 We start writing the private `_insert` method, and we call it from `insert`, passing in the newly created node. The index at which the node should be inserted can be found by looking for the parent node, and by taking the index after this parent. If the node doesn't have a parent, it should be inserted at index `0`:

```swift
public struct LSeq<Element>: Mergable {
    // ...
    var siteID: SiteID
    var _elements: [LSeqNode<Element>] = []
    var clock: Int = 0

    mutating public func insert(_ value: Element, at idx: Int) {
        let parentID = idx > 0 ? _elements[idx-1].id : nil
        let newID = NodeID(time: clock, siteID: siteID)
        let node = LSeqNode(parentID: parentID, id: newID, value: value)
        _insert(node)
        clock += 1
    }

    mutating func _insert(_ node: LSeqNode<Element>) {
        let idx: Int
        if let pID = node.parentID {
            idx = _elements.firstIndex(where: { $0.id == pID })! + 1
        } else {
            idx = 0
        }
        _elements.insert(node, at: idx)
    }

    // ...
}
```

20:09 The logic of `_insert` isn't yet complete, but we can give it a try by calling it from the `merge` method:

```swift
public struct LSeq<Element>: Mergable {
    // ...

    public mutating func merge(_ other: LSeq<Element>) {
        for node in other._elements {
            _insert(node)
        }
    }
}
```

21:35 As expected, the merge test fails — it appears we're inserting some elements multiple times, so let's rethink the logic. When trying to find the correct position for a node, we can iterate over the subrange of nodes that follow the node's parent, because the node must be positioned after its parent. If we encounter a node with the same ID, we can exit the method early. This gets rid of the duplicate elements. And if we make it out of the for loop, we append the node to the array:

```swift
public struct LSeq<Element>: Mergable {
    // ...

    mutating func _insert(_ node: LSeqNode<Element>) {
        let idx: Int
        if let pID = node.parentID {
            idx = _elements.firstIndex(where: { $0.id == pID })! + 1
        } else {
            idx = 0
        }
        for existing in _elements[idx...] {
            if existing.id == node.id {
                // todo safety checks
                return
            }
            
        }
        _elements.append(node)
    }

    // ...
}
```

23:45 In addition to exiting when we find the same node, we'll also have to check for any mutations or deletions of the element, but we'll deal with that at a later stage.

24:10 Our test still fails because we aren't yet inserting nodes — we're only appending them to the end. This isn't enough, because, if we're merging concurrent edits from two sequences, the nodes need to end up in a deterministic order.

25:28 The time stored in each node's ID tells us when the node was inserted into the sequence. When we insert a node, we insert it directly after its parent. So, if we find multiple nodes with the same parent, we can use their IDs to determine the order of these nodes: the later a node was inserted, the closer to its parent it should be. So while looping over nodes to find the position at which to insert a node, if we encounter another node with a smaller ID, we can insert just before that node and exit the method:

```swift
public struct LSeq<Element>: Mergable {
    // ...

    mutating func _insert(_ node: LSeqNode<Element>) {
        let idx: Int
        if let pID = node.parentID {
            idx = _elements.firstIndex(where: { $0.id == pID })! + 1
        } else {
            idx = 0
        }
        for existingIx in _elements[idx...].indices {
            let existing = _elements[existingIx]
            if existing.id == node.id {
                // todo safety checks
                return
            }
            if existing.id < node.id {
                _elements.insert(node, at: existingIx)
                return
            }
        }
        _elements.append(node)
    }

    // ...
}
```

## Randomized Testing

28:19 Now the tests succeed. We can make the testing of the merge operation even more robust by repeating it for 1,000 iterations, generating random mutations, and testing the CRDT laws of commutativity, associativity, and idempotence:

```swift
class LSeqTests: XCTestCase {
    // ...

    func testRandomMerge() {
        for _ in 0...1000 {
            var siteA = LSeq<Character>(siteID: "a")
            var siteB = LSeq<Character>(siteID: "b")
            var siteC = LSeq<Character>(siteID: "c")
            siteA.randomMutation()
            siteB.merge(siteA)
            siteC.merge(siteA)
            XCTAssertEqual(siteA.elements, siteB.elements)
            siteA.randomMutation()
            siteB.randomMutation()
            siteC.randomMutation()
            XCTAssertEqual(siteA.merged(siteB).elements, siteB.merged(siteA).elements)
            XCTAssertEqual(siteA.merged(siteB).merged(siteC).elements, siteA.merged(siteB.merged(siteC)).elements)
            XCTAssertEqual(siteA.merged(siteA).elements, siteA.elements)
        }
    }
}

extension LSeq where Element == Character {
    mutating func randomMutation() {
        for _ in 0..<5 {
            let randomChar = Character(UnicodeScalar(UInt8.random(in: 65...90)))
            let randomPos = Int.random(in: 0...(elements.count))
            insert(randomChar, at: randomPos)
        }
    }
}
```

32:09 We've now basically built the same replicated sequence as in the previous two episodes, but using a linear array instead of a tree structure. With this, we're better equipped for real-world use cases, because the linear array is much faster. We can now also easily conform `LSeq` to the `Collection` protocol and get a lot of functionality for free. 

But before that, let's add support for another basic sequence operation in the next episode: deleting elements.
