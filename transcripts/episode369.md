00:06 Today we want to add support for cubic keyframes to our reimplementation of SwiftUI's keyframe animation API. The cubic keyframe is based on a Bézier curve: it takes the ending velocity of the previous keyframe into account to animate its value in a smooth line, reminiscent of how we can draw a curved path with vectors. This will take quite a bit of work, so we'll only be able to lay the groundwork this week. 

00:49 The cubic keyframe is the third kind of keyframe we discuss, after linear and move keyframes. But the cubic keyframe is the most complicated one to write yet, especially when we want to combine one in a sequence with linear or other cubic keyframes, because that's when we need to compute the keyframe's start velocity from the end velocity of the previous keyframe.

01:15 We've tried using `CGPath` and SwiftUI's `UnitCurve` to compute Bézier curves, but none of them really help us. We always hit a roadblock because the only thing we know about the values we're animating is that they conform to `Animatable` or `VectorArithmetic`. These values can be anything — from a `CGFloat` or a `CGPoint` to a `Color`. If we want to model a Bézier curve using `UnitCurve`, we'd have to somehow convert an initial velocity into a unit value, and we couldn't figure out how to do this or if it's even possible at all.

02:31 The only alternative is to implement our own Bézier curve. We always thought this would be very difficult, but it turns out to be not so complicated after all.

## Bézier Curves

02:56 We can look up how [Bézier curves](https://en.wikipedia.org/wiki/B%C3%A9zier_curve) work on Wikipedia. In its simplest form, a first-order Bézier curve is a linear interpolation between two points. A second-order or quadratic curve has a start point, a control point, and an end point. To plot this curve, we interpolate between the start point and the control point, and also between the control point and the end point, and then we take those two interpolated values and we interpolate between them again.

03:38 We can do the same thing for a curve of any order. But we're specifically interested in a cubic Bézier curve, which has two control points. A cubic Bézier curve can be defined in terms of a quadratic curve, and a quadratic curve can be defined in terms of a linear curve. But we can also just translate this simplified formula from the Wikipedia page into Swift:

![](https://d2sazdeahkz1yk.cloudfront.net/images/369-1.png)

04:05 In this formula, P₀ is the curve's start point, and P₃, in the last term, is the end point. We can think of P₁ and P₂ as the control points we drag around in a vector-drawing program.

04:31 Looking at the formula, we can sort of see how the curve goes through the four points. It adds up the four points with different factors based on `t`. If we set `t = 0`, then the factor `(1 − t)³` is equal to `1`, which means we'll get all of P₀. The other three points all include a factor `t`, so they'll be equal to `0`. This means that at `t = 0`, we'll have P₀ as the result. At the end of the curve, at `t = 1`, we'll get P₃ out. And in between `0` and `1`, we'll get some value in between the two extremes — going from P₀ toward P₁, then toward P₂, and finally toward P₃.

05:08 Further down on the Wikipedia page, there are some nice animations to see this interpolation in a graphical way.

## CubicBezier

05:23 Let's write a `CubicBezier` struct with four data points. The struct is generic over the type of value it interpolates. By constraining this parameter to types conforming to `VectorArithmetic`, we can create a curve for the animatable data of any `Animatable` type:

```swift
import SwiftUI

struct CubicBezier<Value: VectorArithmetic> {
    var p0, p1, p2, p3: Value

}
```

05:51 We add a function that returns an interpolated value for a given `t`. Following the Wikipedia article, we first `assert` that `t` must be between zero and one. Then, we compute the value using the formula:

```swift
struct CubicBezier<Value: VectorArithmetic> {
    var p0, p1, p2, p3: Value

    func value(for t: Double) -> Value {
        assert(t >= 0 && t <= 1)

        return pow(1 - t, 3) * p0
        + 3 * pow(1 - t, 2) * t * p1
        + 3 * (1 - t) * pow(t, 2) * p2
        + pow(t, 3) * p3
    }
}
```

06:42 The `*` operator isn't implemented for `VectorArithmetic`, but we can do this ourselves using the `scaled(by:)` method:

```swift
extension VectorArithmetic {
    static func *(lhs: Double, rhs: Self) -> Self {
        rhs.scaled(by: lhs)
    }
}
```

## Plotting a Curve

09:03 To see if this makes sense, we can plot a curve in a preview with the Swift Charts framework. We define a typical easing curve of `CGPoint`s:

```swift
import Charts

struct BezierPreview: View {
    var body: some View {
        let c = CubicBezier<CGPoint>(
            p0: .init(x: 0, y: 0),
            p1: .init(x: 1/3, y: 0),
            p2: .init(x: 2/3, y: 1),
            p3: .init(x: 1, y: 1)
        )
        Chart {
            
        }
    }
}

#Preview {
    BezierPreview()
        .frame(height: 200)
}
```

11:21 There's a tricky issue in this code. Writing it like this, the compiler ends up using the integer initializer on `CGPoint`, which doesn't give us the results we expect, so we add some hints that we're actually using `Double` values here:

```swift
struct BezierPreview: View {
    var body: some View {
        let c = CubicBezier<CGPoint>(
            p0: .init(x: 0, y: 0),
            p1: .init(x: 1/3.0, y: 0),
            p2: .init(x: 2/3.0, y: 1),
            p3: .init(x: 1, y: 1)
        )
        Chart {

        }
    }
}
```

11:40 We generate an array of values between zero and one by calling `stride`. We'll pass these values into the curve as the `t` parameter to find the interpolated points:

```swift
let xs = Array(stride(from: 0, through: 1, by: 0.01))
```

12:49 In the `Chart` view, we loop over the `xs`, adding a line mark for each value. The `series` parameter on `LineMark` lets us group a mark into a specific curve, which will be useful later on when we'll add a second curve:

```swift
struct BezierPreview: View {
    var body: some View {
        let c = CubicBezier<CGPoint>(
            p0: .init(x: 0, y: 0),
            p1: .init(x: 1/3.0, y: 0),
            p2: .init(x: 2/3.0, y: 1),
            p3: .init(x: 1, y: 1)
        )
        let xs = Array(stride(from: 0, through: 1, by: 0.01))
        Chart {
            ForEach(xs, id: \.self) { x in
                LineMark(x: .value("x", x), y: .value("y", c.value(for: x).y), series: .value("1", "1"))
            }
        }
    }
}
```

14:07 To make `CubicBezier` work with `CGPoint`s, we need to conform `CGPoint` to `VectorArithmetic`. We write an extension for this conformance, and we let the compiler add the required stubs: `scale(by:)`, `magnitudeSquared`, and `+`. It's easy to implement these things because `CGPoint` already conforms to `Animatable`:

```swift
extension CGPoint: VectorArithmetic {
    public mutating func scale(by rhs: Double) {
        animatableData.scale(by: rhs)
    }
    
    public var magnitudeSquared: Double {
        animatableData.magnitudeSquared
    }
    
    public static func + (lhs: CGPoint, rhs: CGPoint) -> CGPoint {
        var copy = lhs
        copy.animatableData += rhs.animatableData
        return copy
    }
    
    public static func - (lhs: CGPoint, rhs: CGPoint) -> CGPoint {
        var copy = lhs
        copy.animatableData -= rhs.animatableData
        return copy
    }
}
```

15:59 We need to turn the coordinates into `Double`s to make the values plottable:

```swift
struct BezierPreview: View {
    var body: some View {
        let c = CubicBezier<CGPoint>(
            p0: .init(x: 0, y: 0),
            p1: .init(x: 1/3.0, y: 0),
            p2: .init(x: 2/3.0, y: 1),
            p3: .init(x: 1, y: 1)
        )
        let xs = Array(stride(from: 0, through: 1, by: 0.01))
        Chart {
            ForEach(xs, id: \.self) { x in
                LineMark(x: .value("x", Double(x)), y: .value("y", Double(c.value(for: x).y)), series: .value("1", "1"))
            }
        }
    }
}
```

16:15 Now the code compiles and we see something that looks like a Bézier curve in the preview:

![](https://d2sazdeahkz1yk.cloudfront.net/images/369-2.png)

## Comparing against UnitCurve

16:40 Unfortunately, it turns out that this curve isn't quite correct. We can see the problem if we also plot a `UnitCurve` with the same values. `UnitCurve` is a two-dimensional curve that always goes from `UnitPoint(x: 0, y: 0)` to `UnitPoint(x: 1, y: 1)`. It has a static `bezier` method that creates a cubic curve from two control points we pass into it:

```swift
let u = UnitCurve.bezier(startControlPoint: .init(x: 1/3.0, y: 0), endControlPoint: .init(x: 2/3.0, y: 1))
```

17:38 We plot this second series with a green line by setting a `foregroundStyle` on the line marks:

```swift
struct BezierPreview: View {
    var body: some View {
        let c = CubicBezier<CGPoint>(
            p0: .init(x: 0, y: 0),
            p1: .init(x: 1/3.0, y: 0),
            p2: .init(x: 2/3.0, y: 1),
            p3: .init(x: 1, y: 1)
        )
        let u = UnitCurve.bezier(startControlPoint: .init(x: 1/3.0, y: 0), endControlPoint: .init(x: 2/3.0, y: 1))
        let xs = Array(stride(from: 0, through: 1, by: 0.01))
        Chart {
            ForEach(xs, id: \.self) { x in
                LineMark(x: .value("x", Double(x)), y: .value("y", Double(c.value(for: t).y)), series: .value("1", "1"))
            }
            ForEach(xs, id: \.self) { x in
                LineMark(x: .value("x", Double(x)), y: .value("y", Double(u.value(at: x))), series: .value("2", "2"))
                    .foregroundStyle(.green)
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/369-3.png)

18:19 The two curves are exactly on top of each other. But let's see what happens when we change the `x` coordinate of each curve's first control point to `1`:

```swift
let c = CubicBezier<CGPoint>(
    p0: .init(x: 0, y: 0),
    p1: .init(x: 1, y: 0),
    p2: .init(x: 2/3.0, y: 1),
    p3: .init(x: 1, y: 1)
)
let u = UnitCurve.bezier(startControlPoint: .init(x: 1, y: 0), endControlPoint: .init(x: 2/3.0, y: 1))
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/369-4.png)

18:38 The unit curve changes, but our Bézier follows the same path as before. And the problem is that we're using the `t` value as the `x` coordinate in the graph, but they're not the same thing.

## The t Parameter

19:06 At the moment, we generate a bunch of values between zero and one and feed them into our Bézier curve and into the unit curve. The unit curve returns the `y` coordinate for the `x` we pass into it. The input parameter of our Bézier curve isn't `x`, but `t`, which is more like the progress along the curve. And this isn't a linear progress: if we were to draw points at fixed intervals of `t` — e.g. `0.1`, `0.2`, `0.3` — we'd see that these points aren't spaced equally apart. So, it's a mistake to use the `t` parameter for anything other than generating the curve. In our case, we need to plot the `x` and `y` values of the points we get back from `CubicBezier`.

20:25 Where we plot the points from our `CubicBezier`, we stop using the `t` value as the `x` coordinate. Instead, we use both the `x` and `y` coordinates from the interpolated points:

```swift
struct BezierPreview: View {
    var body: some View {
        let c = CubicBezier<CGPoint>(
            p0: .init(x: 0, y: 0),
            p1: .init(x: 1/3.0, y: 0),
            p2: .init(x: 2/3.0, y: 1),
            p3: .init(x: 1, y: 1)
        )
        let u = UnitCurve.bezier(startControlPoint: .init(x: 1, y: 0), endControlPoint: .init(x: 2/3.0, y: 1))
        let xs = Array(stride(from: 0, through: 1, by: 0.01))
        Chart {
            ForEach(xs, id: \.self) { t in
                let p = c.value(for: t)
                LineMark(x: .value("x", Double(p.x)), y: .value("y", Double(p.y)), series: .value("1", "1"))
            }
            ForEach(xs, id: \.self) { x in
                LineMark(x: .value("x", Double(x)), y: .value("y", Double(u.value(at: x))), series: .value("2", "2"))
                    .foregroundStyle(.green)
            }
        }
    }
}
```

21:17 If we open the preview again, we see that the curves are now drawn directly on top of each other:

![](https://d2sazdeahkz1yk.cloudfront.net/images/369-5.png)

21:30 Although the curves look the same, we still aren't plotting the same points. The unit curve gives us a `y` value for a given `x`, but our Bézier curve gives us an `x` and a `y` for a given `t`. If we'd print out and compare the line marks of both curves, we'd see that they're not the same coordinates, even though they make up the same curve.

21:54 To fix this, we need to take an `x` value, find its corresponding `t`, and then feed that `t` back into the curve to find the `y` value. Only then will we be ready to use `CubicBezier` for the timing curve of our keyframes. We'll do this next week.
