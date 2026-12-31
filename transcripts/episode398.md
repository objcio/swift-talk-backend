00:06 Today we'll finish implementing our conditional aspect ratio modifier. Last week, we took a few shortcuts, so our code contains some fatal errors and force-unwraps. These become a problem if we receive a proposed size with `nil` for the width and/or the height, which can happen if we call `fixedSize` on the view or the view sits inside in a scroll view. Let's fix this, so that we don't crash in these scenarios.

## Content Mode Fill

00:39 First, our custom aspect ratio modifier should support not only the `.fit` content mode, but also `.fill`. Let's take a look at what happens if we choose the `.fill` mode in the built-in modifier — a different size is proposed to the shape view to make it fill the frame. It's difficult to see how our view stretches beyond the edges of the screen, so we wrap the view in another frame, and we draw borders for both the view and the frame:

```swift
struct ContentView: View {
    @State var enabled = true
    
    var body: some View {
        VStack {
            TestView()
                .aspectRatio(contentMode: .fill)
                .border(.red)
                .frame(width: 200, height: 100)
                .border(.black)
            Toggle("Aspect Ratio", isOn: $enabled)
        }
        .animation(.default.speed(0.2), value: enabled)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/398-1.png)

01:48 If we don't specify any ratio, the modifier asks the underlying view for its ideal size by proposing `nil`. The underlying view in this case is a shape, which has no defined size, so it returns the default size of 10 points by 10 points. That makes the aspect ratio `1`, and so the view is drawn at 200 by 200 to fill the frame of 200 by 100 points.

02:25 In our `ConditionalAspectRatioLayout`, we copy the code from the `.fit` case into the `.fill` branch. We only need to replace the `min` function with `max`. That way, the view takes whichever value is larger — the proposed width or the width that comes from the aspect ratio and the proposed height:

```swift
struct ConditionalAspectRatioLayout: Layout {
    var ratio: CGFloat?
    var contentMode: ContentMode
    var enabled: Bool
    
    func childProposal(proposal: ProposedViewSize, child: Subviews.Element) -> ProposedViewSize {
        guard enabled else {
            return proposal
        }
        let aspectRatio = ratio ?? child.sizeThatFits(.unspecified).aspectRatio
        switch contentMode {
        case .fit:
            let width = min(proposal.width!, proposal.height! * aspectRatio)
            return .init(width: width, height: width/aspectRatio)
        case .fill:
            let width = max(proposal.width!, proposal.height! * aspectRatio)
            return .init(width: width, height: width/aspectRatio)
        }
    }

    // ...
}
```

03:05 Now we can try out the `.fill` content mode in `ContentView`, after we add a default `nil` value for the modifier's ratio parameter:

```swift
extension View {
    @ViewBuilder
    func conditionalAspectRatio(_ ratio: CGFloat? = nil, contentMode: ContentMode, enabled: Bool = true) -> some View {
        ConditionalAspectRatioLayout(ratio: ratio, contentMode: contentMode, enabled: enabled) {
            self
        }
    }
}

// ...

struct ContentView: View {
    @State var enabled = true
    
    var body: some View {
        VStack {
            TestView()
                .conditionalAspectRatio(contentMode: .fill, enabled: enabled)
                .border(.red)
                .frame(width: 200, height: 100)
                .border(.black)
            Toggle("Aspect Ratio", isOn: $enabled)
        }
        .animation(.default.speed(0.2), value: enabled)
    }
}
```

03:28 That works — the square shape is sized to fill the 200-by-100 frame. It also works when we change the frame to be 100 by 200 points, so that it's taller than it is wide.

03:50 If we remove the frame, it's hard to see exactly what's happening, because filling a frame with a shape of a certain aspect ratio looks exactly the same as filling the frame without an aspect ratio. But we would certainly see a difference if the child view was an image instead of a solid color.

## Proposing nil

04:13 Next, let's see what happens if we propose a `nil` size to the aspect ratio modifier. We can try this out by putting the view in a scroll view. By default, a scroll view scrolls vertically, and the size it proposes to its children uses the width of the scroll view and `nil` for the height. If we specify the `.fit` content mode and no ratio, the shape becomes a square that's exactly as wide as the scroll view.

04:55 And if we switch to an aspect ratio of 16 by 9, the shape takes on this ratio while still using the scroll view's width:

![](https://d2sazdeahkz1yk.cloudfront.net/images/398-2.png)

05:04 The outcome of using the aspect ratio modifier depends on the information it receives. If it's only proposed a width, then it calculates the height from the aspect ratio. If only the height is given, the width is calculated. 

05:20 And if it doesn't receive a width or a height, the modifier can't do much. We can see this in action by adding a `fixedSize`:

```swift
struct TestView: View {
    var body: some View {
        Color.teal
            .overlay {
                Image(systemName: "heart")
                    // ...
                    .opacity(0.2)
            }
    }
}

struct ContentView: View {
    @State var enabled = true
    
    var body: some View {
        ScrollView {
            TestView()
                .aspectRatio(16/9, contentMode: .fit)
                .fixedSize()
            Toggle("Aspect Ratio", isOn: $enabled)
        }
        .animation(.default.speed(0.2), value: enabled)
    }
}
```

05:34 The shape becomes a tiny square of the default size of 10 by 10 points. The specified aspect ratio of 16 by 9 is completely disregarded; the modifier simply passes on its proposed size without modifications to the child view.

06:31 To handle each of the possible cases of the proposed size, we write a switch statement with a tuple of the proposed width and the proposed height, and we add cases for both being `nil`, each one being `nil`, and neither being `nil`:

```swift
struct ConditionalAspectRatioLayout: Layout {
    // ...

    func childProposal(proposal: ProposedViewSize, child: Subviews.Element) -> ProposedViewSize {
        guard enabled else {
            return proposal
        }
        let aspectRatio = ratio ?? child.sizeThatFits(.unspecified).aspectRatio
        switch (proposal.width, proposal.height) {
        case (nil, nil): 
            
        case (let width?, nil): 
            
        case (nil, let height?): 
            
        case (let width?, let height?):
            
        }
    }

    // ...
}
```

09:44 In the case where both dimensions are `nil`, we return the proposal for the child:

```swift
struct ConditionalAspectRatioLayout: Layout {
    // ...

    func childProposal(proposal: ProposedViewSize, child: Subviews.Element) -> ProposedViewSize {
        guard enabled else {
            return proposal
        }
        let aspectRatio = ratio ?? child.sizeThatFits(.unspecified).aspectRatio
        switch (proposal.width, proposal.height) {
        case (nil, nil): 
            return proposal
        case (let width?, nil): 
            
        case (nil, let height?): 
            
        case (let width?, let height?):
            
        }
    }

    // ...
}
```

10:18 In the cases where one of the two dimensions is specified, we compute the other from the aspect ratio:

```swift
struct ConditionalAspectRatioLayout: Layout {
    // ...

    func childProposal(proposal: ProposedViewSize, child: Subviews.Element) -> ProposedViewSize {
        guard enabled else {
            return proposal
        }
        let aspectRatio = ratio ?? child.sizeThatFits(.unspecified).aspectRatio
        switch (proposal.width, proposal.height) {
        case (nil, nil): 
            return proposal
        case (let width?, nil): 
            return .init(width: width, height: width/aspectRatio)
        case (nil, let height?): 
            return .init(width: height*aspectRatio, height: height)
        case (let width?, let height?):
            
        }
    }

    // ...
}
```

11:03 Finally, if the proposal defines both a width and a height, we use our old logic that computes a new size based on the aspect ratio and the content mode:

```swift
struct ConditionalAspectRatioLayout: Layout {
    // ...

    func childProposal(proposal: ProposedViewSize, child: Subviews.Element) -> ProposedViewSize {
        guard enabled else {
            return proposal
        }
        let aspectRatio = ratio ?? child.sizeThatFits(.unspecified).aspectRatio
        switch (proposal.width, proposal.height) {
        case (nil, nil): 
            return proposal
        case (let width?, nil): 
            return .init(width: width, height: width/aspectRatio)
        case (nil, let height?): 
            return .init(width: height*aspectRatio, height: height)
        case (let width?, let height?):
            switch contentMode {
            case .fit:
                let width = min(width, height * aspectRatio)
                return .init(width: width, height: width/aspectRatio)
            case .fill:
                let width = max(width, height * aspectRatio)
                return .init(width: width, height: width/aspectRatio)
            }
        }
    }

    // ...
}
```

11:32 When we run our sample with `fixedSize`, we see the same behavior as when we used SwiftUI's modifier: the shape becomes a small 10-by-10 square at the top of the scroll view. This tests the case where we propose `nil` for both the width and the height:

```swift
struct ContentView: View {
    @State var enabled = true
    
    var body: some View {
        ScrollView {
            TestView()
                .conditionalAspectRatio(contentMode: .fill, enabled: enabled)
                .fixedSize()
            Toggle("Aspect Ratio", isOn: $enabled)
        }
        .animation(.default.speed(0.2), value: enabled)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/398-3.png)

12:11 When we remove the fixed size and we add a border, we see that the shape becomes a square and it touches the edges of the scroll view. This is the case where we only propose a width:

```swift
struct ContentView: View {
    @State var enabled = true
    
    var body: some View {
        ScrollView {
            TestView()
                .border(.red)
                .conditionalAspectRatio(contentMode: .fill, enabled: enabled)
            Toggle("Aspect Ratio", isOn: $enabled)
        }
        .animation(.default.speed(0.2), value: enabled)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/398-4.png)

12:55 When we disable the modifier by toggling the switch, the shape shrinks down to 10 points high, while still being as wide as the scroll view. This makes sense: if a height of `nil` is proposed, the shape becomes 10 points high — i.e. its intrinsic height.

13:47 It's quite a bit of work to implement our conditional modifier, but that's mainly due to the fact that we have to reimplement the logic of the aspect ratio modifier. If there had already been something like `AspectRatioLayout`, then it'd be as easy as switching this layout on or off.

14:01 In theory, we could make an `AspectRatioLayout`, as well as an `OptionalLayout` that takes a Boolean. The optional layout could then apply the aspect ratio layout if enabled. The conditional aspect ratio modifier would then only have to compose these two layouts.

## Refactoring

14:28 One thing we could still do is get rid of some duplication in our code of the `contentMode` switch statement. We can pull the return line out of the switch:

```swift
struct ConditionalAspectRatioLayout: Layout {
    // ...

    func childProposal(proposal: ProposedViewSize, child: Subviews.Element) -> ProposedViewSize {
        guard enabled else {
            return proposal
        }
        let aspectRatio = ratio ?? child.sizeThatFits(.unspecified).aspectRatio
        switch (proposal.width, proposal.height) {
        // ...
        case (let width?, let height?):
            switch contentMode {
            case .fit:
                let width = min(width, height * aspectRatio)
            case .fill:
                let width = max(width, height * aspectRatio)
                
            }
            return .init(width: width, height: width/aspectRatio)
        }
    }

    // ...
}
```

14:59 The only difference in the two cases is the usage of `min` or `max`. We could pull this choice out to a single line, but we're not sure if this is actually better. Although the switch statement has more lines of code, it was probably more readable:

```swift
struct ConditionalAspectRatioLayout: Layout {
    // ...

    func childProposal(proposal: ProposedViewSize, child: Subviews.Element) -> ProposedViewSize {
        guard enabled else {
            return proposal
        }
        let aspectRatio = ratio ?? child.sizeThatFits(.unspecified).aspectRatio
        switch (proposal.width, proposal.height) {
        // ...
        case (let width?, let height?):
            let combine: (CGFloat, CGFloat) -> CGFloat = contentMode == .fit ? min : max
            let width = combine(width, height * aspectRatio)
            return .init(width: width, height: width/aspectRatio)
        }
    }

    // ...
}
```

## Conclusion

15:54 The idea of implementing an `OptionalLayout` would be a nice and simple way to further clean up our code.

16:09 The key takeaway is to be careful with writing optional modifiers. We wrote a [blog post](https://www.objc.io/blog/2021/08/24/conditional-view-modifiers/) advising against this. It might seem like a clever trick, but when a view has an animation, it quickly breaks when we switch between the on/off state, because we end up with a transition rather than a property animation. And if the view has any piece of state, that gets reset, because the if-else statement ends up removing the node from the attribute graph and inserting a new one.

16:44 In SwiftUI, it's always a good idea, if possible, to keep our view tree stable. The `Layout` protocol in iOS 17 helps with this. Using a geometry reader can also help in some cases — as Joe, who originally asked the question about the conditional aspect ratio modifier, showed us. But there are also modifiers that don't take an `enabled` flag, such as `hidden` or `resizable`, that are more difficult to make conditional. With those, the only thing you can do is write an if-else.
