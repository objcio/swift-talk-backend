00:06 Today we want to improve the performance of our `Marquee` view. It looks fine, but if we drag our slider to change the number of items in the marquee, the UI becomes really sluggish — after tapping the velocity slider, it takes more than a second before it animates to the new position.

## Measuring Mistake

00:33 Let's look at our code. In the body of `Marquee`, we have a `TimelineView` containing an `HStack` with one instance of the content and another `HStack` with extra copies that fill up the available space. We currently measure the available width by calling `measureWidth` on the timeline view, and this seems to be the problem. The timeline view's size depends on the number of copies of `content` we put in it, which in turn depends on the container size. It's interesting that this code works at all and that we don't end up in an infinite loop.

We should be measuring a more stable view. The outer frame is the perfect candidate because it specifies both a minimum width of zero and a maximum width of infinity, so — and this is now [documented](https://developer.apple.com/documentation/swiftui/view/frame(minwidth:idealwidth:maxwidth:minheight:idealheight:maxheight:alignment:)) —  it unconditionally accepts the proposed width. So, as long as the window size doesn't change, this frame's width is constant:

```swift
struct Marquee<Content: View>: View {
    // ...

    var body: some View {
        TimelineView(.animation) { context in
            let _ = model.tick(at: context.date)
            HStack(spacing: model.spacing) {
                HStack(spacing: model.spacing) {
                    content
                }
                .measureWidth { model.contentWidth = $0 }
                ForEach(Array(0..<extraContentInstances), id: \.self) { _ in
                    content
                }
            }
            .offset(x: model.offset)
            .fixedSize()
        }
        // ...
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .measureWidth { containerWidth = $0 }
    }

    // ...
}
```

01:37 Running this, we see that the UI is responsive again and that the scrolling animation stays smooth while we drag the sliders around. However, our CPU usage is pretty high — around 37 percent. That means our view has a high energy impact.

## State Observation versus Timeline Schedule

02:24 Thinking of ways to improve our performance, we remember a runtime warning we saw last week. It told us our usage of `onChange` caused a view to be rendered multiple times in one frame. This is caused by updating our model with the timeline's current date from within the timeline view's content closure. Our model is a struct stored in a state property, and its mutation triggers a rerender of the `Marquee` view. This rerender is unnecessary because the timeline view automatically updates itself on an `.animation` schedule.

03:05 In short, we want to avoid modifying any state in the ticks of the timeline view, because we don't rely on state observation to update our view.

03:34 Before we make any changes, we also check the CPU usage on an iPhone so that we have a baseline for that platform. This seems to be very similar to the Mac: around 35 to 38 percent.

04:08 If we want to get rid of unnecessary executions of the `Marquee`'s body, we can turn the model struct into a class. This stops the view updates, because a reference to a class instance doesn't change when we mutate its internal properties:

```swift
class MarqueeModel {
    // ...

    func tick(at time: Date) {
        // ...
    }

    func dragChanged(_ value: DragGesture.Value) {
        // ...
    }

    func dragEnded(_ value: DragGesture.Value) {
        // ...
    }
}
```

05:05 We keep the state property in `Marquee` because we still want the lifetime management of the model — meaning we want to have the same model instance as long as this view is around:

```swift
struct Marquee<Content: View>: View {
    @ViewBuilder var content: Content
    @State private var containerWidth: CGFloat? = nil
    @State private var model: MarqueeModel
    private var targetVelocity: Double
    private var spacing: CGFloat

    // ...
}
```

05:17 Then we can change how we update the model. We no longer need `onChange` because we no longer modify state. Instead, we can call `tick` directly in the timeline view's view builder closure, just before we read values from the model:

```swift
struct Marquee<Content: View>: View {
    // ...

    var body: some View {
        TimelineView(.animation) { context in
            let _ = model.tick(at: context.date)
            HStack(spacing: model.spacing) {
                HStack(spacing: model.spacing) {
                    content
                }
                .measureWidth { model.contentWidth = $0 }
                ForEach(Array(0..<extraContentInstances), id: \.self) { _ in
                    content
                }
            }
            .offset(x: model.offset)
            .fixedSize()
        }
        // ...
    }

    // ...
}
```

05:53 Looking at the CPU usage, these changes don't seem to make a big difference on this Mac running macOS 14. When we ran this before on an M2 MacBook Air running macOS 13, there was a noticeable difference in CPU load. Perhaps an optimization was made in the operating system, but we can't know this for sure.

## ForEach or Repeat

07:41 Another thing we can try is to get rid of the `ForEach` in the timeline view. Between view updates, the `ForEach` view needs to do some comparison to determine if its content needs to be changed, and we could see if eliminating that need improves our performance.

08:20 We comment out the `ForEach`, and we write down what a view that repeats a piece of content a number of times could look like:

```swift
struct Marquee<Content: View>: View {
    // ...

    var body: some View {
        TimelineView(.animation) { context in
            let _ = model.tick(at: context.date)
            HStack(spacing: model.spacing) {
                HStack(spacing: model.spacing) {
                    content
                }
                .measureWidth { model.contentWidth = $0 }
                Repeat(count: extraContentInstances, content: content)
//                ForEach(Array(0..<extraContentInstances), id: \.self) { _ in
//                    content
//                }
            }
            .offset(x: model.offset)
            .fixedSize()
        }
        // ...
    }

    // ...
}
```

08:36 We can implement the `Repeat` view recursively. The most naive implementation would be to output the `content` view if the `count` is larger than zero, followed by another `Repeat` view with `count` decremented by one:

```swift
struct Repeat<Content: View>: View {
    var count: Int
    var content: Content

    var body: some View {
        if count > 0 {
            content
            Repeat(count: count-1, content: content)
        }
    }
}
```

09:22 Running this on the phone, we see a noticeable improvement: CPU usage went down from 35 percent to around 20 percent. On the Mac, however, it doesn't make a big difference. We're still using up 38 to 39 percent. If anything, it got slightly worse.

10:13 One more thing we can try is to add a few special cases to `Repeat`. For example, if `count` is at least five, we can place five copies of `content` inline and then call ourselves recursively. And we can write out each possible number of copies below five:

```swift
struct Repeat<Content: View>: View {
    var count: Int
    var content: Content

    var body: some View {
        if count >= 5 {
            content; content; content; content; content
            Repeat(count: count-5, content: content)
        } else if count == 4 {
            content; content; content; content
        } else if count == 3 {
            content; content; content
        } else if count == 2 {
            content; content
        } else if count == 1 {
            content
        }
    }
}
```

11:13 This works, but it doesn't really change our performance. And this is obviously a very imprecise way of measuring, but we're able to see noticeable improvements.

## Conclusion

12:06 We've been able to improve our performance on our specific phone with its specific version of the operating system. Our changes also made quite a difference on our MacBook running macOS 13, where the CPU load went down from 30 percent to 13 percent. But on another machine, we don't see the same improvement, or it got a little worse.

This somehow reminds us of the time when people used to optimize `UITableView` by rendering table cells into images. Then, when we got Retina displays, everything got a lot slower because those images were more expensive, and we had to revert the so-called performance optimizations that actually made our apps slower. It goes to show that optimization can be tricky — we don't exactly know what causes some code to be slow, because we don't know how SwiftUI is implemented, and an internal change from one version to the next could make a previous optimization useless.

13:45 We do know that our fix of the width measurement is a good move. And even though it didn't affect the performance on every device we tested, removing the unnecessary rerenders of the timeline view also feels like a definitive improvement.
