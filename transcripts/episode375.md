00:06 Last week, we created an infinitely scrolling marquee view. Today, we want to introduce some interactivity to this view — using a drag gesture, we want to be able to stop the scrolling and to move the marquee's content around.

## Fixing a Bug

00:27 But first of all, we want to fix some weird behavior. Currently, when the content wraps, there's a subtle stutter visible. We can exaggerate this effect by putting in more items and increasing the speed. To do so, we wrap the marquee view in a `VStack` with sliders for the velocity and number of items:

```swift
struct ContentView: View {
    @State var velocity: CGFloat = 50
    @State var numberOfItems: Double = 5
    
    var body: some View {
        VStack {
            Slider(value: $velocity, in: -300...300, label: { Text("Velocity") })
            Slider(value: $numberOfItems, in: 1...20, label: { Text("Number Of Items") })

            Marquee(velocity: velocity) {
                ForEach(Array(0..<(Int(numberOfItems))), id: \.self) { i in
                    Text("Item \(i)")
                        .padding()
                        .foregroundColor(.white)
                        .background {
                            Capsule()
                                .fill(.blue)
                        }
                }
            }
        }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/375-1.png)

02:30 The first thing we see is that the slider sits at a weird position. This layout is caused by the marquee's outer frame, whose maximum width is set to `.infinity`. We did that to make the view accept the proposed width, which is the window's width in this case. And it's tricky, but if the frame's content view is larger than the proposed width, it'll take the content's width. To make the frame accept any proposed width, we also have to set a minimum width of zero:

```swift
struct Marquee<Content: View>: View {
    // ...
    var body: some View {
        TimelineView(.animation) { context in
            // ...
        }
        .onAppear { startDate = .now }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .measureWidth { containerWidth = $0 }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/375-2.png)

03:08 Now the marquee view is exactly as wide as the window, and its scrolling content is wider. When we use the sliders to increase the velocity and add more items, we can see a clear jump when the offset of the marquee's content is reset.

03:42 We didn't see this jump when we ran the app on iOS, so we thought it had to be some bug in the macOS implementation that the size we measured using `measureWidth` was different from what we saw onscreen. It took us a while to figure out what caused this difference, but the fix is actually quite simple. In `measureWidth`, where we call `onChange(of:)` with the measured width, we should be using the new value, i.e. the one that's passed into the closure as a parameter, instead of capturing the `width` variable:

```swift
extension View {
    func measureWidth(_ onChange: @escaping (CGFloat) -> ()) -> some View {
        background {
            GeometryReader { proxy in
                let width = proxy.size.width
                Color.clear
                    .onAppear {
                        onChange(width)
                    }
                    .onChange(of: width) {
                        onChange($0)
                    }
            }
        }
    }
}
```

04:31 We're using the old version of `onChange` from before iOS 17, which calls the original closure with the `width` value that's captured the first time the closure runs. To get the correct value after the change, we should use the closure's parameter. There's a new version of `onChange` that takes a closure without any parameters, and this version calls the new closure. Had we used that version, we would've avoided this bug.

05:41 And the reason we didn't see this issue on iOS is because `onChange` is never called. On that platform, our window size doesn't change, so the width used in `onAppear` is already the correct one.

## Refactoring

05:57 Let's move on to the drag gesture. The first thing we could do is stop the animation while a drag is happening. This sounds simple, but it's already quite difficult because we're computing the content's offset from the current time and the start date. To pause the scroll, we could store the current offset the moment the drag gesture starts and reset the start date and add the stored offset when the drag is released. But then we'd still get in trouble later when we want to modify the velocity over time. In short, the current approach of computing the position based on the current time feels messy when we want more than a linear, continuous scroll.

07:10 A more suitable approach is to compute the change to the previous frame for every tick. We can update our view based on how much time has elapsed since the previous tick. That way, it should be as simple as checking a Boolean to pause and resume scrolling.

07:48 So let's first switch to this tick-based updating style. We replace the `startDate` property with a `previousTick` date. And instead of the `offset` method that returns an offset, we write a `tick` method that updates an offset property. Inside this method, we compute the interval between `previousTick` and the passed-in `time`. At the end of the method, we assign `time` to `previousTick` so that we can use it the next time the method is called:

```swift
struct Marquee<Content: View>: View {
    var velocity: Double = 50
    var spacing: CGFloat = 10
    @ViewBuilder var content: Content
    @State private var previousTick = Date.now
    @State private var contentWidth: CGFloat? = nil
    @State private var containerWidth: CGFloat? = nil
    @State private var offset: CGFloat = 0

    func tick(at time: Date) {
        let delta = time.timeIntervalSince(previousTick)
        defer { previousTick = time }
        


    }

    var body: some View {
        // ...
    }
}
```

09:24 Now we can modify our offset based on the `delta` time and the velocity:

```swift
struct Marquee<Content: View>: View {
    var velocity: Double = 50
    var spacing: CGFloat = 10
    @ViewBuilder var content: Content
    @State private var previousTick = Date.now
    @State private var contentWidth: CGFloat? = nil
    @State private var containerWidth: CGFloat? = nil
    @State private var offset: CGFloat = 0

    func tick(at time: Date) {
        let delta = time.timeIntervalSince(previousTick)
        defer { previousTick = time }
        offset -= delta * velocity
        if let c = contentWidth {
            offset.formTruncatingRemainder(dividingBy: c + spacing)
        }
    }

    var body: some View {
        // ...
    }
}
```

10:27 We call `tick` inside the timeline view's closure when the context's date changes:

```swift
struct Marquee<Content: View>: View {
    // ...

    var body: some View {
        TimelineView(.animation) { context in
            HStack(spacing: spacing) {
                // ...
            }
            .offset(x: offset)
            .fixedSize()
            .onChange(of: context.date) { newDate in
                tick(at: newDate)
            }
        }
        .onAppear { previousTick = .now }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .measureWidth { containerWidth = $0 }
    }
}
```

11:35 The marquee scrolls like it did before, but it should now be straightforward to pause the updates to `offset` while a drag gesture is happening.

## Adding a Drag Gesture

11:51 We add a computed property to define the drag gesture, and we add the gesture to the view. We set the gesture's minimum distance to zero so that it's recognized as soon as a touch happens. In the `onChanged` and `onEnded` closures, we update a Boolean state variable, `dragging`:

```swift
struct Marquee<Content: View>: View {
    // ...

    var body: some View {
        TimelineView(.animation) { context in
            // ...
        }
        // ...
        .gesture(dragGesture)
    }

    @State private var dragging = false

    var dragGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { _ in
                dragging = true
            }.onEnded { _ in
                dragging = false
            }
    }
}
```

12:45 In `tick`, we check that there's no active drag gesture before we update the `offset`:

```swift
struct Marquee<Content: View>: View {
    // ...

    func tick(at time: Date) {
        let delta = time.timeIntervalSince(previousTick)
        defer { previousTick = time }
        if !dragging {
            offset -= delta * velocity
            if let c = contentWidth {
                offset.formTruncatingRemainder(dividingBy: c + spacing)
            }
        }
    }

    // ...
}
```

13:14 The marquee now stops scrolling when we touch it, and it resumes when we let go.

13:26 Next, we want to apply the gesture's translation to the offset so that we can manually scroll the marquee's content by dragging it around. The challenge is that the gesture reports its total translation that has occurred since the start of the gesture, and if we add that to the offset in `tick`, it'll compound with each tick, which isn't what we want. We want to either increment the offset with the difference in translation since the previous tick, or store the offset when the drag starts and compute the absolute offset by adding the gesture's translation to that stored offset.

14:26 Let's do the latter. We convert the `dragging` Boolean into an optional `dragStartOffset` property. We assign the current offset to it in the gesture's `onChanged` handler. In `onEnded`, we reset `dragStartOffset` to `nil`:

```swift
struct Marquee<Content: View>: View {
    // ...

    @State private var dragStartOffset: CGFloat? = nil

    var dragGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if dragStartOffset == nil {
                    dragStartOffset = offset
                }
            }.onEnded { value in
                dragStartOffset = nil
            }
    }
}
```

14:53 In `tick`, we should now check if `dragStartOffset` is `nil` to determine whether or not there's a drag gesture in progress:

```swift
struct Marquee<Content: View>: View {
    // ...

    func tick(at time: Date) {
        let delta = time.timeIntervalSince(previousTick)
        defer { previousTick = time }
        if dragStartOffset != nil {
            offset -= delta * velocity
            if let c = contentWidth {
                offset.formTruncatingRemainder(dividingBy: c + spacing)
            }
        }
    }

    // ...
}
```

15:02 The marquee behaves like it did before: it stops scrolling for as long we tap down on it. Next, we also store the gesture's translation in a state property so that we can use it to offset the marquee's content while a drag is happening:

```swift
struct Marquee<Content: View>: View {
    // ...

    var body: some View {
        TimelineView(.animation) { context in
            HStack(spacing: spacing) {
                // ...
            }
            .offset(x: dragStartOffset != nil ? dragStartOffset! + dragTranslation : offset)
            .fixedSize()
            .onChange(of: context.date) { newDate in
                tick(at: newDate)
            }
        }
        // ...
    }

    @State private var dragStartOffset: CGFloat? = nil
    @State private var dragTranslation: CGFloat = 0

    var dragGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if dragStartOffset == nil {
                    dragStartOffset = offset
                }
                dragTranslation = value.translation.width
            }.onEnded { value in
                dragStartOffset = nil
            }
    }
}
```

17:05 At the end of the gesture, we again add `dragStartOffset` and `dragTranslation`, and we assign the result to `offset` to let the content resume scrolling from the position where the drag ended:

```swift
struct Marquee<Content: View>: View {
    // ...

    @State private var dragStartOffset: CGFloat? = nil
    @State private var dragTranslation: CGFloat = 0

    var dragGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if dragStartOffset == nil {
                    dragStartOffset = offset
                }
                dragTranslation = value.translation.width
            }.onEnded { value in
                offset = dragStartOffset! + value.translation.width
                dragStartOffset = nil
            }
    }
}
```

17:25 We can now manually drag the marquee's content around, but we're bypassing the wrapping logic, so if we drag far enough, we reach the end of the marquee's content and we see empty space.

18:06 To reuse the logic we wrote in `tick`, it'd make sense to always use that method any time we want to modify the offset. That means we should also handle the dragging in there. Since `tick` is automatically called by the timeline view, we don't have to also call it from the drag gesture; we only need to update the drag state properties.

18:48 We remove the ternary operation from the offset modifier, and we simply use `offset` again. In `tick`, we write an if-let statement to handle both cases of when a drag gesture is or isn't happening. The wrapping of the offset is done after this statement so that it works for both cases:

```swift
struct Marquee<Content: View>: View {
    // ...

    func tick(at time: Date) {
        let delta = time.timeIntervalSince(previousTick)
        defer { previousTick = time }
        if let dragStartOffset {
            offset = dragStartOffset + dragTranslation
        } else {
            offset -= delta * velocity
        }
        if let c = contentWidth {
            offset.formTruncatingRemainder(dividingBy: c + spacing)
        }
    }

    var body: some View {
        TimelineView(.animation) { context in
            HStack(spacing: spacing) {
                // ...
            }
            .offset(x: offset)
            .fixedSize()
            .onChange(of: context.date) { newDate in
                tick(at: newDate)
            }
        }
        .onAppear { previousTick = .now }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .measureWidth { containerWidth = $0 }
        .gesture(dragGesture)
    }

    @State private var dragStartOffset: CGFloat? = nil
    @State private var dragTranslation: CGFloat = 0

    var dragGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if dragStartOffset == nil {
                    dragStartOffset = offset
                }
                dragTranslation = value.translation.width
            }.onEnded { value in
                offset = dragStartOffset! + value.translation.width
                dragStartOffset = nil
            }
    }
}
```

19:37 Now we can keep scrolling the marquee's content to the left without seeing any blank space. It feels like a infinite scroll of repeating content, even though, under the hood, we're periodically resetting the offset and moving a bunch of `HStack`s around.

## Scrolling to the Right

20:13 One thing we can still fix today is the blank space we see on the leading side when we drag the content to the right.

20:40 To see what the offset actually is, we overlay a text view displaying the current value of `offset`:

```swift
struct Marquee<Content: View>: View {
    // ...

    var body: some View {
        TimelineView(.animation) { context in
            // ...
        }
        .onAppear { previousTick = .now }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .overlay {
            Text("\(offset)")
                .font(.caption)
                .foregroundColor(.white)
                .background(Color.black)
        }
        .measureWidth { containerWidth = $0 }
        .gesture(dragGesture)
    }

    // ...
}
```

21:18 As the marquee scrolls, the offset is always negative, counting down the further to the left it scrolls. When the content wraps, the offset is reset to (around) zero:

![](https://d2sazdeahkz1yk.cloudfront.net/images/375-3.png)

21:29 But when we drag the content to the right, the offset becomes a positive number. We can prevent this from happening by decrementing the offset by the content width whenever `offset` is larger than zero:

```swift
struct Marquee<Content: View>: View {
    // ...

    func tick(at time: Date) {
        let delta = time.timeIntervalSince(previousTick)
        defer { previousTick = time }
        if let dragStartOffset {
            offset = dragStartOffset + dragTranslation
        } else {
            offset -= delta * velocity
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

22:01 Now we can drag the marquee in either direction or set the velocity to any positive or negative value, but we never see blank space.

22:51 In the next episode, we'd like to take the velocity of the drag gesture into account when we switch back to the automatic scrolling. Currently, the marquee abruptly stops when we release the drag, and then it resumes scrolling at the predefined velocity. But if the velocity of the marquee gradually changes from the drag gesture to its target velocity, it'll feel much more natural.
