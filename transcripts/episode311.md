00:06 Today, we'll add more gestures to our photos app. We can already open and close photos by tapping or clicking, and the photos animate between the grid and a full-sized view. But we also want to be able to drag an opened photo, and depending on the velocity of the drag, we want the photo to close when we release the drag.

## Dragging the Detail View

00:46 We pull the tap gesture from the detail view into a computed property, where we can combine it with a drag gesture. By defining both gestures in a computed property, we can be more explicit about how we want to combine them:

```swift
struct PhotosView: View {
    @State private var detail: Int? = nil
    @State private var slowAnimations = false
    @Namespace private var namespace
    @Namespace private var dummyNS    
    // ...

    var detailGesture: some Gesture {
        let tap = TapGesture().onEnded {
            detail = nil
        }
        let drag = DragGesture()

        return drag.simultaneously(with: tap)
    }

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

01:56 By calling `updating` on the drag gesture, we let the drag gesture update and reset an `@GestureState` property. With this call, we have to provide a closure that updates the gesture state. In this case, we want to store the gesture's translation as an offset for the detail view. When the gesture ends, the `@GestureState` property is automatically reset to its initial value of `.zero`:

```swift
struct PhotosView: View {
    // ...

    @GestureState private var offset: CGSize = .zero

    var detailGesture: some Gesture {
        let tap = TapGesture().onEnded {
            detail = nil
        }
        let drag = DragGesture().updating($offset) { value, state, _ in
            state = value.translation
        }

        return drag.simultaneously(with: tap)
    }

    // ...
}
```

03:09 We apply the offset to the detail view, and then we try dragging it around:

```swift
struct PhotosView: View {
    // ...

    @GestureState private var offset: CGSize = .zero

    var detailGesture: some Gesture {
        // ...
    }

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
                        .offset(offset)
                        .matchedGeometryEffect(id: d, in: active ? namespace : dummyNS, isSource: false)
                        .aspectRatio(contentMode: .fit)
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

03:17 When we release the photo, it immediately snaps back to the center. We can make the photo animate back by adding an implicit animation that's triggered when the offset changes:

```swift
// ...
Image("beach_\(d)")
    .resizable()
    .mask {
        Rectangle().aspectRatio(1, contentMode: active ? .fit : .fill)
    }
    .offset(offset)
    .animation(.default, value: offset)
    .matchedGeometryEffect(id: d, in: active ? namespace : dummyNS, isSource: false)
    .aspectRatio(contentMode: .fit)
    .gesture(detailGesture)
// ...
```

03:40 Now the photo animates back when we release, but it also animates during the drag gesture, which looks laggy. By changing the value that triggers the animation, we let the view animate only when the offset goes from `.zero` to any other value, or vice versa:

```swift
// ...
Image("beach_\(d)")
    .resizable()
    .mask {
        Rectangle().aspectRatio(1, contentMode: active ? .fit : .fill)
    }
    .offset(offset)
    .animation(.default, value: offset == .zero)
    .matchedGeometryEffect(id: d, in: active ? namespace : dummyNS, isSource: false)
    .aspectRatio(contentMode: .fit)
    .gesture(detailGesture)
// ...
```

04:26 The implicit animation doesn't yet take our "slow animations" toggle into account. If we pull the timing specification out to a computed property, we can reuse it for all animations:

```swift
struct PhotosView: View {
    // ...

    var body: some View {
        VStack {
            Toggle("Slow Animations", isOn: $slowAnimations)
            ZStack {
                photoGrid
                    .opacity(detail == nil ? 1 : 0)
                detailView
            }
            .animation(animation, value: detail)
        }
    }

    var animation: Animation {
        .default.speed(slowAnimations ? 0.2 : 1)
    }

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
                        .offset(offset)
                        .animation(animation, value: offset == .zero)
                        .matchedGeometryEffect(id: d, in: active ? namespace : dummyNS, isSource: false)
                        .aspectRatio(contentMode: .fit)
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

05:30 The way the photo abruptly animates back to the center after we flick it away still feels a little harsh. It'd make for a smoother transition if we could feed the final velocity of the drag into a spring animation, but that's a challenge for another time.

## From Detail to Grid

05:57 Next, we want to make it so that when we drag the photo down, it starts to transition back to the grid by scaling down. Together with this scaling, the background should also start to fade out.

06:19 We add a property, `dragScale`, that returns `1` if the drag gesture's vertical translation is equal to or less than zero, meaning the photo hasn't been dragged down. If the translation's `height` property is positive, we return a smaller scale:

```swift
struct PhotosView: View {
    // ...

    @GestureState private var offset: CGSize = .zero

    // ...

    var dragScale: CGFloat {
        guard offset.height > 0 else { return 1 }
        return 1 - offset.height/1000
    }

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
                        .offset(offset)
                        .scaleEffect(dragScale)
                        .animation(animation, value: offset == .zero)
                        .matchedGeometryEffect(id: d, in: active ? namespace : dummyNS, isSource: false)
                        .aspectRatio(contentMode: .fit)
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

07:31 While we're dragging the photo down, we also want the grid to fade back in. So we add another property to calculate the opacity for the grid. We can derive this opacity from `dragScale` — the smaller the scale, the higher we want the opacity to be. If no photo is selected, we always return an opacity of `1`:

```swift
struct PhotosView: View {
    @State private var detail: Int? = nil
    @State private var slowAnimations = false
    @Namespace private var namespace
    @Namespace private var dummyNS

    var body: some View {
        VStack {
            Toggle("Slow Animations", isOn: $slowAnimations)
            ZStack {
                photoGrid
                    .opacity(gridOpacity)
                detailView
            }
            .animation(animation, value: detail)
        }
    }

    // ...

    var dragScale: CGFloat {
        guard offset.height > 0 else { return 1 }
        return 1 - offset.height/1000
    }

    var gridOpacity: CGFloat {
        guard detail != nil else { return 1 }
        return 1 - dragScale
    }

    // ...
}
```

09:21 Now the grid starts to fade in as we drag the photo down. But we want it to fade in a little faster, so we multiply the opacity by a factor that feels right:

```swift
struct PhotosView: View {
    // ...

    var gridOpacity: CGFloat {
        guard detail != nil else { return 1 }
        return (1 - dragScale) * 1.3
    }

    // ...
}
```

09:56 The fading during the drag works well, but when we release the detail photo, the grid disappears instantly. It'd be nicer if the opacity is also animated back to zero as the photo slides back to the center. Therefore, we apply an implicit animation to the grid view, and we trigger the animation when the opacity changes from zero to some other value:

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
        }
    }

    // ...
}
```

## Finishing the Transition

11:38 In the drag gesture's `onEnded` callback, we want to look at the gesture's velocity to determine whether or not we should transition back to the grid. But the drag gesture's API doesn't expose a property for velocity. For our use case, we actually don't need to know the precise velocity. All we need to know is whether the vertical velocity is positive or negative.

12:49 We can figure this out by subtracting the gesture's translation from its `predictedEndTranslation`, which is based on the velocity. If this difference is a positive number, the direction of dragging is downward:

```swift
struct PhotosView: View {
    // ...

    var detailGesture: some Gesture {
        let tap = TapGesture().onEnded {
            detail = nil
        }
        let drag = DragGesture().updating($offset) { value, state, _ in
            state = value.translation
        }.onEnded { value in
            let diff = value.predictedEndTranslation.height-value.translation.height
            if diff > 0 {
                detail = nil
            }
        }

        return drag.simultaneously(with: tap)
    }

    // ...
}
```

13:48 The photo now closes when we flick it down, although this animation isn't quite right yet: the photo doesn't move to its original position in the grid, but to a position that's offset by the drag gesture. This can be fixed by changing the order of the modifiers — we want the matched geometry effect to be applied before the offset:

```swift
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
                        .scaleEffect(dragScale)
                        .animation(animation, value: offset == .zero)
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

14:49 The photo now moves to the correct position, but it doesn't end up with the correct scale. The destination scale is smaller than the same photo in the grid, because the scale property we pass into `scaleEffect` stops being updated after we set `detail` to `nil`. To make the photo animate to the correct scale, we manually set the scale to 1 if the detail view's transition is active:

```swift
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
                        .scaleEffect(active ? 1 : dragScale)
                        .animation(animation, value: offset == .zero)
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

16:26 As we said earlier, it'd be cool to take the drag gesture's velocity into account when the photo starts to animate. By feeding that velocity into a spring animation, we can create a smooth curve between the interactive drag and the view transition. Let's look at that next time.
