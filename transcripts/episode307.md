00:06 Today, we'll build a UI for composing streams of async algorithms. [Last week](https://talk.objc.io/episodes/S01E306-visualizing-async-algorithms-combining-algorithms), we restructured the model to prepare this feature.

## Array of Streams

00:31 We strip the list and the navigation view from `ContentView`, leaving behind a `RunView`, which will manage the timelines displayed:

```swift
struct ContentView: View {
    var body: some View {
        RunView()
    }
}
```

00:47 Inside `RunView`, we no longer take in an `algorithm`, but instead, we store an array of streams in a state property. At first, the array is populated with the two sample input streams:

```swift
struct RunView: View {
    @State var algorithms: [Stream] = [.input1, .input2]
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [Event]? = nil
    @State private var loading = false
    
    // ...
}
```

01:06 This means we should replace the `VStack` with a `List`. Since `List` wants to iterate over an `Identifiable` type — and it's a bad idea to iterate over the array's indices — we introduce a wrapper struct with an ID:

```swift
struct StreamWithID: Identifiable, Equatable {
    var id = UUID()
    var stream: Stream
    init(_ stream: Stream) {
        self.stream = stream
    }
}
```

01:59 For `StreamWithID` to be `Equatable`, `Stream` must also conform to the protocol:

```swift
indirect enum Stream: Sendable, Equatable {
    case input1
    case input2
    case merge(Stream, Stream)
    case chain(Stream, Stream)
    case zip(Stream, Stream)
    case combineLatest(Stream, Stream)
    case adjacentPairs(Stream)
}
```

02:09 Within the `List` view, we have to check which timelines need a functional binding (i.e. the timelines for the input streams) and which don't (i.e. the ones displaying a computed output):

```swift
struct RunView: View {
    @State var algorithms: [StreamWithID] = [.init(.input1), .init(.input2)]
    // ...
    var body: some View {
        List(algorithms) { algo in
            switch algo.stream {
            case .input1:
                TimelineView(events: $sample1, duration: duration)
            case .input2:
                TimelineView(events: $sample2, duration: duration)
            default:
                TimelineView(events: .constant(result ?? []), duration: duration)
                    .drawingGroup()
                    .opacity(loading ? 0.5 : 1)
                    .animation(.default, value: result)
            }
        }
        .padding(20)
        .task(id: sample1 + sample2) {
            // ...
        }
    }
}
```

03:13 In the view's task, we can no longer run a single algorithm; we have to run all streams in the `algorithms` array. For this, we first change the `result` array into a dictionary where we can store the results for each of the streams. The keys of this dictionary will correspond to the IDs of the streams in the `algorithms` array:

```swift
struct RunView: View {
    @State var algorithms: [StreamWithID] = [.init(.input1), .init(.input2)]
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [StreamWithID.ID:[Event]] = [:]
    @State private var loading = false
    
    // ...
}
```

04:32 To find the duration of the timeline, we have to `flatMap` over the dictionary's values to find the maximum `time` of all events:

```swift
struct RunView: View {
    // ...
    
    var duration: TimeInterval {
        (sample1 + sample2 + result.values.flatMap { $0 }).lazy.map { $0.time }.max() ?? 1
    }
    
    // ...
}
```

05:02 We look up the results for each timeline in the `result` dictionary, and we pass them into the timeline view:

```swift
struct RunView: View {
    // ...
    
    var body: some View {
        List(algorithms, selection: $selectedIDs) { algo in
            switch algo.stream {
            case .input1:
                TimelineView(events: $sample1, duration: duration)
            case .input2:
                TimelineView(events: $sample2, duration: duration)
            default:
                TimelineView(events: .constant(result[algo.id] ?? []), duration: duration)
                    .drawingGroup()
                    .opacity(loading ? 0.5 : 1)
                    .animation(.default, value: result)
            }
        }
        .padding(20)
        .task(id: sample1 + sample2) {
            loading = true
            // ...
            loading = false
        }
    }
}
```

## Computing Results

05:10 The code now compiles again, but we aren't computing any results yet; only the two inputs are displayed. We can verify this by adding a custom stream to the array:

```swift
struct RunView: View {
    @State var algorithms: [StreamWithID] = [.init(.input1), .init(.input2), .init(.zip(.input1, .input2))]
    // ...
}
```

05:29 In the task attached to `RunView`, we have to loop over all streams in the `algorithms` array, run them, and store the results in the `result` dictionary. We can use a task group to run the streams in parallel.

06:45 For each stream, we add a task to the group. We create the context needed to run the streams once, outside the task group:

```swift
struct RunView: View {
    @State var algorithms: [StreamWithID] = [.init(.input1), .init(.input2)]
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [StreamWithID.ID:[Event]] = [:]
    @State private var loading = false
    
    // ...
    
    var body: some View {
        List(algorithms) { algo in
            // ...
        }
        .padding(20)
        .task(id: sample1 + sample2) {
            loading = true
            let context = StreamContext(events1: sample1, events2: sample2)
            await withTaskGroup(of: [Event].self) { group in
                for algo in algorithms {
                    group.addTask {
                        await run(algorithm: algo.stream, context)
                    }
                }
            }
            loading = false
        }
    }
}
```

07:50 We're running the streams, but we aren't doing anything with the computed results. To assign the results from the task group to the `result` state property, first we create a local dictionary inside the task, then we loop over the task group to store each array of events in the dictionary, and finally, we return the dictionary from the task group:

```swift
struct RunView: View {
    @State var algorithms: [StreamWithID] = [.init(.input1), .init(.input2)]
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [StreamWithID.ID:[Event]] = [:]
    @State private var loading = false
    
    // ...
    
    var body: some View {
        List(algorithms) { algo in
            // ...
        }
        .padding(20)
        .task(id: sample1 + sample2) {
            loading = true
            let context = StreamContext(events1: sample1, events2: sample2)
            result = await withTaskGroup(of: [Event].self) { group in
                for algo in algorithms {
                    group.addTask {
                        await run(algorithm: algo.stream, context)
                    }
                }
                var result = [StreamWithID.ID:[Event]] = [:]
                for await events in group {
                    // store events in result
                }
                return result
            }
            loading = false
        }
    }
}
```

09:14 To store values in the dictionary, we also need the ID of each stream. So we change the task group's result type to a `(UUID, [Event])` tuple:

```swift
struct RunView: View {
    // ...
    
    var body: some View {
        List(algorithms) { algo in
            // ...
        }
        .padding(20)
        .task(id: sample1 + sample2) {
            loading = true
            let context = StreamContext(events1: sample1, events2: sample2)
            result = await withTaskGroup(of: (UUID, [Event]).self) { group in
                for algo in algorithms {
                    group.addTask {
                        (algo.id, await run(algorithm: algo.stream, context))
                    }
                }
                var result = [StreamWithID.ID:[Event]] = [:]
                for await (id, events) in group {
                    result[id] = events
                }
                return result
            }
            loading = false
        }
    }
}
```

10:04 Instead of manually populating the dictionary, we can also use the async initializer on `Dictionary`, which is provided by the Swift Async Algorithms package:

```swift
struct RunView: View {
    // ...
    
    var body: some View {
        List(algorithms) { algo in
            // ...
        }
        .padding(20)
        .task(id: sample1 + sample2) {
            loading = true
            let context = StreamContext(events1: sample1, events2: sample2)
            result = await withTaskGroup(of: (UUID, [Event]).self) { group in
                for algo in algorithms {
                    group.addTask {
                        (algo.id, await run(algorithm: algo.stream, context))
                    }
                }
                return await Dictionary(uniqueKeysWithValues: group)
            }
            loading = false
        }
    }
}
```

10:50 When we run the app, we see that the timeline's duration shifts slightly when the results come in. This has to do with the call to `runHelper` being included in the recorded time. And it can be a pretty slow call, because `runHelper` may have to switch to the main actor to schedule events. It's better to do this before assigning `startDate`, so that we only record the time it takes to receive the events:

```swift
func run(algorithm: Stream, _ context: StreamContext) async -> [Event] {
    var result: [Event] = []
    let events = await runHelper(algorithm, context)
    let startDate = Date()
    var interval: TimeInterval { Date().timeIntervalSince(startDate) * context.factor }
    for await event in events {
        result.append(Event(id: event.id, time: interval, color: event.color, value: event.value))
    }
    return result
}
```

## Composing Streams

12:33 Next, we want to add the ability to compose algorithms. For this, we need to be able to select timelines as the input for a new algorithm. So we add a property to store a set of stream IDs, and we pass it as a binding to the `List` view's selection parameter:

```swift
struct RunView: View {
    // ...
    @State private var selectedIDs: Set<StreamWithID.ID> = []
    
    // ...
    
    var body: some View {
        List(algorithms, selection: $selectedIDs) { algo in
            // ...
        }
        // ...
    }
}
```

13:26 To quickly check that this works, we display the selected IDs below the list of timelines:

```swift
struct RunView: View {
    // ...
    @State private var selectedIDs: Set<StreamWithID.ID> = []
    // ...
    
    var body: some View {
        VStack {
            list
            let str = "\(selectedIDs)"
            Text(str)
        }
    }

    var list: some View {
        List(algorithms, selection: $selectedIDs) { algo in
            // ...
        }
        // ...
    }
}
```

13:51 When we select input streams, their IDs appear in the bottom of the view, so selection seems to work. Depending on how many streams are selected, we can now display buttons to create a new stream. If the selection contains a single item, we can offer the `adjacentPairs` operator:

```swift
struct RunView: View {
    @State var algorithms: [StreamWithID] = [.init(.input1), .init(.input2)]
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [StreamWithID.ID:[Event]] = [:]
    @State private var loading = false
    @State private var selectedIDs: Set<StreamWithID.ID> = []
    
    var duration: TimeInterval {
        // ...
    }
    
    var selectedAlgorithms: [Stream] {
        algorithms.filter { selectedIDs.contains($0.id) }.map { $0.stream }
    }
    
    var body: some View {
        VStack {
            list
            let selectedAlgos = selectedAlgorithms
            if selectedAlgos.count == 1 {
                Button("adjacentPairs") {
                    algorithms.append(.init(.adjacentPairs(selectedAlgos[0])))
                }
            }
        }
    }

    var list: some View {
        // ...
    }
}
```

16:24 We run the app and try clicking the `adjacentPairs` button: an empty timeline is added, but no results ever appear. This is because the task that computes the results is only rerun when the two input streams change. To make the task dependent on all streams, we have to include them in the `id` passed to the task. 

16:50 We can't pass a tuple into `id` because tuples can't conform to `Equatable`. So we create a wrapper struct that we can use instead:

```swift
struct Pair<A, B> {
    init(_ a: A, _ b: B) {
        self.a = a
        self.b = b
    }
    
    var a: A
    var b: B
}

extension Pair: Equatable where A: Equatable, B: Equatable { }
```

```swift
struct RunView: View {
    // ...

    var list: some View {
        List(algorithms, selection: $selectedIDs) { algo in
            // ...
        }
        .padding(20)
        .task(id: Pair(sample1 + sample2, algorithms)) {
            // ...
        }
    }
}
```

17:50 Now the results are correctly updated when we add new streams to the list. So let's add buttons for the other operators, and then we can also add some helpful descriptions for the displayed timelines.

## More Operators

18:08 If two streams are selected, we want to show buttons for the algorithms that can be applied. We could generate a list of algorithms by annotating them with how many inputs they take, but it's easier to add the buttons manually. We also lay out the buttons horizontally by adding an `HStack`:

```swift
struct RunView: View {
    // ...
    
    var body: some View {
        VStack {
            list
            let selectedAlgos = selectedAlgorithms
            HStack {
                if selectedAlgos.count == 1 {
                    Button("adjacentPairs") {
                        algorithms.append(.init(.adjacentPairs(selectedAlgos[0])))
                    }
                } else if selectedAlgos.count == 2 {
                    Button("merge") {
                        algorithms.append(.init(.merge(selectedAlgos[0], selectedAlgos[1])))
                    }
                    Button("zip") {
                        algorithms.append(.init(.zip(selectedAlgos[0], selectedAlgos[1])))
                    }
                    Button("combineLatest") {
                        algorithms.append(.init(.combineLatest(selectedAlgos[0], selectedAlgos[1])))
                    }
                    Button("chain") {
                        algorithms.append(.init(.chain(selectedAlgos[0], selectedAlgos[1])))
                    }
                }
            }
        }
    }

    var list: some View {
        // ...
    }
}
```

20:36 Now it's possible to compose algorithms by selecting one or two streams and clicking one of the buttons, and each time we do so, the results are displayed in an additional timeline: 

![](https://d2sazdeahkz1yk.cloudfront.net/images/307-1.png)

## Descriptions

20:47 After chaining a few operators, it becomes impossible to see what each timeline represents. So it'd be a good idea to add a label that describes how each timeline's stream is constructed:

```swift
struct RunView: View {
    // ...

    var list: some View {
        List(algorithms, selection: $selectedIDs) { algo in
            VStack(alignment: .leading) {
                switch algo.stream {
                case .input1:
                    TimelineView(events: $sample1, duration: duration)
                case .input2:
                    TimelineView(events: $sample2, duration: duration)
                default:
                    TimelineView(events: .constant(result[algo.id] ?? []), duration: duration)
                        .drawingGroup()
                        .opacity(loading ? 0.5 : 1)
                        .animation(.default, value: result)
                }
                algo.stream.pretty
            }
        }
        // ...
    }
}
```

21:26 In an extension of `Stream`, we write a property that returns a `Text` view with a pretty-printed description of the stream:

```swift
extension Stream {
    var pretty: Text {
        switch self {
        case .input1:
            return Text("input1").foregroundColor(.red)
        case .input2:
            return Text("input1").foregroundColor(.green)
        case .merge(let l, let r):
            return Text("merge(\(l.pretty), \(r.pretty))")
        case .chain(let l, let r):
            return Text("chain(\(l.pretty), \(r.pretty))")
        case .zip(let l, let r):
            return Text("zip(\(l.pretty), \(r.pretty))")
        case .combineLatest(let l, let r):
            return Text("combineLatest(\(l.pretty), \(r.pretty))")
        case .adjacentPairs(let stream):
            return Text("\(stream.pretty).adjacentPairs()") 
        }
    }
}
```

23:28 Now it's much easier to see what's going on:

![](https://d2sazdeahkz1yk.cloudfront.net/images/307-2.png)

24:11 That concludes this series. Writing the visualization has been good practice, and it'll be helpful to get a better understanding of what each of the async algorithms does, so we know how and when to make use of them.
