00:06 We want to add some more features to our staggered animations today. Currently, we've hardcoded the sequence in which views appear by relying on the order in which the preference values are propagated up. We want to make this order configurable by supporting priorities and by making it possible to sort views by their geometry.

## Priorities

00:24 In our current setup, the big blue rectangle sits at the top of the view, so it's the first to appear. We'd like to give this view a lower priority, so that the little boxes animate in first, followed by the blue one. We'll make `0` the default priority, so we should be able to give the blue box a priority of `-1` to make it appear last:

```swift
// ...
rect.fill(.blue.gradient)
    .frame(height: 120)
    .stagger(
        transition: .move(edge: .top).combined(with: .opacity),
        priority: -1
    )
// ...
```

00:58 To make this possible, we have to add the `priority` parameter to the `stagger` methods and to the `Stagger` view modifier:

```swift
struct Stagger<T: Transition>: ViewModifier {
    var transition: T
    var priority: Double
    @Namespace var id
    @Environment(\.delays) var delays
    @State private var visible = false
    
    func body(content: Content) -> some View {
        // ...
    }
}

// ...

extension View {
    func stagger(priority: Double = 0) -> some View {
        modifier(Stagger(transition: .opacity, priority: priority))
    }
    
    func stagger<T: Transition>(transition: T, priority: Double = 0) -> some View {
        modifier(Stagger(transition: transition, priority: priority))
    }
    
    func staggerContainer() -> some View {
        modifier(StaggerContainer())
    }
}
```

01:38 In `Stagger`, we need to propagate the priority up the view tree, together with the namespace ID. We change the preference key's value into a struct to accommodate this:

```swift
struct StaggerKey: PreferenceKey {
    struct Payload {
        var id: Namespace.ID
        var priority: Double
    }
    
    static let defaultValue: [Payload] = []
    static func reduce(value: inout [Payload], nextValue: () -> [Payload]) {
        value.append(contentsOf: nextValue())
    }
}
```

02:50 We create a payload for the preference in `Stagger`:

```swift
struct Stagger<T: Transition>: ViewModifier {
    var transition: T
    var priority: Double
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
            .preference(key: StaggerKey.self, value: [.init(id: id, priority: priority)])
            .onChange(of: delays[id]) { _, delay in
                guard let delay else { return }
                withAnimation(.default.delay(delay)) {
                    visible = true
                }
            }
    }
}
```

03:13 In `StaggerContainer`, we now have to receive the payloads and filter out the ones with IDs we've already seen:

```swift
struct StaggerContainer: ViewModifier {
    // ...
    
    func body(content: Content) -> some View {
        content
            .environment(\.delays, delays)
            .onPreferenceChange(StaggerKey.self) { payloads in
                self.viewIDs = payloads.filter { !seen.contains($0.id) }
                seen.formUnion(self.viewIDs.map(\.id))
            }
    }
}
```

04:05 Since we're now storing an array of payloads in the state property, we can give the property a name that more clearly communicates its function — an array of payloads for views that still need to be animated to appear:

```swift
struct StaggerContainer: ViewModifier {
    @State private var remainingPayloads: [StaggerKey.Payload] = []
    @State private var seen: Set<Namespace.ID> = []
    
    var delays: [Namespace.ID: Double] {
        // ...
    }
    
    func body(content: Content) -> some View {
        content
            .environment(\.delays, delays)
            .onPreferenceChange(StaggerKey.self) { payloads in
                self.remainingPayloads = payloads.filter { !seen.contains($0.id) }
                seen.formUnion(self.remainingPayloads.map(\.id))
            }
    }
}
```

04:51 To use `onPreferenceChange`, the payload struct needs to be `Equatable`. This conformance is automatically synthesized, and we usually like to conform to the more powerful `Hashable` protocol, which inherits from `Equatable`:

```swift
struct StaggerKey: PreferenceKey {
    struct Payload: Hashable {
        var id: Namespace.ID
        var priority: Double
    }
    
    // ...
}
```

05:04 Finally, we have to update the computation of `delays` to work with the `remainingPayloads` array:

```swift
struct StaggerContainer: ViewModifier {
    @State private var remainingPayloads: [StaggerKey.Payload] = []
    @State private var seen: Set<Namespace.ID> = []
    
    var delays: [Namespace.ID: Double] {
        Dictionary(uniqueKeysWithValues: remainingPayloads.enumerated().map { (ix, payload) in
            (payload.id, Double(ix) * 0.1)
        })
    }
    
    // ...
}
```

05:46 Our code now compiles, and it still works the same way as before, but now we can use the priorities to sort the payloads. By first sorting the payloads by their priorities, we make sure a payload with a higher priority appears earlier:

```swift
struct StaggerContainer: ViewModifier {
    @State private var remainingPayloads: [StaggerKey.Payload] = []
    @State private var seen: Set<Namespace.ID> = []
    
    var delays: [Namespace.ID: Double] {
        let sorted = remainingPayloads.sorted(by: { l, r in
            l.priority > r.priority
        })
        return Dictionary(uniqueKeysWithValues: sorted.enumerated().map { (ix, payload) in
            (payload.id, Double(ix) * 0.1)
        })
    }
    
    // ...
}
```

06:33 Now the blue rectangle shows up after the last small block has appeared. We can experiment some more with this and give the even children a higher priority than the odd ones:

```swift
struct ContentView: View {
    @State var colors = sampleColors
    
    var body: some View {
        let rect = RoundedRectangle(cornerRadius: 16)
        VStack(spacing: 16) {
            rect.fill(.blue.gradient)
                .frame(height: 120)
                .stagger(
                    transition: .move(edge: .top).combined(with: .opacity),
                    priority: -1
                )
            LazyVGrid(columns: [.init(.adaptive(minimum: 80), spacing: 16)], spacing: 16) {
                ForEach(Array(colors.enumerated()), id: \.element.id) { ix, color in
                    rect.fill(color.color.gradient)
                        .frame(height: 80)
                        .stagger(transition: .scale, priority: ix.isMultiple(of: 2) ? 3 : 2)
                }
            }
            Button("Add") {
                // ...
            }
        }
        .padding()
        .staggerContainer()
    }
}
```

## Geometries

07:22 Priorities give us a way to manually control which views should be animated in before others. But we could also base the sequence on the geometries of the views. For that, we have to propagate the frames of the staggered views up to `StaggerContainer`.

07:42 Our intuition is to create an `Anchor<CGRect>` for each payload, but that would require us to resolve the anchors in the coordinate space of the container. We don't need to perform this extra step if we just want to compare the views' positions in the global coordinate space.

08:48 To find each view's frame in the global coordinate space, we add an overlay with a geometry reader to the staggered view. Inside the geometry reader's view builder, we set the payload preference on a `Color.clear` view:

```swift
struct Stagger<T: Transition>: ViewModifier {
    var transition: T
    var priority: Double
    @Namespace var id
    @Environment(\.delays) var delays
    @State private var visible = false
    
    func body(content: Content) -> some View {
        transition.apply(content: content, phase: visible ? .identity : .willAppear)
            // ...
            .overlay {
                GeometryReader  { proxy in
                    let frame = proxy.frame(in: .global)
                    Color.clear
                        .preference(key: StaggerKey.self, value: [.init(id: id, priority: priority, frameInGlobal: frame)])
                    
                }
            }
            // ...
    }
}
```

09:19 Now we can consider the geometries of the staggered views when computing their delays. For example, we can first sort the views by their priorities, and then by their `minX` position, to make the views come in left to right:

```swift
struct StaggerContainer: ViewModifier {
    // ...
    
    var delays: [Namespace.ID: Double] {
        let sorted = remainingPayloads.sorted(by: { l, r in
            if l.priority > r.priority { return true }
            if l.priority < r.priority { return false }
            return l.frameInGlobal.minX < r.frameInGlobal.minX
        })
        return Dictionary(uniqueKeysWithValues: sorted.enumerated().map { (ix, payload) in
            (payload.id, Double(ix) * 0.1)
        })
    }
    
    // ...
}
```

10:45 Or we can compute the views' distances to the global origin so that the views closer to the top-left corner of the screen appear earlier:

```swift
struct StaggerContainer: ViewModifier {
    // ...
    
    var delays: [Namespace.ID: Double] {
        let sorted = remainingPayloads.sorted(by: { l, r in
            if l.priority > r.priority { return true }
            if l.priority < r.priority { return false }
            let lDist = l.frameInGlobal.minX * l.frameInGlobal.minX + l.frameInGlobal.minY * l.frameInGlobal.minY
            let rDist = r.frameInGlobal.minX * r.frameInGlobal.minX + r.frameInGlobal.minY * r.frameInGlobal.minY
            return lDist < rDist
        })
        return Dictionary(uniqueKeysWithValues: sorted.enumerated().map { (ix, payload) in
            (payload.id, Double(ix) * 0.1)
        })
    }
    
    // ...
}
```

## Conclusion

12:38 We've now seen how we can build the basic version of a staggered animation. On top of this, we can keep building more features and abstractions for sorting and grouping views to create any type of animation. We can tweak this however we want, but the foundation stays very simple — we just call `stagger` on the individual elements, and then we wrap them in a `staggerContainer`.

13:07 A potential extra feature could be the ability to connect views together and have them appear simultaneously. For this, we could give one view a custom ID, and then on another view, we'd say something like `stagger(simultaneouslyWith:)`. We'd add the connected ID to the payload to propagate it up and use it in our sorting.

13:35 It'd also be nice to open up the sorting itself. If we'd pass a sorting closure in as a parameter to the container, the user would have total freedom to control the order in which the views appear.

13:52 We'll call it a series for now. We can see if we'll have something more to say about staggered animations two years down the road, but we'll look at a different topic next week.
