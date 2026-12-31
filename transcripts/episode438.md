00:06 Last week, we used our layout infrastructure to implement a fixed frame. Today, let's try to implement padding and see if we can nest the two modifiers.

00:25 But there's something we can fix first. Currently, the app breaks if we click the stepper control too many times, and thereby let the snapshot index go out of bounds. We can prevent this by defining a range of allowed indices for the stepper:

```swift
struct Sample: View {
    @State var snapshots: [GraphValue] = []
    @State var index: Int = 0

    var body: some View {
        VStack {
            if index >= 0, index < snapshots.count {
                Graphviz(dot: snapshots[index].dot)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                Stepper(value: $index, in: 0...(snapshots.count-1), label: {
                    Text("Step \(index + 1)/\(snapshots.count)")
                })
            }
        }
        .padding()
        .onAppear {
            snapshots = sample()
        }
    }
}
```

## Padding API

01:02 Creating a padding layout should be easy, since we already did the hard work of implementing the layout protocol, layout computers, and layout proxies. In theory, we only need to implement the `sizeThatFits` and `place` functions.

01:26 First, we set up a new struct for the padding layout, and we give it a single parameter to define an amount of padding around all sides of a view:

```swift
struct PaddingLayout: MyLayout {
    static let name: String = "padding"
    var amount: CGFloat

    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        
    }

    func place(in rect: CGRect, subviews: [LayoutProxy]) {
        
    }
}
```

02:05 We can make the amount optional and fall back to using 16 points if it's `nil`, which seems to be the default padding on all platforms:

```swift
struct PaddingLayout: MyLayout {
    static let name: String = "padding"
    var amount_: CGFloat?

    var amount: CGFloat { amount_ ?? 16 }

    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        
    }

    func place(in rect: CGRect, subviews: [LayoutProxy]) {
        
    }
}
```

02:45 Then we add a convenience method to apply the padding modifier to a view:

```swift
extension MyView {
    func padding(_ amount: CGFloat? = nil) -> some MyView {
        LayoutModifier(layout: PaddingLayout(amount_: amount), content: self)
    }
}
```

03:21 And we use it to add padding to our sample view:

```swift
let colorValue = MyColor(name: "blue")
    .padding()
    .frame(width: 60, height: 60)
```

## Implementing the Layout

03:32 Now it's time to implement the layout, starting with `sizeThatFits`. In this function, we create a size to propose to our subview from the received proposal. For either dimension of the proposal, we check if it's non-`nil`, and if it is, we subtract the padding amount, times two:

```swift
struct PaddingLayout: MyLayout {
    // ...

    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        var childProposal = proposedSize
        childProposal.width = childProposal.width.map { $0 - 2 * amount }
        childProposal.height = childProposal.height.map { $0 - 2 * amount }

    }

    // ...
}
```

05:38 Then, we call `sizeThatFits` on the subview. There should be exactly one subview, and we add an assertion for this. The subview gives us back an actual `CGSize`, to which we add the padding before returning it:

```swift
struct PaddingLayout: MyLayout {
    // ...

    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        assert(subviews.count == 1)
        var childProposal = proposedSize
        childProposal.width = childProposal.width.map { $0 - 2 * amount }
        childProposal.height = childProposal.height.map { $0 - 2 * amount }
        var childSize = subviews[0].sizeThatFits(proposedSize: childProposal)
        childSize.width += 2 * amount
        childSize.height += 2 * amount
        return childSize
    }

    // ...
}
```

06:40 In `place`, we have to call `place` on the subview, insetting the received rect with the padding amount:

```swift
struct PaddingLayout: MyLayout {
    // ...

    func place(in rect: CGRect, subviews: [LayoutProxy]) {
        let r = rect.insetBy(dx: amount, dy: amount)
        subviews[0].place(r)
    }
}
```

07:46 Let's look at our attribute graph. We start out with our root frame with the input size of 200-by-100 points. Then we see the child geometry of the frame's layout computer, which doesn't show a size of 60-by-60, but the padded size of 28-by-28, which should be the geometry of the color view, not of the padding. Further down, the nested child geometry node and the display list node both show invalid values:

![](https://d2sazdeahkz1yk.cloudfront.net/images/438-1.jpg)

## Fixing Child Geometries

08:44 We previously discussed how the child geometry of a modifier is really just the geometry of the leaf node, but that doesn't seem to be correct now. It also doesn't make sense to have separate nodes in the graph if the geometries would be the same values.

09:06 In the `LayoutModifier`, we currently compute a child frame by calling `childGeometries` and taking the first element of the returned array. And `childGeometries` only returns the rects for the leaf nodes:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        // ...
        let childFrame = graph.rule(name: "child geometry") {
            let geometries = layoutComputer.wrappedValue.childGeometries(inputs.frame.wrappedValue)
            return geometries[0]
        }
        let inputs = ViewInputs(frame: childFrame)
        let outputs = Content.makeView(node: contentNode, inputs: inputs)
        // ...
    }
}
```

09:33 So, the frame's `childGeometries` returns the padding's child geometries, and the padding's `childGeometries` returns the color view's child geometries. In other words, the same leaf node geometry is passed all the way up the view hierarchy, where it's used as the `frame` input, effectively reapplying the padding over and over.

09:57 Obviously, we can't know how SwiftUI deals with child geometries internally. Naively, it'd make sense to only work with leaf nodes, but as we're finding out, it makes it impossible to use the child geometry as a view input.

10:39 So, instead of passing on the geometry of the leaf nodes, a layout computer needs to report the geometries of its direct children:

```swift
struct LayoutComputer: CustomStringConvertible {
    let sizeThatFits: (ProposedViewSize) -> CGSize
    // the geometries of the direct layout children
    let childGeometries: (CGRect) -> [CGRect]

    var description: String = ""
}
```

12:15 That means we have to change our implementation of the layout computer we construct from a specific layout value. After we call `place`, we're currently calling `childGeometries` on the subviews, but this recursive call to the children is no longer correct:

```swift
extension MyLayout {
    func layoutComputer(_ subviews: [LayoutComputer]) -> LayoutComputer {
        var storage: [CGRect] = Array(repeating: CGRect.zero, count: subviews.count)
        let proxies: [LayoutProxy] = subviews.enumerated().map { (ix, subview) in
            LayoutProxy(computer: subview, place: {
                storage[ix] = $0
            })
        }
        return LayoutComputer { proposal in
            self.sizeThatFits(proposedSize: proposal, subviews: proxies)
        } childGeometries: { rect in
            place(in: rect, subviews: proxies)
            return subviews.enumerated().flatMap { (ix, subview) in
                subview.childGeometries(storage[ix])
            }
        }
    }
}
```

12:41 By calling `place`, we assign frames to the local `storage` array, and we want to return this array, containing values our direct children have written into it:

```swift
extension MyLayout {
    func layoutComputer(_ subviews: [LayoutComputer]) -> LayoutComputer {
        var storage: [CGRect] = Array(repeating: CGRect.zero, count: subviews.count)
        let proxies: [LayoutProxy] = subviews.enumerated().map { (ix, subview) in
            LayoutProxy(computer: subview, place: {
                storage[ix] = $0
            })
        }
        return LayoutComputer { proposal in
            self.sizeThatFits(proposedSize: proposal, subviews: proxies)
        } childGeometries: { rect in
            place(in: rect, subviews: proxies)
            return storage
        }
    }
}
```

13:39 Now we see the child geometry of the frame modifier, the size of which is 60-by-60 points, followed by the child geometry of the padded view, which is 28-by-28 points. The display list only contains the frame of the leaf node:

![](https://d2sazdeahkz1yk.cloudfront.net/images/438-2.jpg)

14:27 When the input width is changed to 300, the origins are correctly updated to center the color shape in the view:

![](https://d2sazdeahkz1yk.cloudfront.net/images/438-3.jpg)

## Discussion

14:43 It's starting to get difficult to keep a mental model of how our view definitions are translated into more and more nodes of our graph, with all of its dependencies branching out and coming back together. Being able to step through snapshots of the graph isn't much help, because the difficulty lies in recognizing which node represents which modifier, and seeing why the nodes are connected in the way they are. Perhaps it would make more sense to have a rule debugger, which allows us to step through the rules as they execute and invalidate.

16:00 But at least we now have working frame and padding modifiers. And there are so many paths we could take next. It'd be interesting to see a graph with multiple child views of an `HStack`. Another idea is to look at state and state-related modifiers, such as `onAppear`, `onChange(of:)`, and `task`. And then there are animations and transactions — how do they fit into the graph?

16:57 Let's see where we go from here. We might switch to a different topic next week, but we can always come back to this one later.
