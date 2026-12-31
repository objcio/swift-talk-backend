00:06 Over the past few episodes, we've built a replicated sequence, and we've added support for inserting elements. Today, we'll look at making deletions work as well.

00:19 Deleting an element from an array is easy, but we need a way to communicate the deletion to other sites when merging sequences. Also, other elements might use a deleted element as a reference for its position in the sequence, and this needs to keep working. So, we can never really delete elements; we need to keep their nodes around internally.

## Deleting Elements

01:26 Let's first update our single-site test to perform not just random insertions, but also random deletions. As if throwing dice, we compare a random integer to zero, creating a 25 percent chance of deleting a character instead of inserting a character. We also check that the sequence isn't empty before deleting an element. If it's empty, we always do an insertion:

```swift
class LSeqTests: XCTestCase {
    func testSingleSite() {
        for _ in 0...1000 {
            var siteA = LSeq<Character>(siteID: "a")
            var control: [Character] = []
            for _ in 1...Int.random(in: 1...10) {
                if !control.isEmpty, Int.random(in: 0..<4) == 0 {
                    let ix = control.indices.randomElement()!
                    control.remove(at: ix)
                    siteA.remove(at: ix)
                } else {
                    let randomChar = Character(UnicodeScalar(UInt8.random(in: 65...90)))
                    let randomPos = Int.random(in: 0...(control.count))
                    control.insert(randomChar, at: randomPos)
                    siteA.insert(randomChar, at: randomPos)
                }
            }
            XCTAssertEqual(siteA.elements, control)
        }
    }
    // ...
}
```

03:22 The sequence's elements are stored in nodes, i.e. values of type `LSeqNode`. This is where we want to be able to mark an element as deleted. So we add a Boolean property, `deleted`, that can be flipped to `true` to delete the element:

```swift
struct LSeqNode<Element> {
    var parentID: NodeID?
    var id: NodeID
    var value: Element
    var deleted = false
}
```

04:02 Deleted elements should no longer be visible to the outside world, so we need to filter them out before mapping the nodes to elements. By converting the array into a lazy sequence, the filter and map operations can be done in one go rather than needing separate iterations:

```swift
public struct LSeq<Element>: Mergable {
    public init(siteID: SiteID) {
        self.siteID = siteID
    }
    
    var siteID: SiteID
    var _elements: [LSeqNode<Element>] = []
    var clock: Int = 0
    
    // ...
    
    public var elements: [Element] {
        _elements.lazy.filter { !$0.deleted }.map { $0.value }
    }
    
    // ...
}
```

04:33 The sequence's `remove(at:)` method receives the index of the element that should be removed. This is an index into non-deleted items, as seen from the outside world. This means we can't directly use it as an index of the `_elements` array. We first need to map the given index to an internal index, which we can do by subscripting into an array of indices of all non-deleted elements:

```swift
public struct LSeq<Element>: Mergable {
    // ...
    
    mutating public func remove(at idx: Int) {
        let nonDeletedIndices = _elements.indices.filter { !_elements[$0].deleted }
        _elements[nonDeletedIndices[idx]].deleted = true
    }
    
    // ...
}
```

06:48 We need to do the same index mapping in the `insert(_:at:)` method. We pull the `nonDeletedIndices` array out to a computed property so we can use it in both places:

```swift
public struct LSeq<Element>: Mergable {
    // ...

    var nonDeletedIndices: [Int] {
        _elements.indices.filter { !_elements[$0].deleted }
    }

    mutating public func insert(_ value: Element, at idx: Int) {
        let parentID = idx > 0 ? _elements[nonDeletedIndices[idx-1]].id : nil
        let newID = NodeID(time: clock, siteID: siteID)
        let node = LSeqNode(parentID: parentID, id: newID, value: value)
        _insert(node)
        clock += 1
    }

    mutating public func remove(at idx: Int) {
        _elements[nonDeletedIndices[idx]].deleted = true
    }

    // ...
}
```

## Merging Deletions

08:44 Now the single-site test passes. But what about the tests that merge sequences? We add random deletions to those tests by updating the `randomMutation` helper:

```swift
extension LSeq where Element == Character {
    mutating func randomMutation() {
        for _ in 0..<5 {
            if !elements.isEmpty, Int.random(in: 0..<4) == 0 {
                let ix = elements.indices.randomElement()!
                remove(at: ix)
            } else {
                let randomChar = Character(UnicodeScalar(UInt8.random(in: 65...90)))
                let randomPos = Int.random(in: 0...(elements.count))
                insert(randomChar, at: randomPos)
            }
        }
    }
}
```

09:46 In `merge`, we call `_insert` with every node. The `_insert` method checks whether the node should be inserted or if it already exists in the `_elements` array, but what it doesn't do yet is merging the deleted state of an existing node. To fix this, we call `merge` on the node itself:

```swift
public struct LSeq<Element>: Mergable {
    // ...

    mutating func _insert(_ node: LSeqNode<Element>) {
        // ...
        for existingIx in _elements[idx...].indices {
            let existing = _elements[existingIx]
            if existing.id == node.id {
                _elements[existingIx].merge(node)
                return
            }
            // ...
        }
        // ...
    }

    public mutating func merge(_ other: LSeq<Element>) {
        for node in other._elements {
            _insert(node)
        }
    }
}
```

10:39 And in the node's `merge` method, we first assert that we're dealing with the same node, because merging two different nodes would be a programmer error. If we pass this assertion, we can merge the node's `deleted` state:

```swift
struct LSeqNode<Element> {
    var parentID: NodeID?
    var id: NodeID
    var value: Element
    var deleted = false

    mutating func merge(_ other: Self) {
        assert(parentID == other.parentID)
        assert(id == other.id)
        // deleted.merge(other.deleted) ?
    }
}
```

11:30 The question is, how do we merge Booleans? We can think of CRDTs as values that can only grow. If we're merging two values, we want to grow to the maximum of the two values. If we apply this idea to the concept of being deleted, a node starts out as not being deleted, and it can only "grow toward" being deleted. In other words, a node can never be undeleted. We implement this merge strategy by marking the node as deleted if either of the two versions we're merging is deleted:

```swift
struct LSeqNode<Element> {
    var parentID: NodeID?
    var id: NodeID
    var value: Element
    var deleted = false

    mutating func merge(_ other: Self) {
        assert(parentID == other.parentID)
        assert(id == other.id)
        deleted = deleted || other.deleted
    }
}
```

## Next Steps

13:51 With that, the tests are passing, which means our linear replicated sequence supports insertion and deletion of elements. We also know it adheres to the CRDT laws, since we're testing `LSeq`'s merge operation for associativity, commutativity, and idempotence. 

14:07 But we haven't really looked at the behavior of merging yet. How this should work really depends on the use case. For a sequence of characters (i.e. a string), we want to make sure we keep a range of characters that were added in one site together when merging concurrent edits. We could still add a test for this behavior.

14:39 In the next episode, we'll use `LSeq` to create a simple to-do app. We'll have a sequence of to-dos, and each to-do will use a sequence of characters for its description. We'll be able to insert and delete to-dos. We'll also build upon the insertion functionality to allow inserting a sequence of elements and deleting or replacing a range of elements.
