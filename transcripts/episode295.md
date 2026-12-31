00:06 Today, we'll write our second CRDT. Currently, our app syncs an integer value with other instances by taking the maximum of values that are to be merged. This is a deterministic way of syncing, but it's not necessarily the behavior we want.

00:36 Let's write some tests to play around with the behavior of `Max`, our first CRDT. Like we said, when we merge two values, it'll result in the maximum of the two:

```swift
class MaxTests: XCTestCase {
    // ...
    
    func testBehavior() {
        var a = Max(10)
        var b = Max(0)
        b.merge(a)
        XCTAssertEqual(b.value, 10)
    }
}
```

01:17 But let's imagine we're using this app to count people entering a room, and the two of us are standing at different doors. We both press the button to increment the counter. For this use case, we want to add the changes from both instances instead of taking the maximum:

```swift
class MaxTests: XCTestCase {
    // ...
    
    func testBehavior() {
        var a = Max(10)
        var b = Max(0)
        b.merge(a)
        XCTAssertEqual(b.value, 10)
        a.value += 1
        b.value += 1
        a.merge(b)
        b.merge(a)
        XCTAssertEqual(a.value, 11)
        XCTAssertEqual(b.value, 11)
    }
}

```

02:16 We need a different data type to model this new way of merging. Ideally, we can make use of the existing `Max` type and build upon it to get the more complex behavior we're looking for. A people counter app should probably store a `Max` value for each app instance, and then we can take the sum of those to get the number of people in the room.

## Grow-Only Counter

03:29 In CRDT literature, the app instances we want to sync are called sites. To make the syncing work, we need to assign an identifier to each site. The people-counting app could store a dictionary of site IDs and `Max` values. The counter value from each site would then be stored as a separate value. After merging, the app knows the values of all sites, and the sum of these values represents the number of people. The data structure described here is commonly called a grow-only counter (or G-Counter).

04:25 In a new file, we start the `GCounter` struct by copying the code from `Max`. We add a property to store a `UUID` site identifier, and we immediately assign one. We also add a dictionary of site IDs and `Max` values. In the struct's initializer, we store the passed-in value in the dictionary:

```swift
public struct GCounter<Value: Comparable>: Equatable {
    private var storage: [UUID: Max<Value>]
    private var siteID = UUID()
    
    public init(_ value: Value) {
        self.storage = [siteID: Max(value)]
    }
    
    // ...
}

extension GCounter: Codable where Value: Codable { }
```

06:30 We turn the `value` property into a computed property that returns the sum of the values in the `storage` dictionary. To be able to add values, we need to further constrain the generic `Value` type parameter to conform to `AdditiveArithmetic`. This protocol gives us both a `zero` value and a `+` function:

```swift
public struct GCounter<Value: Comparable & AdditiveArithmetic>: Equatable {
    private var storage: [UUID: Max<Value>]
    private var siteID = UUID()
    
    public init(_ value: Value) {
        self.storage = [siteID: Max(value)]
    }
    
    public var value: Value {
        storage.values.reduce(.zero) { $0 + $1.value }
    }
    
    mutating public func merge(_ other: Self) {
        
    }
    
    mutating public func merged(_ other: Self) -> {
        var copy = self
        copy.merge(other)
        return copy
    }
}
```

07:50 Before implementing the `merge` method, we'll write some tests to define the behavior we want.

## Testing GCounter

08:20 The first test asserts that merging two values should result in the sum of the values:

```swift
class GCounterTests: XCTestCase {
    func testBehavior() {
        var a = GCounter(10)
        var b = GCounter(0)
        b.merge(a)
        XCTAssertEqual(b.value, 10)
    }
}
```

09:24 This test obviously fails because we haven't implemented `merge`. To merge two `GCounter` values, we need to merge their storage dictionaries using the Swift standard library's `merge(_:uniquingKeysWith:)` method on `Dictionary`. When both dictionaries contain a value for the same key (i.e. the same site ID), we can merge them using the `merge` method on `Max`:

```swift
public struct GCounter<Value: Comparable & AdditiveArithmetic>: Equatable, Mergable {
    private var storage: [UUID: Max<Value>]
    private var siteID = UUID()
    
    // ...
    
    mutating public func merge(_ other: Self) {
        storage.merge(other.storage) { $0.merged($1) }
    }

    mutating public func merged(_ other: Self) -> {
        var copy = self
        copy.merge(other)
        return copy
    }
}
```

10:54 Before continuing, we want to get rid of some duplicate code. There's no need to implement the non-mutating `merged` method for every CRDT. As long as we define `merge`, then `merged` can be automatically provided via a default implementation on a protocol:

```swift
public protocol Mergable {
    mutating func merge(_ other: Self)
}

extension Mergable {
    public func merged(_ other: Self) -> Self {
        var copy = self
        copy.merge(other)
        return copy
    }
}
```

```swift
public struct GCounter<Value: Comparable & AdditiveArithmetic>: Equatable, Mergable {
    // ...
    
    mutating public func merge(_ other: Self) {
        storage.merge(other.storage) { $0.merged($1) }
    }
}
```

```swift
public struct Max<Value: Comparable>: Equatable, Mergable {
    public init(_ value: Value) {
        self.value = value
    }
    
    public var value: Value
    
    mutating public func merge(_ other: Self) {
        value = max(value, other.value)
    }
}
```

12:06 The `Mergable` protocol requires a type to have a `merge` method, but it can't enforce that this method has the expected behavior. To remind ourselves of the CRDT principles each implementation must follow, we add the following documentation:

```swift
/**
 This protocol wants a `merge` function that's associative, commutative, and idempotent.
 
 - Associative: `a.merge(b.merge(c)) == (a.merge(b)).merge(c)`
 - Commutative: `a.merge(b) == b.merge(a)`
 - Idempotent: `a.merge(a) == a`
 */
public protocol Mergable {
    mutating func merge(_ other: Self)
}
```

13:33 We're already testing `Max` for exactly these properties. In the future, it'd be nice to let the protocol provide helpers to test them for any conforming type.

13:57 Next, we want to modify `a` and `b` and test that the merge operation yields the correct result — when we increment the count on both sites by 1 and then merge these changes, the total sum should go up by 2:

```swift
class GCounterTests: XCTestCase {
    func testBehavior() {
        var a = GCounter(10)
        var b = GCounter(0)
        b.merge(a)
        XCTAssertEqual(b.value, 10)
        a += 1
        b += 1
        a.merge(b)
        b.merge(a)
        XCTAssertEqual(a.value, 12)
        XCTAssertEqual(b.value, 12)
    }
}
```

14:26 In `GCounter`, we implement the `+=` function, which increments the counter by the given value. Since we're creating a grow-only counter, we want to prevent the input of a negative value to the `+=` function, because it'd cause the counter to decrement:

```swift
public struct GCounter<Value: Comparable & AdditiveArithmetic>: Equatable, Mergable {
    private var storage: [UUID: Max<Value>]
    private var siteID = UUID()
    
    // ...
    
    public static func +=(lhs: inout Self, rhs: Value) {
        assert(rhs >= .zero, "GCounter cannot be decremented")
        lhs.storage[lhs.siteID, default: Max(.zero)].value += rhs
    }
    
    // ...
}
```

## Integrating GCounter

16:46 The test now passes, so we can make use of `GCounter` in our app's `ContentView`. We replace the stepper control with a button that increments the counter:

```swift
struct ContentView: View {
    @StateObject var session = Session<Counter<Int>>()
    @State var int = GCounter<Int>(0)

    var body: some View {
        VStack {
            Text("\(int.value)")
            Button("Increment") { int += 1 }
        }
        .fixedSize()
        .padding(30)
        .onChange(of: int) { newValue in
            try! session.send(newValue)
        }
        .task {
            for await newValue in session.receiveStream {
                int.merge(newValue)
            }
        }
    }
}
```

18:43 When we launch two instances of the app, we can see that we can increment the counter on either site and their values sync across. But we should also try going offline, incrementing both sites, and then syncing them.

## Working Offline

19:20 Our session object will clean itself up when we discard it. We can make use of this by storing the session in a separate view and toggling that view on and off to switch between working online and offline. We add a Boolean property, and we add a toggle to the toolbar to switch between the states:

```swift
struct ContentView: View {
    @State var int = GCounter<Int>(0)
    @State var online = true
    
    var body: some View {
        VStack {
            Text("\(int.value)")
            Button("Increment") { int += 1 }
        }
        .fixedSize()
        .padding(30)
        .toolbar {
            Toggle("Online", isOn: $online)
        }
    }
}
```

19:48 We write `SessionView`, in which we show the connection state as a colored circle. When the session is connected to another instance, we show a green dot; otherwise, we show a red one. Through a binding to a counter, we can sync changes back and forth via the session:

```swift
struct SessionView: View {
    @StateObject private var session = Session<GCounter<Int>>()
    @Binding var counter: GCounter<Int>

    var body: some View {
        Circle().frame(width: 20, height: 20)
            .foregroundColor(session.connected ? .green : .red)
            .onChange(of: counter) { newValue in
                try! session.send(newValue)
            }
            .task {
                for await newValue in session.receiveStream {
                    counter.merge(newValue)
                }
            }
    }
}
```

20:46 Depending on whether or not we're online, we include the session view in `ContentView`:

```swift
struct ContentView: View {
    @State var int = GCounter<Int>(0)
    @State var online = true
    
    var body: some View {
        VStack {
            if online {
                SessionView(counter: $int)
            }
            Text("\(int.value)")
            Button("Increment") { int += 1 }
        }
        .fixedSize()
        .padding(30)
        .toolbar {
            Toggle("Online", isOn: $online)
        }
    }
}
```

21:28 Both apps now turn green when they're connected to each other. When we take the Mac app offline, its `SessionView` disappears, and the connection indicator of the iOS app turns red. When we increment the counter in one app, we see the number changing locally, but these changes aren't synced to the other app. Only when we bring the app back online and make a change in either app do the values sync up again.

22:14 Ideally, the counters sync as soon as they're connected. To make this work, we observe the session's `connected` property using the `onChange(of:perform:)` modifier, and we trigger a sync when it changes:

```swift
struct SessionView: View {
    @StateObject private var session = Session<GCounter<Int>>()
    @Binding var counter: GCounter<Int>

    var body: some View {
        Circle().frame(width: 20, height: 20)
            .foregroundColor(session.connected ? .green : .red)
            .onChange(of: counter) { newValue in
                try! session.send(newValue)
            }
            .onChange(of: session.connected) { _ in
                try! session.send(counter)
            }
            .task {
                for await newValue in session.receiveStream {
                    counter.merge(newValue)
                }
            }
    }
}
```

23:15 This is a simple counter, but it's also pretty cool: thanks to its data model, it can work offline and sync reliably. Our next steps are to formalize our testing of `GCounter` some more and then integrate the counter into the food intake app we're building.
