00:06 Today we want to improve the ways in which we can animate our particle effect. Currently, when we press the button, the star particles move out from the button's icon and then fade out. We created this particle effect with a removal transition, which we trigger by changing the ID of the particle view. But what if we want to build animations that are more complex than a simple motion from point A to point B? We might want the star particles to first fade in and then slowly fade out again. Or perhaps we want them to zigzag along a sine wave or overshoot their end positions.

01:28 We could make this work by using the `.modifier` transition combined with a custom animatable view modifier. Inside the transition modifier, we can compose various keyframe tracks for each particle.

## KeyframeModifier

01:46 Let's try writing the animatable view modifier, which we name `KeyframeModifier`. We want the transition progress to drive the animation, so rather than using a keyframe animator, we want to use a `KeyframeTimeline`, which can generate interpolated values from the initial value and keyframe tracks we define:

```swift
struct KeyframeModifier: ViewModifier, Animatable {
    func body(content: Content) -> some View {
        let timeline = KeyframeTimeline(/*...*/)
        content
    }
}
```

02:46 The timeline takes any kind of value type, so we can create a struct containing the properties we want to animate, i.e. an offset and an opacity:

```swift
struct KeyframeModifier: ViewModifier, Animatable {
    struct Value {
        var offset: CGSize
        var opacity: CGFloat
    }

    func body(content: Content) -> some View {
        let timeline = KeyframeTimeline(initialValue: Value(offset: .zero, opacity: 0)) {
            
        }
        content
    }
}
```

03:16 Then, in the builder closure, we can write our keyframes. We add a `KeyframeTrack` with a key path to the `offset` property on our value struct. In it, we define a keyframe with the end offset, which needs to be passed into the modifier as a property:

```swift
struct KeyframeModifier: ViewModifier, Animatable {
    var endOffset: CGSize

    struct Value {
        var offset: CGSize
        var opacity: CGFloat
    }

    func body(content: Content) -> some View {
        let timeline = KeyframeTimeline(initialValue: Value(offset: .zero, opacity: 0)) {
            KeyframeTrack(\.offset) {
                CubicKeyframe(endOffset, duration: 1)
            }
        }
        content
    }
}
```

03:43 Although we've set the keyframe's duration to `1`, that doesn't mean that the transition will be one second long; we're using a value of `1` to signify the end of the transition's progress. In the end, the transition using this modifier will define the actual duration.

04:09 In the view modifier's `body`, we ask the timeline for the interpolated value at the current progress, and then we apply the value's offset to the view:

```swift
struct KeyframeModifier: ViewModifier, Animatable {
    var progress: Double // 0...1
    var endOffset: CGSize

    struct Value {
        var offset: CGSize
        var opacity: CGFloat
    }

    func body(content: Content) -> some View {
        let timeline = KeyframeTimeline(initialValue: Value(offset: .zero, opacity: 0)) {
            KeyframeTrack(\.offset) {
                CubicKeyframe(endOffset, duration: 1)
            }
        }
        let value = timeline.value(progress: progress)
        content
            .offset(value.offset)
    }
}
```

04:40 To conform to `Animatable`, we have to define the getter and setter of the struct's animatable data. We want the `progress` parameter to be interpolated, so that's the value we expose as the animatable data:

```swift
struct KeyframeModifier: ViewModifier, Animatable {
    var progress: Double // 0...1
    var endOffset: CGSize

    var animatableData: Double {
        get { progress }
        set { progress = newValue }
    }

    // ...
}
```

05:24 The next step is using this keyframe modifier in a transition and setting its `progress` based on the transition's state.

## Modifier Transition

05:43 We replace the current removal transition — `.offset(offset).combined(with: .opacity)` — with a `.modifier` transition. We create this transition by specifying modifiers for the active state and for the identity state of the transition. In the active state, the star particle is at its end state, so we use a progress of `1`. The identity state is the start of the transition, so we pass in a progress of `0`:

```swift
struct ParticleModifier<T: Hashable>: ViewModifier {
    var trigger: T

    @State var angle = Angle.degrees(.random(in: 0...360))

    var distance: Double = 40
    var offset: CGSize {
        .init(width: cos(angle.radians) * distance, height: sin(angle.radians) * distance)
    }

    var t: AnyTransition {
        .asymmetric(
            insertion: .identity,
            removal: .modifier(
              active: KeyframeModifier(progress: 1, endOffset: offset),
              identity: KeyframeModifier(progress: 0, endOffset: offset)
            )
        )
    }

    func body(content: Content) -> some View {
        ZStack {
            content
                .transition(t)
                .id(trigger)
        }
        .animation(.default.speed(0.1), value: trigger)
        .onChange(of: trigger) {
            angle = Angle.degrees(.random(in: 0...360))
        }
    }
}
```

06:37 The offset animation already works, but we aren't yet changing the opacity of the particles, so they all stick around after the transition ends.

06:55 We add a keyframe track for the `opacity` property of our value struct, with keyframes that change the opacity to `1` in a fifth of the time and then back to `0` in the remaining time. Finally, we apply the interpolated opacity value to the view:

```swift
struct KeyframeModifier: ViewModifier, Animatable {
    // ...
    
    func body(content: Content) -> some View {
        let timeline = KeyframeTimeline(initialValue: Value(offset: .zero, opacity: 0)) {
            KeyframeTrack(\.offset) {
                CubicKeyframe(endOffset, duration: 1)
            }
            KeyframeTrack(\.opacity) {
                CubicKeyframe(1, duration: 0.2)
                CubicKeyframe(0, duration: 0.8)
            }
        }
        let value = timeline.value(progress: progress)
        content
            .offset(value.offset)
            .opacity(value.opacity)
    }
}
```

07:43 It's a little hard to see the initial fade-in, because the star particles are on top of each other, but if we play with the time values, we can see that it does in fact work.

09:21 Next, we randomize the distance traveled by each particle:

```swift
struct ParticleModifier<T: Hashable>: ViewModifier {
    // ...

    @State var distance: Double = .random(in: 10...50)

    // ...
}
```

10:10 And to make our transition a bit more readable, we can pull the definition out to an extension on `AnyTransition`:

```swift
extension AnyTransition {
    static func keyframe(offset: CGSize) -> AnyTransition {
        modifier(
            active: KeyframeModifier(progress: 1, endOffset: offset),
            identity: KeyframeModifier(progress: 0, endOffset: offset)
        )
    }
}

struct ParticleModifier<T: Hashable>: ViewModifier {
    // ...

    var t: AnyTransition {
        .asymmetric(insertion: .identity, removal: .keyframe(offset: offset))
    }

    // ...
}
```

## Working with Keyframe Tracks

10:54 Now that we have a keyframe timeline, it becomes easy to add another effect. For example, we could introduce a delay, make some more fancy movements, or add a rotation to the particles:

```swift
struct KeyframeModifier: ViewModifier, Animatable {
    // ...

    struct Value {
        var offset: CGSize
        var opacity: CGFloat
        var angle: Angle = .zero
    }
    
    func body(content: Content) -> some View {
        let timeline = KeyframeTimeline(initialValue: Value(offset: .zero, opacity: 0)) {
            KeyframeTrack(\.offset) {
                CubicKeyframe(endOffset, duration: 1)
            }
            KeyframeTrack(\.opacity) {
                CubicKeyframe(1, duration: 0.2)
                CubicKeyframe(0, duration: 0.8)
            }
            KeyframeTrack(\.angle) {
                CubicKeyframe(.degrees(360), duration: 0.7)
            }
        }
        let value = timeline.value(progress: progress)
        content
            .offset(value.offset)
            .opacity(value.opacity)
            .rotationEffect(value.angle)
    }
}
```

11:26 We have to be careful about where we apply the rotation, because now the particles rotate around the main star icon. To make them rotate around their own centers, we have to apply the rotation before applying the offset:

```swift
struct KeyframeModifier: ViewModifier, Animatable {
    // ...
    
    func body(content: Content) -> some View {
        // ...
        content
            .rotationEffect(value.angle)
            .offset(value.offset)
            .opacity(value.opacity)
    }
}
```

11:59 Another fun thing we can try is scaling the offset up and down to give the star particles a more interesting path of motion:

```swift
struct KeyframeModifier: ViewModifier, Animatable {
    // ...
    
    func body(content: Content) -> some View {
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
        // ...
    }
}
```

12:31 To make the scaling work, we have to implement the `*` operator function for `CGSize` and `Double`. We can just multiply each component of the size, but we can also extend `Animatable` to leverage the `scaledBy` method on the value's animatable data property — this works because `CGSize` conforms to `Animatable`:

```swift
extension Animatable {
    static func *(lhs: Self, rhs: Double) -> Self {
        var copy = lhs
        copy.animatableData.scale(by: rhs)
        return copy
    }
}
```

13:47 The keyframe track gives us a lot of flexibility to compose various, differently animating properties. Without this API, we'd have to compute the interpolation ourselves, and it takes a lot of work to get it right while also trying to keep our code readable.

## Next Steps

14:17 What's not so ideal about building up an animation from keyframes like this is the way we test our animation. It can be cumbersome to keep running our app and somehow trigger a transition every time we want to check the changes we make. Sometimes, the animation is also too fast to really see what's going on. It'd be a good idea to build something where we can inspect and move through our transition with a slider.

15:04 Another thing to look at before we finish the episode is what happens when we have a large number of instances of our button in the `ContentView`:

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

15:39 When we launch this in Simulator and tap the button, it takes a long time to respond — around two seconds. And the animation itself is quite laggy. Most libraries with particle effects for SwiftUI implement them using a canvas. The `Canvas` view gives us low-level control over how we draw our particles, which should speed things up drastically. Let's explore that next time.
