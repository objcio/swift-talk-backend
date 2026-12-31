00:06 In the previous episode, we implemented a visualization of what the merge algorithm does. But it'd be more informative if we could drag the input events around and see how that affects the results.

## Dragging Events

00:32 The `TimelineView` is getting a little cluttered, so we might want to pull the view drawing the ticks out at some point. After scrolling down a bit, we find the loop that draws the events, and this is where we want to add a drag gesture.

00:49 There are two parts to the drag gesture. First, we pick up an event and we drag it along the timeline. Then, when we release the drag, the model should be updated with the new time. If we add the gesture to the timeline, we'll have to keep track of which event we're dragging. But if we can pull out a view for a single event, then each event has its own view and its own drag gesture:

```swift
struct EventNode: View {
    var event: Event
    
    var body: some View {
        event.value
            .frame(width: 30, height: 30)
            .background {
                Circle().fill(event.color)
            }
    }
}

struct TimelineView: View {
    var events: [Event]
    var duration: TimeInterval
    
    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .leading) {
                // ...
                ForEach(events) { event in
                    EventNode(event: event)
                        .alignmentGuide(.leading) { dim in
                            let relativeTime = event.time / duration
                            return -(proxy.size.width-30) * relativeTime
                        }
                        .help("\(event.time)")
                }
            }
        }
        .frame(height: 30)
    }
}
```

01:44 We add a property, `offset`, to store the gesture state. We then define the gesture itself in a computed property, using the `updating` API to provide a closure that assigns the gesture's horizontal offset to `offset`. We also apply the offset to the view:

```swift
struct EventNode: View {
    var event: Event
    @GestureState private var offset: CGFloat = 0
    
    var body: some View {
        event.value
            .frame(width: 30, height: 30)
            .background {
                Circle().fill(event.color)
            }
            .offset(x: offset)
            .gesture(gesture)
    }
    
    var gesture: some Gesture {
        DragGesture()
            .updating($offset) { value, state, _ in
                state = value.translation.width
            }
    }
}
```

03:08 Now we can drag a circle left or right, but it always jumps back to its original spot after we release it. For the event to stay in the spot where we drop it, we need to actually modify the event in the model the moment the gesture ends. So instead of using a regular property, we use a binding. This means the `events` array of `TimelineView` also needs to become a binding:

```swift
struct EventNode: View {
    @Binding var event: Event
    // ...
}

struct TimelineView: View {
    @Binding var events: [Event]
    var duration: TimeInterval
    
    var body: some View {
        GeometryReader { proxy in
            let numberOfTicks = Int(duration.rounded(.up))
            ZStack(alignment: .leading) {
                // ...
                ForEach($events) { $event in
                    EventNode(event: $event)
                        .alignmentGuide(.leading) { dim in
                            let relativeTime = event.time / duration
                            return -(proxy.size.width-30) * relativeTime
                        }
                        .help("\(event.time)")
                }
            }
        }
        .frame(height: 30)
    }
}
```

04:01 We store the sample arrays in state variables so that we can create bindings to them, which we then pass to the first two timeline views. For the results timeline, we create a constant binding to make the results immutable:

```swift
struct ContentView: View {
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [Event]? = nil
    
    var duration: TimeInterval {
        (sample1 + sample2 + (result ?? [])).lazy.map { $0.time }.max() ?? 1
    }
    
    var body: some View {
        VStack {
            TimelineView(events: $sample1, duration: duration)
            TimelineView(events: $sample2, duration: duration)
            TimelineView(events: .constant(result ?? []), duration: duration)
                .opacity(result == nil ? 0.5 : 1)
        }
        .padding(20)
        .task {
            result = await run(sample1, sample2)
        }
    }
}
```

04:52 Back in the `EventNode` view, we can now use the binding to modify the event's time when the drag gesture ends. For this, we need to know how much time is represented by the offset. The event node doesn't know anything about the timeline it's in, so we need to pass this information in — we add a property for a conversion factor of seconds per point:

```swift
struct EventNode: View {
    @Binding var event: Event
    var secondsPerPoint: CGFloat
    @GestureState private var offset: CGFloat = 0
    
    var body: some View {
        // ...
    }
    
    var gesture: some Gesture {
        DragGesture()
            .updating($offset) { value, state, _ in
                state = value.translation.width
            }
            .onEnded { value in
                event.time += value.translation.width * secondsPerPoint
            }
    }
}
```

05:52 We calculate this factor in the timeline view by dividing the timeline's duration by its width:

```swift
struct TimelineView: View {
    @Binding var events: [Event]
    var duration: TimeInterval

    var body: some View {
        GeometryReader { proxy in
            let numberOfTicks = Int(duration.rounded(.up))
            ZStack(alignment: .leading) {
                // ...
                ForEach($events) { $event in
                    EventNode(event: $event, secondsPerPoint: duration/(proxy.size.width - 30))
                        // ...
                }
            }
        }
        .frame(height: 30)
    }
}
```

07:03 Now we can drag an event around and it stays where it is after we release it. But the third timeline doesn't yet update with new results.

## Updating Results

07:23 In `ContentView`, we're using the `task` API to compute the results of merging the two streams. This task is coupled to the view's lifetime, so it's only run once when the content view is created. By passing an identifier into the API, we get a new task every time the ID changes. We want this to happen when either of the sample arrays changes, so we pass them in as the ID:

```swift
struct ContentView: View {
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [Event]? = nil
    
    var duration: TimeInterval {
        // ...
    }
    
    var body: some View {
        VStack {
            TimelineView(events: $sample1, duration: duration)
            TimelineView(events: $sample2, duration: duration)
            TimelineView(events: .constant(result ?? []), duration: duration)
                .opacity(loading ? 0.5 : 1)
        }
        .padding(20)
        .task(id: sample1 + sample2) {
            result = await run(sample1, sample2)
        }
    }
}
```

08:21 It'd be nice to display a loading state while the algorithm is running to produce new results. We could set `result` back to `nil`, but then the results would immediately disappear, and maybe we want to animate the results updating. So instead, we add a Boolean property, `loading`, and we use it to adjust the opacity of the results timeline:

```swift
struct ContentView: View {
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [Event]? = nil
    @State private var loading = false
    
    var duration: TimeInterval {
        // ...
    }
    
    var body: some View {
        VStack {
            TimelineView(events: $sample1, duration: duration)
            TimelineView(events: $sample2, duration: duration)
            TimelineView(events: .constant(result ?? []), duration: duration)
                .opacity(loading ? 0.5 : 1)
        }
        .padding(20)
        .task(id: sample1 + sample2) {
            loading = true
            result = await runMerge(sample1, sample2)
            loading = false
        }
    }
}
```

09:22 We then add an implicit animation that triggers when `result` changes. By placing the timeline in a drawing group, the opacity of the view is changed as a whole, rather than each subview becoming transparent:

```swift
struct ContentView: View {
    // ...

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
            result = await runMerge(sample1, sample2)
            loading = false
        }
    }
}
```

10:07 Currently, the events of the results timeline can also be dragged around, even though they'll always snap back to their initial position because we've made the results immutable. We could disable the drag gesture for this timeline using another Boolean property, but we'll leave it for now.

## Multiple Algorithms

10:20 Although `merge` is pretty simple, the interactive timeline gives us good insight into what it does exactly. It'd be cool to add another algorithm, e.g. `chain`, which also takes two input streams, but it chains the events from one stream after the events of the other stream. 

10:48 We get started expanding our visualization by creating an enumeration of the algorithms we'll support:

```swift
enum Algorithm: String, CaseIterable {
    case merge
    case chain
}
```

11:21 We change the `run` function to take an algorithm as a parameter:

```swift
func run(algorithm: Algorithm, _ events1: [Event], _ events2: [Event]) async -> [Event] {
    // ...
}
```

11:39 We rename `ContentView` to `RunView`, we give it a property that stores an `Algorithm` value, and we pass that value into `run`:

```swift
struct RunView: View {
    var algorithm: Algorithm
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [Event]? = nil
    @State private var loading = false
    
    var duration: TimeInterval {
        // ...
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
            result = await run(algorithm: algorithm, sample1, sample2)
            loading = false
        }
    }
}
```

12:08 We create a new `ContentView` with a `NavigationView` that lists the various algorithms as its body:

```swift
struct ContentView: View {
    var body: some View {
        NavigationView {
            List(Algorithm.allCases) { algo in
                NavigationLink(algo.rawValue) {
                    RunView(algorithm: algo)
                }
            }
        }
    }
}
```

12:45 `List` wants `Algorithm` to be `Identifiable`. For the `id` property, we can use the value itself:

```swift
enum Algorithm: String, CaseIterable, Identifiable {
    case merge
    case chain
    
    var id: Self {
        self
    }
}
```

13:04 Running the app, we now see a split view with a list of algorithms on one side and the timelines on the other side:

![](https://d2sazdeahkz1yk.cloudfront.net/images/304-1.png)

## Chain

13:10 The `run` function still needs to do different things based on the algorithm parameter:

```swift
func run(algorithm: Algorithm, _ events1: [Event], _ events2: [Event]) async -> [Event] {
    switch algorithm {
    case .merge:
        let merged = await merge(events1.stream(), events2.stream())
        return await Array(merged)
    case .chain:
        let chained = await chain(events1.stream(), events2.stream())
        return await Array(chained)
    }
}

```

14:27 This compiles and it runs, but it isn't quite correct. When we select the `chain` algorithm, it looks like it does exactly the same thing `merge` does. The problem is that we're taking the events that come in, and we copy them into the result array as they are. What we should be doing is creating new events with the times at which we receive them.

15:01 The `merge` algorithm takes two streams and overlays them without modifying the timing of the events. That's why we didn't notice our mistake. Now that we're running the `chain` algorithm, it's become clear we aren't actually recording the results from the algorithm, because we'd expect to see all green events come after the last red event.

15:36 To see how the timing of events is changed by the algorithm, we record the time at which each event comes in, and we create a new `Event` value using that time:

```swift
func run(algorithm: Algorithm, _ events1: [Event], _ events2: [Event]) async -> [Event] {
    switch algorithm {
    case .merge:
        let merged = await merge(events1.stream(), events2.stream())
        return await Array(merged)
    case .chain:
        var result: [Event] = []
        let startDate = Date()
        for await event in chain(stream1, stream2) {
            let interval = Date().timeIntervalSince(startDate)
            result.append(Event(id: event.id, time: interval, color: event.color, value: event.value))
        }
        return result
    }
}

```

18:20 Now the result events all show up in the first second of the timeline. This is due to the fact that we speed everything up by a factor of 10 inside the streams we create from our sample arrays. We refactor this in such a way that we can determine the speed factor in the `run` function and we can pass this into the `stream` function as a parameter. On the receiving end, we divide the recorded time by the same factor:

```swift
extension Array where Element == Event {
    @MainActor
    func stream(speedFactor: Double) -> AsyncStream<Event> {
        AsyncStream { cont in
            for event in self {
                Timer.scheduledTimer(withTimeInterval: event.time/speedFactor, repeats: false) { _ in
                    cont.yield(event)
                    if event == last {
                        cont.finish()
                    }
                }
            }
        }
    }
}

func run(algorithm: Algorithm, _ events1: [Event], _ events2: [Event]) async -> [Event] {
    let factor: Double = 10
    let stream1 = await events1.stream(speedFactor: factor)
    let stream2 = await events2.stream(speedFactor: factor)
    
    switch algorithm {
    case .merge:
        let merged = merge(stream1, stream2)
        return await Array(merged)
    case .chain:
        var result: [Event] = []
        let startDate = Date()
        for await event in chain(stream1, stream2) {
            let interval = Date().timeIntervalSince(startDate) * factor
            result.append(Event(id: event.id, time: interval, color: event.color, value: event.value))
        }
        return result
    }
}
```

20:47 Now we can clearly see how `chain` works: we first get all red circles, followed by all green circles:

![](https://d2sazdeahkz1yk.cloudfront.net/images/304-2.png)

21:41 When we drag the last red event back so that it comes before the second-to-last event, we spot another bug in our code.

22:13 Now that events can be reordered interactively, we can no longer rely on the last array element also having the highest time value. So, to find the duration of the timeline, we need to search both input arrays and the result array for the maximum time:

```swift
struct RunView: View {
    var algorithm: Algorithm
    @State var sample1 = sampleInt
    @State var sample2 = sampleString
    @State var result: [Event]? = nil
    @State private var loading = false
    
    var duration: TimeInterval {
        (sample1 + sample2 + (result ?? [])).lazy.map { $0.time }.max() ?? 1
    }
    
    var body: some View {
        // ...
    }
}
```

23:20 And where we create the stream, we have to sort events by their `time` values so that the stream is finished after the event that happens last. We could use a closure to compare events by their `time`, but we can also make `Event` conform to `Comparable`. That way, we can call `sorted` without a closure:

```swift
extension Array where Element == Event {
    @MainActor
    func stream(speedFactor: Double) -> AsyncStream<Event> {
        AsyncStream { cont in
            let events = sorted()
            for event in events {
                Timer.scheduledTimer(withTimeInterval: event.time/speedFactor, repeats: false) { _ in
                    cont.yield(event)
                    if event == events.last {
                        cont.finish()
                    }
                }
            }
        }
    }
}

struct Event: Identifiable, Hashable, Sendable, Comparable {
    static func < (lhs: Event, rhs: Event) -> Bool {
        lhs.time < rhs.time
    }
    
    var id: Int
    var time: TimeInterval
    var color: Color = .green
    var value: Value
}
```

24:23 That's much better. The green events now always follow the last red event, even if we swap the last two red events:

![](https://d2sazdeahkz1yk.cloudfront.net/images/304-3.png)

24:50 However, as we move events around, we get an error as soon as the number of ticks changes. The `ForEach` view needs the range to be constant. So we pull the number of ticks out to a variable, and we use that variable as an ID for the `ForEach` so that it gets redrawn when the number of ticks changes:

```swift
struct TimelineView: View {
    @Binding var events: [Event]
    var duration: TimeInterval

    var body: some View {
        GeometryReader { proxy in
            let numberOfTicks = Int(duration.rounded(.up))
            ZStack(alignment: .leading) {
                Rectangle()
                    .fill(Color.secondary)
                    .frame(height: 1)
                ForEach(0..<numberOfTicks) { tick in
                    Rectangle()
                        .frame(width: 1)
                        .foregroundColor(.secondary)
                        .alignmentGuide(.leading) { dim in
                            let relativeTime = CGFloat(tick) / duration
                            return -(proxy.size.width-30) * relativeTime
                        }
                }
                .id(numberOfTicks)
                .offset(x: 15)
                ForEach($events) { $event in
                    EventNode(event: $event, secondsPerPoint: duration/(proxy.size.width - 30))
                        .alignmentGuide(.leading) { dim in
                            let relativeTime = event.time / duration
                            return -(proxy.size.width-30) * relativeTime
                        }
                        .help("\(event.time)")
                }
            }
        }
        .frame(height: 30)
    }
}
```

25:58 There are a few things we still want to do. For example, it'd be interesting to see some algorithms that combine different values, such as `zip` and `combineLatest`. Let's look at that next time.
