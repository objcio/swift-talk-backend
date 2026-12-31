00:06 In the last episode, we refactored our particle effect to draw using a canvas, which made it much more efficient than using separate views for the particles. The tradeoff was that we couldn't use our keyframe animations anymore, but we want to see if we can bring those back today.

00:31 Currently, the spray effect loops over an array of angles, drawing a star for each angle. Before we build keyframe animations into this, it makes sense to pull the logic for a single particle out to a struct so that things don't get messy.

## SprayParticle

01:04 The `SprayParticle` struct generates a random angle during its initialization:

```swift
struct SprayParticle {
    var angle: Angle

    init() {
        self.angle = Angle.degrees(.random(in: 0..<360))
    }
}
```

01:35 We convert the `angles` state property of `SprayEffect` into a `particles` array. We'll move the drawing code into a `draw` method on the particle struct:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    var duration: TimeInterval = 1.5
    @State private var startDate: Date? = nil
    @State private var particles: [particle: SprayParticle] = []

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: startDate == nil)) { timelineCtx in
            Canvas { context, size in
                // ...

                for particle in particles {
                    particle.draw(/*...*/)
                }
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            startDate = .now
            particles = (0..<numberOfParticles).map { _ in .init() }
        }
    }
}
```

02:10 Pasting in the drawing code, we can see that the `draw` method needs parameters for the symbol to draw, the graphics context, and the animation’s progress:

```swift
struct SprayParticle {
    var angle: Angle

    init() {
        self.angle = Angle.degrees(.random(in: 0..<360))
    }

    func draw(symbol: GraphicsContext.ResolvedSymbol, in context: inout GraphicsContext, progress: Double) {
        let x = cos(angle.radians) * 50 * progress
        let y = sin(angle.radians) * 50 * progress
        let offset = CGPoint(x: x, y: y)
        context.draw(symbol, at: offset)
    }
}
```

03:03 We pass those parameters in from `SprayEffect`:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    // ...

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: startDate == nil)) { timelineCtx in
            Canvas { context, size in
                let symbol = context.resolveSymbol(id: "particle")!
                // ...

                for particle in particles {
                    particle.draw(symbol: symbol, in: &context, progress: progress)
                }
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            // ...
        }
    }
}
```

03:15 Ideally, any mutations of the context by one particle shouldn't affect the context used by the other particles. If each particle receives its own copy of the context, it can do whatever it wants to draw into the context without worrying about resetting the context's state afterward:

```swift
// ...
for particle in particles {
    var copy = context
    particle.draw(symbol: symbol, in: &copy, progress: progress)
}
// ...
```

## Keyframe Timeline

03:40 The next step is using a keyframe timeline in the particle to compute its animatable properties for each frame. We copy the timeline and the `Value` type from our `KeyframeModifier` into a method on the particle struct. In the `value` method, we use the timeline to interpolate a `Value` for a given progress:

```swift
struct SprayParticle {
    // ...

    struct Value {
        var offset: CGSize
        var opacity: CGFloat
        var angle: Angle = .zero
    }

    func value(at progress: Double) {
        let timeline = KeyframeTimeline(initialValue: Value(offset: .zero, opacity: 0)) {
            KeyframeTrack(\.offset) {
                CubicKeyframe(endOffset * 0.5, duration: 0.3)
                CubicKeyframe(endOffset * 0.2, duration: 0.2)
                CubicKeyframe(endOffset, duration: 0.5)
            }
            KeyframeTrack(\.opacity) {
                CubicKeyframe(1, duration: 0.2)
                CubicKeyframe(0, duration: 0.8)
            }
            KeyframeTrack(\.angle) {
                CubicKeyframe(.degrees(360), duration: 0.7)
            }
        }
        return timeline.value(progress: progress)
    }

    // ...
}
```

05:34 To compute the end offset for the particle, we need to know the length it will travel, in addition to the angle:

```swift
struct SprayParticle {
    var angle: Angle
    var length: Double

    init() {
        self.angle = .degrees(.random(in: 0..<360))
        self.length = .random(in: 25..<100)
    }

    // ...
}
```

06:37 But rather than changing `Value` to store and interpolate a length — because that would mean we'd have to compute the offset for every frame — we want to calculate the end offset once, in the initializer:

```swift
struct SprayParticle {
    var endOffset: CGSize

    init() {
        let angle = Angle.degrees(.random(in: 0..<360))
        let length = Double.random(in: 25..<100)
        endOffset = CGSize(width: cos(angle.radians) * length, height: sin(angle.radians) * length)
    }

    // ...
}
```

09:39 Now we're ready to use the interpolated values to draw the particle. For the position, we translate the context with the interpolated `offset` value, and we draw the symbol at the `.zero` point:

```swift
struct SprayParticle {
    // ...

    func draw(symbol: GraphicsContext.ResolvedSymbol, in context: inout GraphicsContext, progress: Double) {
        let value = self.value(at: progress)
        context.translateBy(x: value.offset.width, y: value.offset.height)
        context.draw(symbol, at: .zero)
    }
}
```

10:27 It works, but the stars follow the strange path we defined last week. It's now very easy to change the animation though — we only have to replace the keyframes of the `offset` track to simplify the particle’s motion:

```swift
// ...
KeyframeTrack(\.offset) {
    CubicKeyframe(endOffset, duration: 1)
}
// ...
```

10:52 We can also bring back the fading animation by setting the context's opacity to the interpolated value for the current progress:

```swift
struct SprayParticle {
    // ...

    func draw(symbol: GraphicsContext.ResolvedSymbol, in context: inout GraphicsContext, progress: Double) {
        let value = self.value(at: progress)
        context.opacity = value.opacity
        context.translateBy(x: value.offset.width, y: value.offset.height)
        context.draw(symbol, at: .zero)
    }
}
```

11:42 Finally, we rotate the particles by rotating the context with the interpolated `angle` value:

```swift
struct SprayParticle {
    // ...

    func draw(symbol: GraphicsContext.ResolvedSymbol, in context: inout GraphicsContext, progress: Double) {
        let value = self.value(at: progress)
        context.opacity = value.opacity
        context.translateBy(x: value.offset.width, y: value.offset.height)
        context.rotate(by: value.angle)
        context.draw(symbol, at: .zero)
    }
}
```

12:12 The stars currently rotate by a lot as they shoot out from the center, but this can easily be tweaked. Perhaps we can let them spin just a little bit as they fade out toward the end of the animation:

```swift
// ...
KeyframeTrack(\.angle) {
    CubicKeyframe(.zero, duration: 0.7)
    CubicKeyframe(.degrees(45), duration: 0.3)
}
// ...
```

## Staggering the Particles

13:02 A particle system typically emits particles over time. We can emulate this by giving our particles a delayed start time. 

13:25 We change the `particles` state to now hold tuples of a particle and a start time. We generate a start time for each particle by adding a random, short delay to the trigger time. To avoid confusion, we also rename the `startDate` property to `triggerDate`:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    var duration: TimeInterval = 1.5
    @State private var triggerDate: Date? = nil
    @State private var particles: [(particle: SprayParticle, startTime: Date)] = []

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: triggerDate == nil)) { timelineCtx in
            // ...
        }
        .onChange(of: trigger) {
            triggerDate = .now
            particles = (0..<numberOfParticles).map { _ in
                (particle: .init(), startTime: .now.addingTimeInterval(.random(in: 0..<0.3)))
            }
        }
    }
}
```

15:05 While iterating over the particles, before drawing a particle, we check if the timeline's current time is later than the particle's start time:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    // ...

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: triggerDate == nil)) { timelineCtx in
            Canvas { context, size in
                let symbol = context.resolveSymbol(id: "particle")!
                context.translateBy(x: size.width/2, y: size.height/2)

                for (particle, particleStart) in particles {
                    guard timelineCtx.date >= particleStart else { continue }

                    var copy = context
                    particle.draw(symbol: symbol, in: &copy, progress: progress)
                }
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            // ...
        }
    }
}
```

16:22 We compute the individual particle’s progress from the difference between its start time and the timeline's current time. From the progress, we can determine whether or not the particle is done animating, because if the progress is larger than `1`, we can stop drawing it:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    // ...

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: triggerDate == nil)) { timelineCtx in
            Canvas { context, size in
                let symbol = context.resolveSymbol(id: "particle")!
                context.translateBy(x: size.width/2, y: size.height/2)

                for (particle, particleStart) in particles {
                    guard timelineCtx.date >= particleStart else { continue }
                    let diff = timelineCtx.date.timeIntervalSince(particleStart)
                    let progress = diff/duration
                    guard progress < 1 else { return }
                    var copy = context
                    particle.draw(symbol: symbol, in: &copy, progress: progress)
                }
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            // ...
        }
    }
}
```

16:59 We're now only using `triggerDate` to determine whether or not the `TimelineView` should be paused, so we can remove the guard statement in which we unwrap the property from the canvas's rendering closure.

17:33 We notice something weird happening — some particles seem to disappear before they've faded out completely. This has to do with the guard statement we copied into the for loop; instead of a `return` from the closure, we should `continue` the loop, otherwise the particles all disappear as soon as the first one has a progress that's greater than 1:

```swift
guard progress < 1 else { continue }
```

## Next Steps

19:24 Something that isn't so ideal is the fact that we're using random values everywhere. This can be problematic if we wanted to be able to replay the exact same animation. For this reason, pseudo-random number generators are used, which, given the same seed, produce the same sequence of random numbers. We don't have control over a seed because we're using Swift's `.random` functions, but we could consider refactoring this.

20:09 Another possible improvement could be a generalization of our particle system. Now that we've pulled `SprayParticle` out of `SprayEffect`, the latter is no longer specific to the star particle and how that behaves. By taking it a little further, we can turn `SprayEffect` into a generic particle container. That way, we could use it to emit other kinds of particles as well, like a heart icon that floats up.
