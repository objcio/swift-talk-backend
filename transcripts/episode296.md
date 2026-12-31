00:06 In the previous episode, we built a grow-only counter. Today, we want to further test the counter's adherence to the laws of CRDTs: associativity, commutativity, and idempotence. Once testing is in place, we want to integrate the counter into our Diet Quality Score app, which was the reason for diving into CRDTs in the first place.

## Test Helper

00:44 In the test we wrote for `Max`, we generate random values, and we check that the data type meets the laws for merging values. It'd be great if we could make this test work for any `Mergable` type, so let's pull it out to a generic function.

01:17 For this, we need a protocol for types that can generate a random value. In the previous parts, we already established that `Int` conforms to it:

```swift
protocol Random {
    static func random() -> Self
}

extension Int: Random {
    static func random() -> Int {
        Int.random(in: Int.min..<Int.max)
    }
}
```

01:37 For any `Mergable` type that also conforms to `Random` and `Equatable`, we can now define the following helper in the test target:

```swift
extension Mergable where Self: Random & Equatable {
    static func testLaws() {
        for _ in 0..<testCycles {
            let a = Self.random()
            let b = Self.random()
            let c = Self.random()
            XCTAssertEqual(a.merged(b), b.merged(a))
            XCTAssertEqual(a.merged(a), a)
            XCTAssertEqual((a.merged(b)).merged(c), a.merged(b.merged(c)))
        }
    }
}
```

02:35 Once we conform `Max` to `Random`, we can use the test helper for `Max<Int>`:

```swift
extension Max: Random where Value: Random {
    static func random() -> Max<Value> {
        Self(.random())
    }
}

class MaxTests: XCTestCase {
    func testMax() {
        Max<Int>.testLaws()
    }
    
    func testBehavior() {
        // ...
    }
}
```

## Testing GCounter

03:37 We no longer have to type out the test for `GCounter` either. After we conform it to `Random`, we can test `GCounter` using the `testLaws` helper:

```swift
extension GCounter: Random where Value: Random {
    static func random() -> GCounter<Value> {
        GCounter(.random())
    }
}

class GCounterTests: XCTestCase {
    func testLaws() {
        GCounter<Int>.testLaws()
    }
    
    func testBehavior() {
        // ...
    }
}
```

04:34 The test runs, but it fails: `a.merged(b)` is unequal to `b.merged(a)` in every iteration. It makes sense that these values aren't equal, because the counters `a` and `b` have different site IDs, and the synthesized `Equatable` implementation of `GCounter` automatically takes this into account.

05:59 But rather than changing the `Equatable` implementation, we should be more specific about how we want to compare the counters: by their `value` properties. So, instead of letting the test helper equate two entire model values, we pass in a key path to tell it about the relevant property of the model:

```swift
extension Mergable where Self: Random {
    static func testLaws<Value: Equatable>(value: KeyPath<Self, Value>) {
        for _ in 0..<testCycles {
            let a = Self.random()
            let b = Self.random()
            let c = Self.random()
            XCTAssertEqual(a.merged(b)[keyPath: value], b.merged(a)[keyPath: value])
            XCTAssertEqual(a.merged(a)[keyPath: value], a[keyPath: value])
            XCTAssertEqual((a.merged(b)).merged(c)[keyPath: value], a.merged(b.merged(c))[keyPath: value])
        }
    }
}
```

06:55 For types like `Max`, which can still be compared in their entirety, we can pass in the key path `\.self`. But for `GCounter`, we pass in the key path to the `value` property:

```swift
class GCounterTests: XCTestCase {
    func testLaws() {
        GCounter<Int>.testLaws(value: \.value)
    }
    
    func testBehavior() {
        // ...
    }
}
```

07:24 Running the tests again, we get an overflow crash. Because we generate random integers between `Int.min` and `Int.max`, we can run into an overflow when adding up two random values. We can eliminate the chance of this happening by limiting the range from which we pick random values:

```swift
extension Int: Random {
    static func random() -> Int {
        Int.random(in: -10_000..<10_000)
    }
}
```

08:15 Besides testing the merging behavior that's specific to `GCounter`, we're now also testing that it conforms to the laws of CRDTs, in one line, by using the test helper.

## Conforming Dictionary

08:28 Before we move on to integrating this into the Diet Quality Score app, it'd be useful to also conform `Dictionary` to `Mergable`, since the app's storage uses dictionaries. As long as a dictionary's `Value` type conforms to `Mergable`, we can conform the dictionary itself, since we'll be able to merge the values of colliding keys:

```swift
extension Dictionary: Mergable where Value: Mergable {
    public mutating func merge(_ other: Dictionary<Key, Value>) {
        merge(other) { $0.merged($1) }
    }
}
```

Note that this conformance means we'll be working with grow-only dictionaries: we can't synchronize a removal from the dictionary, and we can only synchronize additions or changes to its values.

09:55 Now we can simplify the `merge` method on `GCounter` by using the conformance of `Dictionary`:

```swift
public struct GCounter<Value: Comparable & AdditiveArithmetic>: Equatable, Mergable {
    private var storage: [UUID: Max<Value>]
    private var siteID = UUID()
    
    public init(_ value: Value) {
        self.storage = [siteID: Max(value)]
    }
    
    public static func +=(lhs: inout Self, rhs: Value) {
        assert(rhs >= .zero, "GCounter cannot be decremented")
        lhs.storage[lhs.siteID, default: Max(.zero)].value += rhs
    }
    
    public var value: Value {
        storage.values.reduce(.zero) { $0 + $1.value }
    }
    
    mutating public func merge(_ other: Self) {
        storage.merge(other.storage)
    }
}
```

10:02 Off-camera, we add the CRDTs Swift package as a local dependency of our Diet Quality Score app, and we copy `Session` into it from our Bonjour sample app.

## Diet Quality Score

10:18 Next, we want to upgrade the app's data model by taking advantage of CRDTs. At the root level, the `Model` struct stores a dictionary of days and entries. And the `Entries` struct holds a dictionary of food categories and integers:

```swift
struct Entries: Codable {
    var portions: [FoodCategory: Int] = [:]
    
    // ...
}

struct Model: Codable {
    var entries: [Day: Entries] = [:]
    
    // ...
}
```

11:16 Let's change this storage to use CRDTs. We import the package, and we replace the `Int` value type of the `portions` dictionary with `GCounter<Int>`, because we want to count portions on multiple devices and merge the counters by adding them up:

```swift
struct Entries: Codable {
    var portions: [FoodCategory: GCounter<Int>] = [:]
    
    var totalScore: Int {
        portions.map { (key, value) in
            key.totalScore(portions: value.value)
        }.reduce(0, +)
    }
    
    func score(forPortion category: FoodCategory) -> Int {
        category.score(for: portions[category, default: GCounter(0)].value + 1)
    }
    
    mutating func addPortion(_ category: FoodCategory) {
        portions[category, default: GCounter(0)] += 1
    }
}
```

13:17 In the `merge` method, we merge the entries' portions dictionaries:

```swift
struct Entries: Codable, Mergable, Equatable {
    var portions: [FoodCategory: GCounter<Int>] = [:]
    
    // ...
    
    mutating func merge(_ other: Entries) {
        portions.merge(other.portions)
    }
}
```

13:53 We conform `Model` to `Mergable` by merging the entries dictionaries:

```swift
struct Model: Codable, Mergable, Equatable {
    var entries: [Day: Entries] = [:]
    
    subscript(day: Day) -> Entries {
        get {
            entries[day, default: .init()]
        }
        set {
            entries[day] = newValue
        }
    }
    
    mutating func merge(_ other: Model) {
        entries.merge(other.entries)
    }
}
```

14:08 To sync the app's data across devices using `Session`, we also need both models to be `Equatable`.

## Session View

14:24 Previously, we tried out `SessionView` by syncing `GCounter` values. But we can generalize `SessionView` to make it work with any `Mergable` type. To transmit values, the type needs to be `Codable`. And finally, to use `onChange(of:)` with the model, it also needs to be `Equatable`:

```swift
struct SessionView<M>: View where M: Mergable & Codable & Equatable {
    @StateObject private var session = Session<M>()
    @Binding var model: M

    var body: some View {
        Circle().frame(width: 20, height: 20)
            .foregroundColor(session.connected ? .green : .red)
            .onChange(of: model) { newValue in
                try! session.send(newValue)
            }
            .onChange(of: session.connected) { _ in
                try! session.send(model)
            }
            .task {
                for await newValue in session.receiveStream {
                    model.merge(newValue)
                }
            }
    }
}
```

16:23 For single-device use, the app still works the same way as before. But thanks to our integration of CRDTs, we can synchronize the app's data between multiple instances. All we need to do is connect these instances using the refactored `SessionView`.

16:47 We add a button to toggle the app's `online` state. And if this state is set to be online, we display a `SessionView` with a binding to `model`:

```swift
struct ContentView: View {
    @State var model = Model()
    @State var date = Date.now
    @State var showDebug = false
    @State var online = true
    
    var day: Day { Day(date) }
   
    var body: some View {
        VStack(spacing: 20) {
            if online {
                SessionView(model: $model)
            }
            Text("Score \(model[day].totalScore)").font(.title)
            DatePicker(selection: $date, displayedComponents: .date, label: { Text("Date") })
                .labelsHidden()
                .datePickerStyle(.compact)
                .frame(width: 200)
            HStack(spacing: 20) {
                DayView(entries: $model[day].animation())
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                if showDebug {
                    DebugView(model: model)
                        .frame(width: 200)
                        .transition(.move(edge: .trailing).combined(with: .opacity))
                }
            }
        }
        .padding(20)
        .toolbar(content: {
            Group {
                Toggle("Debug Model", isOn: $showDebug.animation())
                    .fixedSize()
                Toggle("Online", isOn: $online)
                    .fixedSize()
            }
            #if os(macOS)
                .toggleStyle(.checkbox)
            #endif
        })
    }
    
}
```

17:51 When we run two instances of the app, they automatically connect to each other. We can enter portions of a food category like fruits on either site, and we see that these changes are synced. We can also take one app offline, add some entries in both instances, and then bring the app back online to merge the changes. Everything works great.

18:34 To recap: we get offline data storage — the apps work in isolation without needing to sync — but when they're both online, we get real-time collaboration. We're doing this peer-to-peer, but syncing could also be done via a server.

19:02 Our current approach works especially well for small models. For this app, we could probably handle a few years of data before syncing becomes a problem. But if we have a lot of data, we might not want to send the entire model over. We could then structure our CRDTs in such a way that we wouldn't send the whole model back and forth, but instead, we'd only send the operations needed to bring the model in sync.

19:42 But we're happy with the app, as it works for now. In the next episode, we'll look at a more complex data model.
