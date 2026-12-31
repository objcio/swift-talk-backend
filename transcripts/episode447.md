00:06 Let's finish our FaceTime-style animation. Currently, we can only tap the four corner placeholders to move the camera preview there. We then trace the path of the view, which works nicely. But what's missing is a drag gesture. Let's start by adding a gesture to swipe the view away. As a next step, we can determine where it needs to go.

## Drag Gesture

00:56 We add a drag gesture to the rounded rectangle in the overlay over the mail view with the corner placeholders. We specify a minimum distance of zero points, and we add `onChange` and `onEnded` modifiers to the gesture:

```swift
struct ContentView: View {
    @Namespace var namespace
    @State private var selection = 0
    
    var body: some View {
        mainView
            .padding()
            .overlay {
                RoundedRectangle(cornerRadius: 16)
                    .fill(.blue.gradient)
                    .trace()
                    .gesture(DragGesture(minimumDistance: 0).onChanged({ value in


                    }).onEnded({ value in


                    }))
                    .matchedGeometryEffect(id: selection, in: namespace, isSource: false)
                    .animation(.easeInOut(duration: 4), value: selection)
            }
    }
    // ...
}
```

01:35 In `onChanged`, we want to set an `offset` state property to the gesture's current translation. In `onEnded`, we set the offset back to zero. We apply the offset to the rounded rectangle:

```swift
struct ContentView: View {
    @Namespace var namespace
    @State private var selection = 0
    @State private var offset: CGSize = .zero
    
    var body: some View {
        mainView
            .padding()
            .overlay {
                RoundedRectangle(cornerRadius: 16)
                    .fill(.blue.gradient)
                    .trace()
                    .offset(offset)
                    .gesture(DragGesture(minimumDistance: 0).onChanged({ value in
                        offset = value.translation
                    }).onEnded({ value in
                        offset = .zero
                    }))
                    .matchedGeometryEffect(id: selection, in: namespace, isSource: false)
                    .animation(.easeInOut(duration: 4), value: selection)
            }
    }
    // ...
}
```

02:18 We can now drag the view around, and when we let go, it jumps right back to its corner. To animate this move back, we wrap the mutation of the offset in a `withAnimation` block:

```swift
// ...
.onEnded({ value in
    withAnimation {
        offset = .zero
    }
}))
// ...
```

02:38 The rounded rectangle now animates back to its corner. Sometimes, it can take a hard turn because there's no smooth transition between the drag velocity and the default animation:

![](https://d2sazdeahkz1yk.cloudfront.net/images/447-1.jpg)

03:21 In an earlier episode, we manually calculated the velocity of the drag gesture by keeping track of the view's position, and we used the result as the initial velocity of a spring animation. But this isn't necessary anymore — by using an interactive spring animation, we'll get smooth transitions for free.

03:56 On a side note: as we were preparing this code and running it on a device, we noticed that the view would sometimes overshoot the position where the drag gesture ended. Also, sometimes the view would make a sharp turn to return to its corner, and sometimes it would make a smooth curve. This seems a bit buggy, because we'd expect the view to behave the same way each time.

## Interactive Spring Animation

05:01 Back to our implementation — we add an animation during the drag gesture as well:

```swift
// ...
.gesture(DragGesture(minimumDistance: 0).onChanged({ value in
    withAnimation {
        offset = value.translation
    }
}).onEnded({ value in
    withAnimation {
        offset = .zero
    }
}))
// ...
```

05:24 We now see more rounded curves between the gesture and the animation, but the view's motion is much too constrained. When we pick it up, there's a lag between the gesture and the view:

![](https://d2sazdeahkz1yk.cloudfront.net/images/447-2.jpg)

05:57 This can be improved by using a different animation curve, `.interactiveSpring`, which has good default parameters for this use case:

```swift
// ...
.gesture(DragGesture(minimumDistance: 0).onChanged({ value in
    withAnimation(.interactiveSpring) {
        offset = value.translation
    }
}).onEnded({ value in
    withAnimation {
        offset = .zero
    }
}))
// ...
```

06:17 This feels much better: the view follows our gesture snappily, and it smoothly animates back into its corner.

## Changing Corners

06:53 Instead of just resetting the offset when the drag gesture ends, we want to determine which corner the view should move into. In the `onEnded` block, we can take the gesture's predicted end location and figure out which of the corners is closest to it.

07:45 To measure the distances to the corners, we can use an anchor preference to first collect the center points of the corner placeholders. For this, we need a preference key that stores a dictionary of IDs and point anchors:

```swift
struct PlaceholderPreferenceKey: PreferenceKey {
    static var defaultValue: [Int: Anchor<CGPoint>] = [:]
    static func reduce(value: inout [Int : Anchor<CGPoint>], nextValue: () -> [Int : Anchor<CGPoint>]) {
        value.merge(nextValue(), uniquingKeysWith: { $1 })
    }
}
```

08:31 To create the anchor preference in the `Placeholder` view, we also need to pass an ID into it:

```swift
struct Placeholder: View {
    var id: Int
    
    var body: some View {
        RoundedRectangle(cornerRadius: 16)
            .stroke(.secondary, style: .init(dash: [4]))
            .frame(width: 105, height: 120)
            .contentShape(.rect(cornerRadius: 16))
            .anchorPreference(key: PlaceholderPreferenceKey.self, value: .center, transform: {
                [id: $0]
            })
    }
}

// ...

struct ContentView: View {
    @Namespace var namespace
    @State private var selection = 0
    @State private var offset: CGSize = .zero

    var body: some View {
        mainView
            .padding()
            .overlay {
                // ...
            }
    }

    var mainView: some View {
        VStack {
            HStack {
                Placeholder(id: 0)
                    .matchedGeometryEffect(id: 0, in: namespace)
                    .onTapGesture {
                        selection = 0
                    }
                Spacer()
                Placeholder(id: 1)
                    .matchedGeometryEffect(id: 1, in: namespace)
                    .onTapGesture {
                        selection = 1
                    }
            }
            Spacer()
            HStack {
                Placeholder(id: 2)
                    .matchedGeometryEffect(id: 2, in: namespace)
                    .onTapGesture {
                        selection = 2
                    }
                Spacer()
                Placeholder(id: 3)
                    .matchedGeometryEffect(id: 3, in: namespace)
                    .onTapGesture {
                        selection = 3
                    }
            }
        }
    }
}
```

09:50 In an extension of `CGPoint`, we write a method to calculate the distance to another point:

```swift
extension CGPoint {
    func distance(to other: CGPoint) -> CGFloat {
        sqrt(pow(other.x - x, 2) + pow(other.y - y, 2))
    }
}
```

10:49 We can access the anchors from the placeholder views by using `overlayPreferenceValue` instead of the regular `overlay` view modifier:

```swift
struct ContentView: View {
    @Namespace var namespace
    @State private var selection = 0
    @State private var offset: CGSize = .zero

    var body: some View {
        mainView
            .padding()
            .overlayPreferenceValue(PlaceholderPreferenceKey.self) { anchors in
                // ...
            }
    }

    // ...
}
```

12:00 We wrap the overlay's content view in a geometry reader so that we can resolve the anchors to `CGPoint`s in the current coordinate system:

```swift
struct ContentView: View {
    @Namespace var namespace
    @State private var selection = 0
    @State private var offset: CGSize = .zero

    var body: some View {
        mainView
            .padding()
            .overlayPreferenceValue(PlaceholderPreferenceKey.self) { anchors in
                GeometryReader { proxy in
                    // ...
                }
            }
    }

    // ...
}
```

12:26 We use the `distance(to:)` method we wrote to map the values of the anchors dictionary into distances:

```swift
anchors.mapValues { anchor in
    proxy[anchor].distance(to: target)
}
```

13:09 Finally, we take the key-value pair whose value is the shortest distance to the predicted end location of the gesture. The key of this pair is the ID of the corner we want the rounded rectangle to move to:

```swift
struct ContentView: View {
    @Namespace var namespace
    @State private var selection = 0
    @State private var offset: CGSize = .zero

    var body: some View {
        mainView
            .padding()
            .overlayPreferenceValue(PlaceholderPreferenceKey.self) { anchors in
                GeometryReader { proxy in
                    RoundedRectangle(cornerRadius: 16)
                        .fill(.blue.gradient)
                        .trace()
                        .offset(offset)
                        .gesture(DragGesture(minimumDistance: 0).onChanged({ value in
                            withAnimation(.interactiveSpring) {
                                offset = value.translation
                            }
                        }).onEnded({ value in
                            let target = value.predictedEndLocation
                            let newPosition = anchors.mapValues { anchor in
                                proxy[anchor].distance(to: target)
                            }.min(by: { $0.value < $1.value })!
                            withAnimation {
                                offset = .zero
                                selection = newPosition.key
                            }
                        }))
                        .matchedGeometryEffect(id: selection, in: namespace, isSource: false)
                }
            }
    }

    var mainView: some View {
        // ...
    }
}
```

14:28 We remove an old implicit animation of the `selection` property. We can add this back in the tap gesture, but it's not important for now.

14:58 Now we can drag the rectangle around and make it move to a different corner, but we can't get it to go to the bottom-right corner. This has something to do with a mismatch in coordinate spaces. When we configure a drag gesture, it always works in the local coordinate space, which is relative to the subview we're applying the gesture to. So, the predicted end location of the drag gesture is defined in terms of the rounded rectangle's coordinate space. But we resolve the center points of the corner placeholders in a geometry reader in an overlay over the entire `mainView`, which is a different coordinate space.

16:07 We can tell the drag gesture to use a named coordinate space, which we add to the geometry reader:

```swift
struct ContentView: View {
    @Namespace var namespace
    @State private var selection = 0
    @State private var offset: CGSize = .zero

    var body: some View {
        mainView
            .padding()
            .overlayPreferenceValue(PlaceholderPreferenceKey.self) { anchors in
                GeometryReader { proxy in
                    RoundedRectangle(cornerRadius: 16)
                        .fill(.blue.gradient)
                        .trace()
                        .offset(offset)
                        .gesture(DragGesture(minimumDistance: 0, coordinateSpace: .named("coord")).onChanged({ value in
                            withAnimation(.interactiveSpring) {
                                offset = value.translation
                            }
                        }).onEnded({ value in
                            let target = value.predictedEndLocation
                            let newPosition = anchors.mapValues { anchor in
                                proxy[anchor].distance(to: target)
                            }.min(by: { $0.value < $1.value })!
                            withAnimation {
                                offset = .zero
                                selection = newPosition.key
                            }
                        }))
                        .matchedGeometryEffect(id: selection, in: namespace, isSource: false)
                }
                .coordinateSpace(.named("coord"))
            }
    }

    // ...
}
```

16:35 This is much better — now we can flick the rectangle into any corner.

16:45 It's cool that the velocity of our gesture is automatically picked up, even though we only set the offset to zero and we change the selected corner in a `withAnimation` block. This default spring animation gets blended with the interactive spring animation from the gesture, which causes the leaf node to follow a natural path.

17:58 This was much less work than the last time we did something like this. In practice, we'd want to do a lot of on-device testing to make sure this actually works well and feels good, but this would be the general approach to build the gesture. We also find tracing the view's position to be very helpful, because without it, it can be difficult to see whether or not the view is making sharp corners or overshooting its target.
