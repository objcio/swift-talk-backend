00:06 There's one thing left to do in this last episode about our particle effect, and that's to make the effect generic so that it can work for other types of particles beside `SprayParticle`.

## Particle Protocol

00:29 It should be relatively simple. The first step is to add a generic parameter, `P`, to replace the `SprayParticle` type in `ParticleState`. The generic `P` type will have to conform to a `Particle` protocol:

```swift
protocol Particle {

}

final class ParticleState<P: Particle>: ObservableObject {
    @Published var isPaused = true

    var particles: [(particle: P, startTime: Date)] = [] {
        didSet {
            DispatchQueue.main.async {
                if oldValue.isEmpty != self.particles.isEmpty {
                    self.isPaused = self.particles.isEmpty
                }
            }
        }
    }
}
```

00:49 The `SprayEffect` struct also needs a generic `P` parameter, and it needs to receive a function to make particles:

```swift
struct SprayEffect<P: Particle, T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    var makeParticle: () -> P
    @StateObject private var state = ParticleState<P>()

    func body(content: Content) -> some View {
        // ...
    }
}
```

01:10 By looking at how `SprayEffect` accesses a particle, we can deduce the requirements for the `Particle` protocol — i.e. a `draw` method and a `lifetime` property:

```swift
protocol Particle {
    var lifetime: TimeInterval { get }
    func draw(symbol: GraphicsContext.ResolvedSymbol, in context: inout GraphicsContext, progress: Double)
}
```

01:40 Now we can make `SprayParticle` conform to the protocol:

```swift
struct SprayParticle: Particle {
    var endOffset: CGSize
    var lifetime: TimeInterval = 1.5

    // ...

    func draw(symbol: GraphicsContext.ResolvedSymbol, in context: inout GraphicsContext, progress: Double) {
        // ...
    }
}
```

01:48 In the `onChange` block of `SprayEffect`, we have to call `makeParticle` instead of calling the particle's initializer:

```swift
struct SprayEffect<P: Particle, T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    var makeParticle: () -> P
    @StateObject private var state = ParticleState<P>()

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: state.isPaused)) { timelineCtx in
            // ...
        }
        .onChange(of: trigger) {
            state.particles.append(contentsOf: (0..<numberOfParticles).map { _ in
                (particle: makeParticle(), startTime: .now.addingTimeInterval(.random(in: 0..<1)))
            })
        }
    }
}
```

01:56 We pass in the `makeParticle` closure from the `sprayEffect` modifier:

```swift
extension View {
    func sprayEffect<Trigger: Hashable>(trigger: Trigger) -> some View {
        self.background {
            self.modifier(SprayEffect(trigger: trigger, makeParticle: { SprayParticle() }))
        }
    }
}
```

02:12 Everything now works like before, but we've generalized `SprayEffect` so that it can work with any type conforming to `Particle`. Let's add a generic `particleEffect` helper:

```swift
extension View {
    func particleEffect<P: Particle, Trigger: Hashable>(trigger: Trigger, makeParticle: @escaping () -> P) -> some View {
        self.background {
            self.modifier(SprayEffect(trigger: trigger, makeParticle: makeParticle))
        }
    }

    // ...
}
```

03:24 The `sprayEffect` helper can now call the generic helper, specializing it by passing in a closure that creates a `SprayParticle`:

```swift
extension View {
    // ...

    func sprayEffect<Trigger: Hashable>(trigger: Trigger) -> some View {
        self.particleEffect(trigger: trigger, makeParticle: { SprayParticle() })
    }
}
```

03:44 The `SprayEffect` struct no longer has anything to do with the spray particle, so let's rename it to `ParticleEffect`:

```swift
struct ParticleEffect<P: Particle, T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    var makeParticle: () -> P
    @StateObject private var state = ParticleState<P>()

    func body(content: Content) -> some View {
        // ...
    }
}

extension View {
    func particleEffect<Trigger: Hashable, P: Particle>(trigger: Trigger, makeParticle: @escaping () -> P) -> some View {
        self.background {
            self.modifier(ParticleEffect(trigger: trigger, makeParticle: makeParticle))
        }
    }

    // ...
}
```

04:10 Also, we can remove its `triggerDate` property, because we already stopped using that last week when we switched to looking at the presence of particles to determine whether or not the timeline view should be paused.

## Another Particle

04:40 Now, let's see if we can make a different kind of particle. We'd like to create an animation of a few hearts being emitted from a like button. The hearts should wiggle their way up from the button.

05:11 For the animation of `HeartParticle`, we add parameters to define the horizontal oscillation, the vertical distance traveled, and, as required by the `Particle` protocol, the particle's lifetime:

```swift
struct HeartParticle: Particle {
    var amplitude: Double
    var verticalDistance: Double
    var lifetime: TimeInterval

    // ...
}
```

06:12 We assign default values to the parameters in the initializer. For the amplitude, we generate a random value between -30 and 30 so that the particles can go in opposite directions:

```swift
struct HeartParticle: Particle {
    var amplitude: Double
    var verticalDistance: Double
    var lifetime: TimeInterval = 1.5

    init() {
        amplitude = .random(in: -30...30)
        verticalDistance = .random(in: 50...90)
    }

    // ...
}
```

06:58 Like the other particle, we use a `Value` struct to define the parameters we'll interpolate using keyframe tracks. We don't need an `angle` property this time, but we keep the `offset` and `opacity` properties:

```swift
struct HeartParticle: Particle {
    var amplitude: Double
    var verticalDistance: Double
    var lifetime: TimeInterval = 1.5

    init() {
        amplitude = .random(in: -30...30)
        verticalDistance = .random(in: 50...90)
    }

    struct Value {
        var offset: CGSize
        var opacity: CGFloat
    }

    // ...

    func draw(symbol: GraphicsContext.ResolvedSymbol, in context: inout GraphicsContext, progress: Double) {
        let value = self.value(at: progress)
        context.opacity = value.opacity
        context.translateBy(x: value.offset.width, y: value.offset.height)
        context.draw(symbol, at: .zero)
    }
}
```

07:14 In a keyframe track for the horizontal offset, we add a keyframe to move the particle one way, a second keyframe to make it go to the other side, and a third one to go forward again. At each step, we decrease the amplitude so that its path narrows along the way:

```swift
struct HeartParticle: Particle {
    var amplitude: Double
    var verticalDistance: Double
    var lifetime: TimeInterval = 1.5

    init() {
        amplitude = .random(in: -30...30)
        verticalDistance = .random(in: 50...90)
    }

    struct Value {
        var offset: CGSize
        var opacity: CGFloat
    }

    func value(at progress: Double) -> Value {
        let timeline = KeyframeTimeline(initialValue: Value(offset: .zero, opacity: 0)) {
            KeyframeTrack(\.offset.width) {
                CubicKeyframe(amplitude, duration: 0.2)
                CubicKeyframe(-amplitude * 0.8, duration: 0.3)
                CubicKeyframe(amplitude * 0.5, duration: 0.4)
            }
            KeyframeTrack(\.opacity) {
                CubicKeyframe(1, duration: 0.2)
                CubicKeyframe(0, duration: 0.8)
            }
        }
        return timeline.value(progress: progress)
    }

    func draw(symbol: GraphicsContext.ResolvedSymbol, in context: inout GraphicsContext, progress: Double) {
        let value = self.value(at: progress)
        context.opacity = value.opacity
        context.translateBy(x: value.offset.width, y: value.offset.height)
        context.draw(symbol, at: .zero)
    }
}
```

08:28 The vertical offset is much simpler; we just set it to `verticalDistance` over 1 second. On a side note, our keyframe times don't represent absolute durations, but they're all relative to each other, while the animation's duration is defined by the particle's lifetime:

```swift
struct HeartParticle: Particle {
    // ...

    func value(at progress: Double) -> Value {
        let timeline = KeyframeTimeline(initialValue: Value(offset: .zero, opacity: 0)) {
            KeyframeTrack(\.offset.width) {
                CubicKeyframe(amplitude, duration: 0.2)
                CubicKeyframe(-amplitude * 0.8, duration: 0.3)
                CubicKeyframe(amplitude * 0.5, duration: 0.4)
            }
            KeyframeTrack(\.offset.height) {
                CubicKeyframe(verticalDistance, duration: 1)
            }
            KeyframeTrack(\.opacity) {
                CubicKeyframe(1, duration: 0.2)
                CubicKeyframe(0, duration: 0.8)
            }
        }
        return timeline.value(progress: progress)
    }

    // ...
}
```

09:02 We can try the new particle type by adding a second button:

```swift
struct ContentView: View {
    @ScaledMetric var dividerHeight = 18
    @State private var trigger = 0
    @State private var heartTrigger = 0

    var body: some View {
        VStack {
            Button(action: {
                heartTrigger += 1
            }, label: {
                HStack {
                    Image(systemName: "heart.fill")
                        .particleEffect(trigger: heartTrigger, makeParticle: {
                            HeartParticle()
                        })
                    Divider()
                        .frame(height: dividerHeight)
                    Text("Like")
                }
                .contentShape(.rect)
            })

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
```

10:01 It'd be good to also customize the number of particles, so we add a parameter to the `particleEffect` helper, and we pass the value in to the `ParticleEffect` modifier:

```swift
extension View {
    func particleEffect<Trigger: Hashable, P: Particle>(trigger: Trigger, numberOfParticles: Int = 30, makeParticle: @escaping () -> P) -> some View {
        self.background {
            self.modifier(ParticleEffect(trigger: trigger, numberOfParticles: numberOfParticles, makeParticle: makeParticle))
        }
    }

    // ...
}
```

10:24 Then we can say we want to emit 15 heart particles:

```swift
struct ContentView: View {
    @ScaledMetric var dividerHeight = 18
    @State private var trigger = 0
    @State private var heartTrigger = 0

    var body: some View {
        VStack {
            Button(action: {
                heartTrigger += 1
            }, label: {
                HStack {
                    Image(systemName: "heart.fill")
                        .particleEffect(trigger: heartTrigger, numberOfParticles: 15, makeParticle: {
                            HeartParticle()
                        })
                    Divider()
                        .frame(height: dividerHeight)
                    Text("Like")
                }
                .contentShape(.rect)
            })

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
```

10:34 Running the app, we can see that we're accidentally moving the heart particles down instead of up; the vertical offset should have been a negative number. To clean up further, we remove the circle indicator, because we know that the timeline view gets paused when the last particle is removed. Finally, we add a slider to quickly tweak the number of heart particles:

```swift
struct ContentView: View {
    @ScaledMetric var dividerHeight = 18
    @State private var trigger = 0
    @State private var heartTrigger = 0
    @State private var numberOfHeartParticles: CGFloat = 15

    var body: some View {
        VStack {
            Slider(value: $numberOfHeartParticles, in: 1...30)
            Button(action: {
                heartTrigger += 1
            }, label: {
                HStack {
                    Image(systemName: "heart.fill")
                        .particleEffect(trigger: heartTrigger, numberOfParticles: .init(numberOfHeartParticles), makeParticle: {
                            HeartParticle()
                        })
                    Divider()
                        .frame(height: dividerHeight)
                    Text("Like")
                }
                .contentShape(.rect)
            })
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
```

11:49 This makes it easy to see what feels right for this effect: around 9 hearts looks better than 15. This technique could be used to play around with the other parameters, the amplitude, and the vertical distance; adding a few sliders can be quicker than recompiling the app every time we want to try out a different value.

## Mixing Animation Techniques

12:27 Something to note about the motion of the heart particles is the smoothness of the curve. We've only defined three values for the horizontal offset, but the particles move along a smooth path through these values, without making any hard corners. Last year, [we reimplemented keyframe animations](https://talk.objc.io/episodes/S01E373-cubic-bezier-keyframes-part-5) when they just came out, and we saw that SwiftUI uses a Catmull-Rom spline to interpolate the values between consecutive `CubicKeyframe`s.

13:14 Having said that, there's nothing in our particle system that forces us to use keyframes. We can also combine different techniques and keep animating the opacity and the vertical offset with keyframes, but use a sine curve for the horizontal position:

```swift
struct HeartParticle: Particle {
    // ...

    func draw(symbol: GraphicsContext.ResolvedSymbol, in context: inout GraphicsContext, progress: Double) {
        let value = self.value(at: progress)
        context.opacity = value.opacity
        context.translateBy(x: sin(progress * 2 * .pi) * amplitude, y: value.offset.height)
        context.draw(symbol, at: .zero)
    }
}
```

14:21 We've now generalized our particle system, although we could always go further. We could add emittance, so that the particles don't get created all at once but are instead emitted over time. That can be useful to create a continuous particle system, like a fire effect. Some particle effects also offer the ability to emit particles along a traced shape. But we can leave it at this for now and build more features as we need them.
