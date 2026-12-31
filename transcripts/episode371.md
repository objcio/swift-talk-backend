00:06 In the last episode, we got a basic version of the cubic keyframe working. What's missing is the implementation of the keyframe's start and end velocities. We'll continue with this, and later on, we'll use these velocities to actually smoothen the curve between consecutive keyframes.

00:46 Before we implement the start and end velocities, we want to plot values from our cubic keyframes over time and compare them to SwiftUI's implementation to see what the differences are.

## Plotting Values

01:08 To plot some values, we define an array of points that can be used to populate the keyframes in a timeline. By using this array as the shared source data for both our timeline and SwiftUI's timeline, we can quickly compare the results for various values:

```swift
let points: [(Double, duration: TimeInterval)] = [
    (-30, duration: 0.5),
    (30, duration: 1),
    (0, duration: 0.5),
]
```

02:25 We no longer need an animator; we only need a timeline from which we can pull the interpolated values we want to plot in a graph. So we create a `KeyframeTimeline`, and we pass in the keyframes we construct from our `points` values:

```swift
struct ContentView: View {
    var body: some View {
        let t0 = KeyframeTimeline(initialValue: 0) {
            for point in points {
                CubicKeyframe(point.0, duration: point.duration)
            }
        }
        // ...
    }
}
```

03:41 Then we also create a `MyKeyframeTimeline` with the same values. Since we haven't implemented the builder syntax for our timeline, we have to pass the keyframes in as an array:

```swift
struct ContentView: View {
    var body: some View {
        let t0 = KeyframeTimeline(initialValue: 0) {
            for point in points {
                CubicKeyframe(point.0, duration: point.duration)
            }
        }
        let t1 = MyKeyframeTimeline(initialValue: 0, tracks:
            [
                MyKeyframeTrack(\.self, points.map { p in
                    MyCubicKeyframe(p.0, duration: p.duration)
                })
            ]
        )
        // ...
    }
}
```

04:51 Now we can build a chart with two lines — one for SwiftUI's results, and one for ours. Using a `stride`, we generate a bunch of time values we can loop over. For each time value, we get the interpolated value from SwiftUI's timeline, and we add a `LineMark` to the graph. By giving the `LineMark` a series label, we can tell the chart which line the point belongs to:

```swift
struct ContentView: View {
    var body: some View {
        let t0 = KeyframeTimeline(initialValue: 0) {
            for point in points {
                CubicKeyframe(point.0, duration: point.duration)
            }
        }
        let t1 = MyKeyframeTimeline(initialValue: 0, tracks:
            [
                MyKeyframeTrack(\.self, points.map { p in
                    MyCubicKeyframe(p.0, duration: p.duration)
                })
            ]
        )
        Chart {
            let times = stride(from: 0, through: t0.duration, by: 0.01)
            ForEach(Array(times), id: \.self) { time in
                LineMark(x: .value("x", time), y: .value("y", t0.value(time: time)), series: .value("1", "1"))
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/371-1.png)

08:03 We now already see the curve SwiftUI generates. Next, we also add `LineMark`s using values from our timeline, `t1`. We give these marks a different series label and a green color:

```swift
struct ContentView: View {
    var body: some View {
        let t0 = KeyframeTimeline(initialValue: 0) {
            for point in points {
                CubicKeyframe(point.0, duration: point.duration)
            }
        }
        let t1 = MyKeyframeTimeline(initialValue: 0, tracks:
            [
                MyKeyframeTrack(\.self, points.map { p in
                    MyCubicKeyframe(p.0, duration: p.duration)
                })
            ]
        )
        Chart {
            let times = stride(from: 0, through: t0.duration, by: 0.01)
            ForEach(Array(times), id: \.self) { time in
                LineMark(x: .value("x", time), y: .value("y", t0.value(time: time)), series: .value("1", "1"))
                LineMark(x: .value("x", time), y: .value("y", t1.value(time: time)), series: .value("2", "2"))
                    .foregroundStyle(.green)
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/371-2.png)

09:03 The curves look relatively similar, but we have two problems. If we zoom in, we can see that the line is a bit jagged. So perhaps there's something off with the precision of our Bézier curve. Zooming back out and looking at the overall shape, we can also see that the points on our curve are slightly shifted to the middle, which is probably caused by differences in how we calculate the start velocity of each keyframe.

## Precision

09:54 Let's fix the first problem. In `CubicBezier`, we interpolate a value by finding the `t` parameter for the given progress. This is that special parameter of a Bézier curve that goes from `0` to `1`, and it feels similar to time, but it's not; that's why we wrote a search algorithm. Let's see what happens if we increase the precision of this algorithm by adding two zeros to `epsilon`:

```swift
extension CubicBezier where Value == Double {
    func findT(time: Double) -> Double {
        let epsilon = 0.0001
        var lower = 0.0
        var upper = 1.0
        var mid = 0.5
        var result = value(for: mid)
        repeat {
            if result-time > 0 {
                upper = mid
            } else {
                lower = mid
            }
            mid = (lower + upper)/2
            result = value(for: mid)
        } while abs(result-time) > epsilon
        return mid
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/371-3.png)

10:30 This looks much better already. Ideally, the `epsilon` value should be dependent on the duration of the animation — the longer the animation, the smaller the `epsilon` should be. On the other hand, our approach of doing a binary search isn't the right choice to begin with, and we should be using Newton's algorithm, which uses the curve's derivative.

## Start Velocity

11:19 Next, let's look at the start velocities of our cubic keyframes. We can define some explicit start velocities in our source data, pass those into the keyframes, and compare the results of the two curves. At first, we set the start and end velocities of all keyframes to zero, which are also the default velocities in `MyCubicKeyframe`. After this change, the curves are exactly the same:

```swift
let points: [(Double, duration: TimeInterval, startVelocity: Double?)] = [
    (-30, duration: 0.5, startVelocity: 0),
    (30, duration: 2, startVelocity: 0),
    (0, duration: 0.5, startVelocity: 0),
]

struct ContentView: View {
    var body: some View {
        let t0 = KeyframeTimeline(initialValue: 0) {
            for point in points {
                CubicKeyframe(point.0, duration: point.duration, startVelocity: point.startVelocity)
            }
        }
        let t1 = MyKeyframeTimeline(initialValue: 0, tracks:
            [
                MyKeyframeTrack(\.self, points.map { p in
                    MyCubicKeyframe(p.0, duration: p.duration)
                })
            ]
        )
        Chart {
            let times = stride(from: 0, through: t0.duration, by: 0.01)
            ForEach(Array(times), id: \.self) { time in
                LineMark(x: .value("x", time), y: .value("y", t0.value(time: time)), series: .value("1", "1"))
                LineMark(x: .value("x", time), y: .value("y", t1.value(time: time)), series: .value("2", "2"))
                    .foregroundStyle(.green)
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .padding()
    }
}
```

11:57 Then, we change the start velocity of the second keyframe to `100`:

```swift
let points: [(Double, duration: TimeInterval, startVelocity: Double?)] = [
    (-30, duration: 0.5, startVelocity: 0),
    (30, duration: 2, startVelocity: 100),
    (0, duration: 0.5, startVelocity: 0),
]
```

12:27 SwiftUI's curve now makes a jump at the start of the second keyframe, which starts at `0.5` seconds in:

![](https://d2sazdeahkz1yk.cloudfront.net/images/371-4.png)

12:55 We can also pass the start velocity into our `MyCubicKeyframe` after we update its initializer:

```swift
struct MyCubicKeyframe<Value: Animatable>: MyKeyframes {
    var to: Value
    var duration: TimeInterval
    var startVelocity: Value?
    var endVelocity: Value?

    init(_ to: Value, duration: TimeInterval, startVelocity: Value? = nil, endVelocity: Value? = nil) {
        self.to = to
        self.duration = duration
        self.startVelocity = startVelocity
        self.endVelocity = endVelocity
    }

    // ...
}
```

13:45 Now we need to do something with these velocities inside the `interpolate` method of `MyCubicKeyframe`. The curve of this interpolation is controlled with the two control points. Currently, the first control point, `p1`, is set to the `from` value at one third of the time. If we'd draw this in a vector-drawing program, the control point would be horizontally to the right, at the same Y as the start point. The same goes for the ending of the curve: by using the `to` value for the second control point, we set the end velocity to zero, because the tangent is horizontal.

15:33 To implement the start velocity of the keyframe's curve, we need to do something with the Y value of the first control point. The `startVelocity` parameter is an optional `Value?`, which we can `nil`-coalesce with `.zero`. Since the parameter represents a velocity, rather than an absolute value, we need to make it relative to the `from` value:

```swift
struct MyCubicKeyframe<Value: Animatable>: MyKeyframes {
    var to: Value
    var duration: TimeInterval
    var startVelocity: Value?
    var endVelocity: Value?

    init(_ to: Value, duration: TimeInterval, startVelocity: Value? = nil, endVelocity: Value? = nil) {
        self.to = to
        self.duration = duration
        self.startVelocity = startVelocity
        self.endVelocity = endVelocity
    }

    func interpolate(from: Value, time: TimeInterval) -> Value {
        let progress = time/duration
        let cp1 = AnimatablePair(1/3.0, from.animatableData + (startVelocity?.animatableData ?? .zero))
        let bezier = CubicBezier(p0: AnimatablePair(0, from.animatableData), p1: cp1, p2: AnimatablePair(2/3.0, to.animatableData), p3: AnimatablePair(1, to.animatableData))
        var result = from
        let t = bezier.map { $0.first }.findT(time: progress)
        result.animatableData = bezier.value(for: t).second
        return result
    }
}
```

16:36 And because `startVelocity` represents a `Value` per second, we'll have to multiply it by the duration of our keyframe to get a `Value`:

```swift
let cp1 = AnimatablePair(1/3.0, from.animatableData + (startVelocity?.animatableData ?? .zero).scaled(by: duration))
```

17:45 Let's go back to `ContentView` and look at the graph:

![](https://d2sazdeahkz1yk.cloudfront.net/images/371-5.png)

17:58 Before, our green line was below the blue line, but now the control point is too far up. We're already using one third as the X value for our control point, and it turns out that we have to do the same for the Y value.

18:20 The Wikipedia page about [Hermite splines](https://en.wikipedia.org/wiki/Cubic_Hermite_spline) says that to convert a Hermite spline — i.e. a curve that takes two points and two tangents — into a Bézier curve, we can compute the first control point by taking the starting point and a third of the tangent. In our case, the tangent is the start velocity, and if we add the 1/3 factor to the `scaled` call, our curve actually matches the one from SwiftUI:

```swift
let cp1 = AnimatablePair(1/3.0, from.animatableData + (startVelocity?.animatableData ?? .zero).scaled(by: duration/3))
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/371-6.png)

19:54 And the curves continue to match when we change some of the source values around.

## End Velocity

20:38 Let's add the end velocity as well. That's basically the same thing on the other side of the curve. We define some end velocities in our source data, and we pass them into the keyframes:

```swift
let points: [(Double, duration: TimeInterval, startVelocity: Double?, endVelocity: Double?)] = [
    (-30, duration: 0.5, startVelocity: 0, endVelocity: 0),
    (30, duration: 2, startVelocity: 50, endVelocity: 50),
    (0, duration: 0.5, startVelocity: 0, endVelocity: 0),
]

struct ContentView: View {
    var body: some View {
        let t0 = KeyframeTimeline(initialValue: 0) {
            for point in points {
                CubicKeyframe(point.0, duration: point.duration, startVelocity: point.startVelocity, endVelocity: point.endVelocity)
            }
        }
        let t1 = MyKeyframeTimeline(initialValue: 0, tracks:
            [
                MyKeyframeTrack(\.self, points.map { p in
                    MyCubicKeyframe(p.0, duration: p.duration, startVelocity: p.startVelocity, endVelocity: p.endVelocity)
                })
            ]
        )
        // ...
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/371-7.png)

21:51 We see the effect the end velocity has on SwiftUI's blue curve, but the green one hasn't changed yet. So we need to go into `MyCubicKeyframe` and do something with the `endVelocity` parameter. We compute the second keyframe, which is back a third of the duration from the end, by subtracting from the `to` value:

```swift
struct MyCubicKeyframe<Value: Animatable>: MyKeyframes {
    var to: Value
    var duration: TimeInterval
    var startVelocity: Value?
    var endVelocity: Value?

    init(_ to: Value, duration: TimeInterval, startVelocity: Value? = nil, endVelocity: Value? = nil) {
        self.to = to
        self.duration = duration
        self.startVelocity = startVelocity
        self.endVelocity = endVelocity
    }

    func interpolate(from: Value, time: TimeInterval) -> Value {
        let progress = time/duration
        let cp1 = AnimatablePair(1/3.0, from.animatableData + (startVelocity?.animatableData ?? .zero).scaled(by: duration/3))
        let cp2 = AnimatablePair(2/3.0, to.animatableData - (endVelocity?.animatableData ?? .zero).scaled(by: duration/3))
        let bezier = CubicBezier(p0: AnimatablePair(0, from.animatableData), p1: cp1, p2: cp2, p3: AnimatablePair(1, to.animatableData))
        var result = from
        let t = bezier.map { $0.first }.findT(time: progress)
        result.animatableData = bezier.value(for: t).second
        return result
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/371-8.png)

## Next: Smoothing the Curve

23:36 We can immediately see how, once we specify a start or end velocity, we end up with a hard corner in the curve; we don't have the smooth line through the keyframes that SwiftUI automatically computes. We can see this when we set all velocities to `nil`:

```swift
let points: [(Double, duration: TimeInterval, startVelocity: Double?, endVelocity: Double?)] = [
    (-30, duration: 0.5, startVelocity: nil, endVelocity: nil),
    (30, duration: 2, startVelocity: nil, endVelocity: nil),
    (0, duration: 0.5, startVelocity: nil, endVelocity: nil),
]
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/371-9.png)

24:10 In our implementation, if there's no start or end velocity specified, we just take the start and end points, effectively falling back to a velocity of `0`. But this isn't correct. The documentation of keyframes tells us that multiple keyframes will be interpolated as a single, so-called Catmull-Rom curve, which smoothly connects all points with a continuous velocity.

The control points of the start and end of the curve already match with SwiftUI's curve, because those points aren't connected to any other keyframe, and so the default velocity is zero. But to correctly compute the velocities at which the curve goes through the points where two keyframes meet, we need to take some other values into account. Let's talk about that next time.
