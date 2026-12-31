00:06 [Last time](https://talk.objc.io/episodes/S01E185-setting-the-player-in-motion), we worked on drawing the player as well as setting up the `Player` model itself. But in order to give the player a world to move around in, we have to write more model code to represent a maze.

00:31 In Wolfenstein 3D, the maze was defined as a grid, with every tile being either a wall or not a wall. We can adopt this model for our game as well:

```swift
enum Tile {
    case nothing
    case wall
}
```

01:08 We define our maze as a tile map. Just like the `Bitmap` type we wrote earlier, a tile map is a two-dimensional grid. So we can use more or less the same structure for `Tilemap`:

```swift
struct Tilemap {
    let width: Int
    let tiles: [Tile]
}
```

01:42 We don't want to manually code a tile map, but rather load it from a JSON file like this one, where the `1`s in the `tiles` array are walls and the `0`s are not-walls:

```json
{
    "width": 8,
    "tiles": [
        1, 1, 1, 1, 1, 1, 1, 1,
        1, 0, 0, 1, 0, 0, 0, 1,
        1, 0, 0, 1, 0, 0, 0, 1,
        1, 0, 0, 0, 0, 0, 0, 1,
        1, 0, 0, 1, 1, 1, 0, 1,
        1, 0, 0, 1, 0, 0, 0, 1,
        1, 0, 0, 1, 0, 0, 0, 1,
        1, 1, 1, 1, 1, 1, 1, 1
    ]
}
```

02:05 The JSON data already matches up with our model — we just need to make both `Tile` and `Tilemap` conform to `Decodable`. And just to be safe, we make the raw values of `Tile`'s cases explicit:

```swift
enum Tile: Int, Decodable {
    case nothing = 0
    case wall = 1
}

struct Tilemap: Decodable {
    let width: Int
    let tiles: [Tile]
}
```

## World

02:38 We'll need to pass a `Tilemap` — along with the `Player` — to the renderer, so it makes sense to bundle these two up in a `World` struct:

```swift
struct World {
    var player: Player
    var map: Tilemap
}
```

03:25 In the view controller, we load the tile map from our JSON file. This file is under our control, so we confidently force-unwrap various steps in the loading process. We then use the loaded tile map to construct a `World`:

```swift
func loadMap() -> Tilemap {
    let url = Bundle.main.url(forResource: "map", withExtension: "json")!
    let data = try! Data(contentsOf: url)
    return try! JSONDecoder().decode(Tilemap.self, from: data)
}

class ViewController: UIViewController {
    // ...
    var world = World(player: Player(position: Vector(x: 4, y: 4), velocity: Vector(x: 1, y: 1)), map: loadMap())
    // ...
}
```

05:51 Each time the display link calls us, we update the world, which in turn delegates the update to the player:

```swift
class ViewController: UIViewController {
    // ...
    
    var world = World(player: Player(position: Vector(x: 4, y: 4), velocity: Vector(x: 1, y: 1)), map: loadMap())
    var previousTime: Double = CACurrentMediaTime()
    
    @objc func update(_ displayLink: CADisplayLink) {
        var renderer = Renderer(width: 256, height: 256)
        let timestep = displayLink.timestamp - previousTime
        world.update(timestep: timestep)
        renderer.draw(world: world)
        previousTime = displayLink.timestamp
        imageView.image = UIImage(bitmap: renderer.bitmap)
    }
}
```

```swift
struct World {
    var player: Player
    var map: Tilemap
    
    mutating func update(timestep: Double) {
        player.update(timestep: timestep)
    }
}
```

06:51 And we need to update `Renderer` to render the world instead of the player:

```swift
struct Renderer {
    // ...
    mutating func draw(world: World) {
        let worldWidth = 8.0
        let scale = Double(bitmap.width) / worldWidth
        bitmap.fill(rect: world.player.rect * scale, color: .blue)
    }
}
```

07:21 Unlike the updating mechanism, we've chosen to keep all drawing code inside the renderer. Although there's some elegance to each model being able to draw itself, we prefer a separation of concerns; therefore, we don't mix drawing logic in with the model.

## Drawing the Map

08:16 The map now gets loaded, so our next step is to draw it. Let's initially make our bitmap black and then loop over the tiles to paint all wall tiles white.

09:40 For this looping, we need some missing pieces on `Tilemap` — i.e. a `height` property and a subscript. The subscript only needs a getter because we will never mutate a tile map:

```swift
struct Tilemap: Decodable {
    let width: Int
    let tiles: [Tile]
    
    subscript(x: Int, y: Int) -> Tile {
        tiles[y*width + x]
    }
    
    var height: Int {
        tiles.count / width
    }
}
```

10:50 Now we can loop over tiles, construct a rect for each wall tile, and fill that rect in the bitmap — again taking `scale` into account in order to convert world units to bitmap pixels:

```swift
struct Renderer {
    var bitmap: Bitmap
    // ...
    
    mutating func draw(world: World) {
        let worldWidth = 8.0
        let scale = Double(bitmap.width) / worldWidth
        
        for y in 0..<world.map.height {
            for x in 0..<world.map.width {
                guard world.map[x, y] == .wall else { continue }
                let min = Vector(x: Double(x) * scale, y: Double(y) * scale)
                let rect = Rect(
                    min: min,
                    max: min + Vector(x: scale, y: scale)
                )
                bitmap.fill(rect: rect, color: .white)
            }
        }
        
        bitmap.fill(rect: world.player.rect * scale, color: .blue)
    }
}
```

13:03 We run the app and we can now see the walls of our maze.

13:15 Later on, we might want to add more types of wall — for example, to have some texture variations — so to prepare for this, we can write a computed property on `Tile` that returns whether or not a tile is a wall. By checking this property, the renderer doesn't need to know about specific wall types yet:

```swift
extension Tile {
    var isWall: Bool {
        switch self {
            case .wall: return true
            case .nothing: return false
        }
    }
}
```

```swift
// ...
guard world.map[x, y].isWall else { continue }
// ...
```

## Joystick

14:29 Next, we can work on controls to move and steer the player. We'll use a pan gesture recognizer to allow the user to touch down anywhere on the screen and move their finger like a virtual joystick.

15:28 We add the gesture recognizer to the view controller's view:

```swift
class ViewController: UIViewController {
    let imageView = UIImageView()
    let panRecognizer = UIPanGestureRecognizer()

    override func viewDidLoad() {
        super.viewDidLoad()
        setUpImageView()
        view.addGestureRecognizer(panRecognizer)

        // ...
    }
}
```

15:55 We usually set up a gesture recognizer with a target and a selector. But we're using a different system now. Instead of responding to an event-based interaction, we have a run loop that updates the screen at every frame, and within this updating process, we'll sample the gesture recognizer to get the user's current input.

16:32 In the `update` method, we read out the joystick's current translation and pass it on to the game world as user input:

```swift
class ViewController: UIViewController {
    let imageView = UIImageView()
    let panRecognizer = UIPanGestureRecognizer()

    // ...
    
    var joystickVector: Vector {

    }
    
    @objc func update(_ displayLink: CADisplayLink) {
        var renderer = Renderer(width: 256, height: 256)
        let timestep = displayLink.timestamp - previousTime
        world.update(timestep: timestep, input: joystickVector)
        renderer.draw(world: world)
        previousTime = displayLink.timestamp
        imageView.image = UIImage(bitmap: renderer.bitmap)
    }
}
```

17:28 We construct the joystick vector by reading the pan gesture's `translation` value — i.e. how far the gesture has moved from its original location — and converting it into a `Vector`:

```swift
class ViewController: UIViewController {
    // ...
    var joystickVector: Vector {
        let translation = panRecognizer.translation(in: view)
        return Vector(x: Double(translation.x), y: Double(translation.y))
    }
    // ...
}
```

18:59 Then we update both `World` and `Player` to take the input into account:

```swift
struct World {
    var player: Player
    var map: Tilemap
    
    mutating func update(timestep: Double, input: Vector) {
        player.update(timestep: timestep, input: input)
    }
}
```

```swift
struct Player {
    var position: Vector
    var velocity: Vector
    let radius: Double = 0.5
    
    mutating func update(timestep: Double, input: Vector) {
        velocity = input
        position += velocity * timestep
        position.x.formTruncatingRemainder(dividingBy: 8) // todo
        position.y.formTruncatingRemainder(dividingBy: 8) // todo
    }
    
    var rect: Rect {
        let half = Vector(x: radius, y: radius)
        return Rect(min: position - half, max: position + half)
    }
}
```

19:51 And where we create the player, we set its initial velocity to zero:

```swift
class ViewController: UIViewController {
    // ...
    var world = World(player: Player(position: Vector(x: 4, y: 4), velocity: Vector(x: 0, y: 0)), map: loadMap())
    // ...
}
```

20:06 We run the app and we try out our joystick. It works, but the player moves very quickly, making it hard to control.

## Finetuning the Joystick

20:15 Instead of screen pixels — which is what the gesture's translation returns — we want to move the player in world units per second. So we need to scale down the joystick vector before passing it to the game model. 

20:54 It's a matter of playing around until we find the factor that feels right. In the end, we divide the vector by 40, which effectively means that the radius of our virtual joystick is 40 points on the iPhone screen:

```swift
class ViewController: UIViewController {
    // ...
    var joystickVector: Vector {
        let translation = panRecognizer.translation(in: view)
        return Vector(x: Double(translation.x), y: Double(translation.y)) / 40
    }
    // ...
}
```

21:32 The player's response to our input now feels better — like we're more in control. But unlike with a physical joystick, we can endlessly move the virtual one until we hit the screen's edge, so in the future we might also want to think about limiting the input vector to a certain radius.

21:57 Next up: we want to implement collision detection in order to prevent the player from moving through walls.
