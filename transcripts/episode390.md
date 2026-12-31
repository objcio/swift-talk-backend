00:06 Now that we've built a shape style with diagonal stripes, we can use it in our `HStack` example. Then, we want to display some labels below the stack and connect those to different elements of the `HStack` like a legend.

## Sample HStack

00:43 Let's create a simple stack with a blue rectangle, a text view, and a green rectangle:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            Color.blue
            Text("Hello, world")
            Color.green
        }
        .padding()
    }
}
```

01:31 To visualize the spacing between items with diagonal stripes, we can set the actual spacing to zero and insert two striped rectangles:

```swift
struct ContentView: View {
    var body: some View {
        let spacer = Rectangle()
            .fill(DiagonalStripes())
            .frame(width: 8)

        HStack(spacing: 0) {
            Color.blue
            spacer
            Text("Hello, world")
            spacer
            Color.green
        }
        .padding()
    }
}
```

02:35 The stripe pattern view doesn't seem to have access to the current environment, because it draws the stripes with the default black primary color even though our system has a dark appearance. We can fix this by passing on the environment values from the shape style's `resolve` method to the `striped` helper, and in there, applying them to the view:

```swift
extension Image {
    @MainActor
    static func striped(environment: EnvironmentValues, size: CGFloat, scale: CGFloat) -> Image {
        let content = DiagonalPattern()
            .foregroundColor(.primary)
            .frame(width: size, height: size)
            .environment(\.self, environment)
        let renderer =  ImageRenderer(content: content)
        renderer.scale = scale
        return Image(renderer.cgImage!, scale: scale, label: Text(""))
    }
}

struct DiagonalStripes: ShapeStyle {
    var size: CGFloat = 30

    @MainActor
    func resolve(in environment: EnvironmentValues) -> some ShapeStyle {
        .image(Image.striped(environment: environment, size: size, scale: environment.displayScale))
    }
}```

03:31 The look can be slightly improved by drawing thinner lines and adding a border around the spacing:

```swift
struct HLine: View {
    var body: some View {
        Rectangle()
            .frame(height: 1)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// ...

struct DiagonalStripes: ShapeStyle {
    var size: CGFloat = 16

    // ...
}

// ...

struct ContentView: View {
    var body: some View {
        let spacer = Rectangle()
            .fill(DiagonalStripes())
            .frame(width: 8)
            .border(Color.primary)

        // ...
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/390-1.png)

## Legend Items

04:11 Next, we want to add labels to highlight various elements of the stack view, such as the spacing, one of the rectangles, and the `HStack` itself. It'd be nice to have a modifier we can attach to any of the views and that lets us specify a label and an index that lets us sort the legend items. This modifier can then propagate these values up to a legend view:

```swift
struct ContentView: View {
    var body: some View {
        let spacer = Rectangle()
            .fill(DiagonalStripes())
            .frame(width: 8)
            .border(Color.primary)

        HStack(spacing: 0) {
            Color.blue
                .legend("Blue Rectangle", index: 0)
            spacer
            Text("Hello, world")
            spacer
            Color.green
        }
        .drawLegend()
        .padding()
    }
}
```

05:26 We write the `legend` method in an extension on `View`. It takes a string for the label and an integer for the item's index. The index decides where the item will be sorted in the legend, and we can also use it as the identifier of the item, assuming the provided indices will be unique:

```swift
extension View {
    func legend(_ label: String, index: Int) -> some View {

    }
}
```

06:30 In `legend`, we want to measure the view's bounds so that we can propagate them up. We can do this using an anchor preference, which is easier than creating an overlay with a geometry reader and then setting a preference value. The value we want to propagate bundles up an anchor containing a `CGRect`, a label, and an index:

```swift
struct LegendValue {
    var bounds: Anchor<CGRect>
    var label: String
    var index: Int
}
```

We can also use this type as our preference key if we define a static `defaultValue` and `reduce` method:

```swift
struct LegendValue: PreferenceKey {
    var bounds: Anchor<CGRect>
    var label: String
    var index: Int

    static let defaultValue: [LegendValue] = []
    static func reduce(value: inout [LegendValue], nextValue: () -> [LegendValue]) {
        value.append(contentsOf: nextValue())
    }
}
```

07:49 In `legend`, we call `anchorPreference` to propagate an anchor of the view's bounds wrapped in a `LegendValue`:

```swift
extension View {
    func legend(_ label: String, index: Int) -> some View {
        anchorPreference(key: LegendValue.self, value: .bounds, transform: { anchor in
            [LegendValue(bounds: anchor, label: label, index: index)]
        })
    }
}
```

## Labels

09:12 After adding more legend items to the sample view, it's time to implement the `drawLegend` method:

```swift
struct ContentView: View {
    var body: some View {
        let spacer = Rectangle()
            .fill(DiagonalStripes())
            .frame(width: 8)
            .border(Color.primary)

        HStack(spacing: 0) {
            Color.blue
                .legend("Blue Rectangle", index: 0)
            spacer
                .legend("Spacer", index: 1)
            Text("Hello, world")
            spacer
            Color.green
        }
        .legend("HStack", index: 2)
        .drawLegend()
        .padding()
    }
}
```

09:32 In `drawLegend`, we apply a view modifier that will wrap the view in a `VStack` along with the legend view:

```swift
struct Legend: ViewModifier {
    func body(content: Content) -> some View {
        VStack {
            content
            Text("Legend View")
        }
    }
}

extension View {
    // ...

    func drawLegend() -> some View {
        modifier(Legend())
    }
}
```

10:38 We listen for preference changes propagating up from the `content` view, and we print the labels from the propagated legend items:

```swift
struct Legend: ViewModifier {
    func body(content: Content) -> some View {
        VStack {
            content
                .onPreferenceChange(LegendValue.self, perform: { value in
                    print(value.map { $0.label })
                })
            Text("Legend View")
        }
    }
}
```

10:50 `LegendValue` needs to conform to `Equatable` so that SwiftUI can determine whether the preference changes. This conformance can be automatically synthesized because all properties are `Equatable`:

```swift
struct LegendValue: PreferenceKey, Equatable {
    var bounds: Anchor<CGRect>
    var label: String
    var index: Int

    // ...
}
```

11:15 Something to keep in mind when using the preference system is that a preference key's `reduce` method only combines values from sibling views. In this case, the `HStack` sets its own preference without combining it with the values from its children. This reminds us of how an `HStack` doesn't propagate up the alignment guides of its children, but only its own alignment guide.

12:41 This effect isn't specific to alignment or to anchor preferences, but it has to do with the `reduce` method of any preference, which is only used to aggregate the preference values from multiple sibling views. If a parent view sets its own preference value, then the child values are lost.

13:00 So, instead of blindly setting the anchor preference value, we need to transform the anchor preference. The `transformAnchorPreference` method works the same way as `anchorPreference`, except it also receives the previous preference value as a mutable parameter, so we can append the current view's `LegendValue` to the array of values:

```swift
extension View {
    func legend(_ label: String, index: Int) -> some View {
        transformAnchorPreference(key: LegendValue.self, value: .bounds, transform: { previous, anchor in
            previous.append(LegendValue(bounds: anchor, label: label, index: index))
        })
    }

    func drawLegend() -> some View {
        modifier(Legend())
    }
}
```

13:35 The console now prints an array containing all three labels of the legend items, and we can assign it to a state property. In another `VStack`, we loop over the collected items, displaying a stack with a small circle and a text view for each one:

```swift
struct Legend: ViewModifier {
    @State private var items: [LegendValue] = []

    func body(content: Content) -> some View {
        VStack {
            content
                .onPreferenceChange(LegendValue.self, perform: { value in
                    self.items = value
                })
            VStack {
                ForEach(items, id: \.index) { item in
                    HStack {
                        Circle()
                            .frame(width: 3, height: 3)
                        Text(item.label)
                    }
                }
            }
        }
    }
}
```

14:29 By enumerating the items, we can use each item's index to add an incrementally larger padding for a staggered effect:

```swift
struct Legend: ViewModifier {
    @State private var items: [LegendValue] = []
    func body(content: Content) -> some View {
        VStack {
            content
                .onPreferenceChange(LegendValue.self, perform: { value in
                    self.items = value
                })
            VStack(alignment: .leading) {
                ForEach(Array(items.enumerated()), id: \.element.index) { (index, item) in
                    HStack {
                        Circle()
                            .frame(width: 3, height: 3)
                        Text(item.label)
                    }
                    .padding(.leading, .init(index) * 20)
                }
            }
        }
    }
}
```

15:44 If we reverse the enumeration, the item with the smallest padding will be shown at the bottom of the stack of legend items, which makes it easier to later connect the items' circles to their views above:

```swift
ForEach(Array(items.enumerated().reversed()), id: \.element.index) { // ...
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/390-2.png)

## Connecting Lines

16:10 The entire `VStack` with the labels is currently centered below our `HStack`. We want to move the labels so that the circles of the legend items are aligned with the centers of their corresponding views in the `HStack`. In other words, the circle in front of the "Blue Rectangle" label should be centered to the blue rectangle. But before we get ahead of ourselves, let's first draw vertical lines from the circles up to the bottom of the `HStack`.

17:07 In `Legend`, we add an overlay to each circle to draw a line up. We start with a geometry reader that can resolve the bounds anchor of the legend item, which we need to know how long the line should be. Inside the geometry reader, we add a `Rectangle` with a width of `1`. We then resolve the legend item's bounds in the local coordinate space so that we can subtract the circle's center Y coordinate from the maximum Y position of the bounds. This difference is the height of our line:

```swift
Circle()
    .frame(width: 3, height: 3)
    .overlay {
        GeometryReader { proxy in
            let f = proxy.frame(in: .local)
            let itemF = proxy[item.bounds]
            Rectangle()
                .frame(width: 1)
                .frame(height: f.midY - itemF.maxY)
        }
    }
```

20:53 Now we need to move the `Rectangle` up by offsetting it by its height:

```swift
Circle()
    .frame(width: 3, height: 3)
    .overlay {
        GeometryReader { proxy in
            let f = proxy.frame(in: .local)
            let itemF = proxy[item.bounds]
            let height = f.midY - itemF.maxY
            Rectangle()
                .frame(width: 1)
                .frame(height: height)
                .offset(y: -height)
        }
    }
```

22:35 It's hard to tell, but the lines are top-leading aligned with the circle, which is the default alignment of a geometry reader's content view. If we give the reader a frame of 1 point by 1 point, then it'll be centered on the circle:

```swift
struct Legend: ViewModifier {
    @State private var items: [LegendValue] = []
    
    func body(content: Content) -> some View {
        VStack {
            content
                .onPreferenceChange(LegendValue.self, perform: { value in
                    self.items = value
                })
            VStack(alignment: .leading) {
                ForEach(Array(items.enumerated().reversed()), id: \.element.index) { (index, item) in
                    HStack {
                        Circle()
                            .frame(width: 3, height: 3)
                            .overlay {
                                GeometryReader { proxy in
                                    let f = proxy.frame(in: .local)
                                    let itemF = proxy[item.bounds]
                                    let height = f.midY - itemF.maxY
                                    Rectangle()
                                        .frame(width: 1)
                                        .frame(height: height)
                                        .offset(y: -height)
                                }
                                .frame(width: 1, height: 1)
                            }
                        Text(item.label)
                    }
                    .padding(.leading, .init(index) * 20)
                }
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/390-3.png)

23:08 The lines now start at the centers of the circles, and they go up to the blue rectangle, the spacer, and the `HStack`, respectively. Next time, let's look at the horizontal positioning of the legend items.
