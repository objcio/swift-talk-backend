00:06 Last week, we built an API that lets us add tooltips to views, and we added a coordination between different tooltips, so that only one of them is shown at a time. Today, we want to improve the positioning of a tooltip by considering the available space around it.

00:35 Currently, we always show the tooltip just above the view from which it originates, even if that means the tooltip goes out of view. We can show this behavior if we add a scroll view to `ContentView` and remove the padding:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            HStack(spacing: 32) {
                Image(systemName: "house")
                    .tooltip {
                        HStack {
                            Text("Home")
                            Circle()
                                .fill(.green)
                                .frame(width: 10, height: 10)
                        }
                    }
                Image(systemName: "video")
                    .tooltip {
                        HStack {
                            Text("Camera")
                            Circle()
                                .fill(.red)
                                .frame(width: 10, height: 10)
                        }
                    }
                Image(systemName: "mic")
            }
            .frame(maxWidth: .infinity)
        }
        .font(.largeTitle)
        .frame(maxHeight: .infinity, alignment: .top)
        .modifier(TooltipHelper())
    }
}
```

00:48 If we now open a tooltip and scroll up enough, the tooltip gets cut off. In this case, we should display the tooltip below the icon:

![](https://d2sazdeahkz1yk.cloudfront.net/images/408-1.png)

## Measuring Frames

01:38 To decide where to place the tooltip, we need to know where the icon view sits in the screen bounds, and we need to know how tall the tooltip itself is. We probably need a geometry reader for this, so let's start by adding that to the tooltip overlay:

```swift
struct TooltipModifier<TooltipContent: View>: ViewModifier {
    var tooltipContent: TooltipContent
    @TooltipState private var isShowing

    func body(content: Content) -> some View {
        content
            .onTapGesture {
                isShowing.toggle()
            }
            .overlay(alignment: .top) {
                GeometryReader { proxy in
                    ZStack {
                        if isShowing {
                            tooltipContent
                                .padding(8)
                                .background(.regularMaterial.shadow(.drop(color: Color.primary.opacity(0.2), radius: 2)), in: .rect(cornerRadius: 4))
                                .fixedSize()
                                .font(.body)
                        }
                    }
                    .alignmentGuide(.top, computeValue: { dimension in
                        dimension[.bottom] + 8
                    })
                }
            }
    }
}
```

02:32 This changes the position of the tooltip, because the geometry reader takes on the size of the overlay, and it aligns its contents to the top-leading corner. However, we still want the tooltip to be centered above or below the icon, so we wrap everything in a flexible frame whose alignment is set to `.top`:

```swift
struct TooltipModifier<TooltipContent: View>: ViewModifier {
    var tooltipContent: TooltipContent
    @TooltipState private var isShowing

    func body(content: Content) -> some View {
        content
            .onTapGesture {
                isShowing.toggle()
            }
            .overlay {
                GeometryReader { proxy in
                    ZStack {
                        if isShowing {
                            tooltipContent
                                .padding(8)
                                .background(.regularMaterial.shadow(.drop(color: Color.primary.opacity(0.2), radius: 2)), in: .rect(cornerRadius: 4))
                                .fixedSize()
                                .font(.body)
                        }
                    }
                    .alignmentGuide(.top, computeValue: { dimension in
                        dimension[.bottom] + 8
                    })
                    .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity, alignment: .top)
                }
            }
    }
}
```

04:02 By setting the frame's minimum size to zero and the maximum size to infinity, it'll always accept the proposed size, regardless of the size of its contents.

04:25 We can now use the geometry proxy in the tooltip's alignment guide, so we should be able to correctly place the tooltip above or below the underlying view. But to decide where we should place the tooltip, we also need to know the bounds of the screen or of the window we're in. The first thing we can try is to just print out the overlay's frame in the global coordinate space and the height of the tooltip:

```swift
struct TooltipModifier<TooltipContent: View>: ViewModifier {
    var tooltipContent: TooltipContent
    @TooltipState private var isShowing

    func body(content: Content) -> some View {
        content
            .onTapGesture {
                isShowing.toggle()
            }
            .overlay {
                GeometryReader { proxy in
                    ZStack {
                        if isShowing {
                            tooltipContent
                                .padding(8)
                                .background(.regularMaterial.shadow(.drop(color: Color.primary.opacity(0.2), radius: 2)), in: .rect(cornerRadius: 4))
                                .fixedSize()
                                .font(.body)
                        }
                    }
                    .alignmentGuide(.top, computeValue: { dimension in
                        var attempt = dimension[.bottom] + 8
                        print(proxy.frame(in: .global).minY, dimension.height)
                        return attempt
                    })
                    .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity, alignment: .top)
                }
            }
    }
}
```

06:16 By comparing the button frame's `minY` in the global coordinate space and the tooltip's height (plus the padding), we can calculate if the tooltip gets cut off by the top of the screen.

06:35 This is the case if `minY` is less than `attempt`, which is the sum of the tooltip's height and the padding. So, we add an if statement to return some other value in that case — if the tooltip doesn't fit above the button, we return a position below the button, i.e. the sum of the button's height and the padding:

```swift
struct TooltipModifier<TooltipContent: View>: ViewModifier {
    var tooltipContent: TooltipContent
    @TooltipState private var isShowing
    @State private var rootMinY: CGFloat = 0

    func body(content: Content) -> some View {
        content
            .onTapGesture {
                isShowing.toggle()
            }
            .overlay {
                GeometryReader { proxy in
                    ZStack {
                        if isShowing {
                            tooltipContent
                                .padding(8)
                                .background(.regularMaterial.shadow(.drop(color: Color.primary.opacity(0.2), radius: 2)), in: .rect(cornerRadius: 4))
                                .fixedSize()
                                .font(.body)
                                .onAppear {
                                    rootMinY = proxy.bounds(of: .named("root"))!.minY
                                }
                        }
                    }
                    .alignmentGuide(.top, computeValue: { dimension in
                        var attempt = dimension[.bottom] + 8
                        if rootMinY + attempt > 0 {
                            return -(proxy.size.height + 8)
                        }
                        return attempt
                    })
                    .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity, alignment: .top)
                }
            }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/408-2.png)

09:10 It works, but we're not there yet. For one, the tooltip should already jump below the button when it hits the safe area, rather than when it hits the top of the screen. The other thing is, we should decide where to place the tooltip when we first open it, and then leave it there, so it doesn't keep jumping around while we scroll up and down.

## Respecting the Safe Area

09:56 We're currently reading out a frame in the global coordinate space, which is the coordinate space of the entire screen. Instead, we should define a coordinate space in our top view, which then only includes the screen's safe area. We can define this coordinate space on the scroll view. By drawing a border around the scroll view, we can confirm that this gives us the correct frame:

![](https://d2sazdeahkz1yk.cloudfront.net/images/408-3.png)

10:44 We can define the root coordinate space in our `TooltipHelper` view modifier, which is our outermost view:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            // ...
        }
        .font(.largeTitle)
        .frame(maxHeight: .infinity, alignment: .top)
        .modifier(TooltipHelper())
    }
}

struct TooltipHelper: ViewModifier {
    @State private var current = CurrentTooltip()
    
    func body(content: Content) -> some View {
        content
            .coordinateSpace(.named("root"))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background {
                Color.clear
                    .contentShape(.rect)
                    .onTapGesture {
                        current.current = nil
                    }
            }
            .environment(current)
    }
}
```

11:02 In the tooltip overlay, we can now ask the proxy for the bounds of the named coordinate space, which respects the safe area:

```swift
struct TooltipModifier<TooltipContent: View>: ViewModifier {
    var tooltipContent: TooltipContent
    @TooltipState private var isShowing

    func body(content: Content) -> some View {
        content
            .onTapGesture {
                isShowing.toggle()
            }
            .overlay {
                GeometryReader { proxy in
                    ZStack {
                        // ...
                    }
                    .alignmentGuide(.top, computeValue: { dimension in
                        var attempt = dimension[.bottom] + 8
//                        var buttonMinY = proxy.frame(in: .global).minY
                        print(proxy.bounds(of: .named("root"))!.minY, attempt)
//                        if buttonMinY < attempt {
//                            return -(proxy.size.height + 8)
//                        }
                        return attempt
                    })
                    .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity, alignment: .top)
                }
            }
    }
}
```

12:41 The moment the tooltip hits the edge of the safe area as we scroll up, the `minY` value is the negative of the `attempt` value, because the `bounds(of:)` API gives us the safe area's bounds in the local coordinate space. This is all the information we need:

```swift
.alignmentGuide(.top, computeValue: { dimension in
    var attempt = dimension[.bottom] + 8
    let minY = proxy.bounds(of: .named("root"))!.minY
    if minY + attempt > 0 {
        return -(proxy.size.height + 8)
    }
    return attempt
})
```

13:41 We should probably try to clean up this code, because it'll be hard to remember what it does when we come back to it later.

## Placing Tooltips Once

14:14 It should also be easy to fix the tooltip jumping around. Currently, we're taking measurements and modifying the alignment guide in every view update. But we should do this only once; when the view first appears.

14:44 We add a state property in which we can store the `minY` position of the view that has the tooltip. By storing this position in an `onAppear` block on the tooltip view, we keep using this position for as long as the tooltip stays open:

```swift
struct TooltipModifier<TooltipContent: View>: ViewModifier {
    var tooltipContent: TooltipContent
    @TooltipState private var isShowing
    @State private var rootMinY: CGFloat = 0

    func body(content: Content) -> some View {
        content
            .onTapGesture {
                isShowing.toggle()
            }
            .overlay {
                GeometryReader { proxy in
                    ZStack {
                        if isShowing {
                            tooltipContent
                                .padding(8)
                                .background(.regularMaterial.shadow(.drop(color: Color.primary.opacity(0.2), radius: 2)), in: .rect(cornerRadius: 4))
                                .fixedSize()
                                .font(.body)
                                .onAppear {
                                    rootMinY = proxy.bounds(of: .named("root"))!.minY
                                }
                        }
                    }
                    .alignmentGuide(.top, computeValue: { dimension in
                        var attempt = dimension[.bottom] + 8
                        if rootMinY + attempt > 0 {
                            return -(proxy.size.height + 8)
                        }
                        return attempt
                    })
                    .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity, alignment: .top)
                }
            }
    }
}
```

15:16 Now the tooltip appears in the expected position when we open it, and it stays there even if we scroll it up out of view. That's much nicer.

16:00 More work could be put into the positioning. For example, we could also consider the horizontal axis and place the tooltip to the left or to the right of the button, depending on the available space. There wouldn't be anything new to it; it'd just be writing more code.

16:26 There's always more that can be done, but we're glad with how this turned out so far. Thanks to `Namespace` and `DynamicProperty`, we ended up with a pretty clean API for the `tooltip` modifier.
