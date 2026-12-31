00:06 Today, we'll update our marquee view to use the velocity from a drag gesture. We'll also try to clean things up because our view is becoming too large.

## Smooth Velocity Changes

00:18 Currently, we completely ignore the drag velocity; when a drag gesture ends, the marquee jumps right back to scrolling its content at the predefined velocity. We want to turn this into a smooth transition.

00:31 Let's start by adding a state property, `currentVelocity`. We'll ramp this value up or down, depending on the target velocity. We rename the `velocity` property to `targetVelocity`:

```swift
struct Marquee<Content: View>: View {
    var targetVelocity: Double = 50
    var spacing: CGFloat = 10
    @ViewBuilder var content: Content
    @State private var previousTick = Date.now
    @State private var contentWidth: CGFloat? = nil
    @State private var containerWidth: CGFloat? = nil
    @State private var offset: CGFloat = 0
    @State private var dragStartOffset: CGFloat? = nil
    @State private var dragTranslation: CGFloat = 0
    @State private var currentVelocity: CGFloat = 0

    func tick(at time: Date) {
        let delta = time.timeIntervalSince(previousTick)
        defer { previousTick = time }
        if let dragStartOffset {
            offset = dragStartOffset + dragTranslation
        } else {
            offset -= delta * currentVelocity
        }
        if let c = contentWidth {
            offset.formTruncatingRemainder(dividingBy: c + spacing)
            while offset > 0 {
                offset -= c + spacing
            }

        }
    }

    // ...
}
```

We pass the target velocity in from `ContentView` to specify how fast the marquee should scroll if nobody interacts with it:

```swift
struct ContentView: View {
    @State var velocity: CGFloat = 50
    @State var numberOfItems: Double = 5
    
    var body: some View {
        VStack {
            Slider(value: $velocity, in: -300...300, label: { Text("Velocity") })
            Slider(value: $numberOfItems, in: 1...20, label: { Text("Number Of Items") })

            Marquee(targetVelocity: velocity) {
                // ...
            }
        }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
    }
}
```

01:37 We set `currentVelocity` to the drag velocity in the gesture's `onEnded` closure:

```swift
struct Marquee<Content: View>: View {
    // ...

    var dragGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if dragStartOffset == nil {
                    dragStartOffset = offset
                }
                dragTranslation = value.translation.width
            }
            .onEnded { value in
                offset = dragStartOffset! + value.translation.width
                dragStartOffset = nil
                currentVelocity = value.velocity.width
            }
    }
}
```

02:21 Now we can give the marquee a flick, and it'll keep scrolling indefinitely at the gesture's velocity. The next step is to gradually slow down (or speed up) until we reach the target velocity. That way, the marquee will decelerate after we give it a fast spin or accelerate after a very slow drag.

02:51 In our `tick` method, we can make the current velocity approach the target velocity in small increments. We'll do this in a fairly simple way, rather than spending a lot of time trying to, say, mimic the behavior of `ScrollView`. We just add a portion of the difference with the target velocity multiplied by `delta`, i.e. the amount of time that has passed since the last tick:

```swift
struct Marquee<Content: View>: View {
    var targetVelocity: Double = 50
    var spacing: CGFloat = 10
    @ViewBuilder var content: Content
    @State private var previousTick = Date.now
    @State private var contentWidth: CGFloat? = nil
    @State private var containerWidth: CGFloat? = nil
    @State private var offset: CGFloat = 0
    @State private var dragStartOffset: CGFloat? = nil
    @State private var dragTranslation: CGFloat = 0
    @State private var currentVelocity: CGFloat = 0

    func tick(at time: Date) {
        let delta = time.timeIntervalSince(previousTick)
        defer { previousTick = time }
        currentVelocity += (targetVelocity - currentVelocity) * delta
        if let dragStartOffset {
            offset = dragStartOffset + dragTranslation
        } else {
            offset -= delta * currentVelocity
        }
        if let c = contentWidth {
            offset.formTruncatingRemainder(dividingBy: c + spacing)
            while offset > 0 {
                offset -= c + spacing
            }
        }
    }

    // ...
}
```

04:29 This moves the current velocity toward the target velocity with a smooth curve, because the difference between the target and current velocities becomes smaller and smaller, and therefore the increments we add get smaller and smaller. In theory, the current velocity never reaches the target, but we won't notice that.

05:39 We display the current velocity in the overlay previously used for the offset:

```swift
// ...
.overlay {
    Text("\(currentVelocity)")
        .font(.caption)
        .foregroundColor(.white)
        .background(Color.black)
}
// ...
```

06:02 When we run the app, we can see that the marquee's velocity slowly goes from zero to 50 points per second. When we move the slider, the velocity gradually changes to the new value. This behavior feels more natural than the instant changes in velocity we saw before.

06:34 If we grab the marquee's content and throw it, the marquee decelerates back to the target velocity. We can play around with how fast the velocity is changed by multiplying the velocity increments. A factor of three makes the marquee accelerate or decelerate much faster, and that seems like a good speed:

```swift
currentVelocity += (targetVelocity - currentVelocity) * delta * 3
```

## Cleaning Up

08:14 Let's do some cleanup next. `Marquee` has a ton of state properties, and we could pull these out into a model struct. We also move the `tick` method into this struct:

```swift
struct MarqueeModel {
    var contentWidth: CGFloat? = nil
    var offset: CGFloat = 0
    var dragStartOffset: CGFloat? = nil
    var dragTranslation: CGFloat = 0
    var currentVelocity: CGFloat = 0
    var previousTick: Date = .now

    var targetVelocity: Double
    var spacing: CGFloat

    init(targetVelocity: Double, spacing: CGFloat) {
        self.targetVelocity = targetVelocity
        self.spacing = spacing
    }

    mutating func tick(at time: Date) {
        let delta = time.timeIntervalSince(previousTick)
        defer { previousTick = time }
        currentVelocity += (targetVelocity - currentVelocity) * delta * 3
        if let dragStartOffset {
            offset = dragStartOffset + dragTranslation
        } else {
            offset -= delta * currentVelocity
        }
        if let c = contentWidth {
            offset.formTruncatingRemainder(dividingBy: c + spacing)
            while offset > 0 {
                offset -= c + spacing
            }

        }
    }
}
```

11:09 We add a new state property, `model`, to `Marquee`, and we assign a value of the model struct to it in the view's initializer:

```swift
struct Marquee<Content: View>: View {
    @ViewBuilder var content: Content
    @State private var containerWidth: CGFloat? = nil
    @State private var model: MarqueeModel
    private var targetVelocity: Double
    private var spacing: CGFloat

    init(targetVelocity: Double, spacing: CGFloat = 10, @ViewBuilder content: () -> Content) {
        self.content = content()
        self._model = State(wrappedValue: MarqueeModel(targetVelocity: targetVelocity, spacing: spacing))
        self.targetVelocity = targetVelocity
        self.spacing = spacing
    }

    // ...
}
```

12:08 The tricky thing with configuring a piece of state in the view's initializer is that we have to remember to manually update that state when the view's parameters change. Once the view is onscreen, the initial value of the `model` state property is restored after each update. So, we have to use `onChange` to update the model when either parameter changes:

```swift
struct Marquee<Content: View>: View {
    @ViewBuilder var content: Content
    @State private var containerWidth: CGFloat? = nil
    @State private var model: MarqueeModel
    private var targetVelocity: Double
    private var spacing: CGFloat

    // ...

    var body: some View {
        TimelineView(.animation) { context in
            // ...
        }
        // ...
        .onChange(of: targetVelocity) {
            model.targetVelocity = $0
        }
        .onChange(of: spacing) {
            model.spacing = $0
        }
    }

    var dragGesture: some Gesture {
        // ...
    }
}
```

13:27 We update the rest of the view to use the model's properties:

```swift
struct Marquee<Content: View>: View {
    // ...

    var body: some View {
        TimelineView(.animation) { context in
            HStack(spacing: model.spacing) {
                HStack(spacing: model.spacing) {
                    content
                }
                .measureWidth { model.contentWidth = $0 }
                let contentPlusSpacing = ((model.contentWidth ?? 0) + model.spacing)
                if contentPlusSpacing != 0 {
                    let numberOfInstances = Int(((containerWidth ?? 0) / contentPlusSpacing).rounded(.up))
                    ForEach(Array(0..<numberOfInstances), id: \.self) { _ in
                        content
                    }
                }
            }
            .offset(x: model.offset)
            .fixedSize()
            .onChange(of: context.date) { newDate in
                model.tick(at: newDate)
            }
        }
        .onAppear { model.previousTick = .now }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .overlay {
            Text("\(model.currentVelocity)")
                .font(.caption)
                .foregroundColor(.white)
                .background(Color.black)
        }
        .measureWidth { containerWidth = $0 }
        .gesture(dragGesture)
        .onChange(of: targetVelocity) {
            model.targetVelocity = $0
        }
        .onChange(of: spacing) {
            model.spacing = $0
        }
    }

    // ...
}
```

15:38 We can also move most of the logic from the gesture handlers into the model by adding methods for when the gesture changes or ends:

```swift
struct MarqueeModel {
    // ...

    mutating func dragChanged(_ value: DragGesture.Value) {
        if dragStartOffset == nil {
            dragStartOffset = offset
        }
        dragTranslation = value.translation.width
    }

    mutating func dragEnded(_ value: DragGesture.Value) {
        offset = dragStartOffset! + value.translation.width
        dragStartOffset = nil
        currentVelocity = -value.velocity.width
    }
}

struct Marquee<Content: View>: View {
    // ...

    var dragGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                model.dragChanged(value)
            }.onEnded { value in
                model.dragEnded(value)
            }
    }
}
```

17:16 We remove the velocity overlay from the view. To clean up the code inside the `HStack`, we also pull out the computation of how many extra copies of `content` are needed:

```swift
struct Marquee<Content: View>: View {
    // ...

    var extraContentInstances: Int {
        let contentPlusSpacing = ((model.contentWidth ?? 0) + model.spacing)
        guard contentPlusSpacing != 0 else { return 1 }
        return Int(((containerWidth ?? 0) / contentPlusSpacing).rounded(.up))
    }

    var body: some View {
        TimelineView(.animation) { context in
            HStack(spacing: model.spacing) {
                HStack(spacing: model.spacing) {
                    content
                }
                .measureWidth { model.contentWidth = $0 }
                ForEach(Array(0..<extraContentInstances), id: \.self) { _ in
                    content
                }
            }
            .offset(x: model.offset)
            .fixedSize()
            .onChange(of: context.date) { newDate in
                model.tick(at: newDate)
            }
        }
        // ...
    }

    // ...
}
```

## Future Improvements

21:02 Finally, we notice a warning we receive in the console when we drag the marquee around:

```
onChange(of: CGFloat) action tried to update multiple times per frame.
```

This is a helpful warning, because it tells us something isn't right. In the timeline view's content closure, which gets called on the timeline's schedule, we call `onChange(of:)` with the current date, and in the action closure, we call `model.tick`, which changes the state.

21:45 Because we use the `model` state in the view's body, the view is automatically reexecuted when the state changes. But the timeline view also reexecutes its content view closure with each tick. Next time, we can see if we can refactor this in such a way that the timeline view doesn't rely on any state so that we can avoid unnecessary view executions.

22:36 We'll also look at the marquee's performance in general, because it'd be good to make sure it can run fast enough for the system, i.e. 60 or 120 frames per second.
