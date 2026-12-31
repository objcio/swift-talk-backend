0:06 In this episode, we'll talk about value types and copy-on-write. All the basic collection types in Swift's standard library use copy-on-write under the hood to provide value semantics, along with great performance. And since we're working with collections all the time, it's helpful to understand their performance characteristics, so we'll take a look at how copy-on-write works and how you can implement it yourself.

## Behavior of Reference Types

1:00 As an example, we'll take a look at Swift's `Data` struct in comparison to Foundation's `NSMutableData` class. We'll start by initializing an instance of `NSMutableData` with some sample bytes:

```swift
var sampleBytes: [UInt8] = [0x0b,0xad,0xf0,0x0d]
let nsData = NSMutableData(bytes: sampleBytes, length: sampleBytes.count)
```

1:47 We used `let` to declare the `nsData` variable, but with reference types from Foundation like `NSMutableData`, mutability of the data itself isn't controlled via Swift's `let`/`var` keywords. With reference types, using `let` only means that the reference to the object is immutable, i.e. we can't change `nsData` to point to a different instance. However, we can, for example, still append data to our `NSMutableData` instance:

```swift
nsData.append(sampleBytes, length: sampleBytes.count)
```

2:48 Since we're working with an object, naturally the changes will also affect other variables pointing to the same object:

```swift
let nsOtherData = nsData
nsData.append(sampleBytes, length: sampleBytes.count)
// nsOtherData has changed as well
```

3:29 If we want to make an independent copy of the data, we have to do so explicitly. Since `mutableCopy` returns `Any`, we also have to force cast the copy to the correct type, `NSMutableData`:

```swift
let nsOtherData = nsData.mutableCopy() as! NSMutableData
nsData.append(sampleBytes, length: sampleBytes.count)
// nsOtherData is unchanged
```

3:45 If you're used to working with reference types, this is exactly the behavior you'd expect. However, this behavior is very different from that of other basic types in the Swift standard library (including arrays, strings, and many more).

## Behavior of Value Types

4:05 Now let's take a look at the behavior of `Data`, which is a struct. We initialize a `Data` value, again using the `sampleBytes` array:

```swift
let data = Data(bytes: sampleBytes)
```

Since we've declared the `data` variable using `let`, the compiler now doesn't allow us to call mutating methods like `append` on `data`. If we want to mutate `data`, we first have to change `let` to `var`:

```swift
var data = Data(bytes: sampleBytes)
data.append(sampleBytes, count: sampleBytes.count)
```

4:44 Creating an independent copy of `data` is easy: we just assign it to another variable. Since `Data` is a struct, a copy gets made automatically:

```swift
let copy = data
data.append(sampleBytes, count: sampleBytes.count)
// copy is unchanged
```

5:04 The key difference between `Data` and `NSData` (and values and objects in general) is that values always get copied when you assign them to another variable or when you pass them on to a function as parameter. In contrast, assigning an object to another variable just creates a second reference pointing to the same object in memory.

5:15 When we create a copy of a struct like `Data`, the struct gets copied field by field. However, that doesn't mean that all the bytes of this `Data` value get copied immediately, because `Data` has an internal reference to the memory, which stores the actual data. So when the struct gets copied, only the reference is copied to the new value. The actual data is copied once we make changes, e.g. by calling `append`.

## Implementing Copy-On-Write

5:51 Let's try to implement a very simple version of the `Data` struct ourselves to better understand how copy-on-write works. For this, we'll use `NSMutableData` as an internal backing store (this is a shortcut for the sake of demonstration; `Data` uses more low-level storage):

```swift
struct MyData {
    var data = NSMutableData()
}
```

6:35 The only method we're going to implement is an `append` method, which simply calls `append` on the `NSMutableData` backing store itself:

```swift
struct MyData {
    var data = NSMutableData()
    
    func append(_ bytes: [UInt8]) {
        data.append(bytes, length: bytes.count)
    }
}
```

7:05 Now we can create a `MyData` value:

```swift
var data = MyData()
```

7:24 In order to see what data is being stored in this value, we'll make `MyData` conform to `CustomDebugStringConvertible`:

```swift
extension MyData: CustomDebugStringConvertible {
    var debugDescription: String {
        return String(describing: data)
    }
}
```

8:00 Now we can call `append` to actually store some data in our value:

```swift
data.append(sampleBytes)
```

8:12 However, that we can call `append` should make us suspicious: we've defined `MyData` as a struct; we've used `let` to declare the `data` variable; and now we're calling a method, `append`, that's obviously mutating the data within the struct. This shouldn't be possible.

8:25 The copy behavior isn't correct yet either. With a struct, we'd expect to get an independent copy of the value if we assign it to another variable. However, our `MyData` struct still behaves more like an object:

```swift
var copy = data
data.append(sampleBytes)
// copy has changed as well...
```

8:41 So we created a struct, but it doesn't exhibit value semantics. That's the worst of both worlds, because it breaks the assumptions we have about how value types behave.

9:01 Currently, when we assign `data` to another variable, the `MyData` struct gets copied field by field, and the only field it contains is a reference to an `NSMutableData` instance. So the values of both variables, `data` and `copy`, now contain a reference to the same `NSMutableData` instance.

9:25 In order to fix this, we need to implement the "on-write" part of copy-on-write: once we make a change, e.g. by calling `append`, we have to make a deep copy of our backing store. To be able to do that, we have to add the `mutating` keyword in front of the `append` method. Otherwise, the compiler will prevent us from changing the `data` property:

```swift
struct MyData {
    var data = NSMutableData()
    
    mutating func append(_ bytes: [UInt8]) {
        print("making a copy")
        data = data.mutableCopy() as! NSMutableData
        data.append(bytes, length: bytes.count)
    }
}
```

10:01 Now we also have to change the declaration of the `data` variable from `let` to `var` in order to be able to call `append` on it. With a `let` variable, the compiler won't let us call a mutating method:

```swift
var data = MyData()
var copy = data
data.append(sampleBytes)
// copy is unchanged
```

10:28 Before we continue, we'll make a small refactoring and pull the code that makes the copy of the `NSMutableData` instance out into a separate property. This way, the code is encapsulated in one place and we don't have to type it out each time we want to implement a mutating method:

```swift
struct MyData {
    var data = NSMutableData()
    var dataForWriting: NSMutableData {
        mutating get {
            print("making a copy")
            data = data.mutableCopy() as! NSMutableData
            return data
        }
    }
    
    mutating func append(_ bytes: [UInt8]) {
        dataForWriting.append(bytes, length: bytes.count)
    }
}
```

## Making Copy-On-Write More Efficient

11:41 Currently, our copy-on-write implementation is very naive — it simply makes a copy of the `NSMutableData` instance *each time* we call `append`, regardless of if we're the only owner of this instance or not:

```swift
for _ in 0..<10 {
    data.append(sampleBytes)
}
// This prints:
// making a copy
// making a copy
// making a copy
// making a copy
// making a copy
// making a copy
// making a copy
// making a copy
// making a copy
// making a copy
```

12:05 The only time we really need to make a copy is the first time we call `append`. Since we assigned `data` to a second variable, `copy`, two `MyData` values reference the same backing store at this point. However, after we call `append` on `data` for the first time, nobody else holds a reference to `data`'s backing store any longer. Therefore, we don't need to make any further copies from this point on.

12:28 Although our `MyData` struct behaves correctly, it's very inefficient. To improve this, we can use a function called `isKnownUniquelyReferenced`. We can add this check in the `dataForWriting` property:

```swift
struct MyData {
    // ...
    var dataForWriting: NSMutableData {
        mutating get {
            // Warning: this is not correct yet!
            if isKnownUniquelyReferenced(&data) {
                return data
            }
            print("making a copy")
            data = data.mutableCopy() as! NSMutableData
            return data
        }
    }
    // ...
}
```

13:18 Although we added the `isKnownUniquelyReferenced` check, we're still making lots of copies. The problem is that `isKnownUniquelyReferenced` only works with Swift objects. If we pass in an Objective-C object, this function always returns `false`. In order to make this work with our `NSMutableData` backing store, we have to wrap the `NSMutableData` instance within a Swift object. To do so, we create a simple wrapper class called `Box`:

```swift
final class Box<A> {
    let unbox: A
    init(_ value: A) {
        unbox = value
    }
}
```

14:10 We use this `Box` class to wrap up the `NSMutableData` instance:

```swift
struct MyData {
    var data = Box(NSMutableData())
    // ...
}
```

To make our code compile again, we just have to add some calls to `Box()` and `unbox`:

```swift
struct MyData {
    var data = Box(NSMutableData())
    var dataForWriting: NSMutableData {
        mutating get {
            if isKnownUniquelyReferenced(&data) {
                return data.unbox
            }
            print("making a copy")
            data = Box(data.unbox.mutableCopy() as! NSMutableData)
            return data.unbox
        }
    }
    
    mutating func append(_ bytes: [UInt8]) {
        dataForWriting.append(bytes, length: bytes.count)
    }
}
```

14:36 Now our code only makes one copy of the `NSMutableData` instance, even if we call `append` multiple times:

```swift
var data = MyData()
var copy = data
for _ in 0..<10 {
    data.append(sampleBytes)
}
// Prints:
// making a copy
```

15:06 If we remove the assignment of `data` to `copy`, no copy gets made at all, although we've called the mutating `append` method 10 times. As you can see, this implementation is way more efficient than what we had before.

15:16 This is exactly how, for example, arrays and dictionaries are implemented in the Swift standard library. Those types use more low-level storage compared to our implementation, which cuts some corners by using a Foundation type for its internal storage. Nevertheless, the principle is the same, and implementing copy-on-write really helps us understand the performance characteristics of the standard library's types.

15:40 The code we ended up with is no longer very elegant, and it would need some refactoring if we'd want to build upon it. For example, we could encapsulate the boxing and unboxing in a better way.

## Copy-On-Write Is Not a Magic Bullet

16:02  Although copy-on-write makes value types much more efficient, it's not a magic bullet for all situations. For example, we could implement the for loop we wrote above in an alternative way using `reduce`:

```swift
(0..<10).reduce(data) { result, _ in
    var copy = result
    copy.append(sampleBytes)
    return copy
}
```

17:15 This implementation again causes 10 copies to be made, since there are always two variables — `copy` and `result` — referencing the same backing store when we call `append`.

17:51 So on the one hand, it's still important to watch out for those places in your code where many unnecessary copies might be made. On the other hand, we don't have to overthink this issue either – in most situations, you won't run into any problems like this. 

18:00 Overall, we're happy to live with the tradeoff that comes with value types. Value types often make it much easier to reason about your code, because you can be sure that you're working with your own private copy of a value and that it can't get mutated from somewhere else. And once you've identified a performance-critical piece of your code, you can still investigate if unnecessary copies are being made.
