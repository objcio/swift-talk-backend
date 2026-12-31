00:06 Today, we'll refactor our visualization of async algorithms. We've defined an enum with five cases for the five algorithms we support. This allows us to select through which algorithm we want to run the two sample input streams. But what's interesting about these algorithms is that they can be chained. So we want to change our model so that we can build a tree of operations.

## Updating the Model and UI

01:10 We first add cases for the two input streams. Then we define the inputs for the algorithms as associated values. Since the enum can be used to build trees of async streams, the name `Algorithm` doesn't really make sense anymore, so we rename it to `Stream`:

```swift
indirect enum Stream {
    case input1
    case input2
    case merge(Stream, Stream)
    case chain(Stream, Stream)
    case zip(Stream, Stream)
    case combineLatest(Stream, Stream)
    case adjacentPairs(Stream)
}
```

02:05 This breaks a lot of our code. In `ContentView`, for one, we can no longer iterate over the cases. We add a single navigation link that displays the visualization of running `merge` with the two input streams. In the future, we can let the user construct any `Stream` value through the GUI, but we'll stick with the one hardcoded example for now:

```swift
struct ContentView: View {
    var body: some View {
        NavigationView {
            List {
                NavigationLink("Merge") {
                    RunView(algorithm: .merge(.input1, .input2))
                }
            }
            .listStyle(.sidebar)
        }
    }
}
```

## Refactoring run

02:52 We still need the `run` function, which runs a `Stream` value. But rather than returning an array of `Event`s, it should return some async sequence that can be fed into another operation. And because `Stream` is a recursive structure, we also need a function we can call recursively, so we pull out a helper function:

```swift
func run(algorithm: Stream, _ events1: [Event], _ events2: [Event]) async -> [Event] {
    let factor: Double = 10
    var result: [Event] = []
    let startDate = Date()
    var interval: TimeInterval { Date().timeIntervalSince(startDate) * factor }
    for await event in await runHelper(algorithm, events1, events2) {
        result.append(Event(id: event.id, time: interval, color: event.color, value: event.value))
    }
    return result
}

func runHelper(_ algorithm: Stream, _ events1: [Event], _ events2: [Event]) async -> AsyncStream<Event> {
    let factor: Double = 10
    // ...

    switch algorithm {
    // recursively turn the algorithm into an async stream
    }
}
```

05:42 The return type of each algorithm is different. For example, `merge` returns an `AsyncMerge2Sequence`. We need to unify these types of the algorithms to define a single return type for `runHelper`. We could write something like `AnyAsyncSequence`, but it's easier to use `AsyncStream` as the unifying type — we'll turn any sequence returned by an async algorithm into an async stream.

07:56 Let's take a look at how to run the `merge` algorithm in `runHelper` — we implement the `.merge` case, and we add a default case with a fatal error to satisfy the compiler:

```swift
func runHelper(_ algorithm: Stream, _ events1: [Event], _ events2: [Event]) async -> AsyncStream<Event> {
    // ...

    switch algorithm {
    case .merge:
        // ...
    default:
        fatalError()
    }
}
```

08:21 To get the two inputs for `merge`, we run the helper with the associated values of the case. We then feed the input streams into `merge`, which gives us a new async sequence. Next, we take the iterator from that sequence to construct an `AsyncStream<Event>`:

```swift
func runHelper(_ algorithm: Stream, _ events1: [Event], _ events2: [Event]) async -> AsyncStream<Event> {
    // ...

    switch algorithm {
    case let .merge(l, r):
        async let stream1 = runHelper(algorithm(l, events1, events2)
        async let stream2 = runHelper(algorithm(r, events1, events2)
        var merged = await merge(stream1, stream2).makeAsyncIterator()
        return AsyncStream<Event> {
            await merged.next()
        }
    default:
        fatalError()
    }
}
```

10:48 We're still getting the same warnings as before about some types not being sendable. We decided to ignore this warning earlier, so we can keep moving forward.

11:12 Before we can run the app, we also have to generate async streams for the `.input1` and `.input2` cases:

```swift
func runHelper(_ algorithm: Stream, _ events1: [Event], _ events2: [Event]) async -> AsyncStream<Event> {
    let factor: Double = 10

    switch algorithm {
    case .input1:
        return await events1.stream(speedFactor: factor)
    case .input2:
        return await events2.stream(speedFactor: factor)
    case let .merge(l, r):
        async let stream1 = runHelper(l, events1, events2)
        async let stream2 = runHelper(r, events1, events2)
        var merge = await merge(stream1, stream2).makeAsyncIterator()
        return AsyncStream<Event> {
            await merged.next()
        }
    default:
        fatalError()
    }
}
```

12:45 When we run the app, we can see the visualization of the merge algorithm again. And we can easily add another algorithm to the sidebar, e.g. `combineLatest`:

```swift
struct ContentView: View {
    var body: some View {
        NavigationView {
            List {
                NavigationLink("Merge") {
                    RunView(algorithm: .merge(.input1, .input2))
                }
                NavigationLink("Combine Latest") {
                    RunView(algorithm: .combineLatest(.input1, .input2))
                }
            }
            .listStyle(.sidebar)
        }
    }
}
```

13:19 For `.combineLatest`, we essentially duplicate the code handling the `.merge` case. Besides changing the function we call, we also have to deal with the fact that `combineLatest` emits tuples of events — we map over the sequence to combine the two events into one:

```swift
func runHelper(_ algorithm: Stream, _ events1: [Event], _ events2: [Event]) async -> AsyncStream<Event> {
    let factor: Double = 10

    switch algorithm {
    case .input1:
        return await events1.stream(speedFactor: factor)
    case .input2:
        return await events2.stream(speedFactor: factor)
    case let .merge(l, r):
        async let stream1 = runHelper(l, events1, events2)
        async let stream2 = runHelper(r, events1, events2)
        var merged = await merge(stream1, stream2).makeAsyncIterator()
        return AsyncStream<Event> {
            await merged.next()
        }
    case let .combineLatest(l, r):
        async let stream1 = runHelper(l, events1, events2)
        async let stream2 = runHelper(r, events1, events2)
        var merged = await combineLatest(stream1, stream2).map { (e1, e2) in
            Event(id: .combined(e1.id, e2.id), time: 0, color: .blue, value: .combined(e1.value, e2.value))
        }.makeAsyncIterator()
        return AsyncStream<Event> {
            await merged.next()
        }
    default:
        fatalError()
    }
}
```

14:16 The value we use for the `time` property of the combined event doesn't matter, because we overwrite it with the interval we measure in the outer `run` function. The cleanest solution would be to write a new event type without the `time` property, but we'll just pass in `0` for now.

15:05 We run the app and we see that the `combineLatest` visualization also works. Before we continue bringing back the missing algorithms, we should clean up our code, because we've been duplicating a lot.

## Cleaning Up

15:26 We can abstract away the construction of an `AsyncStream` out of an `AsyncSequence`, because we need this for every algorithm. The compiler complains that the iterator's `next` function can throw an error, so we have to add the `try` keyword. This makes the producing closure throwing, which isn't supported by the initializer of `AsyncStream`. In this demo, we know that no errors will be thrown, so we write `try!` instead:

```swift
extension AsyncSequence {
    var stream: AsyncStream<Element> {
        var it = makeAsyncIterator()
        return AsyncStream<Element> {
            try! await it.next()
        }
    }
}

func runHelper(_ algorithm: Stream, _ events1: [Event], _ events2: [Event]) async -> AsyncStream<Event> {
    let factor: Double = 10
    switch algorithm {
    case .input1:
        return await events1.stream(speedFactor: factor)
    case .input2:
        return await events2.stream(speedFactor: factor)
    case let .merge(l, r):
        async let stream1 = runHelper(l, events1, events2)
        async let stream2 = runHelper(r, events1, events2)
        return await merge(stream1, stream2).stream
    case let .combineLatest(l, r):
        async let stream1 = runHelper(l, events1, events2)
        async let stream2 = runHelper(r, events1, events2)
        return await combineLatest(stream1, stream2).map { (e1, e2) in
            Event(id: .combined(e1.id, e2.id), time: 0, color: .blue, value: .combined(e1.value, e2.value))
        }.stream
    default:
        fatalError()
}
```

18:11 Another way to clean things up is to wrap the two sample arrays into a struct, since we're always passing them around. We also move the speed factor — which is used in both `run` and `runHelper` — into this struct:

```swift
struct StreamContext {
    var events1: [Event]
    var events2: [Event]
    let factor: Double = 10
}

func run(algorithm: Stream, _ context: StreamContext) async -> [Event] {
    var result: [Event] = []
    let startDate = Date()
    var interval: TimeInterval { Date().timeIntervalSince(startDate) * context.factor }
    for await event in await runHelper(algorithm, context) {
        result.append(Event(id: event.id, time: interval, color: event.color, value: event.value))
    }
    return result
}

func runHelper(_ algorithm: Stream, _ context: StreamContext) async -> AsyncStream<Event> {
    switch algorithm {
    case .input1:
        return await context.events1.stream(speedFactor: context.factor)
    case .input2:
        return await context.events2.stream(speedFactor: context.factor)
    case let .merge(l, r):
        async let stream1 = runHelper(l, context)
        async let stream2 = runHelper(r, context)
        return await merge(stream1, stream2).stream
    case let .combineLatest(l, r):
        async let stream1 = runHelper(l, context)
        async let stream2 = runHelper(r, context)
        return await combineLatest(stream1, stream2).map { (e1, e2) in
            Event(id: .combined(e1.id, e2.id), time: 0, color: .blue, value: .combined(e1.value, e2.value))
        }.stream
    default:
        fatalError()
}
```

19:56 We construct the context inside the task that kicks off the running of the selected algorithm:

```swift
struct RunView: View {
    var algorithm: Stream
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [Event]? = nil
    @State private var loading = false

    var duration: TimeInterval {
        (sample1 + sample2 + (result ?? [])).lazy.map { $0.time }.max() ?? 1
    }

    var body: some View {
        VStack {
            TimelineView(events: $sample1, duration: duration)
            TimelineView(events: $sample2, duration: duration)
            TimelineView(events: .constant(result ?? []), duration: duration)
                .drawingGroup()
                .opacity(loading ? 0.5 : 1)
                .animation(.default, value: result)
        }
        .padding(20)
        .task(id: sample1 + sample2) {
            loading = true
            result = await run(algorithm: algorithm, StreamContext(events1: sample1, events2: sample2))
            loading = false
        }
    }
}
```

## Remaining Algorithms

20:35 We remove the default case from the switch statement in `runHelper`, and we implement the remaining algorithms:

```swift
func runHelper(_ algorithm: Stream, _ context: StreamContext) async -> AsyncStream<Event> {
    switch algorithm {
    case .input1:
        return await context.events1.stream(speedFactor: context.factor)
    case .input2:
        return await context.events2.stream(speedFactor: context.factor)
    case let .merge(l, r):
        async let stream1 = runHelper(l, context)
        async let stream2 = runHelper(r, context)
        return await merge(stream1, stream2).stream
    case let .combineLatest(l, r):
        async let stream1 = runHelper(l, context)
        async let stream2 = runHelper(r, context)
        return await combineLatest(stream1, stream2).map { (e1, e2) in
            Event(id: .combined(e1.id, e2.id), time: 0, color: .blue, value: .combined(e1.value, e2.value))
        }.stream
    case .chain(let l, let r):
        async let stream1 = runHelper(l, context)
        async let stream2 = runHelper(r, context)
        return await chain(stream1, stream2).stream
    case .zip(let l, let r):
        async let stream1 = runHelper(l, context)
        async let stream2 = runHelper(r, context)
        return await zip(stream1, stream2).map { (e1, e2) in
            Event(id: .combined(e1.id, e2.id), time: 0, color: .blue, value: .combined(e1.value, e2.value))
        }.stream
    case .adjacentPairs(let i):
        async let stream1 = runHelper(i, context)
        return await stream1.adjacentPairs().map { (e1, e2) in
            Event(id: .combined(e1.id, e2.id), time: 0, color: .blue, value: .combined(e1.value, e2.value))
        }.stream
    }
}
```

22:37 In `ContentView`, we're now able to construct a chain of operations:

```swift
struct ContentView: View {
    var body: some View {
        NavigationView {
            List {
                NavigationLink("Merge") {
                    RunView(algorithm: .merge(.input1, .input2))
                }
                NavigationLink("Combine Latest") {
                    RunView(algorithm: .combineLatest(.input1, .input2))
                }
                NavigationLink("Testing") {
                    RunView(algorithm: .zip(.adjacentPairs(.input1), .input2))
                }
            }
            .listStyle(.sidebar)
        }
    }
}
```

23:14 In the next episode, we'll add the option to select timelines and add operations to the chain.
