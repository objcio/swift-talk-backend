00:06 In this episode, we'll start building a custom loading indicator that shows a shape animating along a path. We thought this might be a built-in feature of SwiftUI's animation system, but we couldn't find it, so we're going to build it ourselves. Along the way, we'll learn about the `Animatable` protocol and shapes and paths.

## Eight Shape

00:51 We've defined a shape in the form of the infinity symbol, which looks like an "8" on its side, so we named it `Eight`. We can add this shape to any view and it will be scaled to fit that view's frame:

![](https://d2sazdeahkz1yk.cloudfront.net/images/165-1@2x.png)

01:20 We'll now be adding another shape over the `Eight` shape and animating it along the shape's path. We start out with a small rectangle that we place over the `Eight` inside a `ZStack`:

```swift
struct ContentView: View {
    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.black)
                Rectangle()
                    .frame(width: 30, height: 30)
                    .foregroundColor(.black)
            }
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
        }
    }
}
```

02:38 The rectangle now sits in the center of the view, but we want it to be in the top-left corner. By using the `size` modifier instead of the `frame` modifier, only the `Rectangle` shape gets the defined size, and its encompassing view remains as large as the `ZStack`. This results in the rectangle being placed in the origin (the top-left corner):

```swift
struct ContentView: View {
    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.black)
                Rectangle()
                    .frame(width: 30, height: 30)
                    .foregroundColor(.black)
            }
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/165-2@2x.png)

## Shape on a Path

03:11 We can think of `Eight` — or any `Shape` — as a function, `(CGRect) -> Path`. In other words: given a rect, a `Shape` generates a path that fits inside that rect. We won't display the `Eight` path directly, but we'll use it as one of three pieces of information for a new type: `OnPath`. In addition to a path shape, this new struct takes the shape we want to show and a position on the path:

```swift
struct OnPath<P: Shape, S: Shape> {
    let shape: S
    let pathShape: P
    let offset: CGFloat // 0...1
}
```

05:03 And `OnPath` is itself a `Shape`, which means we have to define the `path(in:)` function. As a first step, we just return the path from `shape`, ignoring `pathShape`:

```swift
struct OnPath<P: Shape, S: Shape>: Shape {
    let shape: S
    let pathShape: P
    let offset: CGFloat // 0...1
    
    func path(in rect: CGRect) -> Path {
        return shape.path(in: rect)
    }
}
```

05:31 We pull the rectangle we created earlier out into a property on `ContentView`, and we pass it into a new `OnPath` value that we add to the `ZStack`:

```swift
struct ContentView: View {
    let rect = Rectangle()
        .size(width: 30, height: 30)
    
    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.black)
                OnPath(shape: rect, pathShape: Eight(), offset: 0)
                    .foregroundColor(.black)
            }
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
        }
    }
}
```

06:16 We're still seeing the same result: a small, black rectangle in the top-left corner. But now we have all the information to position the rectangle on the path. Let's write a method on `Path` that, given a position between `0.0` and `1.0`, returns a `CGPoint`.

07:25 From a `Path`, we can get a partial path by using the `trimmedPath` method. Then we can find the last point of the trimmed path via the `cgPath`'s current point. (In Xcode 11 beta 5, we can skip getting the `CGPath` because `currentPoint` is also a property on `Path` itself, but we're still on beta 4 for this episode.)
 
We have to check that the requested position is greater than zero. If the position equals zero, the trimmed path is empty and doesn't have a `currentPoint`, so then we return the full path's `currentPoint` — which is equal to the first point in a closed path:

```swift
extension Path {
    func point(at position: CGFloat) -> CGPoint {
        assert(position >= 0 && position <= 1)
        guard position > 0 else { return cgPath.currentPoint }
        return trimmedPath(from: 0, to: position).cgPath.currentPoint
    }
}
```

08:47 Back in the `OnPath` shape, we first get a path from `pathShape` — this transforms the shape into a concrete path with coordinates in the given rect. From this path, we get the `CGPoint` that belongs to the `offset` position. Then we also get a path from `shape`, and we move this path onto the found `CGPoint`:

```swift
struct OnPath<P: Shape, S: Shape>: Shape {
    let shape: S
    let pathShape: P
    let offset: CGFloat // 0...1
    
    func path(in rect: CGRect) -> Path {
        let path = pathShape.path(in: rect)
        let point = path.point(at: offset)
        let shapePath = shape.path(in: rect)
        return shapePath.offsetBy(dx: point.x, dy: point.y)
    }
}
```

10:14 By setting various offsets on the `OnPath` value in the `ContentView`, we can see the rectangle snapping to different points on the `Eight` path, but it's not centered on the path. We adjust the shape's offset by taking its size into account:

```swift
struct OnPath<P: Shape, S: Shape>: Shape {
    let shape: S
    let pathShape: P
    let offset: CGFloat // 0...1
    
    func path(in rect: CGRect) -> Path {
        let path = pathShape.path(in: rect)
        let point = path.point(at: offset)
        let shapePath = shape.path(in: rect)
        let size = shapePath.boundingRect.size
        return shapePath.offsetBy(dx: point.x - size.width/2, dy: point.y - size.height/2)
    }
}
```

11:35 We add a slider to control the path offset, which gives us an interactive way to see how the rectangle moves along the path if we run the app in the Simulator:

```swift
struct ContentView: View {
    let rect = Rectangle()
        .size(width: 30, height: 30)
    @State var position: CGFloat = 0
    
    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.black)
                OnPath(shape: rect, pathShape: Eight(), offset: position)
                    .foregroundColor(.black)
            }
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
            Slider(value: $position, from: 0, through: 1)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/165-3@2x.png)

## Animation

12:32 The next step is to add an animation. We call the `animation` modifier with a linear animation of five seconds. This animation is only triggered when the view's state changes, but we want the animation to start playing as soon as the view appears, so we add a statement that changes the state:

```swift
struct ContentView: View {
    let rect = Rectangle()
        .size(width: 30, height: 30)
    @State var position: CGFloat = 0
    
    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.black)
                OnPath(shape: rect, pathShape: Eight(), offset: position)
                    .foregroundColor(.black)
                    .animation(Animation.linear(duration: 5))
            }
            .onAppear(perform: {
                self.position = 1
            })
            .aspectRatio(16/9, contentMode: .fit)
            .padding(20)
            Slider(value: $position, from: 0, through: 1)
        }
    }
}
```

13:37 Now SwiftUI animates the view as soon as it appears, but we still have to define what inside the view can be animated.

14:04 There are various properties that SwiftUI already knows how to animate, but it doesn't know about the `offset` property of `OnPath`. We tell SwiftUI about it through the `Animatable` protocol, which means we provide an `animatableData` property.

14:13 Any `Shape` automatically conforms to `Animatable` by returning an `EmptyAnimatableData` value by default. In our custom implementation of `animatableData`, we tell SwiftUI that `OnPath`'s animatable data consists of a combination of the `offset` property and whatever is animatable in `shape`. We can bundle these things up in an `AnimatablePair`:

```swift
struct OnPath<P: Shape, S: Shape>: Shape {
    var shape: S
    let pathShape: P
    var offset: CGFloat // 0...1

    var animatableData: AnimatablePair<CGFloat, S.AnimatableData> {
        get {
            AnimatablePair(offset, shape.animatableData)
        }
        set {
            offset = newValue.first
            shape.animatableData = newValue.second
        }
    }

    func path(in rect: CGRect) -> Path {
        // ...
    }
}
```

In order to assign to `offset` and `shape` in the setter of `animatableData`, we need to declare both properties with `var` instead of `let`.

15:39 Now the rectangle moves along the path, and it stops when it comes back to the first point. By calling the `repeatForever` modifier on the `Animation` value, we make it loop:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        VStack {
            ZStack {
                Eight()
                    .stroke(Color.black)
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

## Adding a Trail

16:17 At some point, we won't show the entire path below the animating shape, but instead we'll show a short segment just behind the moving shape, like a trail. In order to distinguish the trail from the underlying path, we change the path's stroke color to `.gray`:

```swift
Eight()
    .stroke(Color.gray)
```

17:09 In the `path(in:)` method, we create a new `result` path to which we add the shape path we already constructed, and which can also contain the trail path we'll write in the next step:

```swift
struct OnPath<P: Shape, S: Shape>: Shape {
    // ...

    func path(in rect: CGRect) -> Path {
        let path = pathShape.path(in: rect)
        let point = path.point(at: offset)
        let shapePath = shape.path(in: rect)
        let size = shapePath.boundingRect.size
        let head = shapePath.offsetBy(dx: point.x - size.width/2, dy: point.y - size.height/2)
        var result = Path()
        
        result.addPath(head)
        return result
    }
}
```

17:42 We define the length of the trail, and then we add a segment of the path that's trimmed between the current `offset` and one trail length below that `offset`:

```swift
struct OnPath<P: Shape, S: Shape>: Shape {
    // ...

    func path(in rect: CGRect) -> Path {
        // ...
        var result = Path()
        let trailLength: CGFloat = 0.2
        result.addPath(path.trimmedPath(from: offset-trailLength, to: offset))
        result.addPath(head)
        return result
    }
}
```

18:32 This results in a funky animation, because the trail gets filled in with the black foreground color, which is not what we wanted. By using `strokedPath` with a default stroke style, the trail gets stroked instead of filled:

```swift
path.trimmedPath(from: offset-trailLength, to: offset).strokedPath(.init())
```

19:05 That looks better, but there's a weird moment when the shape moves across the starting point in which the trail disappears and builds up again. If the `offset` value is in the beginning part of the path, subtracting `trailLength` from `offset` results in a negative value, which isn't handled by the `trimmedPath` API.

If the trail's starting position is below zero, we need to add an extra piece off the end of the path:

```swift
struct OnPath<P: Shape, S: Shape>: Shape {
    // ...

    func path(in rect: CGRect) -> Path {
        // ...
        var result = Path()
        let trailLength: CGFloat = 0.2
        let trimFrom = offset - trailLength
        if trimFrom < 0 {
            result.addPath(path.trimmedPath(from: trimFrom + 1, to: 1).strokedPath(.init()))
        }
        result.addPath(path.trimmedPath(from: max(0, trimFrom), to: offset).strokedPath(.init()))
        result.addPath(head)
        return result
    }
}
```

20:44 Much better: now the trail also stays visible when the rectangle loops across the starting point.

![](https://d2sazdeahkz1yk.cloudfront.net/images/165-4@2x.png)

20:53 We can still simplify our code a little, and we also want to figure out how we can rotate the rectangle so that it orients to the path. This involves a bit more work, so we'll continue with these things next time.
