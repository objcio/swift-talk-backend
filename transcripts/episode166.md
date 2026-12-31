00:06 Today we'll refine the loading animation we started writing [last week](https://talk.objc.io/episodes/S01E165-animating-along-paths). In its current state, we see a rectangle moving along an infinity symbol path, and the rectangle is followed by a trail. Before we finish implementing our design, we'll make two small improvements.

## Tweaks

00:46 First, we want to make the stroke a bit wider so that it's easier to see against the background. We'll also remove the duplicated calls to `strokedPath` on both pieces of the trail, and instead we'll stroke the `result` path in a single call just before we add the `head` path to it:

```swift
struct OnPath<P: Shape, S: Shape>: Shape {
    // ...
    
    func path(in rect: CGRect) -> Path {
        // ...
        var result = Path()
        let trailLength: CGFloat = 0.2
        let trimFrom = offset - trailLength
        let trailStyle = StrokeStyle(lineWidth: 3)
        if trimFrom < 0 {
            result.addPath(path.trimmedPath(from: trimFrom + 1, to: 1))
        }
        result.addPath(path.trimmedPath(from: max(0, trimFrom), to: offset))
        result = result.strokedPath(strokeStyle)
        // ...
    }
}
```

01:46 Another improvement involves fixing a problem that occurs when we rotate the device, which makes the animation slide weirdly across the screen. At first we thought it was a SwiftUI bug, but it turns out we did something wrong.

02:12 When we added a five-second animation to the entire view in order to configure the duration of the loading animation, we also modified all other implicit animations, such as the view's frame animation. Rotating the device demonstrates this, because we see the view's frame being animated into its new layout very slowly:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.gray)
                OnPath(shape: rect, pathShape: Eight(), offset: position)
                    .foregroundColor(.black)
                    .animation(Animation.linear(duration: 5).repeatForever(autoreverses: false))
            }
            .onAppear(perform: {
                self.position = 1
            })
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
        }
    }
}

```

02:36 By explicitly animating only the `position` property, we avoid the unexpected effects:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.gray)
                OnPath(shape: rect, pathShape: Eight(), offset: position)
                    .foregroundColor(.black)
            }
            .onAppear(perform: {
                withAnimation(Animation.linear(duration: 5).repeatForever(autoreverses: false)) {
                    self.position = 1
                }
            })
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
        }
    }
}
```

03:21 When we rotate the device, the view now transitions in the familiar way, and the loading animation still animates correctly.

## Drawing an Arrowhead

03:37 Now we want to replace the square with an arrowhead. This arrowhead should rotate along the path so that it always points to the direction it's moving in.

03:50 We write a new `Shape` for the arrowhead by implementing `path(in:)`. Inside the given rect, we draw a line from the bottom-left corner up to the middle of the top edge, and then down again to the bottom-right corner:

```swift
struct ArrowHead: Shape {
    func path(in rect: CGRect) -> Path {
        return Path { p in
            p.move(to: CGPoint(x: rect.minX, y: rect.maxY))
            p.addLine(to: CGPoint(x: rect.midX, y: rect.minY))
            p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
        }
    }
}
```

05:15 And then we use the new shape in our animation:

```swift
struct ContentView: View {
    @State var position: CGFloat = 0

    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.gray)
                OnPath(shape: ArrowHead().size(width: 30, height: 30), pathShape: Eight(), offset: position)
                    .foregroundColor(.black)
            }
            .onAppear(perform: {
                // ...
            })
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
        }
    }
}
```

05:41 The arrowhead's path gets closed and filled by default, but we want an open and stroked arrowhead instead. We pull out the stroke style that we applied to the trail so that we can reuse it for the arrowhead. We also change its name from `trailStyle` to `strokeStyle`:

```swift
let strokeStyle = StrokeStyle(lineWidth: 3)
```

```swift
struct ArrowHead: Shape {
    func path(in rect: CGRect) -> Path {
        Path { p in
            // ...
        }
        .strokedPath(strokeStyle)
    }
}
```

## Rotating along the Path

06:35 In order to rotate the arrowhead along the path, we need to know the angle of the tangent of a given point on the path. We already wrote a helper method on `Path` that returns the `CGPoint` for any position between `0.0` and `1.0`, and now we add a second method that returns both the `CGPoint` and the `Angle` of the path in the point.

07:44 We first use the `point(at:)` helper to find the `CGPoint`. In order to calculate the angle, we take a second point on the path at a small distance from the first one by adding a constant `0.01` to the position of the first point:

```swift
extension Path {
    func point(at position: CGFloat) -> CGPoint {
        assert(position >= 0 && position <= 1)
        guard position > 0 else { return cgPath.currentPoint }
        return trimmedPath(from: 0, to: position).cgPath.currentPoint
    }

    func pointAndAngle(at position: CGFloat) -> (CGPoint, Angle) {
        let p1 = point(at: position)
        let p2 = point(at: position + 0.01)

    }
}
```

08:10 To ensure that the position of the second point is clamped between zero and one, we take the remainder of dividing by one, meaning, if the result from adding `0.01` is greater than `1`, we only take the remainder, which is equivalent to subtracting `1`:

```swift
let p1 = point(at: position)
let p2 = point(at: (position + 0.01).truncatingRemainder(dividingBy: 1))
```

08:43 We calculate the angle (in radians) of the line through the two points with `atan`, passing in the differences in the points' `x` and `y` coordinates:

```swift
let angle = atan2(p2.y - p1.y, p2.x - p1.x)
```

09:22 Then we convert the resulting `CGFloat` into a `Double`, which we need for the initializer on `Angle` that takes radians. Finally, we return the `p1` point and the angle:

```swift
extension Path {
    // ...

    func pointAndAngle(at position: CGFloat) -> (CGPoint, Angle) {
        let p1 = point(at: position)
        let p2 = point(at: (position + 0.01).truncatingRemainder(dividingBy: 1))
        let angle = Angle(radians: Double(atan2(p2.y-p1.y, p2.x-p1.x)))
        return (p1, angle)
    }
}
```

09:44 Where we called `point(at:)`, we can now call `pointAndAngle(at:)` to get both values we need for rotating and moving the arrowhead:

```swift
struct OnPath<P: Shape, S: Shape>: Shape {
    // ...
    
    func path(in rect: CGRect) -> Path {
        let path = pathShape.path(in: rect)
        let (point, angle) = path.pointAndAngle(at: offset)
        // ...
    }
}
```

10:13 If we try to apply the rotation to the arrowhead path before we offset it, we get a compiler error, because the `rotation` modifier returns a `Shape` instead of a `Path`:

```swift
struct OnPath<P: Shape, S: Shape>: Shape {
    // ...
    
    func path(in rect: CGRect) -> Path {
        let path = pathShape.path(in: rect)
        let (point, angle) = path.pointAndAngle(at: offset)
        let shapePath = shape.path(in: rect)
        let size = shapePath.boundingRect.size
        let head = shapePath
            .rotation(angle)
            .offsetBy(dx: point.x - size.width/2, dy: point.y - size.height/2) // compiler error
        // ...
    }
}
```

10:42 We can't use `rotationEffect` either, because it returns a `View`, whereas we need a `Path`. The only way of rotating a `Path` that also returns a `Path` is by applying a `CGAffineTransform`:

```swift
let head = shapePath
    .applying(CGAffineTransform(rotationAngle: CGFloat(angle.radians)))
    .offsetBy(dx: point.x - size.width/2, dy: point.y - size.height/2)
```

11:51 The rotation of the arrowhead is still off by 90 degrees, but that's simply because we drew the arrowhead pointing up. To make the arrowhead point forward, we add `.pi/2` to the radians of the rotation transformation:

```swift
let head = shapePath
    .applying(CGAffineTransform(rotationAngle: CGFloat(angle.radians) + .pi/2))
    .offsetBy(dx: point.x - size.width/2, dy: point.y - size.height/2)
```

12:19 The arrowhead now points in the correct direction, but it doesn't move exactly on the path yet; it keeps shifting on and off the path. This is caused by the offset we gave the arrowhead, which actually consists of two parts: we add an offset to move the shape to the path, and then we add a smaller offset to center the shape on the path. 

We correct the position by first applying the small offset that centers the shape on its origin and then rotating it around its center and then applying the larger offset to place the shape on the path:

```swift
let head = shapePath
    .offsetBy(dx: -size.width/2, dy: -size.height/2)
    .applying(CGAffineTransform(rotationAngle: CGFloat(angle.radians) + .pi/2))
    .offsetBy(dx: point.x, dy: point.y)
```

## Geometry Effect

13:40 That looks good, and we could call it a day at this point. But when we posted our result on Twitter, [@SwiftUILab mentioned](https://twitter.com/SwiftUILab/status/1158590547591880704) they used a `GeometryEffect` for a similar animation. It turns out that if we pull the arrowhead transformation out into a `GeometryEffect`, it becomes reusable — not just with paths, but also with views.

14:31 We write a new struct that conforms to `GeometryEffect`, which means we need to implement a method, named `effectValue`, that returns a transformation. To calculate the transformation, we'll need a path shape and an offset value:

```swift
struct FollowPath<P: Shape>: GeometryEffect {
    let pathShape: P
    var offset: CGFloat // 0...1
    
    func effectValue(size: CGSize) -> ProjectionTransform {
        
    }
}
```

15:18 The transformation we return is made up of the rotation and translation that are needed to correctly place the arrowhead on the path:

```swift
struct FollowPath<P: Shape>: GeometryEffect {
    let pathShape: P
    var offset: CGFloat // 0...1
    
    func effectValue(size: CGSize) -> ProjectionTransform {
        let path = pathShape.path(in: CGRect(origin: .zero, size: size))
        let (point, angle) = path.pointAndAngle(at: offset)
        let affineTransform = CGAffineTransform(rotationAngle: CGFloat(angle.radians) + .pi/2).translatedBy(x: point.x, y: point.y)
        return ProjectionTransform(affineTransform)
    }
}
```

17:08 Unlike the `OnPath` struct, `FollowPath` doesn't know about the arrowhead itself. So we pull the arrowhead out into the view, and we use `FollowPath` as the modifier that puts it on the path:

```swift
struct ContentView: View {
    @State var position: CGFloat = 0

    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.gray)
                ArrowHead()
                    .size(width: 30, height: 30)
                    .modifier(FollowPath(pathShape: Eight(), offset: position))
            }.onAppear(perform: {
                // ...
            })
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
        }
    }
}
```

18:27 In order to animate the arrowhead, `FollowPath` needs to expose its animatable data — i.e. its `offset` property:

```swift
struct FollowPath<P: Shape>: GeometryEffect {
    let pathShape: P
    var offset: CGFloat // 0...1
    
    var animatableData: CGFloat {
        get { offset }
        set { offset = newValue }
    }
    // ...
}
```

19:50 When we run the app, we see that the arrowhead moves, but it flies all over the screen because we constructed the affine transformation in the wrong order. We need to first translate, and then rotate:

```swift
struct FollowPath<P: Shape>: GeometryEffect {
    // ...
    
    func effectValue(size: CGSize) -> ProjectionTransform {
        let path = pathShape.path(in: CGRect(origin: .zero, size: size))
        let (point, angle) = path.pointAndAngle(at: offset)
        let affineTransform = CGAffineTransform(translationX: point.x, y: point.y).rotated(by: CGFloat(angle.radians) + .pi/2)
        return ProjectionTransform(affineTransform)
    }
}
```

20:47 That's better, but now we see the same problem as before: the arrowhead keeps moving over and beside the path because we're not rotating it around its center. 

The `FollowPath` modifier doesn't know about the arrowhead, so we can't incorporate the offset needed to rotate the arrowhead around its center — we have to apply this offset in the view instead:

```swift
struct ContentView: View {
    @State var position: CGFloat = 0

    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.gray)
                ArrowHead()
                    .size(width: 30, height: 30)
                    .offset(x: -15, y: -15)
                    .modifier(FollowPath(pathShape: Eight(), offset: position))
            }.onAppear(perform: {
                // ...
            })
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
        }
    }
}
```

21:52 This places the arrowhead precisely on the path. The last step is to bring the trail back. We can refactor the `OnPath` struct to provide just the trail, and we do this by removing the parts that dealt with the arrowhead shape.

22:30 We rename the struct to `Trail` and we remove its `shape` property. The struct's animatable data becomes simpler because it needs to expose only the `offset` property. And the `path(in:)` method returns only the trail path, without a head:

```swift
struct Trail<P: Shape>: Shape {
    let pathShape: P
    var offset: CGFloat // 0...1
    
    var animatableData: CGFloat {
        get { offset }
        set { offset = newValue }
    }
    
    func path(in rect: CGRect) -> Path {
        let path = pathShape.path(in: rect)
        var result = Path()
        let trailLength: CGFloat = 0.2
        let trimFrom = offset - trailLength
        if trimFrom < 0 {
            result.addPath(path.trimmedPath(from: trimFrom + 1, to: 1))
        }
        result.addPath(path.trimmedPath(from: max(0, trimFrom), to: offset))
        result = result.strokedPath(strokeStyle)
        return result
    }
}
```

23:43 And we add the trail to our view:

```swift
struct ContentView: View {
    @State var position: CGFloat = 0

    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.gray)
                ArrowHead()
                    .size(width: 30, height: 30)
                    .offset(x: -15, y: -15)
                    .modifier(FollowPath(pathShape: Eight(), offset: position))
                Trail(pathShape: Eight(), offset: position)
            }.onAppear(perform: {
                withAnimation(Animation.linear(duration: 5).repeatForever(autoreverses: false)) {
                    self.position = 1
                }
            })
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
        }
    }
}
```

24:10 Running the app, we are back to where we were, but this new approach is more modular than our first version. We're using separate components for the arrowhead's animation and the trail, and each one is very easy to understand on its own. Plus, the `FollowPath` modifier is not specific to our use case; it can be used to animate anything along any path.

24:48 We can now take this animation and integrate it into our app as a loading indicator.
