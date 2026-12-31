00:06 Today we continue working on Retro Rampage by making the player's movement more fluid and preventing it from walking through walls.

## Limiting the Joystick

00:25 First, we want to make a few refinements to the joystick. Because we haven't capped the joystick, we're able to move the player really fast by moving our finger across the screen. We should limit the user's input for better control over the player.

00:37 We're dividing the pan gesture's translation by 40; this magic number defines the radius of our joystick. This parameter works well when we move our finger up to 40 pixels. When we move beyond that radius, the input vector shouldn't be getting any larger.

01:06 In other words, we need to cap the input vector. The problem is that there's no `min` or `max` function for the `Vector` type. We could write those functions, but it's easier to limit the joystick vector by changing the value that divides the translation.

01:29 We want the value we're dividing the vector by to be the maximum of 40 and its actual length. This normalizes the input vector to a length between zero and one — say the input vector's length is 50. We divide it by that length so that we end up with a vector length of one. 

02:02 Using the Pythagorean theorem, we compute the `length` of a `Vector` by taking the square root of the sum of the two components squared:

```swift
extension Vector {
    var length: Double {
        (x*x + y*y).squareRoot()
    }
}
```

02:34 Now we can use the input vector's length to limit the input:

```swift
class ViewController: UIViewController {
    // ...
    var joystickVector: Vector {
        let translation = panRecognizer.translation(in: view)
        let vector = Vector(x: Double(translation.x), y: Double(translation.y))
        return vector / max(joystickRadius, vector.length)
    }
    // ...
}
```

03:00 When we run the app and move the player, it moves at a maximum speed of one world unit per second. This feels a little slow, so we define an extra parameter on `Player` to give it a speed that works well in our game world:

```swift
struct Player {
    var position: Vector
    var velocity: Vector
    let radius: Double = 0.25
    let speed: Double = 2
    
    mutating func update(timestep: Double, input: Vector) {
        velocity = input * speed
        position += velocity * timestep
        // ...
    }
    
    // ...
}
```

## A More Responsive Joystick

04:07 There's another issue with how the joystick works. Wherever we touch down first is the center of the joystick. If we then move further than the joystick's radius, it's hard to remember where exactly the center point is. So it's pretty difficult to move back in the other direction in a single motion. And since we've capped the input vector, there's no point in moving beyond the joystick's radius.

04:57 What works really well on a touchscreen is to drag the joystick along with the gesture. That way, our gesture never leaves the joystick's radius and we can start to slow down or move backward as soon as we move our finger in the opposite direction.

05:40 Where we calculate the joystick vector, we can update the gesture recognizer's translation in order to retroactively set it to the value it would have had if we never moved outside of the joystick's limits. We do this by applying our normalized translation, which we convert back to a `CGPoint` within the joystick's radius:

```swift
class ViewController: UIViewController {
    // ...
    var joystickVector: Vector {
        let translation = panRecognizer.translation(in: view)
        let vector = Vector(x: Double(translation.x), y: Double(translation.y))
        let result = vector / max(joystickRadius, vector.length)
        panRecognizer.setTranslation(CGPoint(x: result.x * joystickRadius, y: result.y * joystickRadius), in: view)
        return result
    }
    // ...
}
```

07:55 Controlling the player now feels much more responsive because we can move the player back as soon as we pan in the opposite direction without first having to travel with our finger back to the invisible starting point.

## Collision Detection

08:10 Next up is making sure the player stops walking through the walls of our maze. Collision handling is a complicated problem to solve, but we can break it up into two parts: we'll first work on collision detection, and then we'll deal with collision response.

08:42 Collision detection is finding out when the player's rect is intersecting with a wall tile. We add a method on `Player` into which we pass the tile map, and which loops through all tiles that the player is touching to check if any of them is a wall:

```swift
struct Player {
    // ...
    func isIntersecting(_ map: Tilemap) -> Bool {
        let rect = self.rect
        let minX = Int(rect.min.x)
        let minY = Int(rect.min.y)
        let maxX = Int(rect.max.x)
        let maxY = Int(rect.max.y)
        for y in minY...maxY {
            for x in minX...maxX {
                if map[x, y].isWall {
                    return true
                }
            }
        }
        return false
    }
}
```

11:31 This nested for-loop may look expensive, but in practice, it never looks at more than four tiles.

11:42 Now we can check if the player intersects with a wall when we update the world, and if so, decide what we should do about it. The simplest approach is to let the player update, and then check if it's intersecting a wall, and if so, rewind the player's position.

12:48 The nice thing about using value types for our game models is that we can set back a copy of the `Player` from before the update if we need to:

```swift
struct World {
    var player: Player
    var map: Tilemap
    
    mutating func update(timestep: Double, input: Vector) {
        let oldPlayer = player
        player.update(timestep: timestep, input: input)
        if player.isIntersecting(map) {
            player = oldPlayer
        }
    }
}
```

13:17 We update the player's starting position so that it isn't overlapping with any walls when the game launches:

```swift
class ViewController: UIViewController {
    // ...
    var world = World(player: Player(position: Vector(x: 2.5, y: 2.5), velocity: Vector(x: 0, y: 0)), map: loadMap())
    // ...
}
```

13:38 Now we can walk up to a wall and the player stops if we hit the wall. But this behavior doesn't feel very natural, because as soon as we touch a wall, we're not allowed to move at all. Our response to a collision should be more tolerant by partially applying the player's motion in such a way that the player is allowed to bounce off or brush against a wall.

14:29 Before we move on to make our collision response more sophisticated, we give the player a smaller radius so that it will be able to squeeze through an opening of a single tile:

```swift
struct Player {
    var position: Vector
    var velocity: Vector
    let radius: Double = 0.25
    let speed: Double = 2
    
    // ...
}
```

## Collision Response

15:11 We've already built a primitive collision response: we simply undo an update of the player as soon as it collides with a wall. But now we need to figure out exactly how far the player has moved into the wall, which we'll compute as a vector, and we'll use that vector to work out where the player actually needs to end up.

15:40 Therefore, we have to change the `isIntersecting(_:)` method into one that returns a vector if the player's rectangle is indeed intersecting with a wall tile.

16:01 Inside the method, we need to calculate by how much the player's rectangle is overlapping a wall rectangle. For each wall tile, we create a `wallRect` in order to compute an intersection with `playerRect`:

```swift
struct Player {
    // ...    
    func intersection(with map: Tilemap) -> Vector? {
        let playerRect = self.rect
        let minX = Int(playerRect.min.x)
        let minY = Int(playerRect.min.y)
        let maxX = Int(playerRect.max.x)
        let maxY = Int(playerRect.max.y)
        for y in minY...maxY {
            for x in minX...maxX {
                let min = Vector(x: Double(x), y: Double(y))
                let wallRect = Rect(min: min, max: min + Vector(x: 1, y: 1))
                if map[x,y].isWall, let intersection = wallRect.intersection(with: playerRect) {
                    // ...
                }
            }
        }
        // ...
    }
```

18:28 This calls a new method on `Rect` that returns a `Vector?` describing the intersection with another rectangle. And in order to turn an overlap into a vector, we'll assume that the side of the shortest overlap is the side the other rectangle is coming from. 

We first calculate the overlap on each of the four sides of the rectangle. If we then find that there is an intersection, we return the shortest of the four vectors:

```swift
extension Rect {
    func intersection(with other: Rect) -> Vector? {
        let left = Vector(x: max.x - other.min.x, y: 0)
        if left.x <= 0 { return nil }
        let right = Vector(x: min.x - other.max.x, y: 0)
        if right.x >= 0 { return nil}
        let top = Vector(x: 0, y: max.y - other.min.y)
        if top.y <= 0 { return nil }
        let bottom = Vector(x: 0, y: min.y - other.max.y)
        if bottom.y >= 0 { return nil }
        return [left, right, top, bottom].sorted(by: { $0.length < $1.length }).first
    }
}
```

22:40 If the result from the above method is some `Vector`, it means that the player is intersecting the wall tile. But the player can actually be intersecting multiple walls, and as it turns out for our use case, we need to find the largest of these intersections in order to correctly adjust the player's position. So instead of exiting when we find the first intersection, we collect all the intersections and return the largest one:

```swift
struct Player {
    // ...
    func intersection(with map: Tilemap) -> Vector? {
        let playerRect = self.rect
        let minX = Int(playerRect.min.x)
        let minY = Int(playerRect.min.y)
        let maxX = Int(playerRect.max.x)
        let maxY = Int(playerRect.max.y)
        var largestIntersection: Vector? = nil
        for y in minY...maxY {
            for x in minX...maxX {
                let min = Vector(x: Double(x), y: Double(y))
                let wallRect = Rect(min: min, max: min + Vector(x: 1, y: 1))
                if map[x,y].isWall, let intersection = wallRect.intersection(with: playerRect) {
                    if intersection.length > (largestIntersection?.length ?? 0) {
                        largestIntersection = intersection
                    }
                }
            }
        }
        return largestIntersection
    }
}
```

24:29 Then, instead of completely resetting the player, we use the intersection vector to modify the player's position so that we undo the intersection with the wall:

```swift
struct World {
    var player: Player
    var map: Tilemap
    
    mutating func update(timestep: Double, input: Vector) {
        player.update(timestep: timestep, input: input)
        if let intersection = player.intersection(with: map) {
            player.position += intersection
        }
    }
}
```

25:24 Now when we hit a wall, the player slides along the wall instead of stopping completely. But when we move the player into a corner, we see a glitch where the player is moved from one wall to the other and back. This happens because we're only dealing with the largest intersection with a wall tile. By turning the if-let into a while-let, we keep detecting and handling collisions until the player doesn't intersect with any walls:

```swift
struct World {
    var player: Player
    var map: Tilemap
    
    mutating func update(timestep: Double, input: Vector) {
        player.update(timestep: timestep, input: input)
        while let intersection = player.intersection(with: map) {
            player.position += intersection
        }
    }
}
```

26:32 The player can now slide along a wall and ends up neatly tucked into a corner if it hits two wall tiles. That means we've already got a well-working 2D game: we can move the player through a maze without walking through walls. In the next episode, we'll make the jump into 3D.
