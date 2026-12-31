00:06 Our staggering implementation works, but it isn't very flexible: we have no control over the order in which the views appear, and views always appear by an opacity transition. It'd be nice if the API allowed users to customize these aspects.

00:26 For the appearance style, we could try defining an enum that describes all possible cases, or we could accept a custom view modifier. But SwiftUI already has a tool for defining how views should appear or disappear, and that's the `.transition` modifier. It'd be great if we can hook into that.

## Transition Parameter

00:55 We get the values we usually pass into `.transition` by choosing a static constant of the `AnyTransition` type. This type doesn't let us manually modify an existing view, nor does it allow us to apply a transition partially. However, since iOS 17, transitions are no longer `AnyTransition` implementations, but different types conforming to the `Transition` protocol. And this protocol does expose a method that lets us apply the transition to any view:

```swift
// ...
let t = ScaleTransition(0.5)
t.apply(content: content, phase: .identity)
// ...
```

03:21 Instead of using the `.opacity` modifier, `Stagger` could accept a transition value and apply it to its content view. Using the transition phase parameter, we can specify whether or not the view is visible.

03:50 Let's refactor `Stagger`. We add a generic type parameter for the type of transition, and we add a property to store the transition value. In the `body` method, we call `apply` on the transition, passing in the content view and a phase. For the phase, we can choose from `.willAppear`, `.identity`, or `.didDisappear`. We choose the `.willAppear` phase if the `visible` flag is `false` and the `.identity` phase if `visible` is `true`:

```swift
struct Stagger<T: Transition>: ViewModifier {
    var transition: T
    @Namespace var id
    @Environment(\.delays) var delays
    @State private var visible = false

    func body(content: Content) -> some View {
        transition.apply(content: content, phase: visible ? .identity : .willAppear)
            .preference(key: StaggerKey.self, value: [id])
            .onChange(of: delays[id]) { _, delay in
                guard let delay else { return }
                withAnimation(.default.delay(delay)) {
                    visible = true
                }
            }
    }
}
```

05:09 Now, we need to pass a `Transition` value into each instance of the `Stagger` modifier. We keep the `stagger` helper method, which can pass the `.opacity` transition in as the default. We add a second, generic variant that accepts any transition as a parameter:

```swift
extension View {
    func stagger() -> some View {
        modifier(Stagger(transition: .opacity))
    }

    func stagger<T: Transition>(transition: T) -> some View {
        modifier(Stagger(transition: transition))
    }

    // ...
}
```

06:03 Now we can specify different transitions in our sample view. After doing this, the large rectangle at the top of the view still appears by fading in, while the smaller rectangles appear by scaling up:

```swift
struct ContentView: View {
    var body: some View {
        let rect = RoundedRectangle(cornerRadius: 16)
        VStack(spacing: 16) {
            rect.fill(.blue.gradient)
                .frame(height: 120)
                .stagger()
            LazyVGrid(columns: [.init(.adaptive(minimum: 80), spacing: 16)], spacing: 16) {
                ForEach(sampleColors) { color in
                    rect.fill(color.color.gradient)
                        .frame(height: 80)
                        .stagger(transition: .scale)
                }
            }
        }
        .padding()
        .staggerContainer()

    }
}
```

06:25 By leveraging the `Transition` API, we get a lot of freedom to choose our own animations. We can even compose transitions:

```swift
.stagger(transition: .move(edge: .top).combined(with: .opacity))
```

## Inserting More Views

06:42 Let's move on to something else. We're wondering how the staggered transition works when we dynamically add more views. Let's try that out by adding a button that appends another element to the colors array:

```swift
struct ContentView: View {
    @State var colors = sampleColors

    var body: some View {
        let rect = RoundedRectangle(cornerRadius: 16)
        VStack(spacing: 16) {
            rect.fill(.blue.gradient)
                .frame(height: 120)
                .stagger(transition: .move(edge: .top).combined(with: .opacity))
            LazyVGrid(columns: [.init(.adaptive(minimum: 80), spacing: 16)], spacing: 16) {
                ForEach(colors) { color in
                    rect.fill(color.color.gradient)
                        .frame(height: 80)
                        .stagger(transition: .scale)
                }
            }
            Button("Add") {
                colors.append(.init(color: Color(hue: .random(in: 0...1), saturation: 0.6, brightness: 0.6)))
            }
        }
        .padding()
        .staggerContainer()

    }
}
```

07:18 When we press the button, it takes quite a while for the new color to show up. And it takes longer and longer each time we add another color. This is because we calculate the delay for each view from its index in the array of view IDs. That's something we should fix.

07:44 In `StaggerContainer`, we need to keep track of the views we've already seen. A naive approach would be to filter the received view IDs to values that don't exist in the state property array:

```swift
struct StaggerContainer: ViewModifier {
    @State private var viewIDS: [Namespace.ID] = []

    var delays: [Namespace.ID: Double] {
        Dictionary(uniqueKeysWithValues: viewIDS.enumerated().map { (ix, id) in
            (id, Double(ix) * 0.1)
        })
    }

    func body(content: Content) -> some View {
        content
            .environment(\.delays, delays)
            .onPreferenceChange(StaggerKey.self) { viewIDs in
                self.viewIDS = viewIDs.filter { !self.viewIDs.contains($0) }
            }
    }
}
```

08:32 That works a little bit better; the new color appears instantly when we press the button. But if we press it again, the second new color takes quite a while again. And this makes sense, because by filtering the view IDs each time we observe a change to the preference, we're throwing out our bookkeeping of which views we've already seen.

09:09 Let's add an overlay to each staggered view to see its computed delay:

```swift
struct Stagger<T: Transition>: ViewModifier {
    var transition: T
    @Namespace var id
    @Environment(\.delays) var delays
    @State private var visible = false

    func body(content: Content) -> some View {
        transition.apply(content: content, phase: visible ? .identity : .willAppear)
            .overlay {
                if let d = delays[id] {
                    Text("\(d, format: .number.precision(.fractionLength(2)))")
                }
            }
            .preference(key: StaggerKey.self, value: [id])
            .onChange(of: delays[id]) { _, delay in
                guard let delay else { return }
                withAnimation(.default.delay(delay)) {
                    visible = true
                }
            }
    }
}
```

09:45 Initially, we see the correct delays computed for each of the subviews. When we press the button to add another view, the existing views no longer have a delay, and only the new view receives a delay (of `0.00`). After pressing the button again, the original views receive a delay again, even though they're already visible.

10:22 To prevent the extra delay, we have to store a separate set of view IDs we received in `StaggerContainer`:

```swift
struct StaggerContainer: ViewModifier {
    @State private var viewIDS: [Namespace.ID] = []
    @State private var seen: Set<Namespace.ID> = []
    
    // ...
}
```

10:57 In the `onPreferenceChange` closure, we filter out the view IDs that are already present in the `seen` set, and we add the new IDs to `seen`:

```swift
struct StaggerContainer: ViewModifier {
    // ...
    
    func body(content: Content) -> some View {
        content
            .environment(\.delays, delays)
            .onPreferenceChange(StaggerKey.self) { viewIDs in
                self.viewIDS = viewIDs.filter { !seen.contains($0) }
                seen.formUnion(self.viewIDS)
            }
    }
}
```

11:38 That works much better. We can also try out adding multiple new views at once:

```swift
struct ContentView: View {
    @State var colors = sampleColors
    
    var body: some View {
        let rect = RoundedRectangle(cornerRadius: 16)
        VStack(spacing: 16) {
            // ...
            Button("Add") {
                for _ in 0..<5 {
                    colors.append(.init(color: Color(hue: .random(in: 0...1), saturation: 0.6, brightness: 0.6)))
                }
            }
        }
        .padding()
        .staggerContainer()
    }
}
```

## Trying Another Approach

12:35 Perhaps there's a way of achieving the same result without having the `seen` set. What if each `Stagger` view only propagates its ID up if it hasn't yet appeared? To do this, we can set an empty array as the preference value if the `visible` flag is set to `true`:

```swift
struct Stagger<T: Transition>: ViewModifier {
    var transition: T
    @Namespace var id
    @Environment(\.delays) var delays
    @State private var visible = false

    func body(content: Content) -> some View {
        transition.apply(content: content, phase: visible ? .identity : .willAppear)
            .overlay {
                if let d = delays[id] {
                    Text("\(d, format: .number.precision(.fractionLength(2)))")
                }
            }
            .preference(key: StaggerKey.self, value: visible ? [] : [id])
            .onChange(of: delays[id]) { _, delay in
                guard let delay else { return }
                withAnimation(.default.delay(delay)) {
                    visible = true
                }
            }
    }
}
```

13:27 Then we don't have to filter out the known view IDs in `StaggerContainer`:

```swift
struct StaggerContainer: ViewModifier {
    @State private var viewIDS: [Namespace.ID] = []
//    @State private var seen: Set<Namespace.ID> = []
    
    var delays: [Namespace.ID: Double] {
        Dictionary(uniqueKeysWithValues: viewIDS.enumerated().map { (ix, id) in
            (id, Double(ix) * 0.1)
        })
    }
    
    func body(content: Content) -> some View {
        content
            .environment(\.delays, delays)
            .onPreferenceChange(StaggerKey.self) { viewIDs in
                self.viewIDS = viewIDs
//                self.viewIDS = viewIDs.filter { !seen.contains($0) }
//                seen.formUnion(self.viewIDS)
            }
    }
}
```

13:48 Now, the staggered animation still works, and we don't have to worry about which views should receive a delay. But there's another problem. For some reason, the last added view doesn't have an overlay, even though it appears after the correct delay. Sometimes, even the two newest subviews have this problem. If we run this in the simulator, we see the same issue, and we also get a warning that the `StaggerKey` preference tried to update multiple times per frame.

15:00 This indicates an issue with the view rendering. And it makes sense if we think about what's happening. When we add a new view after the first staggered animation, the new view isn't visible yet, and it propagates its ID up to the container view. The container view updates its state property, `viewIDs`, causing it to rerender and update the environment with the newly computed delays. The new view reads the delay from the environment and it also rerenders, at which point it changes its preference value to an empty array, because it's now visible. This is the second update within the same display pass, and it causes unexpected results in our view.

15:39 After we undo our changes and go back to using the `seen` set, the warning goes away, and newly added subviews always show an overlay.

## Next Up

16:00 We can expand on this API in so many ways — we could add priorities to indicate which views should render first, or perhaps we could add custom sorting of the staggered views, so that we could start with the leftmost views and work our way to the right. Or, we could make them appear diagonally across the screen. Let's see what happens next.
