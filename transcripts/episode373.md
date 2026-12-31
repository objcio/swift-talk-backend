00:06 Today, we'll finish our implementation of the cubic keyframe. Just like SwiftUI, we'll draw a smooth line through the points of adjacent cubic keyframes.

00:26 This is done using a Catmull-Rom spline, according to [the documentation](https://developer.apple.com/documentation/swiftui/cubickeyframe). Looking into that curve type, we're confronted with a lot of difficult math, but the idea of it is relatively simple.

![](https://d2sazdeahkz1yk.cloudfront.net/images/373-1.png)

00:55 Let's say we have a spline through four points, and we want to consider the middle segment, i.e. the part of the spline between the second and third point. We can model this segment as a Bézier curve, where the control points of each point are determined by the two surrounding points. So, the first control point of this middle segment is computed from the spline's first and third point, while the second control point is computed from the second and fourth point. 

01:42 Looking at the next segment, the first control point of that segment is based on the second and fourth point, just like the last control point of the segment before it. Following this logic, we always end up with a smooth line through all points.

01:54 There are many ways to define a Catmull-Rom spline, but rather than writing more code to create a new curve, we want to compute the start and end velocities of our cubic keyframes in such a way that they match the Catmull-Rom algorithm SwiftUI uses under the hood.

02:46 As we saw last time, a cubic Hermite spline is a curve that uses two points and two tangents. This directly relates to the two points and two control points of a Bézier curve. A Catmull-Rom spline can be modeled as a series of cubic Hermite splines, which can be translated into Bézier curves. It might sound complicated, but it'll actually be pretty simple when we put this into code.

## Start Velocity

04:36 Let's look at the start velocity of our cubic keyframe. We pull the previous keyframe out to a variable we can also use in the else branch:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        let initial = initialValue[keyPath: keyPath]
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil && idx > 0 {
                let previous = copy.keyframes[idx-1]
                if previous is MyLinearKeyframe<Value> {
                    // ...
                } else if let p = previous as? MyCubicKeyframe<Value> {


                }
            }
            // ...
            copy.keyframes[idx] = k
        }
        return copy
    }
}
```

05:25 In this branch, we're trying to set the start velocity of a cubic keyframe based on the end velocity of a previous cubic keyframe. Given the fact that the previous keyframe is also cubic, we'll have already calculated its end velocity in the previous iteration of the loop, so we can just assign it to the start velocity:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        let initial = initialValue[keyPath: keyPath]
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil && idx > 0 {
                let previous = copy.keyframes[idx-1]
                if previous is MyLinearKeyframe<Value> {
                    // ...
                } else if let p = previous as? MyCubicKeyframe<Value> {
                    k.startVelocity = p.endVelocity // this is already computed by now
                }
            }
            // ...
            copy.keyframes[idx] = k
        }
        return copy
    }
}
```

## End Velocity

06:19 So let's calculate the end velocity. If the next keyframe is also a cubic keyframe, we can get the velocity from the two surrounding keyframes' values and the durations of the two surrounding segments.

07:28 In other words, the start value is the previous keyframe's `to` (or the initial value if we're looking at the first keyframe), and the end value is the next keyframe's `to`. We subtract the start value from the end value, and we divide it by the sum of the durations of the current and next keyframe:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        let initial = initialValue[keyPath: keyPath]
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil && idx > 0 {
                // ...
            }
            if k.endVelocity == nil && idx+1 < copy.keyframes.count {
                let next = copy.keyframes[idx+1]
                if next is MyLinearKeyframe<Value> {
                    let velocity = (next.to - k.to) / next.duration
                    k.endVelocity = velocity
                } else if let n = next as? MyCubicKeyframe<Value> {
                    let start = idx > 0 ? copy.keyframes[idx-1].to : initial
                    let end = n.to
                    let duration = k.duration + next.duration
                    k.endVelocity = (end-start) / duration
                }
            }
            copy.keyframes[idx] = k
        }
        return copy
    }
}
```

08:39 The `start` and `end` variables hold the two points surrounding the current keyframe. Subtracting one from the other gives us the difference on the Y axis. And if we divide this difference by the distance on the X axis — which is our time — we find the velocity.

09:55 Let's see if this makes the graph look correct after we generate a series of cubic keyframes:

```swift
let points: [(Double, duration: TimeInterval, startVelocity: Double?, endVelocity: Double?)] = [
    (-30, duration: 0.5, startVelocity: nil, endVelocity: nil),
    (30, duration: 2, startVelocity: nil, endVelocity: nil),
    (0, duration: 0.5, startVelocity: 5, endVelocity: nil),
]

struct ContentView: View {
    var body: some View {
        let t0 = KeyframeTimeline(initialValue: 0) {
            for point in points {
                CubicKeyframe(point.0, duration: point.duration, startVelocity: point.startVelocity, endVelocity: point.endVelocity)
            }
        }
        let t1 = MyKeyframeTimeline(initialValue: 0, tracks: [
            MyKeyframeTrack(\.self, points.map { p in
                MyCubicKeyframe(p.0, duration: p.duration, startVelocity: p.startVelocity, endVelocity: p.endVelocity)
            })
        ])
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

![](https://d2sazdeahkz1yk.cloudfront.net/images/373-2.png)

## Specifying Velocities

11:20 Our curve now matches the one of SwiftUI. We can quickly try it out with some different values. Things keep working well until we specify an end velocity on one of the keyframes:

![](https://d2sazdeahkz1yk.cloudfront.net/images/373-3.png)

11:50 The blue curve is SwiftUI's. After the first keyframe, it makes a hard corner because of the specified end velocity. Meanwhile, our green curve continues in a smooth line.

12:32 Before we jump into fixing this, let's first see what happens when we set an explicit start velocity:

![](https://d2sazdeahkz1yk.cloudfront.net/images/373-4.png)

12:58 In SwiftUI's implementation, we see a smooth line through the third keyframe. In our curve, the end velocity of the segment leading up to the third keyframe is still calculated from the two surrounding points, but it seems that we should just use the start velocity of the next keyframe, if that's specified:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        let initial = initialValue[keyPath: keyPath]
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil && idx > 0 {
                // ...
            }
            if k.endVelocity == nil && idx+1 < copy.keyframes.count {
                let next = copy.keyframes[idx+1]
                if next is MyLinearKeyframe<Value> {
                    // ...
                } else if let n = next as? MyCubicKeyframe<Value> {
                    if let nextStartV = n.startVelocity {
                        k.endVelocity = nextStartV
                    } else {
                        let start = idx > 0 ? copy.keyframes[idx-1].to : initial
                        let end = n.to
                        let duration = k.duration + next.duration
                        k.endVelocity = (end-start) / duration
                    }
                }
            }
            copy.keyframes[idx] = k
        }
        return copy
    }
}
```

14:30 Now we're getting the same result as SwiftUI:

![](https://d2sazdeahkz1yk.cloudfront.net/images/373-5.png)

14:41 If we change the start velocity of the third keyframe to `-100`, our curve seems to approach the keyframe differently than SwiftUI's, but this might just be caused by the strong end velocity we've set on the first keyframe:

![](https://d2sazdeahkz1yk.cloudfront.net/images/373-6.png)

15:02 And if we remove the end velocity of the first keyframe (by setting it to `nil`), the curves indeed match again. If we set an explicit velocity, our implementation continues in a smooth manner, while SwiftUI's implementation doesn't. We can play with the start velocity of the second keyframe to see what we need to do to fix this. If we set it to zero, for example, SwiftUI's curve moves, which means zero isn't the correct start velocity.

16:00 We suspect that SwiftUI just calculates the start velocity instead of copying the end velocity of the previous keyframe. That would mean we have to subtract the end point, `30`, from the start point, `0`, and divide it by the duration of both segments, `1.5`. Setting the start velocity to this value results in a curve with the same shape as SwiftUI's curve:

![](https://d2sazdeahkz1yk.cloudfront.net/images/373-7.png)

16:52 So let's update our code with this in mind — instead of assigning the end velocity of the previous cubic keyframe to the start velocity of the current keyframe, we need to calculate the start velocity from the two surrounding keyframes:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        let initial = initialValue[keyPath: keyPath]
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil && idx > 0 {
                let previous = copy.keyframes[idx-1]
                let previousFrom = idx-2 >= 0 ? copy.keyframes[idx-2].to : initial
                if previous is MyLinearKeyframe<Value> {
                    // ...
                } else if let p = previous as? MyCubicKeyframe<Value> {
                    let start = previousFrom
                    let end = k.to
                    let duration = p.duration + k.duration
                    k.startVelocity = (end-start) / duration
                }
            }
            if k.endVelocity == nil && idx+1 < copy.keyframes.count {
                // ...
            }
            copy.keyframes[idx] = k
        }
        return copy
    }
}
```

19:35 It'd be a good idea to test our implementation with randomly generated keyframes and by looping over the duration of the timeline to compare our interpolated values at every point in time to those of SwiftUI. But we did some quick manual tests, and it seems to be correct.

## Discussion

20:14 We've rebuilt most of the ingredients needed to create keyframe animations. If we were to take it further and optimize for performance, it could be a way to make this work on older platforms or other contexts where SwiftUI's API is unavailable. In any case, it's been good to get a better understanding of how keyframes work for when we try to use them in practice.

20:46 We've also learned about Bézier and Catmull-Rom curves along the way. These can be used for different things as well — for example, to interpolate between colors. Instead of a linear gradient, we could make a Bézier gradient, which supposedly looks a lot better without some of the artifacts we see in linear gradients. We could even use Catmull-Rom to more smoothly interpolate between colors, or for drawing a smooth spline by only clicking on a few points.

21:47 There are a few things we haven't implemented, which we can leave as an exercise for the viewer. What's missing in the linear keyframe is the parameter that takes a unit curve to create, for example, an `.easeInOut` timing curve. That could probably be implemented by producing a Bézier curve from the unit curve. 

22:13 We also haven't implemented the builder syntax for timelines and tracks or the `SpringKeyframe`. All of these things, including the unit curve, could be relatively easy to implement. And that would result in an almost one-to-one implementation of what SwiftUI provides, which can then be used on older platforms.
