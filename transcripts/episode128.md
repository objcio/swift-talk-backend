00:06 Today's episode will be math-heavy! We're still working on our routing app, and we're going to take the first step toward building a graph from our set of tracks.

<script src='https://cdnjs.cloudflare.com/ajax/libs/mathjax/2.7.5/MathJax.js?config=TeX-MML-AM_CHTML' async></script>

## Finding Track Overlaps

00:22 This image of a simplified version of our app, with just two tracks and very few points, illustrates the challenge we're facing. In the end, we want to use a shortest path algorithm to create a route across a graph of tracks. But before we can build a graph from all the tracks, we need to figure out how the tracks overlap.

<img src="https://d2sazdeahkz1yk.cloudfront.net/images/128-1.png" style="max-width:20em">

01:02 In past episodes, we took a set of GPX files — each containing an array of points that makes up a track — and plotted them on the map. When we look at the plotted tracks, we already see a graph of connected lines, but they're still only separate lines that just happen to be drawn close to each other. So we need to find a way to determine whether the tracks actually overlap.

01:51 If we'd just look at the distance between the points of different tracks in the above image, we wouldn't be able to find an overlap. Instead, the key is to look at how close each point is to a line segment of the other track. Only then can we find the part that the red and blue tracks have in common:

<img src="https://d2sazdeahkz1yk.cloudfront.net/images/128-2.png" style="max-width:20em">

03:21 The GPX files that make up the tracks are not exactly accurate; a point from one track is probably not precisely on the line between two points from another track. This becomes clearer when we zoom in and simplify this example even more:

<img src="https://d2sazdeahkz1yk.cloudfront.net/images/128-3.png" style="max-width:20em">

The challenge is how we determine whether point P is close enough to the line segment between S1 and S2 to be considered overlapping.

## Finding the Distance between a Point and a Line

03:46 We need to find the point on the line between S1 and S2 that's closest to P. Let's call that point C. We know the line from P to C is perpendicular to the line from S1 to S2. If we know the distance between P and C, we can decide whether P is on the line segment, and therefore, whether or not the tracks overlap:

<img src="https://d2sazdeahkz1yk.cloudfront.net/images/128-4.png" style="max-width:20em">

04:42 So we need to find C. And we know it's between S1 and S2. Let's move away from the map and treat this problem in a more mathematical way. We can draw the situation on a grid, and we can think of the lines S1–S2 and P–C as vectors:

<img src="https://d2sazdeahkz1yk.cloudfront.net/images/128-5.png" style="max-width:20em">

05:43 As it turns out, the problem becomes much simpler if we translate the origin to S1 — though we have to remember to move the origin back after we've found C:

<img src="https://d2sazdeahkz1yk.cloudfront.net/images/128-6.png" style="max-width:20em">

06:16 A side note: we're not taking into account the fact that the map points are on a sphere. We don't believe the earth is flat; we're just pretending it is, and we can do so because we're working with locations that are very close together.

06:43 We have to find the x and y of C. In order to find these two variables, we'll need at least two equations. The first thing we know is that C is a point on the line from S1 to S2. The following equation expresses that C equals some constant times the vector from S1 to S2:

$$C = \lambda \overrightarrow{S1S2}$$

07:42 Lambda, λ, can be any value from 0 to 1. If it's 0, that means C is the same as S1. If it's 1, then C equals S2. Just eyeballing it, it looks like λ is around 0.6 in our example.

08:11 The other thing we know is that the two vectors are perpendicular to each other. This means that we can take the dot product of the two vectors (multiplying the corresponding components of two vectors and adding them up), and the result of this equals zero:

$$\overrightarrow{S1S2} \cdot \overrightarrow{PC} = 0$$

## Solving Equations

08:58 Since we moved the origin to S1, we can simplify these two equations:

$$C = \lambda S2$$

$$S2 \cdot \overrightarrow{PC} = 0$$

09:33 In the first equation, we don't know what C and λ are, and in the second one, we don't know what C is, but we can take the right-hand side of the first equation and substitute C in the second equation:

$$S2 \cdot \overrightarrow{P(\lambda S2)} = 0$$

09:56 λ is the only unknown in this equation, and if we can solve it, then we'll know C as well. The only thing to do now is to isolate λ on one side of the equals sign. We can rewrite the vector as a subtraction:

$$S2 \cdot ( \lambda S2 - P) = 0$$

10:47 Then we distribute the S2 factor:

$$S2 \cdot \lambda S2 - S2 \cdot P = 0$$

11:25 We move the second half over to the other side by adding it to both sides:

$$\lambda S2 \cdot   S2 = S2 \cdot P$$

11:57 We divide both sides by S2 • S2:

$$\frac{\lambda S2 \cdot   S2}{S2\cdot S2} = \frac{S2 \cdot P}{S2\cdot S2}$$

12:09 Now we can cross out the two occurrences of S2 • S2 on the left-hand side, and then we have a formula for the lambda value:

$$\lambda = \frac{S2 \cdot P}{S2\cdot S2}$$

12:16 In other words, we compute λ by dividing the dot product of S2 and P by the dot product of S2 and itself. Let's translate this to code.

## Translating Math to Code

12:53 We want to first make this calculation work using `CGPoint` so that we can visualize that it works in our playground. But later on, we'll need to use the same code when we work with `CLLocationCoordinate2D`s on a map. In order to abstract away this difference, we write a protocol that can represent any vector with two numeric components. By constraining the component type to `Numeric`, we can use operators such as `*`, `+`, and `-`:

```swift
protocol Vector2 {
    associatedtype Component: Numeric
    var x: Component { get }
    var y: Component { get }
    init(x: Component, y: Component)
}
```

14:35 Since `CGPoint` already meets the requirements of this protocol, we can simply state its conformance:

```swift
extension CGPoint: Vector2 {}
```

14:54 We compute a lambda value from the two points S2 and P, which are a type of `Vector2`. The lambda value we return is of the `Component` type from the two passed-in points. So, in case we pass two `CGPoint`s to this function, the return value is a `CGFloat`:

```swift
func computeLambda<V: Vector2>(s2: V, p: V) -> V.Component {
    return s2.dot(p) / s2.dot(s2)
}
```

15:59 We need to write the `dot` method, which performs the dot product operation:

```swift
extension Vector2 {
    func dot(_ other: Self) -> Component {
        return x * other.x + y * other.y
    }
}
```

16:39 And in order to use the division operator, we have to constrain the vector's component to be a `FloatingPoint`:

```swift
func computeLambda<V: Vector2>(s2: V, p: V) -> V.Component where V.Component: FloatingPoint {
    return s2.dot(p) / s2.dot(s2)
}
```

17:04 The lambda calculation is just part of the operation. We use this value to find the point on a line that's closest to a given point. We want the API for this operation to look like this:

```swift
extension Vector2 {
    func closestPoint(on line: (Self, Self)) -> Self {
        // ...
    }
}
```

18:28 In here, we start by giving the various input points the same names as in our formulas. And we immediately translate the origin by subtracting S1 from both S2 and P:

```swift
extension Vector2 {
    func closestPoint(on line: (Self, Self)) -> Self {
        let s1 = line.0
        let s2 = line.1 - s1
        let p = self - s1
        // ...
    }
}
```

19:36 To use the `-` operator this way, we have to add the minus function to `Vector2`:

```swift
extension Vector2 {
    static func -(l: Self, r: Self) -> Self {
        return Self(x: l.x - r.x, y: l.y - r.y)
    }
}
```

20:21 Now we can move on to compute λ and then use that to find the closest point C. We also add S1 to C, in order to undo the coordinate system translation:

```swift
extension Vector2 {
    func closestPoint(on line: (Self, Self)) -> Self {
        let s1 = line.0
        let s2 = line.1 - s1
        let p = self - s1
        let lambda = computeLambda(s2: s2, p: p)
        return s1 + lambda * s2
    }
}
```

21:10 We already use the `+` and `*` operators, but like with the minus operation, we still have to write these functions ourselves:

```swift
extension Vector2 {
    static func +(l: Self, r: Self) -> Self {
        return Self(x: l.x + r.x, y: l.y + r.y)
    }
    
    static func *(l: Component, r: Self) -> Self {
        return Self(x: l * r.x, y: l * r.y)
    }
}
```

21:54 And we have to constrain the component type to be a `FloatingPoint` in order to make `computeLambda` work:

```swift
extension Vector2 where Component: FloatingPoint {
    func closestPoint(on line: (Self, Self)) -> Self {
        // ...
    }
}
```

22:07 We might as well inline the lambda computation, since we don't really need it for anything else, so we remove the `computeLambda` function entirely:
 
```swift
extension Vector2 where Component: FloatingPoint {
    func closestPoint(on line: (Self, Self)) -> Self {
        let s1 = line.0
        let s2 = line.1 - s1
        let p = self - s1
        let lambda = s2.dot(p) / s2.dot(s2)
        return s1 + lambda * s2
    }
}
```

## Visualizing

22:29 Let's see if we did everything right. We've prepared a `PointsView` that draws our example problem on a grid so that we can see it in our playground:

```swift
let s1 = CGPoint(x: 3, y: 2)
let s2 = CGPoint(x: 7, y: 3)
let p = CGPoint(x: 4, y: 4)

let c = p.closestPoint(on: (s1, s2))

let view = PointsView(s1: s1, s2: s2, p: p, c: c)
```

<img src="https://d2sazdeahkz1yk.cloudfront.net/images/128-7.png" style="max-width:20em">

24:14 That seems to work well: the green dot is the computed closest point C, and the two lines look perpendicular to each other. However, there's still a tricky part to our algorithm. If we move P farther to the right, we might end up with a closest point C that lies outside the line segment:

```swift
let s1 = CGPoint(x: 3, y: 2)
let s2 = CGPoint(x: 7, y: 3)
let p = CGPoint(x: 7, y: 5)
```

<img src="https://d2sazdeahkz1yk.cloudfront.net/images/128-8.png" style="max-width:20em">

In our case, we want to find out how close a point P is to a line segment, and not just the distance from P to the infinite line through the other two points. So we should clamp the lambda value to 0 and 1, which results in C always being on the line segment itself.

## Next Step

25:52 This is all pretty abstract still, but today's work is going to be essential for building up our graph. For each point of every track, we'll determine whether or not there's a line segment in another track that's close to it, which would mean that those tracks overlap. Let's look at this in more detail next week!
