00:06 In the [previous episode](https://talk.objc.io/episodes/S01E187-collision-handling), we implemented collision detection to prevent the player from walking through walls. Now it's time to start thinking about how to turn our game view into a 3D first-person perspective. For this, we need to determine the player's field of view. Therefore, we need to know not only the player's position but also the direction the player is facing.

00:37 Our control system is currently geared toward a top-down perspective, so we'll need to update this to work in a three-dimensional view.

## Direction Vector

00:51 Let's add a direction property to `Player`. We can represent the player's direction either as an angle or as a vector, but in our case, it'll be useful to model the direction as a `Vector`:

```swift
struct Player {
    var position: Vector
    var velocity: Vector
    var direction: Vector
    // ...
}
```

01:27 We give the player an initial direction, pointing to the right:

```swift
class ViewController: UIViewController {
    // ...
    var world = World(player: Player(position: Vector(x: 2.5, y: 2.5), velocity: Vector(x: 0, y: 0), direction: Vector(x: 1, y: 0)), map: loadMap())
    // ...
}
```

02:00 In order to visualize the player's direction in our top-down game view, we need to add a way to draw lines in a `Bitmap`.

## Line Drawing

02:31 Next to the `fill(rect:color:)` method, we'll write a new method for drawing a line:

```swift
extension Bitmap {
    // ...
    mutating func drawLine(from: Vector, to: Vector, color: Color) {
        
    }
}
```

02:52 Drawing a perfectly horizontal or vertical line is easy: we simply loop through the pixels on the correct axis from start to end and we color them in. Drawing an arbitrary line is a bit more complicated. 

03:15 For a diagonal line, the number of pixels that need to be filled depends on which axis is longer. Given start and end points of a line, we have to first figure out if we're drawing a "more horizontal" or a "more vertical" line:

```swift
extension Bitmap {
    // ...
    mutating func drawLine(from: Vector, to: Vector, color: Color) {
        let difference = to - from
        if abs(difference.x) > abs(difference.y) {
            
        } else {
            
        }
        
    }
}
```

For a diagonal line whose angle is closer to being horizontal than it is vertical, the number of pixels to be colored is equal to the distance between the start and end points on the x-axis. And how much we move on the y-axis for each step is determined by the difference between the start and end points on the y-axis. 

For more vertical lines, it's the other way around: we start by calculating the number of steps by taking the distance on the y-axis, and each step on the x-axis is determined by the horizontal distance between start and end.

04:35 For each of the two branches, we compute the number of steps we need to take, as well as the vector of a single step:

```swift
extension Bitmap {
    // ...
    mutating func drawLine(from: Vector, to: Vector, color: Color) {
        let difference = to - from
        let stepCount: Int
        let step: Vector
        if abs(difference.x) > abs(difference.y) {
            stepCount = Int(abs(difference.x).rounded(.up))
            let sign: Double = difference.x > 0 ? 1 : -1
            step = Vector(x: 1, y: difference.y/difference.x) * sign
        } else {
            stepCount = Int(abs(difference.y).rounded(.up))
            let sign: Double = difference.y > 0 ? 1 : -1
            step = Vector(x: difference.x/difference.y, y: 1) * sign
        }
        
    }
}
```

In the calculation above, we're rounding up the distance on the dominant axis to make sure we include the last pixel that needs to be colored. We also multiply the step vector by `-1` if the end point lies before the start point.

09:51 Given the `step` vector and the number of steps, we can start at the start point and move through the bitmap, coloring the pixels that need to be colored:

```swift
extension Bitmap {
    // ...
    mutating func drawLine(from: Vector, to: Vector, color: Color) {
        let difference = to - from
        let stepCount: Int
        let step: Vector
        if abs(difference.x) > abs(difference.y) {
            stepCount = Int(abs(difference.x).rounded(.up))
            let sign: Double = difference.x > 0 ? 1 : -1
            step = Vector(x: 1, y: difference.y/difference.x) * sign
        } else {
            stepCount = Int(abs(difference.y).rounded(.up))
            let sign: Double = difference.y > 0 ? 1 : -1
            step = Vector(x: difference.x/difference.y, y: 1) * sign
        }
        var position = from
        for _ in 0..<stepCount {
            self[Int(position.x), Int(position.y)] = color
            position += step
        }
    }
}
```

## Direction Line

11:10 In the renderer's `draw` method, we want to draw a line to visualize the player's direction. This direction vector is normalized — its length is always `1` — so we can choose how long of a line we want to draw by multiplying the vector with that length:

```swift
struct Renderer {
    var bitmap: Bitmap
    // ...
    
    mutating func draw(world: World) {
        let worldWidth = 8.0
        let scale = Double(bitmap.width) / worldWidth
        
        // ...
        
        bitmap.fill(rect: world.player.rect * scale, color: .blue)
        let end = (world.player.position + world.player.direction * 100) * scale
        bitmap.drawLine(from: world.player.position * scale, to: end, color: .green)
    }
}
```

12:51 We see a green line pointing to the right. But we're not yet updating the player's `direction` vector, and as such, the line also doesn't update as we move the player around.

## Updating the Direction

13:26 We'll need to update our control system for a first-person game: the joystick's horizontal axis usually rotates the player, and the vertical axis sets the player's forward velocity.

14:03 As an intermediate step, we update the player's direction vector by normalizing the joystick vector without changing the way we actually control the player:

```swift
struct Player {
    var position: Vector
    var velocity: Vector
    var direction: Vector
    let radius: Double = 0.25
    let speed: Double = 2
    
    mutating func update(timestep: Double, input: Vector) {
        if input.length > 0 {
            direction = input / input.length
        }
        velocity = input * speed
        position += velocity * timestep
        // ...
    }
    // ...
}
```

15:14 The line now always points in the direction of the player's motion. And the line shoots offscreen because we draw a line of 100 world units, which is much larger than the size of the game world.

15:27 It would be cool if we could limit this line — i.e. the player's line of sight — so that it stops when it hits a wall. For that, we'll need an algorithm called ray casting, which is also an important topic to cover if we want to draw the game world in 3D.
