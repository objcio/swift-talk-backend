00:06 We've spent two episodes building the infrastructure of our keyframe animation timeline, and now it's finally time to run our animations in a `TimelineView`.

## KeyframeAnimator

00:23 But first, let's go back to our `ContentView`, where we showed how to do keyframe animations with pure SwiftUI. There are actually two different ways we can build up our animations. We already saw the `.keyframeAnimator` method, which lets us apply modifiers to animate a view. The other variant is the `KeyframeAnimator` view, which takes an entire view as its content view:

```swift
struct ContentView: View {
    @State private var shakes = 0
    
    var body: some View {
        VStack {
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundStyle(.tint)
            Text("Hello, world!")
            KeyframeAnimator(initialValue: ShakeData(), trigger: shakes, content: { value in
                Button("Shake") {
                    shakes += 1
                }
                .offset(x: value.offset)
                .rotationEffect(value.rotation)
            }, keyframes: { _ in
                KeyframeTrack(\.offset) {
                    CubicKeyframe(-30, duration: 0.5)
                    CubicKeyframe(30, duration: 1)
                    CubicKeyframe(0, duration: 0.5)
                }
                KeyframeTrack(\.rotation) {
                    CubicKeyframe(.degrees(30), duration: 1)
                    CubicKeyframe(.zero, duration: 1)
                }
            })
        }
        .padding()
    }
}
```

01:23 It can be expensive to run this with the keyframes being defined in the view's body, because it means they get constructed over and over again, in every animation frame — but it works.

01:49 Let's try to replicate this API. We add a copy of the animated view that uses our own version of the animator. Since we haven't yet implemented cubic keyframes, we use linear keyframes for both views to compare our animation to SwiftUI's animation:

```swift
struct ContentView: View {
    @State private var shakes = 0

    var body: some View {
        VStack {
            KeyframeAnimator(initialValue: ShakeData(), trigger: shakes, content: { value in
                Button("Shake") {
                    shakes += 1
                }
                .offset(x: value.offset)
                .rotationEffect(value.rotation)
            }, keyframes: { _ in
                KeyframeTrack(\.offset) {
                    LinearKeyframe(-30, duration: 0.5)
                    LinearKeyframe(30, duration: 1)
                    LinearKeyframe(0, duration: 0.5)
                }
                KeyframeTrack(\.rotation) {
                    LinearKeyframe(.degrees(30), duration: 1)
                    LinearKeyframe(.zero, duration: 1)
                }
            })
            MyKeyframeAnimator(initialValue: ShakeData(), trigger: shakes, content: { value in
                Button("Shake") {
                    shakes += 1
                }
                .offset(x: value.offset)
                .rotationEffect(value.rotation)
            }, keyframes: [
                MyKeyframeTrack(\ShakeData.offset, [
                    MyLinearKeyframe(-30, duration: 0.5),
                    MyLinearKeyframe(30, duration: 1),
                    MyLinearKeyframe(0, duration: 0.5),
                ]),
                MyKeyframeTrack(\.rotation, [
                    MyLinearKeyframe(Angle.degrees(30), duration: 1),
                    MyLinearKeyframe(Angle.zero, duration: 1)
                ])
            ])
        }
        .padding()
    }
}
```

## MyKeyframeAnimator

02:58 Let's create the `MyKeyframeAnimator` view. It needs properties for an initial value, a trigger, a content view, and an array of keyframe tracks. The trigger value needs to be `Equatable`, so that we can use it with `onChange(of:)`:

```swift
struct MyKeyframeAnimator<Root, Trigger: Equatable, Content: View>: View {
    var initialValue: Root
    var trigger: Trigger
    @ViewBuilder var content: (Root) -> Content
    var keyframes: [any MyKeyframeTracks<Root>]

    var body: some View {
        content(initialValue)
    }
}
```

04:38 To remove the parameter labels, we add a custom initializer to `MyKeyframeTrack`:

```swift
struct MyKeyframeTrack<Root, Value: Animatable>: MyKeyframeTracks {
    var keyPath: WritableKeyPath<Root, Value>
    var keyframes: [any MyKeyframes<Value>]

    init(_ keyPath: WritableKeyPath<Root, Value>, _ keyframes: [any MyKeyframes<Value>]) {
        self.keyPath = keyPath
        self.keyframes = keyframes
    }
    // ...
}
```

06:18 We also add initializers to our two keyframe types so that they match the APIs of SwiftUI:

```swift
struct MyLinearKeyframe<Value: Animatable>: MyKeyframes {
    var to: Value
    var duration: TimeInterval

    init(_ to: Value, duration: TimeInterval) {
        self.to = to
        self.duration = duration
    }

    // ...
}

struct MyMoveKeyframe<Value: Animatable>: MyKeyframes {
    var to: Value
    var duration: TimeInterval

    init(_ to: Value, duration: TimeInterval) {
        self.to = to
        self.duration = duration
    }
    // ...
}
```

06:31 Our code now compiles, but nothing happens if we run it, because the animator view only ever uses `initialValue` to construct its content view.

06:45 To start animating, we add a `TimelineView` that runs on an animation schedule to the body of `MyKeyframeAnimator`. This timeline view executes its content closure 60 times per second, or whatever the display's refresh rate is. The closure receives a `context` parameter from which we can get the current time:

```swift
struct MyKeyframeAnimator<Root, Trigger: Equatable, Content: View>: View {
    var initialValue: Root
    var trigger: Trigger
    @ViewBuilder var content: (Root) -> Content
    var keyframes: [any MyKeyframeTracks<Root>]

    var body: some View {
        TimelineView(.animation) { context in

        }
    }
}
```

07:44 We construct a `MyKeyframeTimeline` from the `initialValue` and the `keyframes` tracks in a computed property — which is an inefficient place to do so because it means the timeline gets reconstructed for every update, but it'll do for now:

```swift
struct MyKeyframeAnimator<Root, Trigger: Equatable, Content: View>: View {
    var initialValue: Root
    var trigger: Trigger
    @ViewBuilder var content: (Root) -> Content
    var keyframes: [any MyKeyframeTracks<Root>]

    var timeline: MyKeyframeTimeline<Root> {
        MyKeyframeTimeline(initialValue: initialValue, tracks: keyframes)
    }

    var body: some View {
        TimelineView(.animation) { context in

        }
    }
}
```

08:42 To get an interpolated value from the timeline, we need to know how far along we are since the start of the animation. The animation should start when the trigger value changes. So, we pass this value to an `onChange(of:)` call, along with a `perform` closure that stores the current time in a `startDate` state property:

```swift
struct MyKeyframeAnimator<Root, Trigger: Equatable, Content: View>: View {
    var initialValue: Root
    var trigger: Trigger
    @ViewBuilder var content: (Root) -> Content
    var keyframes: [any MyKeyframeTracks<Root>]

    @State private var startDate: Date? = nil

    var timeline: MyKeyframeTimeline<Root> {
        MyKeyframeTimeline(initialValue: initialValue, tracks: keyframes)
    }

    var body: some View {
        TimelineView(.animation) { context in

        }
        .onChange(of: trigger) { _, _ in
            startDate = Date()
        }
    }
}
```

10:02 We add a method to get the value for the animation's time from the timeline.  The animation time is the difference between `startDate` — if it's non-`nil` — and the current time, which we get from the `date` property of the timeline view's context. If `startDate` is `nil`, then we can just use `initialValue` to construct the content view:

```swift
struct MyKeyframeAnimator<Root, Trigger: Equatable, Content: View>: View {
    var initialValue: Root
    var trigger: Trigger
    @ViewBuilder var content: (Root) -> Content
    var keyframes: [any MyKeyframeTracks<Root>]

    @State private var startDate: Date? = nil

    var timeline: MyKeyframeTimeline<Root> {
        MyKeyframeTimeline(initialValue: initialValue, tracks: keyframes)
    }

    func value(for date: Date) -> Root {
        guard let s = startDate else { return initialValue }
        return timeline.value(at: date.timeIntervalSince(s))
    }

    var body: some View {
        TimelineView(.animation) { context in
            let value = value(for: context.date)
            content(value)
        }
        .onChange(of: trigger) { _, _ in
            startDate = Date()
        }
    }
}
```

13:26 When we run this in the simulator and tap either button, both buttons animate because they use the same trigger value. Additionally, the animations look very similar.

13:38 To get a closer look, we can also place the two buttons on top of each other in a `ZStack`. Now we can see that there might be some minor differences in timing due to rounding errors, but it looks pretty good anyway.

## Suspending the Animation

14:18 We can't see this onscreen, but the animation runs indefinitely — whether or not we have a `startDate`, and whether or not we're past the duration of the animation. This is obviously very inefficient, because the timeline view's content view is being reconstructed all the time. We should fix this by finding a way to pause the animation.

14:40 We can see that the timeline view keeps updating if we print, for example, the current `date`. We'll see a continuous print output:

```swift
struct MyKeyframeAnimator<Root, Trigger: Equatable, Content: View>: View {
    // ...

    var body: some View {
        TimelineView(.animation(paused: suspended)) { context in
            let _ = print(content.date)
            let value = value(for: context.date)
            content(value)
        }
    }
}
```

15:28 The timeline view shouldn't immediately run, but it should wait for the trigger to change. We can create a computed property, `isPaused`, that returns `true` while the `startDate` property is still `nil`:

```swift
struct MyKeyframeAnimator<Root, Trigger: Equatable, Content: View>: View {
    // ...

    @State private var startDate: Date? = nil

    // ...

    var isPaused: Bool {
        if startDate == nil { return true }

        return false
    }

    var body: some View {
        TimelineView(.animation(paused: isPaused)) { context in
            let _ = print(content.now)
            let value = value(for: context.date)
            content(value)
        }
        .onChange(of: trigger) { _, _ in
            startDate = Date()
        }
    }
}
```

15:58 The `Animation` value passed to the timeline view can also take a `paused` parameter. If we pass `isPaused` to it, the timeline view waits with updating (after its first execution) until the first trigger.

16:15 We now receive a single print when the view is first created, and no other prints until the trigger changes. From the moment the timeline view is unpaused, it never stops again.

16:49 But we want the updating to stop when we've gone past the duration of the timeline. For this, we turn `isPaused` into a function that receives the current time, and we let it return `false` if enough time has passed:

```swift
struct MyKeyframeAnimator<Root, Trigger: Equatable, Content: View>: View {
    // ...

    func isPaused(_ date: Date) -> Bool {
        guard let s = startDate else { return true }
        let time = date.timeIntervalSince(s)
        if time > timeline.duration { return true }
        return false
    }

    // ...
}
```

18:32 The timeline now needs a `duration` property whose value we can compute by mapping the tracks to their durations, and by taking the maximum duration from those. Or, if there are no tracks, we return `0` as the duration:

```swift
struct MyKeyframeTimeline<Root> {
    var initialValue: Root
    var tracks: [any MyKeyframeTracks<Root>]

    var duration: TimeInterval {
        tracks.map { $0.duration }.max() ?? 0
    }

    // ...
}
```

19:33 In `MyKeyframeTrack`, we compute the track's duration by adding up the durations of the keyframes:

```swift
struct MyKeyframeTrack<Root, Value: Animatable>: MyKeyframeTracks {
    var keyPath: WritableKeyPath<Root, Value>
    var keyframes: [any MyKeyframes<Value>]

    // ...

    var duration: TimeInterval {
        keyframes.reduce(0, { $0 + $1.duration })
    }

    // ...
}
```

20:04 This compiles and runs, but it doesn't pause the timeline view after the animation, because the body of `MyKeyframeAnimator` isn't reexecuted until we change any of its state.

20:35 We need to determine whether or not the animation should be paused from within the timeline view's content closure, because that's the closure that keeps being called. Whenever the result of `isPaused` changes, we update a state property. And then we use the value of this state property to suspend the timeline view:

```swift
struct MyKeyframeAnimator<Root, Trigger: Equatable, Content: View>: View {
    var initialValue: Root
    var trigger: Trigger
    @ViewBuilder var content: (Root) -> Content
    var keyframes: [any MyKeyframeTracks<Root>]

    @State private var startDate: Date? = nil
    @State private var suspended = true

    var timeline: MyKeyframeTimeline<Root> {
        MyKeyframeTimeline(initialValue: initialValue, tracks: keyframes)
    }

    func value(for date: Date) -> Root {
        guard let s = startDate else { return initialValue }
        return timeline.value(at: date.timeIntervalSince(s))
    }

    func isPaused(_ date: Date) -> Bool {
        guard let s = startDate else { return true }
        let time = date.timeIntervalSince(s)
        if time > timeline.duration { return true }
        return false
    }

    var body: some View {
        TimelineView(.animation(paused: suspended)) { context in
            let _ = print(Date.now.timeIntervalSince1970)
            let value = value(for: context.date)
            content(value)
                .onChange(of: isPaused(context.date)) { _, newValue in
                    suspended = newValue
                }
        }
        .onChange(of: trigger) { _, _ in
            startDate = Date()
            suspended = false
        }
    }
}
```

22:33 Now we stop getting prints after the animation ends, which means the timeline view actually stops updating at the appropriate time.

## Possible Improvements

22:51 Another thing we could improve is how we handle interrupted animations; if we change the trigger in the middle of the animation, we should capture the current value of the timeline and use that as the initial value for the next animation. This is how keyframe animations should work, according to the documentation.

23:18 The same holds true when the animation runs to its end: if the trigger changes again after that, we should use the timeline's last value as the initial value for the next animation. That way, the animation doesn't jump back to its original state before playing, but it'll continue from the end state of the previous animation.

23:39 Finally, we haven't talked much about cubic keyframes, which use Bézier curves to interpolate between key frames. Defining the cubic keyframe itself is easy, but making the timeline handle them correctly requires a lot of math. For example, to create a smooth curve when a linear and cubic keyframe are combined, we need to transition from the end velocity of the first keyframe to the start velocity of the second one. But that's a topic for another time.
