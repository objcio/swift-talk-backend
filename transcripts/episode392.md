00:06 Today we'll add interactivity to our legend view. The idea is that when we hover over one of the labels, the other labels slightly fade by switching from the `.primary` color to the `.secondary` color. Additionally, we want to highlight the view that belongs to the hovered label.

## Highlighting Legend Items

00:36 Our first step is to store the currently highlighted item in our legend view as an optional identifier:

```swift
struct Legend: ViewModifier {
    @State private var resolvedBounds: [(LegendValue, x: CGFloat)] = []
    @State private var highlightedItem: LegendValue.ID? = nil

    // ...
}
```

01:03 We update the state property using `onHover`, and we change the foreground color of the labels based on the state property's value:

```swift
struct Legend: ViewModifier {
    // ...

    func body(content: Content) -> some View {
        VStack(alignment: .leading) {
            // ...
            VStack(alignment: .leading) {
                ForEach(resolvedBounds.reversed(), id: \.0.id) { (item, x) in
                    HStack {
                        // ...
                    }
                    .foregroundStyle(highlightedItem == item.id ? .primary : .secondary)
                    .onHover(perform: { active in
                        highlightedItem = active ? item.id : nil
                    })
                    .offset(x: x)
                }
            }
        }
    }
}
```

02:04 Now the labels use the secondary color unless they're hovered over, but we want them to use the primary color unless another label is highlighted, so we pull the condition out to a variable and adjust the logic:

```swift
struct Legend: ViewModifier {
    // ...

    func body(content: Content) -> some View {
        VStack(alignment: .leading) {
            // ...
            VStack(alignment: .leading) {
                ForEach(resolvedBounds.reversed(), id: \.0.id) { (item, x) in
                    let primaryItem = highlightedItem == item.id || highlightedItem == nil
                    HStack {
                        // ...
                    }
                    .foregroundStyle(primaryItem ? .primary : .secondary)
                    .onHover(perform: { active in
                        highlightedItem = active ? item.id : nil
                    })
                    .offset(x: x)
                }
            }
        }
    }
}
```

02:49 To finish it off, we let the labels transition between their primary/secondary states with a default animation:

```swift
struct Legend: ViewModifier {
    // ...

    func body(content: Content) -> some View {
        VStack(alignment: .leading) {
            // ...
            VStack(alignment: .leading) {
                ForEach(resolvedBounds.reversed(), id: \.0.id) { (item, x) in
                    let primaryItem = highlightedItem == item.id || highlightedItem == nil
                    HStack {
                        // ...
                    }
                    .foregroundStyle(primaryItem ? .primary : .secondary)
                    .animation(.default, value: primaryItem)
                    .onHover(perform: { active in
                        highlightedItem = active ? item.id : nil
                    })
                    .offset(x: x)
                }
            }
        }
    }
}
```

## Highlighting Views

03:21 Next, we want to highlight a view if we hover over its label in the legend view. We can, for example, draw an orange border around the view.

03:41 We add an overlay to the `content` view, in which we resolve the bounds anchor belonging to the highlighted legend item. This gives us the bounds rect of the view in the `HStack`, and we can use that to size and position a rectangle:

```swift
struct Legend: ViewModifier {
    // ...

    func body(content: Content) -> some View {
        VStack(alignment: .leading) {
            content
                // ...
                .overlay {
                    if let (item, _) = resolvedBounds.first(where: { $0.0.id == highlightedItem }) {
                        GeometryReader { proxy in
                            let f = proxy[item.bounds]
                            Rectangle()
                                .stroke(lineWidth: 2)
                                .foregroundStyle(.orange)
                                .frame(width: f.width, height: f.height)
                                .offset(x: f.minX, y: f.minY)
                        }
                    }
                }
            VStack(alignment: .leading) {
                // ...
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/392-1.png)

08:00 We could also add an animation to the orange outline, but we'd have to pay attention to let it just fade in and out without also animating the offset and the size of the frame. Otherwise, the outline would move across the view.

## Custom Highlights

08:29 The basic highlighting now works, but that's not always enough. We can think of views that we'd want to highlight differently — for example, it'd be nice if we could change the color of the diagonal stripes in the spacing element.

08:49 For these kinds of custom highlights, we can write a view with a builder closure that accepts a Boolean indicating whether or not the rendered view should be highlighted. We'll work on allowing the stripe color to be set from the outside, but we can prototype the custom highlighting by just adding an orange overlay to the first spacer:

```swift
struct ContentView: View {
    var body: some View {
        let spacer =  Rectangle()
            .fill(DiagonalStripes())
            .frame(width: 16)
            .border(Color.primary)

        HStack(spacing: 0) {
            Color.blue
                .legend("Blue Rectangle", index: 0, yInset: 10)
            LegendItem(title: "Spacer 1", index: 1) { highlighted in
                spacer.overlay {
                    if highlighted {
                        Color.orange.opacity(0.2)
                    }
                }
            }
            Text("Hello, world")
            spacer
                .legend("Spacer 2", index: 3)
            Color.green
                .legend("Green Rectangle", index: 4, yInset: 10)
        }
        .frame(width: 250, height: 80)
        .legend("HStack", index: 2)
        .padding(40)
        .overlay {
            RoundedRectangle(cornerRadius: 25)
                .stroke(Color.black, lineWidth: 8)
        }
        .drawLegend()
        .padding()
    }
}
```

09:49 Let's create this `LegendItem` view, which takes a title, an index, and a view builder that accepts a Boolean. In the view's `body`, we can use the existing `legend` helper to propagate the view up to the legend:

```swift
struct LegendItem<Content: View>: View {
    var title: String
    var index: Int
    var content: (Bool) -> Content

    var body: some View {
        content(false)
            .legend(title, index: index)
    }
}
```

10:55 For the Boolean we pass into the view builder, we need to receive information about the currently highlighted item from the environment, and the legend view needs to pass that information down. This means we need a computed property on `EnvironmentValues` and an environment key:

```swift
struct HighlightedLegendItem: EnvironmentKey {
    static var defaultValue: LegendValue.ID? = nil
}

extension EnvironmentValues {
    var highlightedLegendItem: LegendValue.ID? {
        get { self[HighlightedLegendItem.self] }
        set { self[HighlightedLegendItem.self] = newValue }
    }
}
```

12:33 In `LegendItem`, we can now read the highlighted legend item's ID from the environment and compare it to the `index` property:

```swift
struct LegendItem<Content: View>: View {
    var title: String
    var index: Int
    var content: (Bool) -> Content
    @Environment(\.highlightedLegendItem) var highlightedID

    var body: some View {
        content(highlightedID == index)
            .legend(title, index: index)
    }
}
```

12:51 We set the environment value in the `Legend` view modifier:

```swift
// ...
content
    .environment(\.highlightedLegendItem, highlightedItem)
// ...
```

13:43 Now, in addition to the default orange stroke, we see an orange overlay over the first spacer when the cursor hovers over the "Spacer 1" label:

![](https://d2sazdeahkz1yk.cloudfront.net/images/392-2.png)

14:11 To further customize the highlighting, we create a second variant of the spacer view with an orange border and orange diagonal stripes. In the view builder of the `LegendItem`, we check the Boolean to use either the normal or the highlighted spacer view:

```swift
struct ContentView: View {
    var body: some View {
        let spacer =  Rectangle()
            .fill(DiagonalStripes())
            .frame(width: 16)
            .border(Color.primary)

        let highlightedSpacer =  Rectangle()
            .fill(DiagonalStripes())
            .frame(width: 16)
            .border(Color.orange, width: 3)
            .foregroundStyle(.orange)

        HStack(spacing: 0) {
            // ...
            LegendItem(title: "Spacer 1", index: 1) { highlighted in
                Group {
                    if highlighted {
                        highlightedSpacer
                    } else {
                        spacer
                    }
                }
            }
            // ...
        }
        // ...
    }
}
```

15:53 To better see what's going on, we make the spacers a little wider, and we comment out the default orange stroke highlight. In the `striped` function, we remove the hardcoded foreground color from the `DiagonalPattern` view so that the stripes change to orange when we set the foreground color on the spacer view:

```swift
extension Image {
    @MainActor static func striped(environment: EnvironmentValues, size: CGFloat, scale: CGFloat) -> Image {
        let content = DiagonalPattern()
            // .foregroundColor(.primary)
            .frame(width: size, height: size)
            .environment(\.self, environment)
        let renderer =  ImageRenderer(content: content)
        renderer.scale = scale
        return Image(renderer.cgImage!, scale: scale, label: Text(""))
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/392-3.png)

16:55 If we'd want to have a singular way of highlighting — instead of having to choose between the global overlay and the custom one — we could define a default behavior in the `.legend` API.

## Conclusion

17:27 As with any implementation, there are many ways to build a view. A simple design like our `HStack` with a legend view can still be quite tricky — we had to find out how to fill a shape with diagonal lines; come up with an API for the highlighting; and use anchors, preferences, and environment values.

17:51 But even without SwiftUI — if we'd consider doing this in UIKit — it would still be pretty hard. At least SwiftUI helps us get the state of our view right.
