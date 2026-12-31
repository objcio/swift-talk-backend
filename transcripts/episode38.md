00:06 In a [previous episode](/episodes/S01E37-custom-collections-building-indexset), we started building a custom collection type by reimplementing `IndexSet`. Thus far, we've only been able to insert new elements into the set, so it's not yet very useful. Luckily, by conforming to the `Sequence` protocol, we can add a whole lot of functionality to make `IndexSet` a useful type.

00:32 We'll approach this task in two steps, similar to how `IndexSet` in Foundation is implemented: first, we'll introduce an `IndexSet.RangeView` type, which allows us to iterate over the ranges of indexes contained in the index set without exposing implementation details. In a second step, we'll make `IndexSet` itself conform to the `Sequence` protocol so that we can operate on the individual indices contained within the set.

## Building IndexSet.RangeView

00:51 We start by adding a nested struct — called `RangeView` — to `IndexSet`, which conforms to `Sequence`, i.e. it has to have a `makeIterator` method:

```swift
extension IndexSet {
    struct RangeView: Sequence {
        var ranges: [RangeType]
        
        func makeIterator() -> // ... to be defined
    }
}
```

The `RangeView` struct stores the array of ranges in a property. Therefore, we could just return `ranges.makeIterator()` from the `makeIterator` method. However, the return type would be pretty complex. To hide the specific type of iterator returned by the `ranges` array, we wrap it in an `AnyIterator`:

```swift
extension IndexSet {
    struct RangeView: Sequence {
        var ranges: [RangeType]
        
        func makeIterator() -> AnyIterator<RangeType> {
            return AnyIterator(ranges.makeIterator())
        }
    }
}
```

02:10 Now we just add a property, `rangeView`, to `IndexSet` to expose the range view to the outside world:

```swift
extension IndexSet {
    var rangeView: RangeView {
        return RangeView(ranges: ranges)
    }
}
```

02:26 To follow the common pattern of the standard library, we'll change our implementation a bit and store the index set itself —  instead of ranges — in the `RangeView` struct. This way, we don't expose any implementation details of `IndexSet`:

```
extension IndexSet {
    struct RangeView: Sequence {
        var base: IndexSet
        
        func makeIterator() -> AnyIterator<RangeType> {
            return AnyIterator(base.ranges.makeIterator())
        }
    }
    var rangeView: RangeView {
        return RangeView(base: self)
    }
}
```

03:00 Now we can create a set and loop over the contained ranges using the `rangeView` property:

```swift
var set = IndexSet()
set.insert(4...5)
set.insert(0...2)

for range in set.rangeView {
    print(range)
}
// prints: 0...2, 4...5
```

## Conforming IndexSet to Sequence

03:21 Next up, we'll make `IndexSet` itself conform to `Sequence` so that we can easily operate on all the contained index values.

03:37 We start by adding an `Iterator` struct within `IndexSet`, which conforms to the `IteratorProtocol`. We choose to define a dedicated type for this iterator because it's a bit more complex:

```swift
extension IndexSet: Sequence {
    struct Iterator: IteratorProtocol {
        mutating func next() -> Int? {
            // ...
        }
    }
    // ...
}
```

04:42 For the implementation of `next`, we need to iterate over all the ranges within the set and then iterate over all the elements within each range. To do this, our iterator needs to store two iterators itself — a ranges iterator, and an elements iterator:

```swift
extension IndexSet: Sequence {
    struct Iterator: IteratorProtocol {
        var rangeIterator: RangeView.Iterator
        var elementsIterator: RangeType.Iterator? = nil
        
        mutating func next() -> Int? {
            // ...
        }
    }
    // ...
}
```

For the `rangeIterator` property, we make use of the previously defined `RangeView` type and simply use its `Iterator` subtype. The `elementsIterator` iterates over the elements of one specific range, so we can use our `RangeType` type alias (which is a `CountableClosedRange`) to specify the correct iterator type. The `elementsIterator` is optional because we only have one once we start looking at the first range.

06:30 With these two iterators, we can now implement the `next` method:

```swift
extension IndexSet: Sequence {
    struct Iterator: IteratorProtocol {
        var rangeIterator: RangeView.Iterator
        var elementsIterator: RangeType.Iterator? = nil
        
        mutating func next() -> Int? {
            if let element = elementsIterator?.next() {
                return element
            } else {
                if let range = rangeIterator.next() {
                    elementsIterator = range.makeIterator()
                    return elementsIterator?.next()
                } else {
                    return nil
                }
            }
        }
    }
    // ...
}
```

08:02 All that's left to do is define the `makeIterator` method to `IndexSet`:

```swift
extension IndexSet: Sequence {
    // ...
    func makeIterator() -> Iterator {
        return Iterator(rangeIterator: rangeView.makeIterator(), elementsIterator: nil)
    }
}
```

09:00 Now we can loop over the elements of the set like this:

```swift
for x in set {
    print(x)
}
// prints: 0, 1, 2, 4, 5
```

09:17 Beyond just iteration, conformance to `Sequence` adds lots of useful functionality, e.g. `contains`, `map`, `filter`, and much more.

## Refactoring to JoinedIterator

09:48 It turns out there's a much simpler way to iterate over all the elements that isn't writing our custom `IndexSet.Iterator`, as we've done above. We can simply use the standard library's `joined` function on our range view:

```swift
for idx in set.rangeView.joined() {
    print(idx)
}
// print: 0, 1, 2, 4, 5
```

The type of `rangeView` is a sequence that has elements that are sequences as well (since `ClosedCountableRange` is a sequence). Therefore, we can call `joined`, which produces a new sequence containing all the elements from all the ranges, flattened into one sequence.

10:31 We can take the iterator code we've written above and build a `JoinedIterator` out of it to demonstrate how this works. First we pull it out of the `IndexSet` type and add a generic parameter, `S`, which is a sequence with elements that are sequences as well:

```swift
struct JoinedIterator<S: Sequence>: IteratorProtocol where S.Iterator.Element: Sequence {
    // ...
}
```

11:45 Now we just have to express the types of the two stored iterators in terms of `S`. The type of the `rangeIterator` property, which was `RangeView.Iterator` before, now becomes `S.Iterator`. The type of the `elementsIterator`, which was `RangeType.Iterator` before, now becomes `S.Iterator.Element.Iterator`. Lastly, the result type of the `next` function can also be expressed in terms of `S`. The rest of the implementation stays the same:

```swift
struct JoinedIterator<S: Sequence>: IteratorProtocol where S.Iterator.Element: Sequence {
    var rangeIterator: S.Iterator
    var elementsIterator: S.Iterator.Element.Iterator? = nil
    
    mutating func next() -> S.Iterator.Element.Iterator.Element? {
        if let element = elementsIterator?.next() {
            return element
        } else {
            if let range = rangeIterator.next() {
                elementsIterator = range.makeIterator()
                return elementsIterator?.next()
            } else {
                return nil
            }
        }
    }
}
```

12:16 We can write `IndexSet`'s `makeIterator` method using the `JoinedIterator`, which is now completely unspecific to `IndexSet`):

```swift
extension IndexSet: Sequence {
    func makeIterator() -> JoinedIterator<RangeView> {
        return Iterator(rangeIterator: rangeView.makeIterator(), elementsIterator: nil)
    }
}
```

12:30 Writing the `JoinedIterator` was a useful exercise, but we actually don't need all this code since it's already built into the standard library. So we can simply write `makeIterator` as the following:

```swift
extension IndexSet: Sequence {
    func makeIterator() -> AnyIterator<Int> {
        return AnyIterator(rangeView.joined().makeIterator())
    }
}
```

13:07 We wrap the result in an `AnyIterator` again to hide the complicated type of the iterator returned by `rangeView.joined().makeIterator()`.

## Conclusion

13:33 In the end, it wasn't very difficult to make `IndexSet` conform to `Sequence`: the `makeIterator` method turned out to be a one liner. Sometimes there are simple solutions like this, and you just have to keep digging for a while to find them. When we started out with this code, we hadn't yet realized it was so simple.

13:53 Next time we'll work on making `IndexSet` conform to `Collection` to get subscripting capabilities and more.