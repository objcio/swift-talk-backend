00:06 We're getting pretty far with our particle system — it's now easy to define animations using keyframes, and the particle effect performs quite well. But we still want to make some improvements. For one, the particle system restarts every time we tap the button. This is the first thing we can fix by appending to the particles array instead of replacing the array.

## Appending Particles

00:40 Before we start, we can get rid of some old code; we no longer need `KeyframeModifier`, the extension of `AnyTransition`, `ParticleModifier`, or the helper method to scale an `Animatable` value.

01:00 Then, in the `onChange(of:)` call inside `SprayEffect`, we append the contents of the result of the `map` operation to `particles`, instead of reassigning it as a whole new array:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    var duration: TimeInterval = 1.5
    @State private var triggerDate: Date? = nil
    @State private var particles: [(particle: SprayParticle, startTime: Date)] = []

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: state.isPaused)) { timelineCtx in
            // ...
        }
        .onChange(of: trigger) {
            triggerDate = .now
            state.particles.append(contentsOf: (0..<numberOfParticles).map { _ in
                (particle: .init(), startTime: .now.addingTimeInterval(.random(in: 0..<1)))
            })
        }
    }
}
```

01:17 Now we can make more particles appear, without the existing ones being overwritten, by tapping the button repeatedly. But the animation starts to stutter a bit as we add more particles.

## Removing Particles

01:33 We should do something about the fact that the array of particles only keeps growing. In the canvas's rendering closure, we loop over the elements of this array, and we check if we actually need to draw each particle. However, it'd be better to completely remove a particle when its progress is complete.

02:23 The problem is we're not allowed to modify the `particles` state during the rendering of the view. However, since we're working with a timeline view, we don't really need a state property for triggering view updates — the timeline view is being executed anyway. The only piece of state we need to control the timeline view is a Boolean indicating whether it should run or be paused.

03:01 So, we want to move the `particles` array into a separate observable object. We write an observable class for this, and we give it an `@Published` property for the paused state. Rather than making the particles array private and having to add methods to add to and remove from the array, we expose the array itself to save some time:

```swift
final class ParticleState: ObservableObject {
    @Published var isPaused = true

    var particles: [(particle: SprayParticle, startTime: Date)] = []
}
```

04:39 Then we use a `didSet` property observer on the `particles` array to update the `isPaused` state. Because we can't trigger a view update right when we change the array, we dispatch to the main queue, and we set `isPaused` to `true` if the array is empty. Plus, we make sure we only do this if the array goes from being empty to being non-empty, or the other way around, by comparing the `isEmpty` properties of the old and new values of the array:

```swift
final class ParticleState: ObservableObject {
    @Published var isPaused = true

    var particles: [(particle: SprayParticle, startTime: Date)] = [] {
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

05:47 In `SprayEffect`, we now keep an instance of the object above in a `StateObject` property, and we reference its `particles` property in the `onChange(of:)` and in the rendering closure:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    var duration: TimeInterval = 1.5
    @State private var triggerDate: Date? = nil
    @StateObject private var state = ParticleState()

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: triggerDate == nil)) { timelineCtx in
            Canvas { context, size in
                let symbol = context.resolveSymbol(id: "particle")!
                context.translateBy(x: size.width/2, y: size.height/2)

                for (particle, particleStart) in state.particles {
                    // ...
                }
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .onChange(of: trigger) {
            triggerDate = .now
            state.particles.append(contentsOf: (0..<numberOfParticles).map { _ in
                (particle: .init(), startTime: .now.addingTimeInterval(.random(in: 0..<1)))
            })
        }
    }
}
```

06:33 We pass the `state.isPaused` state to the timeline view's animation schedule. Also, by overlaying a circle whose fill color is based on `state.isPaused`, we add a quick indicator that tells us if the timeline is running:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    // ...
    @StateObject private var state = ParticleState()

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: state.isPaused)) { timelineCtx in
            // ...
        }
        .overlay {
            Circle()
                .fill(state.isPaused ? .red : .green)
                .frame(width: 15, height: 15)
        }
        .onChange(of: trigger) {
            triggerDate = .now
            state.particles.append(contentsOf: (0..<numberOfParticles).map { _ in
                (particle: .init(), startTime: .now.addingTimeInterval(.random(in: 0..<1)))
            })
        }
    }
}
```

07:09 The indicator turns from red to green the first time we tap the button, but it never goes back to red because we still aren't removing any particles. After looping over the particles in the rendering closure, we need to remove the particles with an end date before the timeline's current date:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    // ...
    @StateObject private var state = ParticleState()

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: state.isPaused)) { timelineCtx in
            Canvas { context, size in
                let symbol = context.resolveSymbol(id: "particle")!
                context.translateBy(x: size.width/2, y: size.height/2)

                for (particle, particleStart) in state.particles {
                    // ...
                }
                state.particles.removeAll(where: { p, startDate in
                    startDate.addingTimeInterval(p.lifetime) <= timelineCtx.date
                })
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        .overlay {
            Circle()
                .fill(state.isPaused ? .red : .green)
                .frame(width: 15, height: 15)
        }
        .onChange(of: trigger) {
            triggerDate = .now
            state.particles.append(contentsOf: (0..<numberOfParticles).map { _ in
                (particle: .init(), startTime: .now.addingTimeInterval(.random(in: 0..<1)))
            })
        }
    }
}
```

08:40 Now the indicator switches back to red after the last particle has faded out, which means the timeline view gets paused, and it only starts running again when we add new particles. The CPU usage confirms this because the meter goes back to 0 percent after the particle animation. If we didn't pause the timeline view, the CPU usage would stay around 10–12 percent.

## Particle Lifetime

09:29 There are a few more things to improve. We can make our particle system generic over any kind of particle, but before we do so, we want to make the duration part of the individual particles. That'll give us more freedom to create different kinds of particles next time.

09:57 Instead of storing a `duration` in the particle system itself, we want each particle to define its own lifetime:

```swift
struct SprayParticle {
    var endOffset: CGSize
    var lifetime: TimeInterval = 1.5

    // ...
}
```

10:42 We choose to keep the definition of the particles' start dates in `SprayEffect` so that a particle only needs to know about relative times. To compute a particle's progress in the rendering loop, we have to use the particle's `lifetime` and combine it with the generated start date:

```swift
struct SprayEffect<T: Equatable>: ViewModifier {
    var trigger: T
    var numberOfParticles = 30
    @State private var triggerDate: Date? = nil
    @StateObject private var state = ParticleState()

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: state.isPaused)) { timelineCtx in
            Canvas { context, size in
                let symbol = context.resolveSymbol(id: "particle")!
                context.translateBy(x: size.width/2, y: size.height/2)

                for (particle, particleStart) in state.particles {
                    guard timelineCtx.date >= particleStart else { continue }
                    let diff = timelineCtx.date.timeIntervalSince(particleStart)
                    let progress = diff/particle.lifetime
                    guard progress < 1 else { continue }
                    var copy = context
                    particle.draw(symbol: symbol, in: &copy, progress: progress)
                }
                state.particles.removeAll(where: { p, startDate in
                    startDate.addingTimeInterval(p.lifetime) <= timelineCtx.date
                })
            } symbols: {
                content.tag("particle")
            }
            .frame(width: 200, height: 200)
        }
        // ...
    }
}
```

12:02 Different particles can now have different lifetimes, so it's definitely more flexible this way. Next time, we'll work on making `SprayEffect` generic so that it can work with any particle type.
