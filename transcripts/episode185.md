00:06 Nick is back to continue working on Retro Rampage. [Last week](https://talk.objc.io/episodes/S01E184-pushing-pixels), we set up the rendering side of our game. Today, we'll focus on the model layer — specifically the player.

00:35 Currently, the player is nothing more than a colored pixel. Let's write a `Player` struct and store the player's position in this struct. We define the position with x and y coordinates, which could be integers to fit in our grid-based world, but we'll use doubles instead because we actually don't want the player to be aligned to the grid:

```swift
struct Player {
    var x: Double
    var y: Double
}
```

01:40 We create an instance of `Player` in the view controller, and we change the `update` method so that it takes a `Player`:

```swift
class ViewController: UIViewController {
    let imageView = UIImageView()

    override func viewDidLoad() {
        // ...
    }
    
    var player: Player = Player(x: 4, y: 4
    
    @objc func update(_ displayLink: CADisplayLink) {
        var renderer = Renderer()
        renderer.draw(player: player)
        imageView.image = UIImage(bitmap: renderer.bitmap)
    }
}
```

02:56 We have to cast the player's coordinates to `Int`s when we draw the player's pixel in the bitmap:

```swift
struct Renderer {
    var bitmap = Bitmap(width: 8, height: 8, color: .white)
    
    mutating func draw(player: Player) {
        bitmap[Int(player.x), Int(player.y)] = Color.blue
    }
}
```

## Vector and Velocity

03:17 The next step is giving the player the ability to move around. We store a velocity on the `Player` struct to represent the player's movement over time. Since we're now starting to work with x and y pairs in multiple places, it makes sense to introduce a vector type that wraps the two coordinates:

```swift
struct Vector {
    var x: Double
    var y: Double
}
```

04:30 We avoid constantly working with the individual vector components by defining some simple functions — such as addition, subtraction, multiplication, and division — on the vector type itself. And since it's very clear what these operations do, it makes sense to overload their common operators for `Vector`:

```swift
extension Vector {
    static func +(lhs: Vector, rhs: Vector) -> Vector {
        return Vector(x: lhs.x + rhs.x, y: lhs.y + rhs.y)
    }
    
    static func - (lhs: Vector, rhs: Vector) -> Vector {
         return Vector(x: lhs.x - rhs.x, y: lhs.y - rhs.y)
     }
     
     static func * (lhs: Vector, rhs: Double) -> Vector {
         return Vector(x: lhs.x * rhs, y: lhs.y * rhs)
     }
     
     static func / (lhs: Vector, rhs: Double) -> Vector {
         return Vector(x: lhs.x / rhs, y: lhs.y / rhs)
     }

     static func * (lhs: Double, rhs: Vector) -> Vector {
         return Vector(x: lhs * rhs.x, y: lhs * rhs.y)
     }

     static func / (lhs: Double, rhs: Vector) -> Vector {
         return Vector(x: lhs / rhs.x, y: lhs / rhs.y)
     }
     
     static func += (lhs: inout Vector, rhs: Vector) {
         lhs.x += rhs.x
         lhs.y += rhs.y
     }

     static func -= (lhs: inout Vector, rhs: Vector) {
         lhs.x -= rhs.x
         lhs.y -= rhs.y
     }
     
     static func *= (lhs: inout Vector, rhs: Double) {
         lhs.x *= rhs
         lhs.y *= rhs
     }

     static func /= (lhs: inout Vector, rhs: Double) {
         lhs.x /= rhs
         lhs.y /= rhs
     }
     
     static prefix func - (rhs: Vector) -> Vector {
         return Vector(x: -rhs.x, y: -rhs.y)
     }
}
```

05:55 We add the `position` property on the player and update the rest of the code to work with this property:

```swift
struct Player {
    var position: Vector
}
```

```swift
class ViewController: UIViewController {
    // ...
    var player: Player = Player(position: Vector(x: 4, y: 4))
    // ...
}
```

```swift
struct Renderer {
    // ...
    mutating func draw(player: Player) {
        bitmap[Int(player.position.x), Int(player.position.y)] = Color.blue
    }
}
```

06:30 Now we can add `velocity` as well:

```swift
struct Player {
    var position: Vector
    var velocity: Vector
}
```

06:45 And we specify an initial velocity where we create the player:

```swift
class ViewController: UIViewController {
    // ...
    var player: Player = Player(
        position: Vector(x: 4, y: 4), 
        velocity: Vector(x: 1, y: 1)
    )
    // ...
}
```

07:09 With every update cycle, we need to move the player by adding its `velocity` value to its `position`. To prevent the renderer's update method from growing too large, we defer the player's update to an `update` method of its own:

```swift
class ViewController: UIViewController {
    // ...
    @objc func update(_ displayLink: CADisplayLink) {
        var renderer = Renderer(width: 256, height: 256)
        renderer.draw(player: player)
        player.update()
        imageView.image = UIImage(bitmap: renderer.bitmap)
    }
}

struct Player {
    var position: Vector
    var velocity: Vector
    
    mutating func update() {
        position += velocity
    }
}
```

08:35 We run the app but it crashes almost immediately. This happens because we move the player every frame, and the player inevitably moves out of view. Trying to update pixels outside of the bitmap's bounds causes an out-of-bounds exception.

09:08 Eventually we'll have collision detection preventing the player from moving through walls, but for now, we can simply guard against accessing pixels that are out of range:

```swift
struct Bitmap {
    let width: Int
    var pixels: [Color]
    
    var height: Int {
        pixels.count / width
    }
    
    subscript(x: Int, y: Int) -> Color {
        get { pixels[y * width + x] }
        set {
            guard y < height, x < width, y >= 0, x >= 0 else { return }
            pixels[y * width + x] = newValue
        }
    }
    
    init(width: Int, height: Int, color: Color) {
        self.width = width
        pixels = Array(repeating: color, count: width * height)
    }
}
```

09:43 The app no longer crashes because we don't draw the player once it's outside the visible area, but we should also add some code to actually keep the player onscreen.

10:27 Inside the player's update method, we just wrap the position in the allowed area of 8-by-8 pixels:

```swift
struct Player {
    var position: Vector
    var velocity: Vector
    
    mutating func update() {
        position += velocity
        position.x.formTruncatingRemainder(dividingBy: 8) // todo
        position.y.formTruncatingRemainder(dividingBy: 8) // todo
    }
}
```

11:15 Now the player stays onscreen and we can see that it's moving very fast: one world unit every frame. With our current setup, one unit equals one pixel in the bitmap, and since we're updating with 60 frames per second, the player jumps ahead with multiple world-sized steps per frame.

12:06 We actually don't want to tie the velocity to our frame rate: instead of pixels per frame, we want to move in pixels per second. So, in the view controller's `update` method, we will figure out how much time has passed since the previous frame, and we'll use that time to advance the game.

12:56 At the game's start, we record the initial time by retrieving `CACurrentMediaTime()` from the system. This timestamp uses the same units as the `CADisplayLink`. For each frame update, we get the current time from the display link, and we subtract the previous time from it to calculate how much time has passed:

```swift
class ViewController: UIViewController {
    // ...
    
    var player: Player = Player(position: Vector(x: 4, y: 4), velocity: Vector(x: 1, y: 1))
    var previousTime: Double = CACurrentMediaTime()
    
    @objc func update(_ displayLink: CADisplayLink) {
        // ...
        let timestep = displayLink.timestamp - previousTime
        player.update(timestep: timestep)
        previousTime = displayLink.timestamp
        // ...
    }
}
```

14:09 The `update` method advances the game with the time passed, and now the player moves one pixel per second:

```swift
struct Player {
    var position: Vector
    var velocity: Vector
    
    mutating func update(timestep: Double) {
        position += velocity * timestep
        position.x.formTruncatingRemainder(dividingBy: 8) // todo
        position.y.formTruncatingRemainder(dividingBy: 8) // todo
    }
}
```

## Larger Bitmap

15:14 The player's speed is reasonable, but its movement is rather jagged. Our game updates with 60 frames per second, but the player only jumps ahead once per second, so what's going on? The problem lies in the output resolution.

15:37 The size of the bitmap that makes up our virtual screen is 8-by-8 pixels, and we can't draw partial pixels. Although the player is moving across the screen gradually, we're only updating the display every time it has moved an entire pixel.

15:53 But there's no reason for our output resolution to match the game world's resolution, so we can increase the bitmap's size in order to show more detail in the player's movement:

```swift
class ViewController: UIViewController {
    // ...
    
    @objc func update(_ displayLink: CADisplayLink) {
        var renderer = Renderer(width: 256, height: 256)
        // ...
    }
}
```

```swift
struct Renderer {
    var bitmap: Bitmap
    init(width: Int, height: Int) {
        bitmap = Bitmap(width: width, height: height, color: .white)
    }
    
    // ...
}
```

17:37 There's now a mismatch between the bitmap size — i.e. 256-by-256 pixels — and the world size — 8-by-8 units. In order to draw the player in the bitmap, we need to apply the difference in scale to its position:

```swift
struct Renderer {
    // ...
    
    mutating func draw(player: Player) {
        let worldWidth = 8.0
        let worldHeight = 8.0
        let scale = Double(bitmap.width) / worldWidth
        bitmap[Int(player.position.x * scale), Int(player.position.y * scale)] = Color.blue
    }
}
```

For the sake of brevity, we're assuming both the world and the bitmap are square, so we can apply the same scale to both width and height.

19:16 The player now moves more smoothly, but it's hard to see because the player consists of only one pixel. Up until now, this made sense because we were drawing pretty huge pixels, but for the much larger display, we need to define the player's size and draw it as a rectangle instead of as a single pixel.

## Rect

20:16 We first need to define a rectangle type: `Rect`. Considering our drawing algorithm, it'll be convenient if the rect is defined by its top-left and bottom-right coordinates:

```swift
struct Rect {
    var min: Vector
    var max: Vector
}
```

20:59 Then we write a mutating method on `Bitmap` that fills a given rect with a color. The fancy term for this process is rasterizing: we'll identify the pixels in the bitmap that are covered by the rectangle. 

And we want to do this in a way that most efficiently accesses the memory storing the pixel array. Since our bitmap type is laid out in rows, we first loop over the rectangle's rows and then we loop over each row's pixels, setting the rect's pixels to the given color:

```swift
extension Bitmap {
    mutating func fill(rect: Rect, color: Color) {
        for y in Int(rect.min.y)..<Int(rect.max.y) {
            for x in Int(rect.min.x)..<Int(rect.max.x) {
                self[x, y] = color
            }
        }
    }
}
```

We don't need to worry about how the rect intersects with the bitmap here, because the bitmap's subscript setter already guards against accessing out-of-bounds pixels.

## Player's Rect

23:16 Now we can define a rectangle for the player. Assuming the player's `position` points to its center, we can easily calculate the rect by defining a constant `radius`:

```swift
struct Player {
    var position: Vector
    var velocity: Vector
    let radius: Double = 0.5
    
    mutating func update(timestep: Double) {
        // ...
    }
    
    var rect: Rect {
        let half = Vector(x: radius, y: radius)
        return Rect(min: position - half, max: position + half)
    }
}
```

25:31 In the renderer, we draw the player by applying the output scale to its rect and filling the scaled rect in the bitmap:

```swift
struct Renderer {
    // ...
    
    mutating func draw(player: Player) {
        let worldWidth = 8.0
        let worldHeight = 8.0
        let scale = Double(bitmap.width) / worldWidth
        bitmap.fill(rect: player.rect * scale, color: .blue)
    }
}
```

27:48 When running the app, the player is now drawn as a rectangle and it moves rather smoothly. We have to accept the small amount of stutter left, because this is a result of running our app in the simulator, and there aren't any optimizations in place for our custom drawing code.

28:14 We've further separated our drawing code (i.e. the view) from the game's model. This gives us more flexibility for adding functionality without having to constantly think about how things should be drawn. More next week!
