00:06 Today we'll play around some more with SwiftUI animations. In particular, we'll examine animation curves using a technique we discussed in a recent [blog post](https://www.objc.io/blog/2019/09/26/swiftui-animation-timing-curves/).

00:33 We'll also look at what happens when we interrupt an animation, which takes place when we update our state before a previously triggered animation finishes normally.

00:47 We can just see what animations look like onscreen, but we want to go a bit deeper and pull out some data from an animation in order to visualize the animation's progress as a curve.

## Setup

01:05 Starting with an empty project, we first add a rectangle to the view:

```swift
import SwiftUI

struct ContentView: View {
    var body: some View {
        VStack {
            Rectangle()
                .fill(Color.black)
                .frame(width: 100, height: 100)
        }
    }
}
```

01:45 Using a switch, we control a state variable that defines whether we place the rectangle at the top of the screen or at a vertical offset:

```swift
struct ContentView: View {
    @State var flag = false
    var body: some View {
        VStack {
            Rectangle()
                .fill(Color.black)
                .frame(width: 100, height: 100)
                .offset(y: flag ? 300 : 0)
            Spacer()
            Toggle(isOn: $flag) { Text("Flag") }
        }
    }
}
```

02:41 And we add a default animation to the rectangle, which we slow down so that we can more clearly see how the rectangle moves:

```swift
struct ContentView: View {
    @State var flag = false
    var body: some View {
        VStack {
            Rectangle()
                .fill(Color.black)
                .frame(width: 100, height: 100)
                .offset(y: flag ? 300 : 0)
                .animation(Animation.default.speed(0.2))
            Spacer()
            Toggle(isOn: $flag) { Text("Flag") }
        }
    }
}
```

## Recording the Steps

03:11 In order to draw the animation curve of a float going from `0` to `1`, we want to know at which point in time the value is at `0`, when it's at `1`, and what the values in between are. We'll be using a view modifier to record these values. This is a little bit of a hack, but we're only doing it as an experiment.

04:00 We won't be recording the y-position of the rectangle, but we're adding another modifier of a custom type, `RecordingEffect`, which uses the same interpolation as the rectangle's offset.

04:15 By defining a custom property on the `RecordingEffect` called `animatableData`, we override the default `EmptyAnimatableData` provided by the `ViewModifier` protocol. This property is the value that we'll animate from `0` to `1`, but we won't do anything else with the value — we always just return the identity transform from `effectValue(size:)`:

```swift
struct RecordingEffect: GeometryEffect {
    var animatableData: CGFloat
    
    func effectValue(size: CGSize) -> ProjectionTransform {
        return ProjectionTransform()
    }
}
```

04:50 We also add a callback into which we can pass the `animatableData` value each time the effect value is called:

```swift
struct RecordingEffect: GeometryEffect {
    var callback: (CGFloat) -> ()
    var animatableData: CGFloat
    
    func effectValue(size: CGSize) -> ProjectionTransform {
        callback(animatableData)
        return ProjectionTransform()
    }
}
``` 

05:25 In `ContentView`, we add the new modifier to the rectangle:

```swift
struct ContentView: View {
    @State var flag = false
    var body: some View {
        VStack {
            Rectangle()
                .fill(Color.black)
                .frame(width: 100, height: 100)
                .offset(y: flag ? 300 : 0)
                .modifier(RecordingEffect(callback: {
                    print($0)
                }, animatableData: flag ? 1 : 0))
                .animation(Animation.default.speed(0.2))
            Plot(data: recording)
                .stroke(Color.red, lineWidth: 2)
                .frame(width: 300, height: 300)
                .border(Color.gray, width: 1)
            Spacer()
            Toggle(isOn: $flag) { Text("Flag") }
        }
    }
}
```

05:48 We run the app and, after we flip the toggle switch, we see values from `0` to `1` being printed to the console.

06:01 The next step is to record these values and plot them as a curve. Instead of printing, we store each value, along with the time at which we received it, in an array. We mark the array as a state variable, since we're going to use it for the visualization later:

```swift
struct ContentView: View {
    @State var flag = false
    @State var recording: [(CFTimeInterval, CGFloat)] = []
    var body: some View {
        VStack {
            Rectangle()
                // ...
                .modifier(RecordingEffect(callback: {
                    self.recording.append((CACurrentMediaTime(), value))
                }, animatableData: flag ? 1 : 0))
            // ...
        }
    }
}
```

## Drawing the Curve

07:17 Now that we have information about how the animated value changes over time, we can visualize the recorded points as a curve. We write a new view that is very specific to our use case. If we were to write a generic curve-drawing view, we'd probably go about it quite differently.

07:56 The initializer of the new view, `Plot`, takes our array of recorded values, and it will normalize them for plotting:

```swift
struct ContentView: View {
    @State var flag = false
    @State var recording: [(CFTimeInterval, CGFloat)] = []
    var body: some View {
        VStack {
            Rectangle()
                // ...
            Plot(data: recording)
            Spacer()
            Toggle(isOn: $flag) { Text("Flag") }
        }
    }
}

struct Plot: View {
    var data: [(CGFloat, CGFloat)] = []
    init(data: [(CFTimeInterval, CGFloat)]) {
        
    }
}
```

09:05 Before normalizing the received data, we verify that the array isn't empty. If it is empty, we return from the initializer and assign an empty array as the default value of `data`:

```swift
struct Plot: View {
    var data: [(CGFloat, CGFloat)] = []
    init(data: [(CFTimeInterval, CGFloat)]) {
        guard let last = data.last else { return }
        let maxX = last.0
        
    }
}
```

10:06 Each data point contains a time, which will be our x-coordinate, and a value, which will be our y-coordinate. The y-values already range from `0` to `1`, but the time values still need to be normalized so that the first data point is plotted at zero on the x-axis and the last point is at the far right of the graph:

```swift
struct Plot: View {
    var data: [(CGFloat, CGFloat)] = []
    init(data: [(CFTimeInterval, CGFloat)]) {
        guard let last = data.last else { return }
        let maxX = last.0
        let minX = data[0].0
        self.data = data.map {
            (CGFloat(($0.0 - minX) / (maxX - minX)), $0.1)
        }
    }
}
```

11:59 In order to draw the curve, we need to know the width and height at which we are drawing. Instead of being a `View`, it makes more sense for `Plot` to be a `Shape`. Then we just have to implement `path(in:)`, which takes the size of the available space to draw in.

12:46 If we have some data points, we convert them into `CGPoint`s for the path. Otherwise, we return an empty path:

```swift
struct Plot: Shape {
    var data: [(CGFloat, CGFloat)] = []
    init(data: [(CFTimeInterval, CGFloat)]) {
        guard let last = data.last else { return }
        let maxX = last.0
        let minX = data[0].0
        self.data = data.map {
            (CGFloat(($0.0 - minX) / (maxX - minX)), $0.1)
        }
    }
    
    func path(in rect: CGRect) -> Path {
        guard !data.isEmpty else { return Path() }
        let points = data.map {
            CGPoint(x: $0.0 * rect.width, y: $0.1 * rect.height)
        }
        return Path { p in
            p.move(to: points[0])
            p.addLines(points)
        }
    }
}
```

14:16 When we run the app, we get a warning about modifying the view's state during a view update. As a workaround — which should not be repeated in a real app — we dispatch our work onto the main queue, which means we defer the state mutation to a later iteration of the run loop:

```swift
struct ContentView: View {
    @State var flag = false
    @State var recording: [(CFTimeInterval, CGFloat)] = []
    var body: some View {
        VStack {
            Rectangle()
                .fill(Color.black)
                .frame(width: 100, height: 100)
                .offset(y: flag ? 300 : 0)
                .modifier(RecordingEffect(callback: { value in
                    DispatchQueue.main.async {
                        self.recording.append((CACurrentMediaTime(), value))
                    }
                }, animatableData: flag ? 1 : 0))
                .animation(Animation.default.speed(0.2))
            Plot(data: recording)
            Spacer()
            Toggle(isOn: $flag) { Text("Flag") }
        }
    }
}
```

15:58 Finally, we set a stroke style for the `Plot` shape, and we give it a fixed-size frame:

```swift
struct ContentView: View {
    @State var flag = false
    @State var recording: [(CFTimeInterval, CGFloat)] = []
    var body: some View {
        VStack {
            // ...
            Plot(data: recording)
                .stroke(Color.red, lineWidth: 2)
                .frame(width: 300, height: 300)
            // ...
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/174-1@2x.png)

## Last Three Seconds

16:33 The curve shows up now, but it keeps growing as long as the app runs, and the graph keeps getting smaller to fit inside its frame. We're actually only interested in the last three seconds, so we can truncate the data points that are older than what fits in that timeframe:

```swift
struct Plot: Shape {
    var data: [(CGFloat, CGFloat)] = []
    init(data: [(CFTimeInterval, CGFloat)]) {
        guard let last = data.last else { return }
        let maxX = last.0
        let slice = data.drop { $0.0 < maxX - 3 }
        // ...
    }
    
    // ...
}
```

17:55 Going forward, we have to use the array slice returned from `drop(while:)`. And we can no longer get the first element using a subscript with index zero, because `ArraySlice` doesn't use zero-based indices, so instead we call `first`:

```swift
struct Plot: Shape {
    var data: [(CGFloat, CGFloat)] = []
    init(data: [(CFTimeInterval, CGFloat)]) {
        guard let last = data.last else { return }
        let maxX = last.0
        let slice = data.drop { $0.0 < maxX - 3 }
        guard let minX = slice.first?.0 else { return }
        self.data = slice.map {
            (CGFloat(($0.0 - minX) / (maxX - minX)), $0.1)
        }
    }
    
    // ...
}
```

18:56 The curve looks nice and it sort of scrolls along while we continue to send the rectangle up and down.

## Various Curves

19:13 If we toggle the switch more quickly so that we send it one way while the rectangle is still on its way to the other side, we interrupt the animation. This interruption is done with a smooth transition, as if the values of the two animations are added up in some way:

![](https://d2sazdeahkz1yk.cloudfront.net/images/174-2@2x.png)

19:52 If we change the animation to a linear one and we interrupt it as well, we still get a smooth transition. Clearly there's behavior that's more advanced than just adding up the two animations, because that would result in a flat line during the overlap:

![](https://d2sazdeahkz1yk.cloudfront.net/images/174-3@2x.png)

21:01 Some animation types, such as `spring`, overshoot the target value. We draw a border around the `Plot` shape so that we can see the overshoot in action:

![](https://d2sazdeahkz1yk.cloudfront.net/images/174-4@2x.png)

22:26 Let's also check out a repeating animation, which almost looks like a sine function:

![](https://d2sazdeahkz1yk.cloudfront.net/images/174-5@2x.png)

22:58 It's interesting that we can use our little hack to see the curves of the different animations. We've also plotted these and other animation types in the [blog post](https://www.objc.io/blog/2019/09/26/swiftui-animation-timing-curves/) we mentioned earlier. 

23:14 It turns out that the default animation closely resembles an `easeInOut` animation, and it's 0.35 seconds. The default animation is well designed for most use cases, but when doing something more custom, it's good to check out the other types of animation available to us.

It's often helpful to know about animation curves and to keep them in mind while working with animations — for example, like in the [previous episode](https://talk.objc.io/episodes/S01E173-building-a-shake-animation) when we wrote a custom modifier to make a shake animation. 
