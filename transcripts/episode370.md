00:06 In the [previous episode](https://talk.objc.io/episodes/S01E369-cubic-bezier-keyframes-part-1), we implemented our own cubic Bézier curve and verified that it can interpolate `CGPoint` values. It took a bit of work, but it now plots the same curve as `UnitCurve` does. 

00:25 The reason for implementing the cubic curve was that we're trying to write a cubic keyframe, which animates value over time. We can model the time as a number between 0 and 1, and the animated value will be any type of value, `V`, that conforms to `VectorArithmetic`. The idea is to let our curve interpolate an `AnimatablePair`, whose first component is the time and whose second component is a `V`.

## Interpolating Time-Value Pairs

00:59 In our current sample code, we replace the `CGPoint` values with `AnimatablePair`s:

```swift
struct BezierPreview: View {
    var body: some View {
        let c = CubicBezier<AnimatablePair>(p0: .init(0, 0), p1: .init(1, 0), p2: .init(2/3.0, 1), p3: .init(1, 1))
        // ...
        let xs = Array(stride(from: 0, through: 1, by: 0.01))
        Chart {
            ForEach(xs, id: \.self) { t in
                let p = c.value(for: t)
                LineMark(x: .value("x", Double(p.first)), y: .value("y", Double(p.second)), series: .value("1", "1"))
            }
            // ...
        }
    }
}
```

01:47 The first component of the pair represents the `x` value, or the time of the animation. The second component is the `y`, or the animated value. In the end, we want to write a function that returns a `y` for a given `x`. It does this by first finding the `t` that corresponds to the given `x`, and then returning the `y` for that `t`.

02:30 We can't write that function in an extension of `CubicBezier` whose value type is an `AnimatablePair` without knowing the type of the animated value. But because the two components of the `AnimatablePair` are both interpolated independently, we can map a curve of pairs to a curve of just the first component, use that time curve to find the `t`, and use that `t` to get the value from the original curve. This means we can write our function in an extension of `CubicBezier` whose value type is `Double`:

```swift
extension CubicBezier where Value == Double {
    func findT(time: Double) -> Double {


    }
}
```

03:30 It's difficult to get the naming of these functions and parameters right, because `t` kind of sounds like it represents a time, but it doesn't. In the case of the timing curve, the `t` is the Bézier curve's input parameter, and the interpolated `Double` value is the time.

04:10 To create a timing curve from a curve of `AnimatablePair`s, we first need to write a `map` function on `CubicBezier`. This `map` takes a function that can transform each of the four points of the curve to a new type:

```swift
extension CubicBezier {
    func map<V: VectorArithmetic>(transform: (Value) -> V) -> CubicBezier<V> {
        CubicBezier<V>(
            p0: transform(p0),
            p1: transform(p1),
            p2: transform(p2),
            p3: transform(p3)
        )
    }
}
```

05:16 Now we can transform an `AnimatablePair` curve into a time curve of the pair's first component:

```swift
// ...
let c = CubicBezier<AnimatablePair>(p0: .init(0, 0), p1: .init(1, 0), p2: .init(2/3.0, 1), p3: .init(1, 1))
let timeBezier = c.map { $0.first }
// ...
```

## Finding t

05:47 Now that we have a curve of `Double` values, we can work on finding the `t` parameter for any given `Double`. The most straightforward thing we could do is just search with a binary search algorithm, although this isn't the most efficient. If we look at WebKit, it has an implementation of `UnitCurve` in C++. To find a `t`, it creates 16 partitions of the curve to narrow down the range of where the `t` might be. It then continues to search within a partition by using the derivative of the curve to get as close to the value as possible. We won't go that far. Although it's less performant, a simple binary search works well enough for us.

07:36 We start with the entire range of `t` between `0` and `1`, and we look up the value for the `t` in the middle of this range, i.e. `0.5`. While the difference between that value and the value we're searching is larger than a predefined precision, `epsilon`, we adjust one of the range's bounds:

```swift
extension CubicBezier where Value == Double {
    func findT(time: Double) -> Double {
        let epsilon = 0.01
        var lower = 0.0
        var upper = 1.0
        var mid = 0.5
        var result = value(for: mid)
        repeat {
            

        } while abs(result-time) > epsilon
        return mid
    }
}
```

09:45 If the mid value is larger than the value we're searching, it means we should continue looking in the lower half of the original range, so we set the upper bound to the previous midpoint. Conversely, if the mid value is less than the value we're searching, we need to continue looking in the upper half of the range, so we move the lower bound to the midpoint:

```swift
extension CubicBezier where Value == Double {
    func findT(time: Double) -> Double {
        let epsilon = 0.01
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

10:25 Thus, with each iteration of the loop, we cut the range in half. After the loop, the value at the range's midpoint is close enough to the value we're searching, and we can return that middle `t`.

11:04 Let's use this function to find the `t` for each `x`, and then look up the `y` for the found `t`:

```swift
struct BezierPreview: View {
    var body: some View {
        let c = CubicBezier<AnimatablePair>(p0: .init(0, 0), p1: .init(1, 0), p2: .init(2/3.0, 1), p3: .init(1, 1))
        let timeBezier = c.map { $0.first }
        let u = UnitCurve.bezier(startControlPoint: .init(x: 1, y: 0), endControlPoint: .init(x: 2/3.0, y: 1))
        let xs = Array(stride(from: 0, through: 1, by: 0.01))
        Chart {
            ForEach(xs, id: \.self) { x in
                let t = timeBezier.value(for: x)
                let p = c.value(for: t)
                LineMark(x: .value("x", Double(p.first)), y: .value("y", Double(p.second)), series: .value("1", "1"))
            }
            ForEach(xs, id: \.self) { x in
                LineMark(x: .value("x", Double(x)), y: .value("y", Double(u.value(at: x))), series: .value("2", "2"))
                    .foregroundStyle(.green)
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/370-1.png)

11:58 The graph in the preview looks correct. Let's see what happens if we change our control points a bit:

```swift
struct BezierPreview: View {
    var body: some View {
        let c = CubicBezier<AnimatablePair>(p0: .init(0, 0), p1: .init(0.5, 0), p2: .init(2/3.0, 1), p3: .init(1, 1))
        let timeBezier = c.map { $0.first }
        let u = UnitCurve.bezier(startControlPoint: .init(x: 0.5, y: 0), endControlPoint: .init(x: 2/3.0, y: 1))
        // ...
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/370-2.png)

12:18 We could do more testing, but we should be able to write a simple cubic keyframe now.

## Cubic Keyframe

12:30 We write a `MyCubicKeyframe` struct with a `to` value and a `duration`. Unlike the previous keyframe types, the cubic keyframe also has an initial velocity and an end velocity, but we'll calculate these later on:

```swift
struct MyCubicKeyframe<Value: Animatable>: MyKeyframes {
    var initialVelocity: Value? // todo
    var endVelocity: Value? // todo
    var to: Value
    var duration: TimeInterval

    init(_ to: Value, duration: TimeInterval) {
        self.to = to
        self.duration = duration
    }

    // ...
}
```

13:35 In the `interpolate` method, we construct a `CubicBezier<AnimatablePair>`. The pair's first component is the time going from `0` to `1`, and the second component is the keyframe's value going from `from` to `to`. More specifically, we use the `animatableData` of each value, as `CubicBezier` requires its values to be `VectorArithmetic`.

14:26 The first control point uses `1/3` for the time and `from` for the value. The second control point uses `2/3` and `to`. This is equivalent to setting both the initial velocity and the end velocity to zero, which is all we can do until we can compute the proper velocities to create a smooth curve between keyframes:

```swift
struct MyCubicKeyframe<Value: Animatable>: MyKeyframes {
    var initialVelocity: Value? // todo
    var endVelocity: Value? // todo
    var to: Value
    var duration: TimeInterval

    init(_ to: Value, duration: TimeInterval) {
        self.to = to
        self.duration = duration
    }

    func interpolate(from: Value, time: TimeInterval) -> Value {
        let progress = time/duration
        let bezier = CubicBezier(p0: AnimatablePair(0, from.animatableData), p1: AnimatablePair(1/3.0, from.animatableData), p2: AnimatablePair(2/3.0, to.animatableData), p3: AnimatablePair(1, to.animatableData))
        var result = from
        

        return result
    }
}
```

15:32 Rather than constructing the `CubicBezier` each time `interpolate` is called, we should do it just once, in the initializer of the keyframe, but we'll worry about that later.

15:56 We then map the `bezier` to a timing curve, and we find the `t` parameter for the given `time`. And finally, we get the interpolated value for the found `t` from `bezier`, and we assign it to the result:

```swift
struct MyCubicKeyframe<Value: Animatable>: MyKeyframes {
    var initialVelocity: Value? // todo
    var endVelocity: Value? // todo
    var to: Value
    var duration: TimeInterval

    init(_ to: Value, duration: TimeInterval) {
        self.to = to
        self.duration = duration
    }

    func interpolate(from: Value, time: TimeInterval) -> Value {
        let progress = time/duration
        let bezier = CubicBezier(p0: AnimatablePair(0, from.animatableData), p1: AnimatablePair(1/3.0, from.animatableData), p2: AnimatablePair(2/3.0, to.animatableData), p3: AnimatablePair(1, to.animatableData))
        var result = from
        let t = bezier.map { $0.first }.findT(time: progress)
        result.animatableData = bezier.value(for: t).second
        return result
    }
}
```

## Animating with Cubic Keyframes

16:48 Let's see if we can use our cubic keyframe for a simple animation. We take our `ContentView` from the previous episodes with the animation that runs when we tap the button. We simplify it a bit so that it only animates a horizontal offset, making the button slide to the left, then to the right, and then back to the center:

```swift
struct ContentView: View {
    @State private var shakes = 0

    var body: some View {
        ZStack {
            MyKeyframeAnimator(initialValue: ShakeData(), trigger: shakes, content: { value in
                Button("Shake") {
                    shakes += 1
                }
                .offset(x: value.offset)
                .rotationEffect(value.rotation)
            }, keyframes: [
                MyKeyframeTrack(\ShakeData.offset, [
                    MyLinearKeyframe(-30, duration: 0.5),
                    MyLinearKeyframe(30, duration: 1),
                    MyLinearKeyframe(0, duration: 0.5),
                ]),
            ])
        }
        .padding()
    }
}
```

17:44 And we replace the linear keyframes with `MyCubicKeyframe`s:

```swift
struct ContentView: View {
    @State private var shakes = 0

    var body: some View {
        ZStack {
            MyKeyframeAnimator(initialValue: ShakeData(), trigger: shakes, content: { value in
                Button("Shake") {
                    shakes += 1
                }
                .offset(x: value.offset)
                .rotationEffect(value.rotation)
            }, keyframes: [
                MyKeyframeTrack(\ShakeData.offset, [
                    MyCubicKeyframe(-30, duration: 0.5),
                    MyCubicKeyframe(30, duration: 1),
                    MyCubicKeyframe(0, duration: 0.5),
                ]),
            ])
        }
        .padding()
    }
}
```

18:07 We clearly see that the button's movement eases in and out with each keyframe. In this case, the hardcoded start and end velocities of zero happen to fit the motion of going back and forth, but there's more work to be done to create smooth curves between cubic keyframes with arbitrary values and between cubic and linear keyframes.
