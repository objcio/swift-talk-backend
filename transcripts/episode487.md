00:06 This is the last episode about our custom bar layout, but we have a few things left to implement. We can explore more concepts within the `Layout` protocol that we can use. The first one is layout values, which is similar to a preference in that we need a key for it. We want to use layout values to tell the layout the relative width of the bar. Currently, we hardcode that value, but we want to have a modifier like `relativeWidth` so the `BarLayout` can make the bar's width a specific percentage of the full width.

00:53 We can remove the top slider since we can use the window size directly to see how the layout behaves in varying amounts of available space.

## Layout Values

01:24 We create an extension on `View` to add the relative width functionality:

```swift
extension View {
    func relativeWidth(_ value: CGFloat) -> some View {
        self.layoutValue(key: RelativeWidthKey.self, value: value)
    }
}
```

01:51 We define the key similarly to how we write preference or environment keys: by writing our own struct conforming to a protocol. Under the hood, layout values use something called traits, which are also used for container values inside `Group`. Like a preference value, layout values propagate up, but they stop at the container level:

```swift
struct RelativeWidthKey: LayoutValueKey {
    static let defaultValue: CGFloat = 1
}
```

03:36 Now we can access the layout value in our layout's `computeFrames` method by using a subscript with our key. We need to scale the proposed width by this relative width value:

```swift
let barWidth = subviews[2][RelativeWidthKey.self]
let barSize = subviews[2].sizeThatFits(.init(
    width: proposal.width.map { $0 * barWidth },
    height: proposal.height
))
```

04:19 When we run this as a Mac app, we can resize the window and see the bar scale appropriately. The view is designed to be used inside a list or similar container.

## Adding Spacing Between Elements

04:56 The next feature we implement is spacing. We want to add an API that enables us to specify the spacing between the two labels with a default value of `nil`, just like with stacks:

```swift
struct BarLayout: Layout {
    var alignment: VerticalAlignment = .center
    var spacing: CGFloat? = nil
    // ...
}
```

05:22 We can hook into SwiftUI's magical default spacing system. There are default spacings defined for different combinations — for example, two lines of text have a different default spacing than a text view and an image. When spacing isn't specified, i.e. set to `nil`, we can use these system defaults just like `HStack` or `VStack` does.

06:04 With our `spacing` parameter defined, we need to subtract its value from the remaining width for the two labels. This should be done before we propose a size to the labels. And if `spacing` is `nil`, we get a default value using the subviews' `spacing` API:

```swift
let spacing1 = subviews[0].spacing
let spacing2 = subviews[1].spacing
let labelSpacing = spacing ?? spacing1.distance(to: spacing2, along: .horizontal)
let remainingLabelWidth = remainingWidth.map { $0 - labelSpacing }
```

09:46 We use the `remainingLabelWidth` in multiple places where we previously used the full proposal width:

```swift
struct BarLayout: Layout {
    // ...
    func computeFrames(at startingPoint: CGPoint, proposal: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        assert(subviews.count == 3)
        let remainingWidth = proposal.width
        let spacing1 = subviews[0].spacing
        let spacing2 = subviews[1].spacing
        let labelSpacing = spacing ?? spacing1.distance(to: spacing2, along: .horizontal)
        let remainingLabelWidth = remainingWidth.map { $0 - labelSpacing }
        // ...
        let label1Size: ViewDimensions
        let label2Size: ViewDimensions
        // todo priority the other way around as well
        if priorities[0] > priorities[1] {
            let minWidth = subviews[1].dimensions(in: .init(width: 0, height: proposal.height)).width
            var remainingWidth = remainingLabelWidth
            label1Size = subviews[0].dimensions(in: .init(width: remainingWidth.map { $0 - minWidth }, height: proposal.height))
            remainingWidth = remainingWidth.map { $0 - label1Size.width }
            label2Size = subviews[1].dimensions(in: .init(width: remainingWidth, height: proposal.height))
        } else if flexibilities[0] < flexibilities[1] {
            (label1Size, label2Size) = proposeToLabels(label1: subviews[0], label2: subviews[1], proposal: .init(width: remainingLabelWidth, height: remainingHeight))
        } else {
            (label2Size, label1Size) = proposeToLabels(label1: subviews[1], label2: subviews[0], proposal: .init(width: remainingLabelWidth, height: remainingHeight))
        }
        // ...
    }
    // ...
}
```

10:37 Now our views will be slightly less wide than the available space to account for the spacing between labels. To actually see the spacing, we need to update the positioning of the subviews:

```swift
let label1Frame = // ...
currentPoint.x += label1Size.width
currentPoint.x += labelSpacing
let label2Frame = CGRect(origin: currentPoint: size: CGSize(label2Size))
```

13:09 When we set the spacing to `nil`, we get the default spacing between elements, which is apparently eight points in this context:

![](https://d2sazdeahkz1yk.cloudfront.net/images/487-1.jpg)

## External Spacing Behavior

14:22 We can also provide spacing information to the outside of our layout. To demonstrate the effect of this, we add two texts in the `VStack` that contains our custom layout:

```swift
struct ContentView: View {
    @State private var barWidth: CGFloat = 0.8

    var body: some View {
        VStack {
            Slider(value: $barWidth, in: 0...1)
            Text("Line 1")
            Text("Line 2")
            BarLayout(alignment: .firstTextBaseline) {
                Text("Leading Label")
                    .layoutPriority(1)
                    .border(.yellow)
                Text("Trailing Label")
                    .font(.largeTitle)
                    .frame(minWidth: 30)
                Color.red
                    .frame(height: 8)
                    .relativeWidth(barWidth)
            }
            .border(.blue)
        }
//        .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/487-2.jpg)

15:13 We can see different spacing behaviors: there's more spacing from the slider to line one, less spacing from line one to line two, and more spacing from the second text to our custom layout. This is because the `VStack` queries adjacent subviews and uses default values based on their types.

15:35 We can customize this spacing behavior by implementing the `spacing` method on our layout. If we want to use only the spacing of the first label, we take the default view spacing and combine it with the spacing information of the first subview:

```swift
func spacing(subviews: Subviews, cache: inout ()) -> ViewSpacing {
    var result = ViewSpacing()
    result.formUnion(with: subviews[0].spacing)
    return result
}
```

16:25 We can also specify which edges we want to affect, i.e. the leading and top edges for the first label, and the trailing and top edges for the second label:

```swift
func spacing(subviews: Subviews, cache: inout ()) -> ViewSpacing {
    var result = ViewSpacing()
    result.formUnion(with: subviews[0].spacing, edges: [.leading, .top])
    result.formUnion(with: subviews[1].spacing, edges: [.trailing, .top])
    return result
}
```

17:58 Finally, we use the spacing of the third subview — the bar — for the leading, trailing, and bottom edges of our layout:

```swift
func spacing(subviews: Subviews, cache: inout ()) -> ViewSpacing {
    var result = ViewSpacing()
    result.formUnion(with: subviews[0].spacing, edges: [.leading, .top])
    result.formUnion(with: subviews[1].spacing, edges: [.trailing, .top])
    result.formUnion(with: subviews[2].spacing, edges: [.leading, .trailing, .bottom])
    return result
}
```

18:17 When we add another text view below the bar, the spacing between our layout and the text uses default spacing rather than the compact spacing, because this is appropriate for the combination of a text view and a rectangle:

![](https://d2sazdeahkz1yk.cloudfront.net/images/487-3.jpg)

## Conclusion

18:45 There are many small details we can implement to adopt standard SwiftUI behaviors and become good SwiftUI citizens. We've shown almost the complete spacing API now. There isn't much more to it.

18:58 One limitation is that we cannot provide explicit values for the default spacing system. If we want complete control over spacing values, we need to implement our own custom spacing system.

19:24 A feature we didn't demonstrate is the caching behavior of layouts. We could cache the computed frames for better performance, but we'll leave that as an exercise.
