00:06 It's been a long time coming, but this is the episode where we will finally draw our game world in 3D.

00:14 We've been doing a lot of preparation work, and last week, we found the player's line of sight, which is exactly what we need as a first step toward drawing the player's entire view.

## View Plane

00:49 We now need to create a range of lines of sight to build up an image. And that range will span something called the view plane. We can think of the view plane as the representation of our screen in world coordinates. It's the plane onto which we project everything in the world, kind of like the film in a camera.

01:38 The view plane is defined by two constants: the focal length, and the view plane's width. The focal length is the distance from the player to the view plane. And the width of the view plane relates to the screen width, but it's measured in world units instead of pixels. For both of these constants, we start out with a value of `1.0`:

```swift
struct Renderer {
    // ...
    mutating func draw(world: World) {
        // ...

        let focalLength = 1.0
        let planeWidth = 1.0
   
}
```

02:24 With these two constants in place, we can project a fan of rays from the player, across the width of the view plane. But we need to know the left and right edges of the view plane.

02:57 First, we find the view plane's center point by starting from the player's position and adding to it the player's direction multiplied by the focal length:

```swift
struct Renderer {
    // ...
    mutating func draw(world: World) {
        // ...

        let focalLength = 1.0
        let planeWidth = 1.0
        let viewCenter = world.player.position + world.player.direction * focalLength
 
}
```

03:36 To find either edge of the view plane, we need to move half of the view plane's width from the center point on the line that is orthogonal to the player's direction:

```swift
struct Renderer {
    // ...
    mutating func draw(world: World) {
        // ...

        let focalLength = 1.0
        let planeWidth = 1.0
        let viewCenter = world.player.position + world.player.direction * focalLength
        let viewStart = viewCenter - world.player.direction.orthogonal * planeWidth / 2

}
```

04:25 We write a helper on `Vector` that produces the orthogonal vector:

```swift
struct Vector {
    var x: Double
    var y: Double
    
    var orthogonal: Vector {
        Vector(x: -y, y: x)
    }
}
```

04:54 It can be difficult to think in vector space, but we will soon draw the view plane as a line in the bitmap, which will help us see that this calculation is correct.

05:07 Back in the `draw` method, we can now define both the start and end points of the view plane and draw a line between these points:

```swift
struct Renderer {
    // ...
    mutating func draw(world: World) {
        // ...

        let focalLength = 1.0
        let planeWidth = 1.0
        let viewCenter = world.player.position + world.player.direction * focalLength
        let viewStart = viewCenter - world.player.direction.orthogonal * planeWidth / 2
        let viewEnd = viewCenter + world.player.direction.orthogonal * planeWidth / 2
        bitmap.drawLine(from: viewStart * scale, to: viewEnd * scale, color: .red)
}
```

06:10 We still see the green line for the player's line of sight, and in front of the player we now also see a short red line that represents the view plane:

![](https://d2sazdeahkz1yk.cloudfront.net/images/190-1.png)

## More Rays

06:22 Eventually, we'll need a ray for every pixel along the screen's width. But we can start out with just 10 rays for now. We divide the difference between `viewStart` and `viewEnd` in 10 equal steps:

```swift
struct Renderer {
    // ...
    mutating func draw(world: World) {
        // ...

        let columns = 10
        let step = world.player.direction.orthogonal * planeWidth / Double(columns)
        for _ in 0..<columns {
            
        }
    }
}
```

08:29 In each step, we create a ray from the player's position that goes through the current step's point in the view plane:

```swift
struct Renderer {
    // ...
    mutating func draw(world: World) {
        // ...

        var position = viewStart
        let columns = 10
        let step = world.player.direction.orthogonal * planeWidth / Double(columns)
        for _ in 0..<columns {
            let end = position - world.player.position
            let ray = Ray(
                origin: world.player.position,
                direction: end / end.length
            )

            position += step
        }
    }
}
```

09:33 Using this ray, we hit-test against the world map to find the point at which the ray hits a wall, and we draw a line from the player to that point on the wall. Both the start and end points of the line need to be converted to coordinates in the bitmap, which is done by applying the `scale` factor:

```swift
struct Renderer {
    // ...
    mutating func draw(world: World) {
        // ...

        var position = viewStart
        let columns = 10
        let step = world.player.direction.orthogonal * planeWidth / Double(columns)
        for _ in 0..<columns {
            let end = position - world.player.position
            let ray = Ray(
                origin: world.player.position,
                direction: end / end.length
            )
            let lineEnd = world.map.hitTest(ray)
            bitmap.drawLine(from: world.player.position * scale, to: lineEnd * scale, color: .green)
            position += step
        }
    }
}
```

11:05 We run the app, and we now see a fan of lines through the view plane, with each line ending on a wall. Everywhere a ray crosses through the view plane, we now have information about what the player sees at that point. We can start to imagine how we can use this information to draw a 3D projection of the maze.

![](https://d2sazdeahkz1yk.cloudfront.net/images/190-2.png)

## Renderer3D

11:44 Let's start working on a new renderer for the 3D view. We still want to keep the 2D renderer around in case we later want to be able to include a top-down view. So we copy the code from `Renderer` and start adapting it into a `Renderer3D` by keeping all calculations but removing the tile-drawing logic, as well as any calls to the bitmap's drawing methods.

12:54 Since the player can't look up or down, there's no need for ray tracing every pixel in the view. Instead, we just need to hit-test along the horizontal axis. So, where the 2D renderer does just 10 hit-tests along the view plane, the 3D renderer increases this amount so that there's a ray for each column of pixels in the bitmap. In other words, we use the bitmap's width in pixels as the number of columns:

```swift
struct Renderer3D {
    // ...
    mutating func draw(world: World) {
        // ...

        var position = viewStart
        let columns = bitmap.width
        let step = world.player.direction.orthogonal * planeWidth / Double(columns)
        for _ in 0..<columns {
            // ...
            position += step

        }
    }
}
```

13:48 In each step, we need to draw a vertical strip of the wall based on the distance from the player to the wall. How high we draw the wall is inversely related to the wall distance, which means that if the wall is at the view plane's distance, we want it to cover the entire height of the screen, and the wall gets shorter as it moves further away from the view plane:

```swift
struct Renderer3D {
    // ...
    mutating func draw(world: World) {
        // ...
        var position = viewStart
        let columns = bitmap.width
        let step = world.player.direction.orthogonal * planeWidth / Double(columns)
        for _ in 0..<columns {
            let end = position - world.player.position
            let ray = Ray(
                origin: world.player.position,
                direction: end / end.length
            )
            let wallIntersection = world.map.hitTest(ray)
            position += step
            
            let wallHeight = 1.0
            let wallDistance = wallIntersection - world.player.position
            let height = focalLength * wallHeight / wallDistance.length * Double(bitmap.height)

        }
    }
}
```

17:17 Using this height in pixels, we draw a vertically centered white line:

```swift
struct Renderer3D {
    // ...
    mutating func draw(world: World) {
        // ...
        for column in 0..<columns {
            // ...
            let wallStart = Vector(x: Double(column), y: Double(bitmap.height) / 2 - height / 2)
            let wallEnd = Vector(x: Double(column), y: Double(bitmap.height) / 2 + height / 2)
            bitmap.drawLine(from: wallStart, to: wallEnd, color: .white)
        }
    }
}
```

19:57 To put this new drawing code to work, we swap out the two-dimensional `Renderer` for a `Renderer3D` in the view controller's `update` method:

```swift
class ViewController: UIViewController {
    // ...
    @objc func update(_ displayLink: CADisplayLink) {
        var renderer = Renderer3D(width: 256, height: 256)
        let timestep = displayLink.timestamp - previousTime
        world.update(timestep: timestep, input: joystickVector)
        renderer.draw(world: world)
        previousTime = displayLink.timestamp
        imageView.image = UIImage(bitmap: renderer.bitmap)
    }
}
```

## First Look in 3D

20:36 When we run the app, we can see a primitive version of the first-person view of the maze. As we walk around, the walls rotate around us. But it's a pretty abstract picture because the walls are completely white, so we don't get a sense of depth.

![](https://d2sazdeahkz1yk.cloudfront.net/images/190-3.png)

21:28 Next time, we'll improve upon the joystick — which is still set up for a top-down view — and we'll tweak the perspective and the color of the walls.
