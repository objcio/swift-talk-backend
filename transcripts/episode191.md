00:06 Last week, we finally made the move into 3D with Retro Rampage, but we have a few things that need to be fixed before we can end this series.

## Controls

00:23 Our game controls are still geared to a top-down 2D view, so we need to update them for the current first-person perspective. To be precise, the vertical axis of the joystick's vector should move the player forward or backward. And the horizontal axis should not trigger a strafing motion, but instead rotate the player.

01:16 Let's start with the horizontal axis. In the player's `update` method, we need to convert the input vector's `x` value into an angle with which we rotate the player's `direction` vector.

02:32 We write a method on `Vector` that returns a rotated copy of `self`. This involves calculating the sine and cosine of the angle in radians and adding them up:

```swift
extension Vector {
    func rotated(by radians: Double) -> Vector {
        return Vector(
            x: x * cos(radians) + y * -sin(radians),
            y: x * sin(radians) + y * cos(radians)
        )
    }
}
```

03:59 In his tutorial on GitHub, [Nick explains this calculation in more detail](https://github.com/nicklockwood/RetroRampage/blob/master/Tutorial/Part3.md#a-quick-turnaround). There, he actually uses a rotation matrix to transform the vector because he wants his code to only depend on Swift's standard library, which means the `sin` and `cos` functions are unavailable to him. But the end result is the same.

04:31 Using the `rotate` method, we can update the player's `direction` vector by taking the input's `x` component and turning it into a number of radians per second:

```swift
struct Player {
    var position: Vector
    var velocity: Vector
    var direction: Vector
    let radius: Double = 0.25
    let speed: Double = 2
    
    mutating func update(timestep: Double, input: Vector) {
        direction = direction.rotated(by: input.x * timestep)
        velocity = input * speed
        position += velocity * timestep
        // ...
    }
    // ...
}
```

05:37 The input's vertical axis should set the player's forward velocity. We multiply `input.y` by `-1` because moving the joystick up should push the player forward by its `direction` vector:

```swift
struct Player {
    // ...
    mutating func update(timestep: Double, input: Vector) {
        direction = direction.rotated(by: input.x * timestep)
        velocity = -input.y * direction * speed
        position += velocity * timestep
        // ...
    }
    // ...
}
```

06:20 We test the controls and notice that the player's turning is a bit sluggish, so we multiply the rotation by a factor that feels better:

```swift
struct Player {
    var position: Vector
    var velocity: Vector
    var direction: Vector
    let radius: Double = 0.25
    let speed: Double = 2
    let turningSpeed = 2.0
    
    mutating func update(timestep: Double, input: Vector) {
        direction = direction.rotated(by: input.x * turningSpeed * timestep)
        // ...
    }
    // ...
}
```

## Wall Color

07:25 Walking around is now much easier, but it's still hard to see what's going on with all the walls being a flat white color. In order to distinguish neighboring walls, we can apply a different color to horizontal and vertical walls in the tile map in the form of a simple lighting effect.

08:32 We already use a technique to determine whether a point on the map is on a horizontal or vertical edge of a tile in our implementation of ray casting. There, we check whether a position has a rounded `x` or `y` coordinate. We can do the same here and pick a color based on the direction of the wall:

```swift
struct Renderer3D {
    // ...
    mutating func draw(world: World) {
        // ...
        for column in 0..<columns {
            // ...
            let wallColor = wallIntersection.x.rounded() == wallIntersection.x ? Color.white : .gray
            bitmap.drawLine(from: wallStart, to: wallEnd, color: wallColor)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/191-1.png)

## Fullscreen View

10:00 The next improvement is taking advantage of the entire width of the screen instead of using the narrow field of view we're currently showing. We can do so by not hardcoding the size of the bitmap to 256 by 256, but by using the view's size instead:

```swift
class ViewController: UIViewController {
    // ...
    @objc func update(_ displayLink: CADisplayLink) {
        var renderer = Renderer3D(width: Int(view.frame.size.width), height: Int(view.frame.size.height))
        // ...
    }
}
```

10:50 The game now fills the entire screen, but our view of the game world seems stretched. The reason for this is that we have hardcoded the view plane's width to `1.0`, which means our projection of the player's view is one world unit wide. But when the screen is rotated from portrait to landscape, we want the view to get wider as well. 

We can achieve this by making the view plane's width proportional to the screen's aspect ratio — or more precisely, the aspect ratio of the bitmap:

```swift
struct Renderer3D {
    var bitmap: Bitmap
    init(width: Int, height: Int) {
        bitmap = Bitmap(width: width, height: height, color: .black)
    }
    
    mutating func draw(world: World) {
        let focalLength = 1.0
        let planeWidth = Double(bitmap.width)/Double(bitmap.height)
        // ...
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/191-2.png)

## Distortion

12:20 We have a wider view of the game world, but something is off in our 3D calculation, which causes a distortion of the walls.

12:52 Looking straight at a flat wall, we expect all lines of the wall to be straight. But we're seeing the lines curve away as they get further away from the center of the view. This makes sense when we consider how we calculate the distance to the wall. 

For a single view, we project a range of rays from the player's position through the view plane — one ray for each column of pixels. As these rays fan out to the side, they become longer before they hit the wall. And because we divide the wall height by this distance, we end up with an artificial curvature in our drawing of the wall. To eliminate this curvature, we need to use the perpendicular distance to the wall instead of the length of the diagonal line that goes from the player, through the view plane, to the wall.

13:47 By dividing the wall distance by the distance from the player to the view plane, we get the value we want. This way, the distance to the wall becomes equal for all points along the view plane:

```swift
struct Renderer3D {
    // ...
    mutating func draw(world: World) {
        // ...
        for column in 0..<columns {
            let end = position - world.player.position
            let ray = Ray(
                origin: world.player.position,
                direction: end / end.length
            )
            let wallIntersection = world.map.hitTest(ray)
            position += step
            
            
            let wallHeight = 1.0
            let wallDistance = wallIntersection - world.player.position
            let perpendicularDistance = wallDistance.length / end.length
            let height = focalLength * wallHeight / perpendicularDistance * Double(bitmap.height)
            // ...
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/191-3.png)

That looks much better: the walls are drawn as straight lines.

## Conclusion

16:11 We've now covered three of thirteen (and counting) tutorials. Laying the ground work took some time, but the actual change from 2D to 3D happened in a matter of minutes. And there's so much that can still be done; other things, like texturing, will fall into place quickly from here.

16:47 Anyone who wants to continue working on the game can follow along with the rest of [Nick's tutorial series](https://github.com/nicklockwood/RetroRampage) or take a look at the [source code of Wolfenstein](https://github.com/id-Software/wolf3d) for inspiration.
