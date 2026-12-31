00:06 Today we're going to talk about how to implement a method on both `Array` and `ArraySlice`. Making an extension work for both `Array` and `ArraySlice` is also a nice starting point for a series of episodes we'll do about collection protocols in Swift. We'll implement a helper on `Array` and then on `ArraySlice` and make it more generic by using protocols.

00:44 When you're working with `Array`s, sometimes you get an `ArraySlice` back, and all of a sudden your custom `Array` extensions no longer work. This is a bit confusing at first; for example, a call to `suffix` returns an `ArraySlice`:

```swift
let array = [1, 2, 3, 4]
let slice = array.suffix(from: 1)
```

01:18 `ArraySlice`s are an optimization: by using a slice, Swift doesn't have to copy the entire array. A slice simply contains a pointer to the original array. However, now you have to deal with the complexity of two different types. Especially if you have a helper defined on `Array`, you can no longer use it unless you convert the `ArraySlice` back to an `Array`.

## Extending Array

01:47 We write a simple extension on `Array`: a method `split` that splits an array into batches of equal size. We'll add a `batchSize` parameter and the return type, `[[Element]]`. For the implementation, we start with an empty result, and instead of looping over all the elements directly, we use the `stride` function to loop over the indices in batches. Inside the for loop, we can simply append to result. Because the subscript returns a slice, we need to convert it back into an `Array` in order to be able to append it to `result`:

```swift
extension Array {
    func split(batchSize: Int) -> [[Element]] {
        var result: [[Element]] = []
        for idx in stride(from: 0, to: count, by: batchSize) {
            result.append(Array(self[idx..<idx+batchSize]))
        }
        return result
    }
}

array.split(batchSize: 2)
```

03:21 If we call the method on `array` with a batch size of 2, it works. However, when we use a batch size of 3, it breaks. We still have a bug in the code: the end of the subscript will run beyond the bounds of the array. We can fix that by using the minimum of the computed end and the array's `count`:

```swift
extension Array {
    func split(batchSize: Int) -> [[Element]] {
        var result: [[Element]] = []
        for start in stride(from: 0, to: count, by: batchSize) {
            let end = Swift.min(start + batchSize, count)
            result.append(Array(self[start..<end]))
        }
        return result
    }
}
```

Note that we had to use `Swift.min` instead of just `min`, because collections have a `min` method but we want to call the global `min` function.

04:26 If we want to use `split` on an array slice, we first have to convert the slice into an `Array`:

```swift
Array(slice).split(batchSize: 2)
```

04:46 In many cases, this is a feasible solution. Converting a slice into an `Array` copies the entire slice, but often that's not a problem if the code isn't performance critical. The simplest approach to make `split(batchSize:)` work on slices is to copy and paste the code and add it as an extension on `ArraySlice`, as shown below.

## Extending ArraySlice

```swift
extension ArraySlice {
    func split(batchSize: Int) -> [[Element]] {
        var result: [[Element]] = []
        for start in stride(from: 0, to: count, by: batchSize) {
            let end = Swift.min(start + batchSize, count)
            result.append(Array(self[start..<end]))
        }
        return result
    }
}
```

05:41 The code above compiles but crashes. The reason is that array slices don't have a zero-based start index. In our implementation, we assume it starts from 0 and goes up to `count`. That assumption worked for arrays, but it doesn't hold any longer when dealing with array slices. In general, it's best practice to never assume zero-based indices in Swift. Even if you work on an `Array`, maybe a later refactoring will break your assumptions. You can always use the `startIndex` and `endIndex` properties, and then you're safe:

```swift
extension ArraySlice {
    func split(batchSize: Int) -> [[Element]] {
        var result: [[Element]] = []
        for start in stride(from: startIndex, to: endIndex, by: batchSize) {
            let end = Swift.min(start + batchSize, endIndex)
            result.append(Array(self[start..<end]))
        }
        return result
    }
}
```

06:24 This is another valid solution to the original problem even though it contains code duplication. To remove the duplication, we could also implement the `split(batchsize:)` method on `Array` in terms of the `ArraySlice`'s implementation:

```swift
extension Array {
    func split(batchSize: Int) -> [[Element]] {
        return self[startIndex..<endIndex].split(batchSize: batchSize)
    }
}
```

## Extending Collection

07:20 By expressing `Array`'s implementation in terms of the one in `ArraySlice`, we only have to implement `split(batchSize:)` once, but we still have to define it twice. It would be nicer to write the extension more generically as a protocol extension instead of a concrete type extension. 

There are many collection-related protocols, and `Array` and `ArraySlice` conform to a number of them. At first, it can be hard to make sense of the protocols. We won't go over them in detail, but rather we'll work with an example. The most important aspect to realize is that each protocol has specific capabilities. To choose a protocol, we need to check which capabilities we need for our algorithm.

08:25 If we look at the implementation of our `split` method, we need two capabilities: we use `stride`, and we use a subscript that takes a range of indices. The `Collection` protocol provides that subscript, but we need to make a number of changes to make it work. 

First of all, we need to constrain the `Collection`'s `Index` to `Int`. By doing this we can continue to use `stride`. Also, the result of the range subscript can no longer be converted into an `Array`. So we remove that conversion and change the result type to `[SubSequence]`:

```swift
extension Collection where Index == Int {
    func split(batchSize: Int) -> [SubSequence] {
        var result: [SubSequence] = []
        for start in stride(from: startIndex, to: endIndex, by: batchSize) {
            let end = Swift.min(start + batchSize, endIndex)
            result.append(self[start..<end])
        }
        return result
    }
}
```

10:12 This single implementation now works for both `Array`s and `ArraySlice`s. The changes are minor, but it can be hard to figure them out when you're first working with collection protocols. 

Even though this version covers a lot of use cases, we could still try to get rid of the `Index` constraint. At first, it might be unusual to think about collections that don't have `Int` indices. But there are a number of them: dictionaries; and all the string types, such as `CharacterView`. However, once we get rid of the `Index` constraint, we lose the ability to call `stride`.

## Removing Constraints

11:16 To work around that, we have to change our algorithm. `stride` takes three parameters, and the first two are of a generic type that conforms to `Strideable`. `Strideable` allows you to compute with an index in a way similar to integers.

12:04 We can change our algorithm to compute the indices manually. We initialize a new variable, `currentIndex`, to `startIndex`. Then we use a `while` loop, and within the body, we do the same thing as in the previous `for`loop: we use the `index(_:offsetBy:limitedBy:)` method on `Collection` to compute the batch's end index. This method makes sure the index doesn't go past `limitedBy`; it simply returns `nil` if the index is beyond the limit. We can use the `nil`-coalescing operator to return `endIndex` in the `nil` case. Finally, we need to change the type of `batchSize` from `Int` to `IndexDistance`:

```swift
extension Collection {
    func split(batchSize: IndexDistance) -> [SubSequence] {
        var remainderIndex = startIndex
        var result: [SubSequence] = []
        while remainderIndex < endIndex {
            let batchEndIndex = index(remainderIndex, offsetBy: batchSize, limitedBy: endIndex) ?? endIndex
            result.append(self[remainderIndex..<batchEndIndex])
            remainderIndex = batchEndIndex
        }
        return result
    }
}
```

14:14 The nice thing is that now we can also split types such as dictionaries or `CharacterView`s. For example:

```swift
"hello world".characters.split(batchSize: 2).map { String($0) }
```

14:42 The new implementation is more complicated, and you have to know your way around collection protocols. However, it's useful too: it works on all types that conform to `Collection`. In a future episode, we'll go one step further and make the `split(batchSize:)` method work on the `Sequence` protocol as well.
