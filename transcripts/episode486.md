00:06 Today we want to extend our custom bar layout with support for different alignments of the text labels.

00:14 When we increase the font size of the second label, we can see that everything is currently top-aligned because we always place the labels at the Y position of the origin:

![](https://d2sazdeahkz1yk.cloudfront.net/images/486-1.jpg)

00:31 Ideally, we want to support alignments like `.firstTextBaseline` or `.bottom`. In built-in stack views like `HStack`, each view first reports its dimensions, and then the layout shifts views to satisfy the chosen alignment. This can even cause the container to grow beyond its proposed size, since alignment adjustments may move views vertically.

01:08 Currently, we only compute sizes for the subviews. To support alignment, we need to work with `ViewDimensions` values, which include both size and alignment guide information. Later, we'll be able to use these alignment guides to compute offsets for the labels' frames.

## Switching to ViewDimensions

01:35 We update the code by replacing `sizeThatFits` with `dimensions(in:)` everywhere — just a mechanical change. We also update the `proposeToLabels` helper to return a tuple of view dimensions instead of sizes:

```swift
struct BarLayout: Layout {
    func proposeToLabels(label1: LayoutSubview, label2: LayoutSubview, proposal: ProposedViewSize) -> (ViewDimensions, ViewDimensions) {
        var remainingWidth = proposal.width
        let label1Size = label1.dimensions(in: .init(width: remainingWidth.map { $0 / 2 }, height: proposal.height))
        remainingWidth = remainingWidth.map { $0 - label1Size.width }
        let label2Size = label2.dimensions(in:.init(width: remainingWidth, height: proposal.height))
        return (label1Size, label2Size)
    }

    func computeFrames(at startingPoint: CGPoint, proposal: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        assert(subviews.count == 3)
        var remainingWidth = proposal.width
        var remainingHeight = proposal.height
        let barSize = subviews[2].sizeThatFits(proposal)
        let flexibilities = [subviews[0].hFlexibility(), subviews[1].hFlexibility()]
        remainingHeight = remainingHeight.map { $0 - barSize.height }
        let priorities = subviews.map { $0.priority }
        let label1Size: ViewDimensions
        let label2Size: ViewDimensions
        // todo priority the other way around as well
        if priorities[0] > priorities[1] {
            let minWidth = subviews[1].dimensions(in: .init(width: 0, height: proposal.height)).width
            var remainingWidth = proposal.width
            label1Size = subviews[0].dimensions(in: .init(width: remainingWidth.map { $0 - minWidth }, height: proposal.height))
            remainingWidth = remainingWidth.map { $0 - label1Size.width }
            label2Size = subviews[1].dimensions(in: .init(width: remainingWidth, height: proposal.height))
        } else if flexibilities[0] < flexibilities[1] {
            (label1Size, label2Size) = proposeToLabels(label1: subviews[0], label2: subviews[1], proposal: .init(width: proposal.width, height: remainingHeight))
        } else {
            (label2Size, label1Size) = proposeToLabels(label1: subviews[1], label2: subviews[0], proposal: .init(width: proposal.width, height: remainingHeight))
        }
        // ...
    }

    // ...
}
```

02:30 We convert the dimensions back to `CGSize` when needed for frame calculations using a convenience initializer we add to `CGSize`:

```swift
extension CGSize {
    init(_ dim: ViewDimensions) {
        self.init(width: dim.width, height: dim.height)
    }
}

struct BarLayout: Layout {
    // ...
    func computeFrames(at startingPoint: CGPoint, proposal: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        // ...
        let label1Frame = CGRect(origin: .init(x: currentPoint.x, y: currentPoint.y + (label2Y-label1Y)), size: CGSize(label1Size))
        currentPoint.x += label1Size.width
        var label2Frame = CGRect(origin: currentPoint, size: CGSize(label2Size))
        // ...
    }
    // ...
}
```

02:55 With this in place, the layout behaves the same as before, but now we also have access to alignment information.

## Adding an Alignment Property

03:12 Next, we add an `alignment` property to our layout with a default value of `.center`. And to make the custom alignment behavior extra visible, we make our sample view specify a `.bottom` alignment first:

```swift
struct BarLayout: Layout {
    var alignment: VerticalAlignment = .center
    // ...
}

struct ContentView: View {
    @State private var width: CGFloat = 200
    @State private var barWidth: CGFloat = 0.8

    var body: some View {
        VStack {
            Slider(value: $width, in: 0...350)
            Slider(value: $barWidth, in: 0...1)
            BarLayout(alignment: .bottom) {
                Text("Leading Label")
                    .layoutPriority(1)
                    .border(.yellow)
                Text("Trailing Label")
                    .frame(minWidth: 30)
                    .font(.largeTitle)
                Color.red
                    .frame(height: 8)
                    .frame(width: barWidth*width) // todo
            }
            .border(.blue)
            .frame(width: width, alignment: .leading)
            .border(.green)
            .padding()
        }
    }
}
```

04:56 At this point, we're already computing dimensions and positions. Now we need to offset the vertical positions based on the alignment guides of the subviews. Similarly to what `HStack` does, we need to ask each view for its alignment guide value and then shift views so that those guides line up.

05:46 First, we extract alignment guide values from both labels for the current `alignment`. These values represent, for example, the bottom or baseline positions within each view:

```swift
let label1Y = label1Size[alignment]
let label2Y = label2Size[alignment]
print(label1Y, label2Y)
```

06:49 For bottom alignment, we see that the values match the heights of the labels. And if one label has a height of 63 points and the other 16, we can bottom-align them by shifting the smaller one down by the difference:

```swift
let label1Frame = CGRect(
    origin: .init(x: currentPoint.x, y: currentPoint.y + (label2Y - label1Y)),
    size: CGSize(label1Size)
)
```

08:54 This immediately produces the expected alignment behavior:

![](https://d2sazdeahkz1yk.cloudfront.net/images/486-2.jpg)

09:02 We test the `.firstTextBaseline` alignment, and it too behaves correctly. Even when resizing the layout, alignment remains consistent:

![](https://d2sazdeahkz1yk.cloudfront.net/images/486-3.jpg)

## Fixing Negative Offsets

09:50 Next, we test swapping font sizes between labels so that the first label is the bigger one. The alignment itself still works, but the overall positioning is wrong — the content shifts outside the expected bounds:

![](https://d2sazdeahkz1yk.cloudfront.net/images/486-4.jpg)

10:26 This happens because we apply offsets but never normalize the final frames so that the overall layout starts at the origin of the view bounds. This causes the first label's frame to end up at a negative `y` position in the current configuration.

11:18 To fix this, we compute the minimum `minY` across all frames and shift everything down so the layout starts at the correct origin:

```swift
struct BarLayout: Layout {
    // ...
    func computeFrames(at startingPoint: CGPoint, proposal: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        // ...
        var frames = [label1Frame, label2Frame, barFrame]
        let minY = frames.map { $0.minY }.min() ?? 0
        return frames.map {
            $0.offsetBy(dx: 0, dy: -minY)
        }
    }
    // ...
}
```

12:20 But this isn't correct yet, because we also need to account for the layout's starting point, as this might not be equal to `y = 0`. So, instead of just offsetting by `-minY`, we align everything relative to `startingPoint`:

```swift
struct BarLayout: Layout {
    // ...
    func computeFrames(at startingPoint: CGPoint, proposal: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        // ...
        var frames = [label1Frame, label2Frame, barFrame]
        let minY = frames.map { $0.minY }.min() ?? startingPoint.y
        let offset = minY - startingPoint.y
        return frames.map {
            $0.offsetBy(dx: 0, dy: -offset)
        }
    }
    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/486-5.jpg)

14:40 This ensures correct positioning regardless of where the layout is placed. After this fix, the alignment is correct in all cases, even after we swap the labels' font sizes again.

## Conclusion

15:33 The implementation has grown quite complex. Even for this specific case, the code is already fairly long. A more generic implementation — handling any number of views — might actually simplify things and make it reusable. Still, it takes a lot of lines of code to mimic the standard behaviors of built-in layouts.

16:17 It's unfortunate that `BarLayout` can't use `HStackLayout` internally for the labels. That's because we don't have a way to construct a `Subviews` collection with only two of the three views. So for now, we have to keep our custom reimplementation, and we can try to clean it up and refine it in the future.
