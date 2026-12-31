00:06 We're going to continue working on our photo grid layout. [Last week](https://talk.objc.io/episodes/S01E309-building-a-photo-grid-square-grid-cells), we tried to insert the matched geometry effect modifier to get the transition working between the grid and the detail view, but it didn't quite work.

## Transition States

00:24 Usually, the matched geometry effect creates a transition between views being added and removed, but in our case, the matched geometry effect holds the detail view in place of the grid cell because the grid view never leaves the view hierarchy. So we need to find a way to first insert the detail with an active matched geometry effect and then inactivate the effect to let the detail view transition into its identity state.

01:17 There's no flag to disable the effect, but we can switch the effect to using a faux namespace when we want it to become inactive:

```swift
struct PhotosView: View {
    @State private var detail: Int? = nil
    @State private var slowAnimations = false
    @Namespace private var namespace
    @Namespace private var dummyNS
    
    
    var body: some View {
        // ...
    }
    
    @ViewBuilder
    var detailView: some View {
        if let d = detail {
            Image("beach_\(d)")
                .resizable()
                .matchedGeometryEffect(id: d, in: detail == nil ? namespace : dummyNS, isSource: false)
                .aspectRatio(contentMode: .fit)
                .onTapGesture {
                    detail = nil
                }
        }
    }
    
    var photoGrid: some View {
        // ...
    }
}
```

01:58 But the views now just fade in and out, because we aren't inserting the detail view with the active matched geometry effect. When we select a photo, the view's state changes and the body is rerendered, which causes the detail view to be inserted. But it only gets inserted because `detail` is non-`nil`, so we're immediately using the faux namespace instead of starting out with the real namespace. And since the matched geometry effect isn't doing anything, we get the default transition of the view fading in.

02:37 Rather than checking if the detail view is present, we want to let the view's transition state decide whether the matched geometry effect should be active. Each time a view is inserted, it goes through two states: the view starts out in the active state of its transition, and then it moves into the identity state. We can define what each of these states should look like with the `.modifier` transition, which lets us specify a custom view modifier for each state.

03:52 We add the `.modifier` transition to the detail view, because this is the view that gets inserted and removed when we open and close a photo. And it's always a good idea to place the transition at the outermost level — so after the other view modifiers:

```swift
struct PhotosView: View {
    // ...

    @ViewBuilder
    var detailView: some View {
        if let d = detail {
            Image("beach_\(d)")
                .resizable()
                .matchedGeometryEffect(id: d, in: detail == nil ? namespace : dummyNS, isSource: false)
                .aspectRatio(contentMode: .fit)
                .onTapGesture {
                    detail = nil
                }
                .transition(.modifier(active: /*...*/, identity: /*...*/))
        }
    }

    // ...
}
```

04:58 We write a new view modifier that takes a Boolean indicating whether or not the transition is active. Inside the view modifier, we'll use this Boolean to animate between the transition states. Just to see if it works, we quickly add a red overlay when the transition should be active:

```swift
struct TransitionActive: ViewModifier {
    var active: Bool
    
    func body(content: Content) -> some View {
        content
            .overlay(active ? Color.red : Color.clear)
    }
}
```

05:22 We use the same modifier for both the active and identity states of the transition, but we pass in different values for the `active` parameter:

```swift
struct PhotosView: View {
    // ...
    @ViewBuilder
    var detailView: some View {
        if let d = detail {
            Image("beach_\(d)")
                // ...
                .transition(.modifier(active: TransitionActive(active: true), identity: TransitionActive(active: false)))
        }
    }
    // ...
}
```

06:39 We basically constructed a "fade-from-red" transition: the view has a red overlay the moment it appears, and then the overlay fades away, revealing the view's own colors. But rather than fading an overlay, we want to toggle a matched geometry effect's active state.

## Activating the Matched Geometry Effect

07:15 We can use the environment to propagate the transition state from the view modifier down to the view tree. For this, we have to create an environment key and a computed property on `EnvironmentValues`:

```swift
struct TransitionIsActiveKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    var transitionIsActive: Bool {
        get { self[TransitionIsActiveKey.self] }
        set { self[TransitionIsActiveKey.self] = newValue }
    }
}
```

08:13 We set the environment value from within the `TransitionActive` view modifier:

```swift
struct TransitionActive: ViewModifier {
    var active: Bool
    
    func body(content: Content) -> some View {
        content
            .environment(\.transitionIsActive, active)
    }
}
```

08:23 This propagates the Boolean down the view tree. So we can read it in `PhotosView` by adding an `@Environment` property, and then we can use it in the detail view. However, we'd prefer to read the value directly inside the declaration of the detail view, because it'd make our code cleaner and easier to read. One way to do this is to write something similar to a geometry reader — i.e. a view that reads and passes the environment value into a view builder:

```swift
struct TransitionReader<Content: View>: View {
    var content: (Bool) -> Content
    @Environment(\.transitionIsActive) var active
    
    var body: some View {
        content(active)
    }
}
```

10:12 After we wrap the image view in a `TransitionReader`, we can finally use the `active` Boolean to switch out the real and faux namespaces on the matched geometry effect:

```swift
struct PhotosView: View {
    // ...
    @ViewBuilder
    var detailView: some View {
        if let d = detail {
            TransitionReader { active in
                Image("beach_\(d)")
                    .resizable()
                    .matchedGeometryEffect(id: d, in: active ? namespace : dummyNS, isSource: false)
                    .aspectRatio(contentMode: .fit)
                    .onTapGesture {
                        detail = nil
                    }
            }
            .transition(.modifier(active: TransitionActive(active: true), identity: TransitionActive(active: false)))
        }
    }
    // ...
}
```

10:41 Something is happening, but the image view still isn't animating correctly. We think this is bug: for some reason, the environment value that gets propagated from the transition view modifier fails to be read by a direct child of the modifier. It does work when we wrap the reader in a `ZStack`, even though this really shouldn't make a difference:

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
                        .matchedGeometryEffect(id: d, in: active ? namespace : dummyNS, isSource: false)
                        .aspectRatio(contentMode: .fit)
                        .onTapGesture {
                            detail = nil
                        }
                }
            }
            .transition(.modifier(active: TransitionActive(active: true), identity: TransitionActive(active: false)))
        }
    }
    // ...
}
```

## Aspect Ratio

11:55 The view now animates between the correct positions and sizes, but the detail view is inserted without the square clipping behavior that we added to the grid cells. To make this transition smoother, we should add an aspect ratio modifier to the detail view and animate from a square crop to the photo's normal aspect ratio.

12:33 It also seems that the larger photo fades out as it shrinks back into the grid when we close the detail view, but this is actually caused by the grid fading in on top of the detail view. This illusion goes away when we adjust the z-index of the detail view so that it's always placed over the grid:

```swift
struct PhotosView: View {
    // ...
    @ViewBuilder
    var detailView: some View {
        if let d = detail {
            ZStack {
                // ...
            }
            .zIndex(2)
            .transition(.modifier(active: TransitionActive(active: true), identity: TransitionActive(active: false)))
        }
    }
    // ...
}
```

13:14 Instead of clipping the detail view, it's easier to add a mask. We place a `Rectangle()` in the mask, which automatically fills the frame. We then turn the mask into a square by giving it an aspect ratio of `1`. Finally, if the transition is active, we make the square mask fit inside the frame. Otherwise, it should fill the frame:

```swift
// ...
Image("beach_\(d)")
    .resizable()
    .mask {
        Rectangle().aspectRatio(1, contentMode: active ? .fit : .fill)
    }
// ...
```

15:45 It takes some mental gymnastics to understand how the above mask approach works, but it's just one way of transitioning the photo's clipping. An alternative could be to apply an aspect ratio of `1` when the transition is active, and then change it to the image's aspect ratio when the transition is in the identity state, but we'd have to find out the image's size first.

16:19 We don't really like using a mask, because we imagine it involves offscreen rendering, making it slower than clipping the view. If we wanted to investigate the difference, we could try using the `.clipShape` modifier with a custom `Shape` type that takes an aspect ratio.

## Fixing Some Details

17:15 There are some small quirks we can still fix. The first one is caused by the fact that the transition is interruptible: we can quickly click on another photo while the detail view for our previous selection is still transitioning away. But when we do so, the new detail photo uses the previous selection's grid cell as the source for the matched geometry effect. In other words, the second detail animates into view from the wrong position.

17:41 The problem is that we have only one detail view, as far as SwiftUI is concerned. Luckily, there's an easy fix. By giving the detail view an explicit identity — using the `id` modifier — SwiftUI stops using the view's place in the view hierarchy to establish its identity:

```swift
struct PhotosView: View {
    @State private var detail: Int? = nil
    // ...

    @ViewBuilder
    var detailView: some View {
        if let d = detail {
            ZStack {
                // ...
            }
            .zIndex(2)
            .id(d)
            .transition(.modifier(active: TransitionActive(active: true), identity: TransitionActive(active: false)))
        }
    }

    // ...
}
```

18:22 Now each photo gets its own detail view. This means we can open the next photo while the previous one is in the middle of closing.

18:27 Another small problem can be seen when we tap just next to a landscape photo in the grid: the wrong photo opens. This happens because the clipped part of a photo is still clickable, even though it's invisible. By adding a content shape before the tap gesture modifier, we define a clickable area that's independent from the image beneath it:

```swift
struct PhotosView: View {
    // ...

    var photoGrid: some View {
        ScrollView {
            LazyVGrid(columns: [.init(.adaptive(minimum: 100, maximum: .infinity), spacing: 3)], spacing: 3) {
                ForEach(1..<11) { ix in
                    Image("beach_\(ix)")
                        .resizable()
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

## Next

19:41 In the next episode, we want to add support for dragging the enlarged photo around. If we drag it up, we want the photo to snap back to its fullscreen position. But if we drag the photo down, it should transition back to the grid.
