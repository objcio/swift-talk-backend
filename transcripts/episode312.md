00:06 Today, we'll try to improve the animations of our photo grid. When we drag a photo around and then let go, it either slides back to the center or shrinks down into the grid. But there's a hard jump between the drag motion and the animation that follows: the moment we let go of a photo after dragging it away from the center, the photo comes to a hard stop before animating back to its target. If we can smoothen this transition, the photo would feel more like a real-world object with inertia.

00:53 To achieve this, we need to consider the current velocity of the view when starting the animation. The system provides a spring animation with a parameter for the initial velocity, but we'll have to do all the hard work of computing this velocity.

## Spring Animation

01:25 We're currently using the `animation` modifier on our view to enable implicit animations. But we need to change this to start the animation from the detail view's gesture, using a `withAnimation` call in the `onEnded` block:

```swift
@GestureState private var offset: CGSize = .zero

var detailGesture: some Gesture {
    let tap = TapGesture().onEnded {
        detail = nil
    }

    let drag = DragGesture().updating($offset) { value, state, _ in
        state = value.translation
    }.onEnded { value in
        let diff = value.predictedEndTranslation.height-value.translation.height
        withAnimation(animation) {
            if diff > 0 {
                detail = nil
            }
        }
    }
    
    return drag.simultaneously(with: tap)
}
```

02:04 When the gesture ends, we need to manually reset the `offset` state from inside the `withAnimation` closure. That means we can no longer store the state in an  `@GestureState` property using the `updating` method. Instead, we have to use a regular `@State` property:

```swift
@State private var offset: CGSize = .zero

var detailGesture: some Gesture {
    let tap = TapGesture().onEnded {
        detail = nil
    }

    let drag = DragGesture().onChanged { value in
        offset = value.translation
    }.onEnded { value in
        let diff = value.predictedEndTranslation.height-value.translation.height
        withAnimation(animation) {
            offset = .zero
            if diff > 0 {
                detail = nil
            }
        }
    }
    
    return drag.simultaneously(with: tap)
}
```

02:59 Now we can switch out the default animation for a spring animation, which lets us specify the parameters that work well for our use case. We'll work on calculating the initial velocity later, but we can already set the other parameters — mass, stiffness, and damping — to values that we've found work well for our use case. We also add a speed modifier that slows down the animation when the toggle is on:

```swift
var detailGesture: some Gesture {
    let tap = TapGesture().onEnded {
        detail = nil
    }

    let drag = DragGesture().onChanged { value in
        offset = value.translation
    }.onEnded { value in
        let diff = value.predictedEndTranslation.height-value.translation.height
        withAnimation(.interpolatingSpring(mass: 1, stiffness: 200, damping: 100, initialVelocity: 0).speed(slowAnimations ? 0.2 : 1)) {
            offset = .zero
            if diff > 0 {
                detail = nil
            }
        }
    }
    
    return drag.simultaneously(with: tap)
}
```

04:40 The animation looks pretty much the same as before, because we're not yet providing an initial velocity that's based on the velocity and the position of the drag gesture and the location we want to animate to.

## Drag Velocity

05:09 The first step is finding out the current drag velocity. The gesture doesn't expose this information, so we have to calculate it ourselves. Since we don't want to pollute our view code with these calculations, we pull out a `DragState` struct in which we can keep track of the gesture's value:

```swift
struct DragState {
    var value: DragGesture.Value

    mutating func update(_ newValue: DragGesture.Value) {
        value = newValue
    }
}
```

06:35 Besides updating `value`, we'll also calculate the velocity in the `update` method. We can store the velocity as a `CGPoint` or `CGSize`, but SwiftUI seems to lean in the direction of using `CGSize` for modeling an offset, such as the translation of a drag gesture, so we'll go with that type as well. This means that the `width` component of the `CGSize` represents the number of points per second the gesture moves to the right.

07:27 We've prepared a `Vector` protocol, to which both `CGPoint` and `CGSize` conform, and we've already implemented basic math operators for conforming types. Thus, calculating the velocity is a matter of finding the distance between the new and previous `value` by subtracting their translations and dividing that by the time passed:

```swift
struct DragState {
    var value: DragGesture.Value
    var velocity: CGSize = .zero
    
    mutating func update(_ newValue: DragGesture.Value) {
        let interval = newValue.time.timeIntervalSince(value.time)
        velocity = (newValue.translation - value.translation) / interval
        value = newValue
    }
}
```

08:39 Back in the view, we add a property to store an optional `DragState?`. In the gesture's `onChanged` closure, we check if we need to initialize a new drag state or if there's an existing value to update:

```swift
@State private var dragState: DragState?

var detailGesture: some Gesture {
    let tap = TapGesture().onEnded {
        detail = nil
    }

    let drag = DragGesture().onChanged { value in
        if dragState == nil {
            dragState = DragState(value: value)
        } else {
            dragState!.update(value)
        }
    }.onEnded { value in
        // ...
    }

    return drag.simultaneously(with: tap)
}
```

09:32 We still need the drag gesture's offset in multiple places throughout the code, so we bring back `offset` as a computed property that returns the translation of `dragState.value`:

```swift
var offset: CGSize {
    dragState?.value.translation ?? .zero
}
```

10:02 To see if the velocity we're calculating makes sense, we print it to the console when the drag gesture ends:

```swift
var detailGesture: some Gesture {
    let tap = TapGesture().onEnded {
        detail = nil
    }

    let drag = DragGesture().onChanged { value in
        if dragState == nil {
            dragState = DragState(value: value)
        } else {
            dragState!.update(value)
        }
    }.onEnded { value in
        let diff = value.predictedEndTranslation.height-value.translation.height
        print(dragState?.velocity)
        withAnimation(.interpolatingSpring(mass: 1, stiffness: 200, damping: 100, initialVelocity: 0).speed(slowAnimations ? 0.2 : 1)) {
            dragState = nil
            if diff > 0 {
                detail = nil
            }
        }
    }

    return drag.simultaneously(with: tap)
}
```

10:35 The printed numbers look alright — i.e. when we drag up and release, we see a negative vertical velocity — but we'll be able to tell more intuitively if we can visualize the velocity vector by drawing an arrow in an overlay on the view. To do so, we copy the drag state into a `debug` property when the gesture ends, and we display the debug state in an overlay:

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
                detailView
            }
            .animation(animation, value: detail)
        }.overlay {
            debug
        }
    }

    // ...
    
    @State private var dragState: DragState?
    @State private var debug: DragState?

    var detailGesture: some Gesture {
        let tap = TapGesture().onEnded {
            detail = nil
        }
        let drag = DragGesture().onChanged { value in
            if dragState == nil {
                dragState = DragState(value: value)
            } else {
                dragState!.update(value)
            }
        }.onEnded { value in
            let diff = value.predictedEndTranslation.height-value.translation.height
            debug = dragState
            withAnimation(.interpolatingSpring(mass: 1, stiffness: 200, damping: 100, initialVelocity: 0).speed(slowAnimations ? 0.2 : 1)) {
                dragState = nil
                if diff > 0 {
                    detail = nil
                }
            }
        }

        return drag.simultaneously(with: tap)
    }
    
    // ...
}
```

11:18 To display `DragState` in an overlay, we can conform the type to `View` and make it output a `Line` drawn from the location where we release the drag, extending in the direction of the velocity vector:

```swift
extension DragState: View {
    var body: some View {
        ZStack(alignment: .topLeading) {
            Line(start: value.location, end: value.location + velocity)
                .foregroundColor(.orange)
        }
    }
}
```

12:23 Once we make sure the coordinate space used for the gesture is the global one, the arrow is drawn in the correct location, because the `PhotosView` covers the entire window, therefore its coordinate space matches the global coordinate space:

```swift
DragGesture(coordinateSpace: .global)
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/312-1.png)

## Measuring the Grid Views

13:32 In addition to the drag velocity, we also need to know from where to where the photo is going to move. This is necessary because the initial velocity parameter of the spring animation is a `CGFloat` that's relative to the distance and direction of the animation itself. So, if the animation is such that a view will travel 200 points to the right, and if the initial velocity of the spring animation should be 100 points per second to the left, then we have to pass in `-0.5`. This number being negative tells the spring animation we want the initial velocity to be away from the end goal. We need to do some measurements to make this calculation.

14:32 Let's first measure the center points of the grid cells. We create a preference key that stores a dictionary of points, keyed by the indices of the grid items. We also write a helper, `measureGridCell`, that finds the center of a view and stores it in the preference:

```swift
struct GridKey: PreferenceKey {
    static var defaultValue: [Int: CGPoint] = [:]
    static func reduce(value: inout [Int: CGPoint], nextValue: () -> [Int: CGPoint]) {
        value.merge(nextValue(), uniquingKeysWith: { $1 })
    }
}

extension View {
    func measureGridCell(id: Int) -> some View {
        background(GeometryReader { proxy in
            Color.clear.preference(key: GridKey.self, value: [
                id: proxy.frame(in: .global).center
            ])
        })
    }
}
```

16:04 We call the helper for each grid cell, passing in the cell's index as the ID for the center point:

```swift
struct PhotosView: View {
    // ...
    @State private var gridCenters: [Int:CGPoint] = [:]
    // ...

    var photoGrid: some View {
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
        .onPreferenceChange(GridKey.self, perform: {
            gridCenters = $0
        })
    }
}
```

16:12 We read the preference from the outer scroll view, storing it in a new state property, `gridCenters`.

## Measuring the Detail View

16:59 We'll need the grid center points to find the direction in which the photo will animate when we close it by dragging down. But when we drag up, the photo will animate back to the center of the view, so we should also find the detail view's center point. And we want to get this center point without an offset from the drag gesture, so we have to place the geometry reader outside the `offset` modifier.

17:40 In this case, we don't have to combine multiple coordinates into a single value; we'll only measure the one center point of the detail view. So, rather than reducing values with a preference key, we can call `onChange(of:)` with the geometry proxy's center point: 

```swift
struct PhotosView: View {
    // ...
    @State private var detailCenter: CGPoint = .zero
    // ...

    @ViewBuilder
    var detailView: some View {
        if let d = detail {
            ZStack {
                TransitionReader { active in
                    Image("beach_\(d)")
                        .resizable()
                        .mask {
                            Rectangle().aspectRatio(1, contentMode: active ? .fit : .fill)
                        }
                        .matchedGeometryEffect(id: d, in: active ? namespace : dummyNS, isSource: false)
                        .aspectRatio(contentMode: .fit)
                        .offset(offset)
                        .background(GeometryReader { proxy in
                            Color.clear
                                .onChange(of: proxy.frame(in: .global).center) {
                                    detailCenter = $0 
                                }
                        })
                        .scaleEffect(active ? 1 : dragScale)
                        .gesture(detailGesture)
                }
            }
            .zIndex(2)
            .id(d)
            .transition(.modifier(active: TransitionActive(active: true), identity: TransitionActive(active: false)))
        }
    }

    // ...
}
```

18:35 However, `onChange(of:)` doesn't execute the given closure with the initial value passed in, so we also need to perform the measurement in an `onAppear` block:

```swift
struct PhotosView: View {
    // ...
    @State private var detailCenter: CGPoint = .zero
    // ...

    @ViewBuilder
    var detailView: some View {
        if let d = detail {
            ZStack {
                TransitionReader { active in
                    Image("beach_\(d)")
                        .resizable()
                        .mask {
                            Rectangle().aspectRatio(1, contentMode: active ? .fit : .fill)
                        }
                        .matchedGeometryEffect(id: d, in: active ? namespace : dummyNS, isSource: false)
                        .aspectRatio(contentMode: .fit)
                        .offset(offset)
                        .background(GeometryReader { proxy in
                            Color.clear
                                .onChange(of: proxy.frame(in: .global).center) {
                                    detailCenter = $0
                                }
                                .onAppear {
                                    detailCenter = proxy.frame(in: .global).center
                                }
                        })
                        .scaleEffect(active ? 1 : dragScale)
                        .gesture(detailGesture)
                }
            }
            .zIndex(2)
            .id(d)
            .transition(.modifier(active: TransitionActive(active: true), identity: TransitionActive(active: false)))
        }
    }

    // ...
}
```

19:49 To clean this code up, we can abstract away the duplicated reading of the center point. In a view extension, we write a helper method that wraps both `onAppear` and `onChange(of:)`:

```swift
extension View {
    func onAppearOrChange<Value: Equatable>(of value: Value, perform: @escaping (Value) -> ()) -> some View {
        self.onChange(of: value) { perform($0) }
            .onAppear { perform(value) }
    }
}

struct PhotosView: View {
    // ...

    @ViewBuilder
    var detailView: some View {
        if let d = detail {
            ZStack {
                TransitionReader { active in
                    Image("beach_\(d)")
                        .resizable()
                        .mask {
                            Rectangle().aspectRatio(1, contentMode: active ? .fit : .fill)
                        }
                        .matchedGeometryEffect(id: d, in: active ? namespace : dummyNS, isSource: false)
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
            .id(d)
            .transition(.modifier(active: TransitionActive(active: true), identity: TransitionActive(active: false)))
        }
    }

    // ...
}
```

21:27 We now know the center points of the grid views and of the detail view, which means we can figure out the target of the animation of the detail view.

## Target Vector

21:51 When we release a drag, the detail view either moves back to the center, or it transitions to the grid, depending on the vertical velocity of the drag gesture. Now that we're already calculating the velocity of the drag gesture inside `DragState`, we might as well use it to return a `shouldClose` Boolean:

```swift
struct DragState {
    var value: DragGesture.Value
    var velocity: CGSize = .zero

    mutating func update(_ newValue: DragGesture.Value) {
        let interval = newValue.time.timeIntervalSince(value.time)
        velocity = (newValue.translation - value.translation) / interval
        value = newValue
    }

    var shouldClose: Bool {
        velocity.height > 0
    }
}
```

23:20 If `shouldClose` is `true`, the animation target is the center of the grid view that belongs to the selected detail. If it's `false`, the target is the center of the detail view:

```swift
guard let d = dragState else { return }

var target = d.shouldClose ? gridCenters[detail!]! : detailCenter
```

24:09 The starting point of the animation is the current position of the center of the view that's being dragged around. We find the current position by adding up the detail view's original position and the gesture's translation:

```swift
struct DragState {
    var value: DragGesture.Value
    var detailPosition: CGPoint

    var velocity: CGSize = .zero

    mutating func update(_ newValue: DragGesture.Value) {
        let interval = newValue.time.timeIntervalSince(value.time)
        velocity = (newValue.translation - value.translation) / interval
        value = newValue
    }

    var currentPosition: CGPoint {
        detailPosition + value.translation
    }

    var shouldClose: Bool {
        velocity.height > 0
    }
}
```

25:56 If we store the target inside `DragState`, then we can move the calculation of this vector into the struct, which will allow us to visualize the vector in a debug view:

```swift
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
}
```

```swift
var detailGesture: some Gesture {
    let tap = TapGesture().onEnded {
        detail = nil
    }

    let drag = DragGesture(coordinateSpace: .global).onChanged { value in
        if dragState == nil {
            dragState = DragState(value: value, detailPosition: detailCenter)
        } else {
            dragState!.update(value)
        }
    }.onEnded { value in
        guard let d = dragState else { return }
        dragState!.target = d.shouldClose ? gridCenters[detail!]! : detailCenter
        debug = dragState
        withAnimation(.interpolatingSpring(mass: 1, stiffness: 200, damping: 100, initialVelocity: 0).speed(slowAnimations ? 0.2 : 1)) {
            dragState = nil
            if d.shouldClose {
                detail = nil
            }
        }
    }

    return drag.simultaneously(with: tap)
}
```

27:00 In `DragState`'s conformance to `View`, we display the target vector with another `Line`:

```swift
extension DragState: View {
    var body: some View {
        ZStack(alignment: .topLeading) {
            Line(start: value.location, end: value.location + velocity)
                .foregroundColor(.orange)
            if let d = directionToTarget {
                Line(start: value.location, end: value.location + d)
                    .foregroundColor(.blue)
            }
        }
    }
}
```

28:23 The blue arrow now shows where the view is going, and the orange arrow represents the final velocity of the drag gesture:

![](https://d2sazdeahkz1yk.cloudfront.net/images/312-2.png)

29:16 Next time, we'll do the vector math needed to combine these two arrows into an initial velocity for the spring animation.
