00:06 In this episode, we want to visualize a few more algorithms provided by the [Swift Async Algorithms](https://github.com/apple/swift-async-algorithms) package. We currently support `merge` and `chain`, but we'd also like to see how `zip` and `combineLatest` work. These operators emit pairs of values, so we have to restructure a few things to accommodate these pairs.

00:48 But before we start, we want to make two small, aesthetic changes — for a more modern look, we want the `.sidebar` list style for the navigation items:

```swift
struct ContentView: View {
    var body: some View {
        NavigationView {
            List(Algorithm.allCases) { algo in
                NavigationLink(algo.rawValue) {
                    RunView(algorithm: algo)
                }
            }
            .listStyle(.sidebar)
        }
    }
}
```

00:59 And we'll change the window style to `.hiddenTitleBar`:

```swift
@main
struct AsyncAlgorithmsVisualizationApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
        .windowStyle(.hiddenTitleBar)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/305-1.png)

## Zip

01:17 Let's take a look at our algorithms next. We add a new case, `.zip`, to the `Algorithm` enum:

```swift
enum Algorithm: String, CaseIterable, Identifiable {
    case merge
    case chain
    case zip
    
    var id: Self {
        self
    }
}
```

01:34 In the `run` function, we use roughly the same code for the `.zip` case as we do for the `.chain` case. The difference is that `zip` doesn't emit single events, but rather tuples containing pairs of events. When we receive a tuple, we can create a new event with a blue color and the recorded time.

02:23 But we can't easily set the event's ID or its value yet, because we have a tuple of two. We could generate a new ID, but by combining the two received IDs, we get stability of the IDs, which helps with the animation of the results when we mutate the input streams by dragging.

03:21 For the model, this means we'll allow both pairs of values and pairs of IDs to be stored in an event. First, we add a `combined` case to the `Value` enum. Because we recursively use the `Value` type for the associated values of this case, we need to label the case (or the enum) as `indirect`:

```swift
enum Value: Hashable, Sendable {
    case int(Int)
    case string(String)
    indirect case combined(Value, Value)
}
```

03:43 Next, we create an enum, `EventID`, which can store a single ID or a combination of two IDs. This enum also needs to be marked as indirect, because the `.combined` case stores two `EventID`s:

```swift
indirect enum EventID: Hashable, Sendable {
    case single(UUID)
    case combined(EventID, EventID)
}
```

05:08 We set a default value for an event's `id`:

```swift
struct Event: Identifiable, Hashable, Sendable, Comparable {
    static func < (lhs: Event, rhs: Event) -> Bool {
        lhs.time < rhs.time
    }
    
    var id: EventID = .single(UUID())
    var time: TimeInterval
    var color: Color = .green
    var value: Value
}
```

05:32 Now we can remove the hardcoded IDs from the sample arrays:

```swift
var sampleInt: [Event] = [
    .init(time:  0, color: .red, value: .int(1)),
    .init(time:  1, color: .red, value: .int(2)),
    .init(time:  2, color: .red, value: .int(3)),
    .init(time:  5, color: .red, value: .int(4)),
    .init(time:  8, color: .red, value: .int(5)),
]

var sampleString: [Event] = [
    .init(time:  1.5, value: .string("a")),
    .init(time:  2.5, value: .string("b")),
    .init(time:  4.5, value: .string("c")),
    .init(time:  6.5, value: .string("d")),
    .init(time:  7.5, value: .string("e")),
]
```

06:01 In `run`, we can now store combined IDs and values when processing the output of the `zip` algorithm:

```swift
func run(algorithm: Algorithm, _ events1: [Event], _ events2: [Event]) async -> [Event] {
    let factor: Double = 10
    let stream1 = await events1.stream(speedFactor: factor)
    let stream2 = await events2.stream(speedFactor: factor)
    
    switch algorithm {
    // ...
    case .zip:
        var result: [Event] = []
        let startDate = Date()
        for await (e1, e2) in zip(stream1, stream2) {
            let interval = Date().timeIntervalSince(startDate) * factor
            result.append(Event(id: .combined(e1.id, e2.id), time: interval, color: .blue, value: .combined(e1.value, e2.value))
        }
        return result
    }
}
```

06:35 Finally, we have to make the switch statement in the `View` conformance of `Value` exhaustive — for the `.combined` case, we return an `HStack` with two `Text` views:

```swift
extension Value: View {
    var body: some View {
        switch self {
        case .int(let i): Text("\(i)")
        case .string(let s): Text(s)
        case let .combined(v1, v2):
            HStack(spacing: 0) {
                v1
                v2
            }
        }
    }
}
```

07:49 Running the app, we can now select the `.zip` algorithm to see the results of zipping two input streams:

![](https://d2sazdeahkz1yk.cloudfront.net/images/305-2.png)

08:39 It'd be cool to also show where the values come from, e.g. by highlighting the inputs `1` and `A` when we select the `1A` result.

08:53 Next, let's add the `combineLatest` algorithm and then see if we can clean up a few things.

## Combine Latest

08:59 `combineLatest` has the same API as `zip`, so we can copy and paste the code from the `.zip` case:

```swift
enum Algorithm: String, CaseIterable, Identifiable {
    case merge
    case chain
    case zip
    case combineLatest
    
    var id: Self {
        self
    }
}

// ...

func run(algorithm: Algorithm, _ events1: [Event], _ events2: [Event]) async -> [Event] {
    let factor: Double = 10
    let stream1 = await events1.stream(speedFactor: factor)
    let stream2 = await events2.stream(speedFactor: factor)
    
    switch algorithm {
    // ...
    case .combineLatest:
        var result: [Event] = []
        let startDate = Date()
        for await (e1, e2) in combineLatest(stream1, stream2) {
            let interval = Date().timeIntervalSince(startDate) * factor
            result.append(Event(id: .combined(e1.id, e2.id), time: interval, color: .blue, value: .combined(e1.value, e2.value)))
        }
        return result
    }
}
```

09:25 The results are different though — `combineLatest` waits until it has received one event from both input streams and then, with each subsequent event from one of the input streams, it emits a new event containing the latest values from both streams:

![](https://d2sazdeahkz1yk.cloudfront.net/images/305-3.png)

## Cleaning Up

10:08 We can remove some duplication in the run function by pulling lines that are repeated in every case out of the switch statement: the creation of the empty `result` array, the declaration of `startDate`, and the return statement. We can also convert the `interval` variable into a computed property:

```swift
func run(algorithm: Algorithm, _ events1: [Event], _ events2: [Event]) async -> [Event] {
    let factor: Double = 10
    let stream1 = await events1.stream(speedFactor: factor)
    let stream2 = await events2.stream(speedFactor: factor)

    var result: [Event] = []
    let startDate = Date()
    var interval: TimeInterval { Date().timeIntervalSince(startDate) * factor }

    switch algorithm {
    case .merge:
        let merged = merge(stream1, stream2)
        return await Array(merged)
    case .chain:
        for await event in chain(stream1, stream2) {
            result.append(Event(id: event.id, time: interval, color: event.color, value: event.value))
        }
    case .zip:
        for await (e1, e2) in zip(stream1, stream2) {
            result.append(Event(id: .combined(e1.id, e2.id), time: interval, color: .blue, value: .combined(e1.value, e2.value)))
        }
    case .combineLatest:
        for await (e1, e2) in combineLatest(stream1, stream2) {
            result.append(Event(id: .combined(e1.id, e2.id), time: interval, color: .blue, value: .combined(e1.value, e2.value)))
        }
    }
    return result
}
```

11:01 We update the `.merge` case to also create new events with measured times instead of copying the events from the input:

```swift
func run(algorithm: Algorithm, _ events1: [Event], _ events2: [Event]) async -> [Event] {
    // ...

    switch algorithm {
    case .merge:
        for await event in merge(stream1, stream2) {
            result.append(Event(id: event.id, time: interval, color: event.color, value: event.value))
        }
    // ...
    }
    return result
}
```

## Adjacent Pairs

11:40 There's one more algorithm we can add very quickly: `adjacentPairs`. It uses a single input stream, but it emits tuples of events:

```swift
enum Algorithm: String, CaseIterable, Identifiable {
    case merge
    case chain
    case zip
    case combineLatest
    case adjacentPairs
    
    var id: Self {
        self
    }
}

// ...

func run(algorithm: Algorithm, _ events1: [Event], _ events2: [Event]) async -> [Event] {
    // ...

    switch algorithm {
    // ...
    case .adjacentPairs:
        for await (e1, e2) in stream1.adjacentPairs() {
            result.append(Event(id: .combined(e1.id, e2.id), time: interval, color: .blue, value: .combined(e1.value, e2.value)))
        }
    }
    return result
}
```

12:25 We should probably fade out the second input stream, because it isn't used for this algorithm. But we can see how `adjacentPairs` bundles up pairs of values from the first stream:

![](https://d2sazdeahkz1yk.cloudfront.net/images/305-4.png)

12:47 We tried adding `throttle` and `debounce`, but those algorithms show warnings about not being available yet. It'd also be cool if we could build up an interactive graph by selecting input streams and operators. Maybe we can look at these enhancements in the future.
