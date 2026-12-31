00:06 Today we'll make our particle effect run more efficiently. Last week, we saw that our current approach quickly breaks when we have multiple instances of the effect onscreen; when we tap the button, it takes about a second before the particles start animating, and the animation isn't smooth at all. Creating the particles by animating views in a `ZStack` clearly isn't the way to go, so we want to try using `Canvas` today.

00:46 `Canvas` enables us to draw in immediate mode. And by wrapping it in a timeline view, we can draw at the refresh rate of the display, similar to Core Animation's `CADisplayLink`.

01:13 There are also downsides to drawing in a canvas over animating views — for example, it becomes more difficult to add interaction to the individual particles. But we hopefully gain a more efficient way of drawing the particles.

## Canvas

01:35 To start, we delete the `ZStack` of particles from the `sprayEffect` modifier. Instead, we use a `Canvas`, which we initialize by providing a `renderer` closure and a `symbols` builder. The `symbols` builder lets us pass views into the canvas, so we pass in `self` and we tag it. In the `renderer` closure, we can then find the view by its tag. Because we know it's there, we force unwrap the result from calling `resolveSymbol`:

```swift
extension View {
    func sprayEffect<Trigger: Hashable>(trigger: Trigger) -> some View {
        self.background {
            Canvas { context, size in
                let symbol = context.resolveSymbol(id: "particle")!

            } symbols: {
                self.tag("particle")
            }
        }
    }
}
```

02:19 By resolving the tag, we get a rasterized texture of the view, which we can use to draw all the stars we want. Let's first draw one star at the origin. We also set a frame on the `Canvas` so that we have a larger area to draw in:

```swift
extension View {
    func sprayEffect<Trigger: Hashable>(trigger: Trigger) -> some View {
        self.background {
            Canvas { context, size in
                let symbol = context.resolveSymbol(id: "particle")!
                context.draw(symbol, at: .zero)
            } symbols: {
                self.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
    }
}
```

03:25 We comment out the `ScrollView` and the `ForEach` in `ContentView` so that we just have one copy of our button for now:

```swift
struct ContentView: View {
    @ScaledMetric var dividerHeight = 18
    @State private var trigger = 0
    var body: some View {
//        ScrollView {
//            ForEach(0..<100) { _ in
                VStack {
                    Button(action: {
                        trigger += 1
                    }, label: {
                        HStack {
                            Image(systemName: "star.fill")
                                .sprayEffect(trigger: trigger)
                            Divider()
                                .frame(height: dividerHeight)
                            Text("Favorite")
                        }
                        .contentShape(.rect)
                    })
                }
                .buttonStyle(.link)
                .padding()
//            }
//        }
    }
}
```

## Timeline View

03:42 Of course, the particle effect is still static — we only see a quarter of a star in the top-left corner of the canvas, and it doesn't animate. To add some motion, we need to wrap the canvas in a `TimelineView` that runs on the `.animation` schedule:

```swift
extension View {
    func sprayEffect<Trigger: Hashable>(trigger: Trigger) -> some View {
        self.background {
            TimelineView(.animation) { timelineCtx in
                Canvas { context, size in
                    let symbol = context.resolveSymbol(id: "particle")!
                    context.draw(symbol, at: .zero)
                } symbols: {
                    self.tag("particle")
                }
                .frame(width: 200, height: 200)
            }
        }
    }
}
```

04:39 The timeline context has a `date` property that represents the current point in time needed to render something. To do something with this date, we need a reference date to know how much time has passed since the start of our animation. Because we need a state property to store a start date, we pull our implementation into a view modifier struct:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in

            Canvas { context, size in
                let symbol = context.resolveSymbol(id: "particle")!
                context.draw(symbol, at: .zero)
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
    }
}

extension View {
    func sprayEffect<Trigger: Hashable>(trigger: Trigger) -> some View {
        self.background {
            self.modifier(SprayEffect())
        }
    }
}
```

05:37 We need to pass the `trigger` value into the view modifier so that we can trigger the animation by assigning the current time to `startDate` when `trigger` changes. We make `startDate` optional so that we can avoid rendering anything until a value has been set:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    @State private var startDate: Date? = nil

    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in
            // ...
        }
        .onChange(of: trigger) {
            startDate = .now
        }
    }
}

extension View {
    func sprayEffect<Trigger: Hashable>(trigger: Trigger) -> some View {
        self.background {
            self.modifier(SprayEffect(trigger: trigger))
        }
    }
}
```

07:13 Inside the render closure, we check if `startDate` is non-`nil` before rendering anything. If so, we compare the timeline's date to it to find the current time, or progress, of our animation:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    @State private var startDate: Date? = nil

    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in
            Canvas { context, size in
                guard let sd = startDate else { return }
                let diff = timelineCtx.date.timeIntervalSince(sd)

                // ...
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            startDate = .now
        }
    }
}
```

08:21 The first thing we can try doing with this progress is moving the star 50 pixels per second down and to the right:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    @State private var startDate: Date? = nil

    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in
            Canvas { context, size in
                guard let sd = startDate else { return }
                let diff = timelineCtx.date.timeIntervalSince(sd)
                let symbol = context.resolveSymbol(id: "particle")!
                let offset = CGPoint(x: 50 * diff, y: 50 * diff)
                context.draw(symbol, at: offset)
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            startDate = .now
        }
    }
}
```

08:53 When we tap the button, the star particle moves from the top-left corner of the canvas, diagonally to the bottom-right corner. Or, if we set the Y position of the `offset` to 100 points, the star moves horizontally across the center of the canvas:

```swift
let offset = CGPoint(x: 50 * diff, y: 100)
```

09:18 To make the particle start out in the center of the canvas, we translate the context before drawing into it. This way, we can still draw the symbol at the `.zero` point, but now it appears centered on the original star icon:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    @State private var startDate: Date? = nil

    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in
            Canvas { context, size in
                guard let sd = startDate else { return }
                let diff = timelineCtx.date.timeIntervalSince(sd)
                let symbol = context.resolveSymbol(id: "particle")!
                context.translateBy(x: size.width/2, y: size.height/2)
                let offset = CGPoint(x: 50 * diff, y: 0)
                context.draw(symbol, at: offset)
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            startDate = .now
        }
    }
}

```

10:10 We want the star to move off in a random direction, so we add a state property, `angle`, to which we assign a random value between 0 and 360 degrees. Just like last week, we compute the offset from the angle using the sine and cosine functions:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    @State private var startDate: Date? = nil
    @State private var angle = Angle.degrees(.random(in: 0..<360))

    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in
            Canvas { context, size in
                guard let sd = startDate else { return }
                let diff = timelineCtx.date.timeIntervalSince(sd)
                let symbol = context.resolveSymbol(id: "particle")!
                context.translateBy(x: size.width/2, y: size.height/2)

                let x = cos(angle.radians) * 50 * diff
                let y = sin(angle.radians) * 50 * diff
                let offset = CGPoint(x: x, y: y)
                context.draw(symbol, at: offset)
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            startDate = .now
        }
    }
}
```

11:19 Each time the animation is triggered, we randomize the direction again:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    @State private var startDate: Date? = nil
    @State private var angle = Angle.degrees(.random(in: 0..<360))

    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in
            // ...
        }
        .onChange(of: trigger) {
            startDate = .now
            angle = Angle.degrees(.random(in: 0..<360))
        }
    }
}
```

## Multiple Particles

11:43 Before we can see if the current setup is actually an improvement in efficiency, we need to generate a bunch more stars and also animate their opacity. We change the `angle` state property into an `angles` array. We also add a property to specify the number of particles with a default value of 30. Down in the `onChange(of:)` call, we generate an array of random angles:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    @State private var startDate: Date? = nil
    @State private var angles: [Angle] = []

    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in
            // ...
        }
        .onChange(of: trigger) {
            startDate = .now
            angles = (0..<numberOfParticles).map { _ in .degrees(.random(in: 0..<360))}
        }
    }
}
```

13:16 In the rendering closure, we loop over the array of angles and draw a star symbol for each one:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    @State private var startDate: Date? = nil
    @State private var angles: [Angle] = []

    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in
            Canvas { context, size in
                guard let sd = startDate else { return }
                let diff = timelineCtx.date.timeIntervalSince(sd)
                let symbol = context.resolveSymbol(id: "particle")!
                context.translateBy(x: size.width/2, y: size.height/2)

                for angle in angles {
                    let x = cos(angle.radians) * 50 * diff
                    let y = sin(angle.radians) * 50 * diff
                    let offset = CGPoint(x: x, y: y)
                    context.draw(symbol, at: offset)
                }
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            startDate = .now
            angles = (0..<numberOfParticles).map { _ in .degrees(.random(in: 0..<360))}
        }
    }
}
```

13:55 The stars now fly off, moving indefinitely, and they don't fade out. To add the fading, we add a `duration` property, and we adjust the opacity of the graphics context to fade from 1 to 0 over the course of the animation:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    @State private var startDate: Date? = nil
    @State private var angles: [Angle] = []

    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in
            Canvas { context, size in
                guard let sd = startDate else { return }
                let diff = timelineCtx.date.timeIntervalSince(sd)
                let symbol = context.resolveSymbol(id: "particle")!
                context.translateBy(x: size.width/2, y: size.height/2)
                context.opacity = 1 - diff/duration

                for angle in angles {
                    let x = cos(angle.radians) * 50 * diff
                    let y = sin(angle.radians) * 50 * diff
                    let offset = CGPoint(x: x, y: y)
                    context.draw(symbol, at: offset)
                }
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            startDate = .now
            angles = (0..<numberOfParticles).map { _ in .degrees(.random(in: 0..<360))}
        }
    }
}
```

## Results

15:22 Now let's see if what we did has improved the efficiency. We reenable the two lines that duplicate the button 100 times:

```swift
struct ContentView: View {
    @ScaledMetric var dividerHeight = 18
    @State private var trigger = 0
    var body: some View {
        ScrollView {
            ForEach(0..<100) { _ in
                VStack {
                    Button(action: {
                        trigger += 1
                    }, label: {
                        HStack {
                            Image(systemName: "star.fill")
                                .sprayEffect(trigger: trigger)
                            Divider()
                                .frame(height: dividerHeight)
                            Text("Favorite")
                        }
                        .contentShape(.rect)
                    })
                }
                .buttonStyle(.link)
                .padding()
            }
        }
    }
}
```

15:46 That works much better: the particles appear instantly when we press the button. This is clearly the way to go. But we're not quite done yet.

15:59 One issue is that we never stop rendering after the stars are faded out. We can add a guard statement to prevent drawing if more time than `duration` has passed:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    var duration: TimeInterval = 1.5
    @State private var startDate: Date? = nil
    @State private var angles: [Angle] = []

    func body(content: Content) -> some View {
        TimelineView(.animation) { timelineCtx in
            Canvas { context, size in
                guard let sd = startDate else { return }
                let diff = timelineCtx.date.timeIntervalSince(sd)
                let symbol = context.resolveSymbol(id: "particle")!
                context.translateBy(x: size.width/2, y: size.height/2)
                let progress = diff/duration
                guard progress < 1 else { return }
                context.opacity = 1-progress

                for angle in angles {
                    let x = cos(angle.radians) * 50 * diff
                    let y = sin(angle.radians) * 50 * diff
                    let offset = CGPoint(x: x, y: y)
                    context.draw(symbol, at: offset)
                }
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            startDate = .now
            angles = (0..<numberOfParticles).map { _ in .degrees(.random(in: 0..<360))}
        }
    }
}
```

16:36 Now we stop drawing when the stars are faded out, but the timeline is still running, which means the CPU is still working. It's easy to pause the timeline before we start animation, i.e. when `startDate` is `nil`:

```swift
// ...
TimelineView(.animation(paused: startDate == nil)) { timelineCtx in
// ...
```

17:01 This doesn't mean the timeline will stop after the animation, but it'd be possible to also build that in.

## Next

17:14 We've now replaced our keyframe code with manual angle and coordinate calculations. This is currently still quite readable, but it becomes difficult if we want the particles to move differently, or if we want the stars to fade in over 0.1 second, then stay constant, and then fade out at the end. That's where keyframes really shine.

18:02 Perhaps that's a good goal for the next episode; we can try to bring back keyframes and integrate them into the `Canvas` setup.
