00:06 Today we want to look at the performance of our animations. Visually, things look mostly fine, but we do sometimes notice small stutters when adding panes.

00:20 It's hard to judge animation smoothness by eye alone, because triggering an animation a few times doesn't tell us much objectively. We should add instrumentation so we can inspect measurements in Instruments.

00:35 We launch the app with the Animation Hitches instrument to record a short session. We add a pane, wait a moment, add another pane, and then stop the recording. After the instrument finishes its analysis, we can see there are some hitches detected, but the timeline is still hard to interpret.

## Using Signposts

01:00 We can tell there is activity in the tracks, but we can't confidently map each hitch to a specific animation. Some hitches even appear while the app does nothing.

01:37 The practical fix is to mark our animations with signposts, which lets us select the exact range directly instead of guessing with timeline markers. Then we can inspect hitch metrics for only that range.

01:51 We start by importing OSLog and wrapping the state mutation in one of our buttons in a `withAnimation` block so that we can begin an interval before the change and end it in the completion handler:

```swift
import OSLog

// ...

struct MySplitView: View {
    @State var splits: Tree = .pane(Pane(name: "Pane 0"))

    var body: some View {
        GeometryReader { proxy in
            let rect = CGRect(origin: .zero, size: proxy.size)
            ForEach(splits.layout(in: rect), id: \.0.id) { (pane, rect) in
                pane
                    .frame(width: rect.width, height: rect.height)
                    .offset(x: rect.origin.x, y: rect.origin.y)
                    .transition(.move(edge: .trailing))
            }
        }
//        .animation(.default, value: splits.panes.count)
        .toolbar {
            Button("Right") {
                let pane = Pane(name: "Pane \(splits.panes.count)")

                let poster = OSSignposter()
                let id = poster.makeSignpostID()
                let interval = poster.beginAnimationInterval("Animation", id: id)

                withAnimation {
                    splits = .horizontal(splits, .pane(pane))
                } completion: {
                    poster.endInterval("Animation", interval)
                }
            }
            Button("Bottom") {
                // ...
            }
        }
    }
}
```

04:14 We add the Signpost instrument and create a new recording of adding a few panes. Not all tracks are visible by default, but once we expand the Signpost section, we can find the `Animation` track under the track group named by our app.

05:32 From the context menu of one of the intervals, we click the "Set Inspection Range and Zoom" option, which centers the interval in the view. Scrolling up to the Hitches track, we see one hitch in the selected time interval and a max frame duration around 13.6 ms, which is slower than 120 Hz, so the animation isn't free of dropped frames.

## Switching to Layout

06:25 Since the signpost flow works, we can now try a different layout technique and measure again. We want to try replacing the `GeometryReader`-driven approach with a custom `Layout`.

06:42 The implementation is straightforward. In `sizeThatFits`, we accept the proposed size by returning the proposal — we get a proper `CGSize` by calling `replacingUnspecifiedDimensions` on the `ProposedViewSize`, which replaces `nil` values with defaults:

```swift
struct SplitLayout: Layout {

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        proposal.replacingUnspecifiedDimensions()
    }
}
```

07:05 In `placeSubviews`, we can call our existing layout function on a splits tree to compute the rects. We zip the rects with the subviews so each view gets placed at its rect origin with that rect size as the proposal:

```swift
struct SplitLayout: Layout {
    let splits: Tree

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let laidout = splits.layout(in: bounds).map { $0.1 }
        assert(laidout.count == subviews.count)
        for (view, rect) in zip(subviews, laidout) {
            view.place(at: rect.origin, proposal: .init(rect.size))
        }
    }
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        proposal.replacingUnspecifiedDimensions()
    }
}
```

08:29 To use the layout in our view, we replace the `GeometryReader` with a `SplitLayout`, passing in our tree state:

```swift
struct MySplitView: View {
    @State var splits: Tree = .pane(Pane(name: "Pane 0"))

    var body: some View {
        SplitLayout(splits: splits) {
            ForEach(splits.panes) { pane in
                pane
                    .transition(.move(edge: .trailing))
            }
        }
        // ...
    }
}
```

09:08 We notice only the right-side splits are now animated, and not the bottom splits, because we've only added the instrumentation to the first toolbar button.

## Reusing Instrumentation Across Animations

09:20 To avoid duplicating signpost logic, we introduce a small `measure` helper that takes a closure. We move the begin/end interval work there and execute the state change inside the measured closure:

```swift
func measure(_ closure: () -> ()) {
    let poster = OSSignposter()
    let id = poster.makeSignpostID()
    let int = poster.beginAnimationInterval("Animation", id: id)
    withAnimation {
        closure()
    } completion: {
        poster.endInterval("Animation", int)
    }
}
```

09:51 We now call the helper from both buttons:

```swift
struct MySplitView: View {
    @State var splits: Tree = .pane(Pane(name: "Pane 0"))

    var body: some View {
        SplitLayout(splits: splits) {
            ForEach(splits.panes) { pane in
                pane
                    .transition(.move(edge: .trailing))
            }
        }
        .toolbar {
            Button("Right") {
                let pane = Pane(name: "Pane \(splits.panes.count)")
                measure {
                    splits = .horizontal(splits, .pane(pane))
                }
            }
            Button("Bottom") {
                let pane = Pane(name: "Pane \(splits.panes.count)")
                measure {
                    splits = .vertical(splits, .pane(pane))
                }
            }
        }
    }
}
```

10:10 We record again and inspect signpost-selected ranges in the hitches track. We still see hitches overall, but in some selected ranges there are none, so these quick samples are too limited to draw any conclusions.

## Stress Testing with Text

11:20 To make differences more visible, we create a heavier layout workload by inserting some longer text into our panes so lines have to wrap when the panes become smaller. That should force more text layout work and give us clearer hitches.

11:47 We add a text overlay with longer source-like content and run the same animation again:

```swift
extension Pane: View {
    var body: some View {
        RoundedRectangle(cornerRadius: 8)
            .fill(color)
            .overlay {
                Text(name)
            }
            .overlay {
                Text("""
                    struct Pane: Identifiable {
                        var id = UUID()
                        var name: String
                        var color = Color(hue: .random(in: 0...1), saturation: 0.8, brightness: 0.8)
                    }
                    """)
            }
    }
}
```

12:12 We expect this to stutter more, and the hitch track shows some longer measured frames. But if we zoom into one of our animation intervals, there don't appear to be any hitches.

13:08 In earlier testing, we saw things got heavier when we used a `GeometryReader` because every change requires a lot of work. Longer texts are also likelier to cause hitches, because it's expensive to lay out flowing text as the frame shrinks. A good next step would be to replicate the problem better and then try to measure the performance again.

14:05 For now, SwiftUI seems to handle the current setup reasonably well. We can keep this signpost-driven workflow and, when we find a bottleneck, reproduce it more systematically and decide whether we should optimize further or switch approaches.
