00:06 Today, we'll try to run a real async algorithm and visualize the results using last week's timeline view. The algorithm expects an async stream, so our first challenge is to turn an array of `Event` values into such a stream, using each value's `time` property to pass the event into the stream at the right time.

## Creating Async Streams

01:02 We extend `Array` with a method that produces an `AsyncStream` of events. Inside the stream's initialization closure, we use scheduled timers to precisely yield the events at their specified times. After yielding the array's last event, we call `finish` on the stream's continuation:

```swift
extension Array where Element == Event {
    func stream() -> AsyncStream<Event> {
        AsyncStream { cont in
            for event in self {
                Timer.scheduledTimer(withTimeInterval: event.time, repeats: false) { _ in
                    cont.yield(event)
                    if event == last {
                        cont.finish()
                    }
                }
            }
        }
    }
}
```

## Results Timeline

03:13 Now we should be able to convert our two sample arrays into streams and pass those into the `merge` operator. We add a third timeline to `ContentView` to show the results of merging the streams, which we get from a state property. And as long as the state property is still empty — i.e. while the async merge operation is in progress — we lower the opacity of the timeline:

```swift
struct ContentView: View {
    @State var result: [Event]? = nil
    
    var duration: TimeInterval {
        max(sampleInt.last!.time, sampleString.last!.time)
    }
    
    var body: some View {
        VStack {
            TimelineView(events: sampleInt, duration: duration)
            TimelineView(events: sampleString, duration: duration)
            TimelineView(events: result ?? [], duration: duration)
                .opacity(result == nil ? 0.5 : 1)
        }
        .padding(20)
    }
}
```

04:52 We start computing the results in a task:

```swift
struct ContentView: View {
    @State var result: [Event]? = nil
    
    // ...
    
    var body: some View {
        VStack {
            TimelineView(events: sampleInt, duration: duration)
            TimelineView(events: sampleString, duration: duration)
            TimelineView(events: result ?? [], duration: duration)
                .opacity(result == nil ? 0.5 : 1)
        }
        .padding(20)
        .task {
            result = await runMerge(sampleInt, sampleString)
        }
    }
}
```

## Running merge

05:18 The `merge` operator expects two parameters that are both `Sendable` and `AsyncSequence`. The async streams we create from the sample arrays conform to those requirements. The return value of `merge` is itself an async sequence, which we can consume using a for-await loop. Within this loop, we append each value to a result array:

```swift
func runMerge(_ events1: [Event], _ events2: [Event]) async -> [Event] {
    var result: [Event] = []
    let merged = merge(events1.stream(), events2.stream())
    for await event in merged {
        result.append(event)
    }
    return result
}
```

07:43 We get a warning saying `AsyncStream<Event>.Iterator` doesn't conform to the `Sendable` protocol. In other words, even though the async stream itself is sendable, its iterator is not. We could try to conform it ourselves: make it sendable by isolating the state of the iterator to an actor. This means we'd have to create our own iterator type. But for the time being, we can ignore the warning and try to get some results on the screen first.

08:26 When we run the app, nothing appears on the third timeline after ten seconds, which is how long it would take to dispatch the last events of the two sample arrays. This is a tricky issue we can spend a long time debugging, but it turns out the timers used in the `AsyncStream` need to be scheduled on the main thread. By marking the `stream` method with `@MainActor`, it'll always be executed on the main thread:

```swift
extension Array where Element == Event {
    @MainActor
    func stream() -> AsyncStream<Event> {
        AsyncStream { cont in
            for event in self {
                Timer.scheduledTimer(withTimeInterval: event.time, repeats: false) { _ in
                    cont.yield(event)
                    if event == last {
                        cont.finish()
                    }
                }
            }
        }
    }
}
```

09:14 This makes `stream` async, which means we have to call it using `await`. But rather than adding `await` to both calls, we can write it just once, before the `merge` call:

```swift
func runMerge(_ events1: [Event], _ events2: [Event]) async -> [Event] {
    var result: [Event] = []
    let merged = await merge(events1.stream(), events2.stream())
    for await event in merged {
        result.append(event)
    }
    return result
}
```

## Speeding Up

09:26 Now the third timeline appears after 10 seconds, which is when the last event is received. We can make this a lot quicker by scaling the time in which we yield events, even though we might lose some precision doing this:

```swift
extension Array where Element == Event {
    @MainActor
    func stream() -> AsyncStream<Event> {
        AsyncStream { cont in
            for event in self {
                Timer.scheduledTimer(withTimeInterval: event.time/10, repeats: false) { _ in
                    cont.yield(event)
                    if event == last {
                        cont.finish()
                    }
                }
            }
        }
    }
}
```

09:55 The Swift Async Algorithms package provides an `Array` initializer that takes an async sequence. By using this initializer, we can simplify `runMerge`:

```swift
func runMerge(_ events1: [Event], _ events2: [Event]) async -> [Event] {
    let merged = await merge(events1.stream(), events2.stream())
    return await Array(merged)
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/303-1.png)

10:27 The results timeline shows the combined events from both arrays. It's easy to see where each event comes from by its color and its value label. Next, we'll add some sort of split view to choose operators other than `merge` — e.g. `zip` — and we'll make the timeline interactive to manipulate the input streams.
