00:06 Today, we'll refactor the huge `PhotosView` we wrote over the past few episodes. We wrote everything in one view: the detail photo is overlaid on the grid, and all of the view's state is shared between all parts of the view. So now, let's see how we can take this apart.

## Organizing Code into Files

00:34 First, we can move `TransitionReader` and everything that belongs to it into a separate file. Not only does this clean up the view file, but we can also limit access to some of the implementation details, e.g. by making the `TransitionIsActiveKey` environment key `fileprivate`:

```swift
import SwiftUI

fileprivate struct TransitionIsActiveKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    var transitionIsActive: Bool {
        get { self[TransitionIsActiveKey.self] }
        set { self[TransitionIsActiveKey.self] = newValue }
    }
}

struct TransitionReader<Content: View>: View {
    var content: (Bool) -> Content
    @Environment(\.transitionIsActive) var active
    
    var body: some View {
        content(active)
    }
}

struct TransitionActive: ViewModifier {
    var active: Bool
    
    func body(content: Content) -> some View {
        content
            .environment(\.transitionIsActive, active)
    }
}
```

01:35 `DragState` can easily be factored out as well. At some point, we might even delete its `View` conformance, which was only meant for debugging, but we'll leave it in for now:

```swift
import SwiftUI

struct DragState {
    var value: DragGesture.Value
    var detailPosition: CGPoint
    
    var velocity: CGSize = .zero
    
    var target: CGPoint?
    
    mutating func update(_ newValue: DragGesture.Value) {
        let interval = newValue.time.timeIntervalSince(value.time)
        velocity = (newValue.translation - value.translation) / interval
        value = newValue
    }
    
    var currentPosition: CGPoint {
        detailPosition + value.translation
    }
    
    var directionToTarget: CGPoint? {
        target.map { $0 - currentPosition }
    }
    
    var shouldClose: Bool {
        velocity.height > 0
    }
    
    var initialVelocity: CGFloat? {
        guard let d = directionToTarget else { return nil }
        let projectedVelocityLength = velocity.dot(d) / d.length
        let normalizedProjectedVelocity = projectedVelocityLength / d.length
        return normalizedProjectedVelocity
    }
}

extension DragState: View {
    var body: some View {
        ZStack(alignment: .topLeading) {
            Line(start: value.location, end: value.location + velocity)
                .foregroundColor(.orange)
            if let d = directionToTarget {
                Line(start: value.location, end: value.location + d)
                    .foregroundColor(.blue)
                let initial = d * initialVelocity!
                Line(start: value.location, end: value.location + initial)
                    .foregroundColor(.green)
            }
        }
    }
}
```

02:14 We move the code for measuring — `GridKey`, `measureGridCell`, etc. — into a separate file as well:

```swift
import SwiftUI

struct GridKey: PreferenceKey {
    static var defaultValue: [Int: CGPoint]
    static func reduce(value: inout [Int: CGPoint], nextValue: () -> [Int: CGPoint]) {
        value.merge(nextValue(), uniquingKeysWith: { $1 })
    }
}

extension View {
    func measureGridCell(id: Int) -> some View {
        background(GeometryReader { proxy in
            Color.clear.preference(key: GridKey.self, value: [
                id: proxy.frame(in: .global).center)
            ])
        })
    }
    
    func onAppearOrChange<Value: Equatable>(of value: Value, perform: @escaping (Value) -> ()) -> some View {
        self.onChange(of: value) { perform($0) }
            .onAppear { perform(value) }
    }
}
```

## Detail View

03:06 What's left is a still very large `PhotosView`, out of which we want to pull the detail view and the grid view. We'll keep the `detail` property in `PhotosView`, because this is state that needs to be shared between the grid and the detail view:

```swift
struct PhotosView: View {
    // ...

    @ViewBuilder
    var detailView: some View {
        if let d = detail {
            DetailView(detail: d)
        }
    }
    
    // ...
}
```

05:07 `DetailView` also needs to receive the namespace for the matched geometry effect from the outside, but the faux namespace used to disable the effect can be hidden inside:

```swift
struct DetailView: View {
    var detail: Int
    var namespace: Namespace.ID
    @Namespace private var dummyNS

    var body: some View {
        ZStack {
            TransitionReader { active in
                Image("beach_\(detail)")
                    .resizable()
                    .mask {
                        Rectangle().aspectRatio(1, contentMode: active ? .fit : .fill)
                    }
                    .matchedGeometryEffect(id: detail, in: active ? namespace : dummyNS, isSource: false)
                    .aspectRatio(contentMode: .fit)
                    .offset(offset)
                    .background(GeometryReader { proxy in
                        Color.clear.onAppearOrChange(of: proxy.frame(in: .global).center) { detailCenter = $0 }
                    })
                    .scaleEffect(active ? 1 : dragScale)
                    .gesture(detailGesture)
            }
        }
        .zIndex(2)
        .id(detail)
        .transition(.modifier(active: TransitionActive(active: true), identity: TransitionActive(active: false)))
    }
}
```

05:39 That means we can remove `dummyNS` from `PhotosView`. And now that the detail view can be defined in just a few lines, we can include it directly in `body`, rather than in another computed property:

```swift
struct PhotosView: View {
    // ...
    
    var body: some View {
        VStack {
            Toggle("Slow Animations", isOn: $slowAnimations)
            ZStack {
                photoGrid
                    .opacity(gridOpacity)
                    .animation(animation, value: gridOpacity == 0)
                if let d = detail {
                    DetailView(detail: d, namespace: namespace)
                }
            }
            .animation(animation, value: detail)
        }
        .overlay {
            debug?.ignoresSafeArea()
        }
    }
    
    // ...
}
```

06:42 The `detailCenter` and `dragState` properties can be moved into `DetailView`, as can the definition of the gesture:

```swift
struct DetailView: View {
    var detail: Int
    var namespace: Namespace.ID
    @State private var detailCenter: CGPoint = .zero
    @State private var dragState: DragState?
    @Namespace private var dummyNS

    var detailGesture: some Gesture {
        // ...
    }

    // ...
}
```

08:25 The `offset` property belongs with the drag gesture, so it should also move into `DetailView`. However, the `gridOpacity` property depends on `dragScale` and thus on `offset`, so we'll need a way to update `dragScale` from within the detail view. By passing on a binding, `dragScale` can remain in `PhotosView` as a state property, but its computation can be done in `DetailView`:

```swift
struct PhotosView: View {
    // ...
    @State private var dragScale: CGFloat = 1
    // ...
    
    var body: some View {
        VStack {
            Toggle("Slow Animations", isOn: $slowAnimations)
            ZStack {
                photoGrid
                    .opacity(gridOpacity)
                    .animation(animation, value: gridOpacity == 0)
                if let d = detail {
                    DetailView(detail: d, namespace: namespace, dragScale: $dragScale)
                    }
                }
            .animation(animation, value: detail)
            }
        }
    }
    
    // ...
    
    var gridOpacity: CGFloat {
        guard detail != nil else { return 1 }
        return (1 - dragScale) * 1.3
    }
}
```

```swift
struct DetailView: View {
    var detail: Int
    var namespace: Namespace.ID
    @Binding var dragScale: CGFloat
    @State private var detailCenter: CGPoint = .zero
    @State private var dragState: DragState?
    @Namespace private var dummyNS

    var detailGesture: some Gesture {
        // ...
    }
    
    var offset: CGSize {
        dragState?.value.translation ?? .zero
    }
    

    var body: some View {
        ZStack {
            // ...
        }
        .onChange(of: offset.height) { height in
            dragScale = {
                guard height > 0 else { return 1 }
                return 1 - height/1000
            }()
        }
        .zIndex(2)
        .id(detail)
        .transition(.modifier(active: TransitionActive(active: true), identity: TransitionActive(active: false)))

    }
}
```

10:36 The compiler tells us we also need the `slowAnimations` state inside `DetailView`, so we add it as a property that can be set from the outside:

```swift
struct DetailView: View {
    var detail: Int
    var namespace: Namespace.ID
    @Binding var dragScale: CGFloat
    var slowAnimations: Bool
    @State private var detailCenter: CGPoint = .zero
    @State private var dragState: DragState?
    @Namespace private var dummyNS

    // ...
}
```

11:13 Another compiler error is caused by `DetailView` trying to set `detail = nil` to dismiss itself. Now that `DetailView` is a separate view, it doesn't make sense for it to know the ID or index of the selected photo — it only needs a way to reset the selection. For this, we can take a closure that gets passed in from `PhotosView`:

```swift

struct DetailView: View {
    // ...
    var close: () -> ()
    // ...

    var detailGesture: some Gesture {
        let tap = TapGesture().onEnded {
            close()
        }
        let drag = DragGesture(coordinateSpace: .global).onChanged { value in
            if dragState == nil {
                dragState = DragState(value: value, detailPosition: detailCenter)
            } else {
                dragState!.update(value)
            }
        }.onEnded { value in
            guard var d = dragState else { return }
            d.target = d.shouldClose ? gridCenters[detail!]! : detailCenter
            withAnimation(.interpolatingSpring(mass: 5, stiffness: 200, damping: 100, initialVelocity: d.initialVelocity ?? 0).speed(slowAnimations ? 0.2 : 1)) {
                dragState = nil
                if d.shouldClose {
                    close()
                }
            }
        }
        
        return drag.simultaneously(with: tap)
    }
    
    // ...
}
```

```swift
DetailView(detail: d, namespace: namespace, dragScale: $dragScale, slowAnimations: slowAnimations, close: { detail = nil })
```

12:03 `DetailView` doesn't need to receive the entire `gridCenters` array either — it only needs to know the center of the currently selected photo in the grid:

```swift
struct DetailView: View {
    var detail: Int
    var namespace: Namespace.ID
    var centerInGrid: CGPoint
    @Binding var dragScale: CGFloat
    var slowAnimations: Bool
    var close: () -> ()
    @State private var detailCenter: CGPoint = .zero
    @State private var dragState: DragState?
    @Namespace private var dummyNS

    var detailGesture: some Gesture {
        let tap = TapGesture().onEnded {
            close()
        }
        let drag = DragGesture(coordinateSpace: .global).onChanged { value in
            if dragState == nil {
                dragState = DragState(value: value, detailPosition: detailCenter)
            } else {
                dragState!.update(value)
            }
        }.onEnded { value in
            guard var d = dragState else { return }
            d.target = d.shouldClose ? centerInGrid : detailCenter
            withAnimation(.interpolatingSpring(mass: 5, stiffness: 200, damping: 100, initialVelocity: d.initialVelocity ?? 0).speed(slowAnimations ? 0.2 : 1)) {
                dragState = nil
                if d.shouldClose {
                    close()
                }
            }
        }
        
        return drag.simultaneously(with: tap)
    }
    // ...
}
```

```swift
DetailView(detail: d, namespace: namespace, centerInGrid: gridCenters[d]!, dragScale: $dragScale, slowAnimations: slowAnimations, close: { detail = nil })
```

12:59 Everything still works when we run the app, so we've successfully pulled `DetailView` out. Although the view could be simplified even further, let's focus on the big picture and also pull the grid out to its own view.

## Grid View

13:27 We create a new file for `GridView`. This view also needs to receive the namespace for the matched geometry effect, and it needs a binding to update `detail` when a photo gets selected:

```swift
import SwiftUI

struct GridView: View {
    @Binding var detail: Int?
    var namespace: Namespace.ID
    
    var body: some View {
        ScrollView {
            LazyVGrid(columns: [.init(.adaptive(minimum: 100, maximum: .infinity), spacing: 3)], spacing: 3) {
                ForEach(1..<11) { ix in
                    Image("beach_\(ix)")
                        .resizable()
                        .measureGridCell(id: ix)
                        .matchedGeometryEffect(id: ix, in: namespace)
                        .aspectRatio(contentMode: .fill)
                        .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity)
                        .clipped()
                        .aspectRatio(1, contentMode: .fit)
                        .contentShape(Rectangle())
                        .onTapGesture {
                            detail = ix
                        }
                }
            }
        }
    }
}
```

14:17 That's it already — the grid doesn't have that many dependencies.

## Measurements

14:24 `GridView` measures the center points of the grid cells and propagates them up through the preference system. The only place we use these points is in the `DetailView`. This is a perfect use case for `overlayPreferenceValue`, which can construct an overlay from a preference value. By using this helper, we can get rid of both the `onPreferenceChange` call and the `gridCenters` property. Adding the grid view is now a one-liner that can be written directly in `body`:

```swift
struct PhotosView: View {
    @State private var detail: Int? = nil
    @State private var slowAnimations = false
    @State private var dragScale: CGFloat = 1
    @Namespace private var namespace
    
    var body: some View {
        VStack {
            Toggle("Slow Animations", isOn: $slowAnimations)
            GridView(detail: $detail, namespace: namespace)
                .opacity(gridOpacity)
                .animation(animation, value: gridOpacity == 0)
                .overlayPreferenceValue(GridKey.self) { centers in
                    if let d = detail {
                        DetailView(detail: d, namespace: namespace, centerInGrid: centers[d]!, dragScale: $dragScale, slowAnimations: slowAnimations, close: { detail = nil })
                    }
                }
                .animation(animation, value: detail)
        }
    }
    
    var animation: Animation {
        .default.speed(slowAnimations ? 0.2 : 1)
    }
    
    var gridOpacity: CGFloat {
        guard detail != nil else { return 1 }
        return (1 - dragScale) * 1.3
    }
}
```

16:48 We can keep chiseling away at the measuring code, because we don't actually need the center points of all grid cells. We only need to know the center of the grid cell of the currently selected photo. 

So first, we add a Boolean parameter to the `measureGridCell` helper to specify whether or not it needs to do its job, and we change `GridKey` to store a single, optional `CGPoint?` instead of a dictionary of points:

```swift
struct GridKey: PreferenceKey {
    static var defaultValue: CGPoint?
    static func reduce(value: inout CGPoint?, nextValue: () -> CGPoint?) {
        value = value ?? nextValue()
    }
}

extension View {
    func measureGridCell(id: Int, selected: Bool) -> some View {
        background {
            if selected {
                GeometryReader { proxy in
                    Color.clear
                        .preference(key: GridKey.self, value: proxy.frame(in: .global).center)
                }
            }
        }
    }

    // ...
}
```

19:04 From `PhotosView`, we pass the grid center point to `DetailView` if it's non-`nil`:

```swift
struct PhotosView: View {
    // ...
    
    var body: some View {
        VStack {
            Toggle("Slow Animations", isOn: $slowAnimations)
            GridView(detail: $detail, namespace: namespace)
                .opacity(gridOpacity)
                .animation(animation, value: gridOpacity == 0)
                .overlayPreferenceValue(GridKey.self) { center in
                    if let d = detail, let c = center {
                        DetailView(detail: d, namespace: namespace, centerInGrid: c, dragScale: $dragScale, slowAnimations: slowAnimations, close: { detail = nil })
                    }
                }
                .animation(animation, value: detail)
        }
    }
    
    // ...
}
```

19:34 Finally, we need to provide the `selected` parameter to `measureGridCell`. By comparing the index of the current iteration to the detail selection, we make sure to only measure the grid cell of the selected photo:

```swift
struct GridView: View {
    @Binding var detail: Int?
    var namespace: Namespace.ID
    
    var body: some View {
        ScrollView {
            LazyVGrid(columns: [.init(.adaptive(minimum: 100, maximum: .infinity), spacing: 3)], spacing: 3) {
                ForEach(1..<11) { ix in
                    Image("beach_\(ix)")
                        .resizable()
                        .measureGridCell(id: ix, selected: ix == detail)
                        // ...
                }
            }
        }
    }
}
```

## Finishing Up

19:58 Before we wrap up, we also move the `id` and `zIndex` modifiers from `DetailView` to `PhotosView`, because they have more to do with how the detail view overlay behaves in the context of the grid view:

```swift
struct PhotosView: View {
    @State private var detail: Int? = nil
    @State private var slowAnimations = false
    @State private var dragScale: CGFloat = 1
    @Namespace private var namespace
    
    var body: some View {
        VStack {
            Toggle("Slow Animations", isOn: $slowAnimations)
            GridView(detail: $detail, namespace: namespace)
                .opacity(gridOpacity)
                .animation(animation, value: gridOpacity == 0)
                .overlayPreferenceValue(GridKey.self) { center in
                    if let d = detail, let c = center {
                        DetailView(detail: d, namespace: namespace, centerInGrid: c, dragScale: $dragScale, slowAnimations: slowAnimations, close: { detail = nil })
                            .zIndex(2)
                            .id(detail)
                    }
                }
                .animation(animation, value: detail)
        }
    }
    
    var animation: Animation {
        .default.speed(slowAnimations ? 0.2 : 1)
    }
    
    var gridOpacity: CGFloat {
        guard detail != nil else { return 1 }
        return (1 - dragScale) * 1.3
    }
}
```

21:49 If we wanted to keep going, we could think about how `GridView` exposes the selected cell's center point through a preference key. This is part of the view's public API, and we'd have to mention it if we were to write documentation for the view. We could make this more user-friendly by providing a helper method called `overlayWithSelectedGridCenter`, which could take a view builder that receives the measured center point. Then, we could make `GridKey` private to the grid view.

22:45 But we're already pretty happy with our progress. If we have to open this project in a few months from now, we'll probably be able to find our way around pretty quickly. So next week, let's try a different challenge.
