00:06 Today, we continue refining the behavior of our custom layout. Last time, we got it working with the basic behavior we want: the bar determines the positioning of the text labels. If the bar becomes too small to accommodate both labels, the trailing label should overflow to the right.

00:27 To visualize this more clearly, we add a green border representing the proposed width. The top slider lets us dynamically adjust this proposed width. Depending on the bar size, the trailing label either aligns with the end of the bar or sits next to the leading label:

![](https://d2sazdeahkz1yk.cloudfront.net/images/485-1.jpg)

00:51 When the available width becomes too small, the labels start to truncate, but this happens too late because we're still proposing the full width to all subviews, which isn't the correct thing to do. This causes the labels to draw outside the green border:

![](https://d2sazdeahkz1yk.cloudfront.net/images/485-2.jpg)

## Improving Proposed Widths

01:15 We can fix this by improving how we distribute the proposed width among the subviews by doing something similar to `HStack`. We should propose half the available width to the first label, subtract its reported width, and propose the remainder to the second label.

01:28 We assign the proposed width to a `remainingWidth` variable, which we can use to construct new size proposals, and we can update with reported dimensions. Since proposal dimensions are optional, we use `map` to transform them:

```swift
struct BarLayout: Layout {
    func computeFrames(at startingPoint: CGPoint, proposal: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        assert(subviews.count == 3)
        var remainingWidth = proposal.width
        let label1Size = subviews[0].sizeThatFits(.init(width: remainingWidth.map { $0 / 2 }, height: proposal.height))
        remainingWidth = remainingWidth.map { $0 - label1Size.width }
        let label2Size = subviews[1].sizeThatFits(.init(width: remainingWidth, height: proposal.height))
        // ...
        return [label1Frame, label2Frame, barFrame]
    }
    // ...
}
```

03:15 In `placeSubviews`, we should no longer use the proposal to place the subviews, but rather the computed sizes:

```swift
struct BarLayout: Layout {
    // ...
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let frames = self.computeFrames(at: bounds.origin, proposal: proposal, subviews: subviews)
        for (view, frame) in zip(subviews, frames) {
            view.place(at: frame.origin, proposal: .init(frame.size))
        }
    }
}
```

03:40 At this point, we notice that the bar still has a fixed width, but it should be proportional to the container's width, so we update the logic in our sample view:

```swift
struct ContentView: View {
    @State private var width: CGFloat = 200
    @State private var barWidth: CGFloat = 0.8
    
    var body: some View {
        VStack {
            Slider(value: $width, in: 0...350)
            Slider(value: $barWidth, in: 0...1)
            BarLayout {
                Text("Leading Label")
                Text("Trailing Label")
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

04:41 We now see both labels truncating equally, which is expected since we split the proposal in half. Both labels receive equal treatment under this approach.

## Height Proposals

04:58 Next, we can take the same approach for the vertical axis: propose half the available height to the bar and the remaining height to both text views. What's the best logic in this case depends on how we'd want to use this view, but any way of distributing the height is surely better than proposing the same, entire space to every subview.

05:34 We add a `remainingHeight` variable and assign the initially proposed height to it. We move up the proposal to the bar, and we subtract the reported height from the remaining height before proposing sizes to the text views:

```swift
struct BarLayout: Layout {
    func computeFrames(at startingPoint: CGPoint, proposal: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        assert(subviews.count == 3)
        var remainingWidth = proposal.width
        var remainingHeight = proposal.height
        let barSize = subviews[2].sizeThatFits(proposal)
        remainingHeight = remainingHeight.map { $0 - barSize.height }
        let label1Size = subviews[0].sizeThatFits(.init(width: remainingWidth.map { $0 / 2 }, height: remainingHeight))
        remainingWidth = remainingWidth.map { $0 - label1Size.width }
        let label2Size = subviews[1].sizeThatFits(.init(width: remainingWidth, height: remainingHeight))
        // ...
        return [label1Frame, label2Frame, barFrame]
    }
    // ...
}
```

06:39 We now distribute the available height instead of giving everything to every view. For the current setup, this shouldn't have a noticeable effect, but it'll make the layout behave more predictably in different scenarios.

## Prioritizing by Flexibility

07:14 Next, we test how different flexibilities affect the layout behavior by assigning a `minWidth` to the second label. This shows us that always proposing to the first label first isn't ideal. If the second label has a minimum width, we should reserve space for it before proposing to the first label.

08:46 Or, copying how `HStack` operates, we can propose to the least flexible view first. For this, we first write a helper method that returns a subview's horizontal flexibility based on size differences under varying proposals — i.e. we first propose a width of zero to find the view's minimum width, then we propose an infinite width to find the view's maximum width, and finally we return the difference between the two extremes:

```swift
extension Layout.Subviews.Element {
    func hFlexibility(height: CGFloat? = nil) -> CGFloat {
        sizeThatFits(.init(width: CGFloat.greatestFiniteMagnitude, height: height)).width - sizeThatFits(.init(width: 0, height: height)).width
    }
}
```

10:16 With the flexibility values, we can determine which of the two labels is less flexible and should be laid out first. We compute both flexibilities and branch accordingly:

```swift
struct BarLayout: Layout {
    func computeFrames(at startingPoint: CGPoint, proposal: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        assert(subviews.count == 3)
        var remainingWidth = proposal.width
        var remainingHeight = proposal.height
        let barSize = subviews[2].sizeThatFits(proposal)
        let flexibilities = [subviews[0].hFlexibility(), subviews[1].hFlexibility()]
        remainingHeight = remainingHeight.map { $0 - barSize.height }
        let label1Size: CGSize
        let label2Size: CGSize
        if flexibilities[0] < flexibilities[1] {
            label1Size = subviews[0].sizeThatFits(.init(width: remainingWidth.map { $0 / 2 }, height: remainingHeight))
            remainingWidth = remainingWidth.map { $0 - label1Size.width }
            label2Size = subviews[1].sizeThatFits(.init(width: remainingWidth, height: remainingHeight))
        } else {
            label2Size = subviews[1].sizeThatFits(.init(width: remainingWidth.map { $0 / 2 }, height: remainingHeight))
            remainingWidth = remainingWidth.map { $0 - label2Size.width }
            label1Size = subviews[0].sizeThatFits(.init(width: remainingWidth, height: remainingHeight))
        }
        // ...
        return [label1Frame, label2Frame, barFrame]
    }
    // ...
}
```

12:29 After we discover and fix accidentally subtracting heights instead of widths in the `hFlexibility` helper, we verify the behavior by applying minimum widths. The labels now never draw out of bounds, which is good:

![](https://d2sazdeahkz1yk.cloudfront.net/images/485-3.jpg)

14:09 We've now almost replicated standard `HStack`-like behavior, except we don't support layout priorities. But before we look at that, we can clean up some duplication by extracting shared logic into a helper function that proposes sizes to two labels in order:

```swift
struct BarLayout: Layout {
    func proposeToLabels(label1: LayoutSubview, label2: LayoutSubview, proposal: ProposedViewSize) -> (CGSize, CGSize) {
        var remainingWidth = proposal.width
        let label1Size = label1.sizeThatFits(.init(width: remainingWidth.map { $0 / 2 }, height: proposal.height))
        remainingWidth = remainingWidth.map { $0 - label1Size.width }
        let label2Size = label2.sizeThatFits(.init(width: remainingWidth, height: proposal.height))
        return (label1Size, label2Size)
    }
    // ...
}
```

18:03 By swapping the subviews in the arguments of this helper, we reuse the same logic for both cases:

```swift
struct BarLayout: Layout {
    // ...
    func computeFrames(at startingPoint: CGPoint, proposal: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        // ...
        if flexibilities[0] < flexibilities[1] {
            (label1Size, label2Size) = proposeToLabels(label1: subviews[0], label2: subviews[1], proposal: .init(width: proposal.width, height: remainingHeight))
        } else {
            (label2Size, label1Size) = proposeToLabels(label1: subviews[1], label2: subviews[0], proposal: .init(width: proposal.width, height: remainingHeight))
        }
        // ...
    }
    // ...
}
```

## Layout Priorities

19:57 Next, we consider layout priorities. If one view has a higher priority, it should be proposed all of the available space minus the minimum width of the other view. For example, if the first label has a priority of `1` and the second label has a minimum width of `30` points, then the second label should become `30` points wide and the first label should take up the remaining width:

```swift
struct ContentView: View {
    @State private var width: CGFloat = 200
    @State private var barWidth: CGFloat = 0.8
    
    var body: some View {
        VStack {
            Slider(value: $width, in: 0...350)
            Slider(value: $barWidth, in: 0...1)
            BarLayout {
                Text("Leading Label")
                    .layoutPriority(1)
                    .border(.yellow)
                Text("Trailing Label")
                    .frame(minWidth: 30)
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

21:59 The code is becoming difficult to understand with all these intricacies, so we should probably think about refactoring soon. But let's first handle the case where only the first label has a layout priority configured:

```swift
struct BarLayout: Layout {
    // ...
    func computeFrames(at startingPoint: CGPoint, proposal: ProposedViewSize, subviews: Subviews) -> [CGRect] {
        // ...
        let priorities = subviews.map { $0.priority }
        let label1Size: CGSize
        let label2Size: CGSize
        // todo priority the other way around as well
        if priorities[0] > priorities[1] {
            let minWidth = subviews[1].sizeThatFits(.init(width: 0, height: proposal.height)).width
            var remainingWidth = proposal.width
            label1Size = subviews[0].sizeThatFits(.init(width: remainingWidth.map { $0 - minWidth }, height: proposal.height))
            remainingWidth = remainingWidth.map { $0 - label1Size.width }
            label2Size = subviews[1].sizeThatFits(.init(width: remainingWidth, height: proposal.height))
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

22:48 We reserve the minimum width of the second label, and we propose the remaining space to the first label. This ensures that a fixed minimum is respected, while allowing the higher-priority view to take up as much of the available space as it wants to.

24:24 The result is that the lower-priority label remains stable, while the higher-priority one expands or truncates, which is the expected behavior:

![](https://d2sazdeahkz1yk.cloudfront.net/images/485-4.jpg)

24:36 At this point, the code has grown quite complex, and we're not sure whether specializing for two views is better than a more general approach in which we handle arrays of views. In theory, we could even reuse `HStack`'s layout internally. That might simplify things.

25:09 Let's leave it at this for now and take care of more layout details next time.
