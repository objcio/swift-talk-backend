00:06 Today, we want to add a wobble effect to our icons when we long-press on one of them, just like the SpringBoard icons on iOS. We'll explore different ways of getting this animation to run. First, we'll try out a new animation API that was introduced last year, and then we'll work on an alternative implementation.

## Phase Animator

00:38 We start by cleaning up our `ContentView` — we remove the gesture that toggles the globe icon on and off, and we add a long-press gesture that switches an `editing` Boolean to `true`:

```swift
struct ContentView: View {
    @State private var editing = false

    var body: some View {
        HStack {
            Image(systemName: "globe")
                .asIcon(color: .blue)
                .onLongPressGesture {
                    editing = true
                }
            Image(systemName: "phone")
                .asIcon(color: .green)
                .badge(1000, alignment: .topTrailing)
            Image(systemName: "message")
                .asIcon(color: .green)
            Image(systemName: "book")
                .asIcon(color: .orange)
        }
        .overlayBadges()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

01:18 Then we want to call a modifier, `wobble`, with the `editing` state. Inside the modifier, we create a phase animator, specifying phase values of `-10` and `10`. These values represent the degrees we want to rotate our view to, so in the `content` closure, we apply a `rotationEffect` with the current phase value. The phase animator takes a second closure that provides an animation curve for each phase — we just return the default animation for now:

```swift
extension View {
    func wobble(active: Bool) -> some View {
        self.phaseAnimator([-10, 10]) { content, phase in
            content
                .rotationEffect(.degrees(phase))
        } animation: { _ in
            .default
        }
    }
}

struct ContentView: View {
    @State private var editing = false

    var body: some View {
        HStack {
            Image(systemName: "globe")
                .asIcon(color: .blue)
                .wobble(active: editing)
                .onLongPressGesture {
                    editing = true
                }
            // ...
        }
        // ...
    }
}
```

02:24 That's all we need to do to make our icon wobble — and it never stops wobbling, because we're aren't doing anything with the `active` parameter yet. Let's add a tap gesture anywhere onscreen to leave the editing state:

```swift
struct ContentView: View {
    @State private var editing = false

    var body: some View {
        HStack {
            Image(systemName: "globe")
                .asIcon(color: .blue)
                .wobble(active: editing)
                .onLongPressGesture {
                    editing = true
                }
            // ...
        }
        .overlayBadges()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .contentShape(.rect)
        .onTapGesture {
            editing = false
        }
    }
}
```

03:39 Now we need a way to stop the phase animator when `active` turns to `false`. One thing we could try is to change the phases parameter:

```swift
extension View {
    func wobble(active: Bool) -> some View {
        self.phaseAnimator(active ? [-10, 10] : [0]) { content, phase in
            content
                .rotationEffect(.degrees(phase))
        } animation: { _ in
            .default
        }
    }
}
```

04:27 The animator now starts with a single phase value of `0`, since `active` is initially set to `false`. When we long-press the icon, we see it rotate to what looks like `-10` degrees, and then it stops. Tapping on the screen to disable the wobble has no effect. We're not sure if this isn't supposed to work or if we've encountered a bug in the phase animator, but it doesn't seem to be a good idea to change the configuration of phases on the fly.

04:58 Another thing we can try is to change the rotation effect to `0` if `active` is `false`:

```swift
extension View {
    func wobble(active: Bool) -> some View {
        self.phaseAnimator([-10, 10]) { content, phase in
            content
                .rotationEffect(.degrees(active ? phase : 0))
        } animation: { _ in
            .default
        }
    }
}
```

05:24 Now the icon starts wobbling after a long press, and it jumps back to `0` degrees after a tap. The transitions between wobbling and not wobbling aren't smooth at all, but that's fine for now. What's more interesting is the question of if we've created an animation that's running all the time; we might expect the phase animator to indefinitely repeat the two phases, even though the rotation effect is set to `0` degrees inside the animator's content closure. We can check this out by putting a print statement in the closure:

```swift
extension View {
    func wobble(active: Bool) -> some View {
        self.phaseAnimator([-10, 10]) { content, phase in
            let _ = print(phase)
            content
                .rotationEffect(.degrees(active ? phase : 0))
        } animation: { _ in
            .default
        }
    }
}
```

06:30 Running this in the simulator, we see the two phase values being printed to the console — first `-10`, then `10` — and then no more prints. When we do a long-press and the icon starts wobbling, we keep seeing the two phase values being printed. After a tap, the prints stop again. This suggests that the phase animator is smart about running the `content` closure once with each phase, and if it detects that nothing changes in the view, it stops.

07:28 Then, when the `active` Boolean changes, the phase animator itself is reexecuted, and it'll attempt to animate through the phases again. So, even if we set the rotation effect to `0` degrees both in the active state and in the inactive state, the phase animator still executes the body once for each phase, every time `active` changes:

```swift
extension View {
    func wobble(active: Bool) -> some View {
        self.phaseAnimator([-10, 10]) { content, phase in
            content
                .rotationEffect(.degrees(active ? 0 : 0))
        } animation: { _ in
            .default
        }
    }
}
```

07:53 For our use case, it's actually convenient that the phase animator automatically stops when we don't make any changes to our view. But in general, it's something to keep in mind, because it means we can't rely on any external dependencies inside this `content` closure. For example, imagine a scenario where we keep returning the same view for the `-10` and `10` phases, but depending on some external factor — like the current time — we want to return a different view at a later point. This won't work, because the phase animator stops running the closure after trying each phase once.

## Animatable Modifier

08:47 We've now seen how we can create a wobble effect using the phase animator. But if we need to target an older platform with our app, we can't use that API, so let's explore a different kind of implementation as well.

09:23 Since we're creating an animation that stops exactly where it starts, we have to write a custom animatable view modifier. So, let's write a `Wobble` modifier, conform it to `Animatable`, and give it a value that can be interpolated through the `animatableData` property:

```swift
struct Wobble: ViewModifier, Animatable {
    var value: Double

    var animatableData: Double {
        get { value }
        set { value = newValue }
    }

    func body(content: Content) -> some View {
        content
    }
}
```

10:47 We'll be mutating `value` from `0` to `1`, and we can compute a rotation from this range using the sine function. Because we want to cover a complete wave length between `0` and `1`, we multiply `value` with 2π. Calling `sin` with this returns values between `-1` and `1`, and since we want to animate between `-10` and `10` degrees, we multiply the result by `10`:

```swift
struct Wobble: ViewModifier, Animatable {
    var value: Double

    var animatableData: Double {
        get { value }
        set { value = newValue }
    }

    func body(content: Content) -> some View {
        let rotation = sin(value * 2 * .pi) * 10
        return content
            .rotationEffect(.degrees(rotation))
    }
}
```

11:31 In the `wobbleAlt` helper, we construct a `Wobble` modifier, passing in `0` or `1`, depending on the `active` state:

```swift
extension View {
    func wobbleAlt(active: Bool) -> some View {
        modifier(Wobble(value: active ? 1 : 0))
    }
}

struct ContentView: View {
    @State private var editing = false

    var body: some View {
        HStack {
            Image(systemName: "globe")
                .asIcon(color: .blue)
                .wobble(active: editing)
                .onLongPressGesture {
                    editing = true
                }
            Image(systemName: "phone")
                .asIcon(color: .green)
                .badge(1000, alignment: .topTrailing)
            Image(systemName: "message")
                .asIcon(color: .green)
            Image(systemName: "book")
                .asIcon(color: .orange)
                .wobbleAlt(active: editing)
        }
        .overlayBadges()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .contentShape(.rect)
        .onTapGesture {
            editing = false
        }
    }
}
```

12:04 Then we apply the modifier to the book icon. If we long-press the globe now, nothing will happen, because we aren't animating the view updates yet. Only when we provide an animation curve do we see the effects of the animatable modifier:

```swift
extension View {
    func wobbleAlt(active: Bool) -> some View {
        self
            .modifier(Wobble(value: active ? 1 : 0))
            .animation(.linear, value: active)
    }
}
```

12:47 Now, the book icon wobbles exactly once after a long press, and the reverse animation plays once when we tap. This makes sense, because we change the animatable value of `Wobble` from `0` to `1`, and then from `1` to `0`, but it's not quite what we want. Let's see what happens when we make the animation curve repeat forever:

```swift
extension View {
    func wobbleAlt(active: Bool) -> some View {
        self
            .modifier(Wobble(value: active ? 1 : 0))
            .animation(.linear.repeatForever(), value: active)
    }
}
```

13:26 The icon moves a little funky, but it does repeat the animation. The movement gets even weirder when we tap the screen. The first improvement we can make is to specify that the animation shouldn't autoreverse, because the looping behavior is already built into our animation:

```swift
extension View {
    func wobbleAlt(active: Bool) -> some View {
        self
            .modifier(Wobble(value: active ? 1 : 0))
            .animation(.linear.repeatForever(autoreverses: false), value: active)
    }
}
```

## Stopping the Animation

13:50 That looks good, but when we try to stop the wobble, the animation starts stuttering and it keeps playing. To understand what's going on, we have to discuss how SwiftUI renders the view tree.

14:07 A view tree is rendered into a render tree — internally, this is called the attribute graph. Each node of the render tree can have an animation attached to it. When a view's body is reexecuted — i.e. its render node is updated in the attribute graph — the node's animation can be updated. When we change the `editing` state to `false`, we're attaching a new, repeating animation to the icon node, which already had a repeating animation. In SwiftUI, animations are additive, so the old animation and the new animation are combined into a new forever-repeating animation that takes on the velocity of the old animation. That's probably why we're seeing this weird effect.

14:57 We could try setting the animation to `nil` if the wobble effect should stop:

```swift
extension View {
    func wobbleAlt(active: Bool) -> some View {
        self
            .modifier(Wobble(value: active ? 1 : 0))
            .animation(active ? .linear.repeatForever(autoreverses: false) : nil, value: active)
    }
}
```

This doesn't work — when we tap the screen, we no longer see the weird, combined wobble, but the animation doesn't stop. When we long-press a second time, we see the combined animation again.

15:26 As the view tree updates, an animation is attached to the transaction that represents the view update. By setting this animation to `nil`, we're creating a transaction without an animation, but we aren't removing the old animation from the render node.

15:55 So instead of specifying a `nil` animation, we can try to replace the repeating animation with a non-repeating animation:

```swift
extension View {
    func wobbleAlt(active: Bool) -> some View {
        self
            .modifier(Wobble(value: active ? 1 : 0))
            .animation(active ? .linear.repeatForever(autoreverses: false) : .linear, value: active)
    }
}
```

16:53 Now when we long-press, the wobble starts, and when we tap, it stops.

## Fixing the Ending

17:09 The ending of the animation doesn't look very smooth though, so we can try to tweak the rotation effect; when `active` is `false`, we no longer want to use the rotation calculated from the sine wave, but we want to rotate to `0`. For this, we have to pass the `active` parameter into the `Wobble` modifier:

```swift
struct Wobble: ViewModifier, Animatable {
    var value: Double
    var active: Bool

    var animatableData: Double {
        get { value }
        set { value = newValue }
    }

    func body(content: Content) -> some View {
        let rotation = sin(value * 2 * .pi) * 10
        return content
            .rotationEffect(active ? .degrees(rotation) : .zero)
    }
}

extension View {
    func wobbleAlt(active: Bool) -> some View {
        self
            .modifier(Wobble(value: active ? 1 : 0, active: active))
            .animation(active ? .linear.repeatForever(autoreverses: false) : .linear, value: active)
    }
}
```

18:11 Now the icon slowly rotates back to `0` degrees when we stop the wobble effect. This animation feels slow because the path back from the icon's current rotation to `0` is always shorter than a full cycle through the sine wave. And this rotation effect is animating in addition to what we're doing in the `Wobble` modifier. If we take the transaction, which carries the current animation, and set it to `nil`, we should see that it'll be slightly different:

```swift
struct Wobble: ViewModifier, Animatable {
    var value: Double
    var active: Bool

    var animatableData: Double {
        get { value }
        set { value = newValue }
    }

    func body(content: Content) -> some View {
        let rotation = sin(value * 2 * .pi) * 10
        return content
            .rotationEffect(active ? .degrees(rotation) : .zero)
            .transaction { transaction in
                transaction.animation = nil
            }
    }
}
```

19:22 Now, the icon's rotation jumps back to `0` instantly when `active` switches to `false`.

19:30 More specifically, when `active` is `false`, the `.linear` animation defined in `wobbleAlt` causes the `Wobble` modifier to reexecute and interpolate its animatable data. But because the `active` Boolean is `false`, the rotation effect is set to `0`. Normally, the rotation effect would animate toward that `0` value, but because we set the transaction's animation to `nil`, the rotation effect jumps directly to `0`. And we don't need the transaction's animation for the wobble effect, because that's driven by the animatable modifier's `body` method being executed once per frame, continuously updating the rotation effect.

20:17 It really helps to have a good mental model of how the view tree works, how a view tree updates a render tree, and how transactions are used during the update to animate the changes. But even then, the details can be tricky — does specifying `nil` for an animation mean we want no animation, or does it mean we want to keep the current animation in place? Once we get the hang of this, we can even use these older APIs to make the animations work the way we want them to, and we could build a phase animator on top of this.
