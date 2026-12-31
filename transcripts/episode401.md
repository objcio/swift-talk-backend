00:06 Today we want to solve the issue with our badge overlay being covered by the next icon in the stack. If we want to find a general solution for this issue, we'll have to draw the badge somewhere else in the view hierarchy.

00:30 The problem is that the `HStack` draws its child views in order — first the phone icon view, then the message icon view, and then the book icon view — and as far as the `HStack` is concerned, the badge is part of the message icon view. As we saw last week, we could modify the layering of the views by setting a z-index on the view that has a badge, but then what should we do when there are multiple badges? 

01:03 Therefore, a more general solution is to draw the badges on top of the `HStack`. To do so, we'll need to propagate the badge views and their positions up through the preferences system, so that the `HStack` can access and draw them. We could also just propagate up a badge value, e.g. a number, but we'll have more flexibility by propagating up an entire badge view.

## Preference Value

01:38 The first thing we need is a payload struct for the preference value, containing a view and a position anchor:

```swift
struct BadgeValue {
    var view: AnyView
    var position: Anchor<CGPoint>
}
```

02:03 The anchor holds a `CGPoint` that's defined in the coordinate space of our icon view, but it can be resolved in any other coordinate space. That means the `HStack` can resolve the anchor in its own coordinate space to position the badge on the icon view.

02:29 We also need a preference key that stores an array of `BadgeValue`s. The key's default value is an empty array, and its `reduce` method combines arrays from sibling views into one big array:

```swift
struct BadgePreferenceKey: PreferenceKey {
    static var defaultValue: [BadgeValue] = []
    static func reduce(value: inout [BadgeValue], nextValue: () -> [BadgeValue]) {
        value.append(contentsOf: nextValue())
    }
}
```

03:01 We rename the `badge` modifier to `inlineBadge`, and we write a new version of `badge` that doesn't draw a badge itself, but that propagates a `BadgeValue` up the view tree. We can create an anchor and propagate it up by calling the `anchorPreference` modifier. In addition to a preference key, this modifier takes a source for the anchor — e.g. `.topTrailing` — and a transform function. We change our alignment parameter to be an anchor source, so that we can pass it on to `anchorPreference`. For the transform function, we write a closure that takes the anchor and wraps it, along with the badge view, in a `BadgeValue`. And to match the preference key's value type, we put this badge value in an array:

```swift
extension View {
    // ...

    func inlineBadge(_ value: Int, alignment: Alignment) -> some View {
        overlay(alignment: alignment) {
            Badge(value: value)
                .alignmentGuide(alignment.vertical, computeValue: { dimension in
                    dimension[VerticalAlignment.center]
                })
                .alignmentGuide(alignment.horizontal, computeValue: { dimension in
                    dimension[HorizontalAlignment.center]
                })
                .fixedSize()
        }
    }

    func badge(_ value: Int, alignment: Anchor<CGPoint>.Source = .topTrailing) -> some View {
        anchorPreference(key: BadgePreferenceKey.self, value: alignment) { anchor in
            return [BadgeValue(view: AnyView(Badge(value: value).fixedSize()),
                               position: anchor)]
        }
    }
}
```

## Badges Overlay

05:31 The badge now disappears from the icon, because it's no longer added to the view, but sent up the view tree in a preference value. Next, we want to write a helper, named `overlayBadges`, that reads out the propagated badge values and displays them — and we'll call this helper at the `HStack` level. In the helper, we call `overlayPreferenceValue` with our preference key to read out the badge values:

```swift
extension View {
    func overlayBadges() -> some View {
        overlayPreferenceValue(BadgePreferenceKey.self, { badges in


        })
    }
}
```

06:44 In the view builder closure, we want to resolve the anchors of the received badges, so we have to start with a `GeometryReader`. Then, since `BadgeValue` doesn't yet conform to `Identifiable`, we iterate over the indices of the badges array as an intermediate solution:

```swift
extension View {
    func overlayBadges() -> some View {
        overlayPreferenceValue(BadgePreferenceKey.self, { badges in
            GeometryReader { proxy in
                ForEach(badges.indices, id: \.self) { idx in
                    let badge = badges[idx]

                }
            }
        })
    }
}
```

07:47 Next, we use the geometry proxy to resolve each badge's position anchor. This gives us a `CGPoint` in the coordinate system of the geometry reader, which is the same coordinate system as the `HStack` overlay. If we ignore this point for now and just display the badge view, we'll see that it appears at the top-left corner of the `HStack` overlay:

```swift
extension View {
    func overlayBadges() -> some View {
        overlayPreferenceValue(BadgePreferenceKey.self, { badges in
            GeometryReader { proxy in
                ForEach(badges.indices, id: \.self) { idx in
                    let badge = badges[idx]
                    let p = proxy[badge.position]
                    badge.view

                }
            }
        })
    }
}
```

08:34 There are a few different ways to position the badge view. We can go about it using alignment guides, apply an offset, or call a modifier we rarely use: `position`. The latter option positions the center of the view at an absolute coordinate in the parent view's coordinate space:

```swift
extension View {
    func overlayBadges() -> some View {
        overlayPreferenceValue(BadgePreferenceKey.self, { badges in
            GeometryReader { proxy in
                ForEach(badges.indices, id: \.self) { idx in
                    let badge = badges[idx]
                    let p = proxy[badge.position]
                    badge.view
                        .position(p)
                }
            }
        })
    }
}
```

09:10 The resolved anchor point, `p`, is the position of the icon's top-trailing corner. The `position` modifier places the badge view so that its center aligns with the given point. With that, we're drawing the badge again, it's correctly aligned to the middle icon's top-right corner, and it overlays the stack view, which means it can't be covered by any of the icon views.

## Identifiable Badge Values

09:29 What's not so nice is the way we're iterating over badge values. It's so easy to reach for the indices of an array, but doing so almost always comes back to bite us, because an index is not a proper identifier for a collection element.

09:56 So, instead of iterating over the indices of the `badges` array, we want to iterate over the array's elements:

```swift
extension View {
    func overlayBadges() -> some View {
        overlayPreferenceValue(BadgePreferenceKey.self, { badges in
            GeometryReader { proxy in
                ForEach(badges) { badge in
                    let p = proxy[badge.position]
                    badge.view
                        .position(p)
                }
            }
        })
    }
}
```

10:05 This requires `BadgeValue` to conform to `Identifiable`. But what would be a good ID for a badge value? We could force the user of our API to pass an ID into the `badge` modifier, but we'd rather generate IDs automatically. And we can get an automatic unique value that's based on the modifier's position in the view tree by defining a namespace. It isn't necessarily what namespaces are meant for in SwiftUI, but they do give us a `Hashable` identifier, which is exactly what `Identifiable` needs:

```swift
struct BadgeValue: Identifiable {
    var view: AnyView
    var position: Anchor<CGPoint>
    var id: Namespace.ID
}
```

11:10 We can't create a namespace ID in the `badge` helper function, but we can do so in a `ViewModifier`. So, we move the `anchorPreference` call from `badge` into a new view modifier. We pass the `alignment` and `view` parameters on to the view modifier, so that we can put them in the `BadgeValue`, along with the namespace ID:

```swift
struct BadgeHelper: ViewModifier {
    var alignment: Anchor<CGPoint>.Source
    var view: AnyView
    @Namespace private var ns

    func body(content: Content) -> some View {
        content.anchorPreference(key: BadgePreferenceKey.self, value: alignment, transform: { anchor in
            return [BadgeValue(view: view, position: anchor, id: ns)]
        })
    }
}
```

12:55 In `badge`, we apply the `BadgeHelper` view modifier:

```swift
extension View {
    // ...
    func badge(_ value: Int, alignment: Anchor<CGPoint>.Source = .topTrailing) -> some View {
        modifier(BadgeHelper(alignment: alignment, view: AnyView(Badge(value: value).fixedSize())))
    }
}
```

## Testing

13:28 The namespace IDs provide a stable identity for the badges. So even if we'd dynamically insert another icon at the start of the stack, the badge should stay attached to its own icon. We can test this by inserting a new icon with an animation; if the badge would fade out and in, it'd mean that a new badge view is created during the view update:

```swift
struct ContentView: View {
    @State var showWorld = false
    
    var body: some View {
        HStack {
            if showWorld {
                Image(systemName: "globe")
                    .asIcon(color: .blue)
            }
            Image(systemName: "phone")
                .asIcon(color: .green)
                .badge(1000, alignment: .topTrailing)
            Image(systemName: "message")
                .asIcon(color: .green)
            Image(systemName: "book")
                .asIcon(color: .orange)
                .onTapGesture {
                    withAnimation {
                        showWorld.toggle()
                    }
                }
        }
        .padding()
        .overlayBadges()
    }
}
```

15:20 Thanks to the stability of the namespaces, SwiftUI knows that the badge view is the same before and after the update, so it doesn't create a new view, but instead moves the same badge view to its new position in the `HStack`.

15:49 The way we propagate badges up and render them in an overlay means we can also have multiple rows of icons and the badges still stay on top — as long as we call `overlayBadges` on the outermost container view.

16:04 If we place two copies of the `HStack` in a `VStack`, and we move the badges to the bottom of the icons, we'll see that the badge in the first row might get covered by the second row of icons:

```swift
struct ContentView: View {
    var body: some View {
        let hstack = HStack {
            Image(systemName: "phone")
                .asIcon(color: .green)
                .badge(1000, alignment: .bottomTrailing)
            Image(systemName: "message")
                .asIcon(color: .green)
            Image(systemName: "book")
                .asIcon(color: .orange)
        }
        .overlayBadges()
        
        VStack(spacing: 0) {
            hstack
            hstack
        }
    }
}
```

16:47 But we can easily fix this by moving the badges one level up, so that they're in an overlay of the `VStack`:

```swift
struct ContentView: View {
    var body: some View {
        let hstack = HStack {
            Image(systemName: "phone")
                .asIcon(color: .green)
                .badge(1000, alignment: .bottomTrailing)
            Image(systemName: "message")
                .asIcon(color: .green)
            Image(systemName: "book")
                .asIcon(color: .orange)
        }
        
        VStack(spacing: 0) {
            hstack
            hstack
        }
        .overlayBadges()
    }
}
```

17:00 One tricky aspect of propagating the badges up as preferences is that we have to remember to call `overlayBadges` somewhere. If we want to remind the users of our API about this, we could build in a check by setting an environment value when the `overlayBadges` modifier is called. In the `badge` helper, we can look for the environment value, and if it's missing, throw a runtime warning, or even fall back to drawing the inline badge.
