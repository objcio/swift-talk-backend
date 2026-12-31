00:06 Today, we'll continue our exploration of staggered menus. Up to this point, we've added separate transitions with different delays to the views we wanted to animate.

00:37 One issue with this approach is that we don't have a lot of control over the animation from the outside. In SwiftUI, we're used to being able to define the time curve with an `Animation` value, but that doesn't yet work for our `Menu` view. If we want to change the animation, we have to go into the `StaggeredItems` view and adjust the timing of each of the menu items. 

01:45 The other approach is to create a custom animation by writing a new view and making it `Animatable`, and then using an interpolated value to show and hide subviews as necessary.

## Progress

02:15 We write an alternate version of `StaggeredItems` in which we store a `Double` that toggles between `0` and `1`, depending on the `open` Boolean:

```swift
struct StaggeredItems2: View {
    private var progress: Double

    init(open: Bool) {
        self.progress = open ? 1 : 0
    }

    var body: some View {
        let _ = print(progress)
        Text("Hello")
            .opacity(progress)
    }
}
```

03:14 By default, `progress` won't be interpolated — when we run this in the simulator and look at the console, we'll see `0.0` printed, directly followed by `1.0`:

```swift
StaggeredItems2(open: open)
    .animation(.default, value: open)
```

03:58 But we can let SwiftUI interpolate the value by conforming the view to `Animatable` and exposing the value through the `animatableData` property. This way, the value is updated in a timing curve:

```swift
struct StaggeredItems2: View, Animatable {
    private var progress: Double

    var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }

    init(open: Bool) {
        self.progress = open ? 1 : 0
    }

    var body: some View {
        // ...
    }
}
```

05:27 Next, we add a view builder parameter for the view's contents:

```swift
struct StaggeredItems2<Content: View>: View, Animatable {
    private var progress: Double
    private var content: Content

    var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }

    init(open: Bool, @ViewBuilder build: () -> Content) {
        self.progress = open ? 1 : 0
        self.content = build()
    }

    var body: some View {
        content
    }
}
```

06:44 And we update `Menu` to use the new view:

```swift
StaggeredItems2(open: open) {
    Label("Add Note", systemImage: "note.text")
    Label("Add Photo", systemImage: "photo")
    Label("Add Video", systemImage: "video")
}
.animation(.default, value: open)
```

## Changing the Opacity

06:55 We copy the `body` implementation from the old `StaggeredItems` view, but we need to change the way we animate the menu items, because we want to do so without using transitions and delays. In this new view, the `progress` value determines whether an item is visible.

07:23 We can think of `progress` as the current time on a timeline between `0` and `1`. We find the start time for each child view's fade-in by dividing its index by the total number of children:

```swift
struct StaggeredItems2<Content: View>: View, Animatable {
    // ...

    var body: some View {
        content.variadic { views in
            let duration = 1 / Double(views.count)
            ForEach(Array(views.enumerated()), id: \.offset) { (offset, element) in
                let startTime = Double(offset) / Double(views.count)
                
            }
        }
    }
}
```

09:40 We clamp the calculated opacity between `0` and `1`, and we apply it to the child view using the `opacity` modifier:

```swift
struct StaggeredItems2<Content: View>: View, Animatable {
    // ...

    var body: some View {
        content.variadic { views in
            let duration = 1 / Double(views.count)
            ForEach(Array(views.enumerated()), id: \.offset) { (offset, element) in
                let startTime = Double(offset) / Double(views.count)
                let opacity = max(0, min(1, (progress - startTime) / duration))
                element
                    .opacity(opacity)
            }
        }
    }
}
```

10:17 To make this work, we have to turn the `transform` closure of the `variadic` helper into a view builder:

```swift
extension View {
    func variadic<R: View>(@ViewBuilder _ transform: @escaping (_VariadicView.Children) -> R) -> some View {
        _VariadicView.Tree(Helper(transform: transform), content: {
            self
        })
    }
}
```

11:02 We're nearly there; we just got the order wrong: the views should appear from bottom to top in our `Menu` view. But this isn't true for any staggered animation, so we add a parameter to specify in which direction the animations should play out:

```swift
struct StaggeredItems2<Content: View>: View, Animatable {
    var reversed: Bool
    private var progress: Double
    private var content: Content

    // ...

    init(open: Bool, reversed: Bool = true, @ViewBuilder build: () -> Content) {
        self.progress = open ? 1 : 0
        self.content = build()
        self.reversed = reversed
    }

    var body: some View {
        content.variadic { views in
            let duration = 1 / Double(views.count)
            ForEach(Array(views.enumerated()), id: \.offset) { (offset, element) in
                let position = reversed ? views.count-1-offset : offset
                let startTime = Double(position) / Double(views.count)
                let opacity = max(0, min(1, (progress - startTime) / duration))
                element
                    .opacity(opacity)
            }
        }
    }
}
```

## Control over Timing

12:48 The timing curve of the entire menu animation is now defined by a single `Animation` value:

```swift
StaggeredItems2(open: open) {
    Label("Add Note", systemImage: "note.text")
    Label("Add Photo", systemImage: "photo")
    Label("Add Video", systemImage: "video")
}
.animation(.linear.speed(0.2), value: open)
```

13:01 We can adjust the timing of the implicit animation like above, and explicit animations are also supported. For that, we'd update the `open` Boolean in a `withAnimation` block in the menu button's `action` closure. 

13:14 A downside of the current implementation is that we can no longer use built-in transitions. If we want the menu item to move in from the bottom, we'd have to implement that animation ourselves.

13:36 Adding a scale effect, on the other hand, is just as easy as setting the opacity. The effect is independent of the size of the view, so we don't need to do any measuring for it:

```swift
struct StaggeredItems2<Content: View>: View, Animatable {
    // ...

    var body: some View {
        content.variadic { views in
            let duration = 1 / Double(views.count)
            ForEach(Array(views.enumerated()), id: \.offset) { (offset, element) in
                let position = reversed ? views.count-1-offset : offset
                let startTime = Double(position) / Double(views.count)
                let opacity = max(0, min(1, (progress - startTime) / duration))
                element
                    .opacity(opacity)
                    .scaleEffect(opacity)
            }
        }
    }
}
```

14:30 Now that the menu has a single animation, it also uses a single timing curve. We previously had a separate timing curve for each menu item. If we want each menu item to animate with an "ease in, ease out" curve, we could specify a linear animation for the menu and calculate the progress of each menu item using a sine function, for example.

15:38 Finally, we'd like to get rid of the `open` parameter of `StaggeredItems2`. It'd be a much nicer interface to have an if statement around the `StaggeredItems2` view and use a transition on the view to interpolate the animation progress between `0` and `1`. This is a bit tricky, but doable. Perhaps we can take a look at this in another episode.
