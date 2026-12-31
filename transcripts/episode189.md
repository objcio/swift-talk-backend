00:06 Today, we'll take [last week](https://talk.objc.io/episodes/S01E188-line-drawing)'s visualization of the player's direction one step further and implement ray casting. Our first use case for ray casting is to draw the line representing the player's direction until it hits a wall.

## Ray

00:51 Let's create a `Ray` type that encapsulates a starting position and a direction:

```swift
struct Ray {
    var origin: Vector
    var direction: Vector
}
```

01:51 We'll create a ray from the player's position and direction, with which we need to do a hit test against the map. In the `Tilemap` struct, we add a `hitTest` method that takes a ray and returns a `Vector` for the position at which a hit is found. Since we're working with a closed map, every ray will hit a wall. Therefore, this method returns a non-optional value:

```swift
extension Tilemap {
    func hitTest(_ ray: Ray) -> Vector {
        
    }
}
```

## A Single Tile

02:33 The easiest way to look at this problem is to first only consider the tile in which the ray originates. We then only need to figure out where the ray hits the edge of that tile. Later on, we can extend this to multiple tiles.

02:54 So the question is: where does the ray we're casting exit the tile we're standing in? In order to find this location, we need to know the distance to the edge of the tile. We compute the horizontal distance to the left or right edge, along with the vertical distance to the top or bottom edge of the tile:

```swift
extension Tilemap {
    func hitTest(_ ray: Ray) -> Vector {
        var edgeDistanceX: Double
        var edgeDistanceY: Double
        
        if ray.direction.x > 0 {
            edgeDistanceX = ray.origin.x.rounded(.up) - ray.origin.x
        } else {
            edgeDistanceX = ray.origin.x.rounded(.down) - ray.origin.x
        }
        if ray.direction.y > 0 {
            edgeDistanceY = ray.origin.y.rounded(.up) - ray.origin.y
        } else {
            edgeDistanceY = ray.origin.y.rounded(.down) - ray.origin.y
        }
        

    }
}       
```

05:28 The ray intersects the horizontal or vertical edge first depending on both the ray's origin and its direction. In order to find the nearest edge, we compare the vectors from the origin to the horizontal and vertical edges. By adding the shortest vector to the ray's origin, we find the point at which the ray crosses through the edge of the tile, and we return that point:

```swift
extension Tilemap {
    func hitTest(_ ray: Ray) -> Vector {
        var edgeDistanceX: Double
        var edgeDistanceY: Double
        
        if ray.direction.x > 0 {
            edgeDistanceX = ray.origin.x.rounded(.down) + 1 - ray.origin.x
        } else {
            edgeDistanceX = ray.origin.x.rounded(.up) - 1 - ray.origin.x
        }
        if ray.direction.y > 0 {
            edgeDistanceY = ray.origin.y.rounded(.down) + 1 - ray.origin.y
        } else {
            edgeDistanceY = ray.origin.y.rounded(.up) - 1 - ray.origin.y
        }
        
        let slope = ray.direction.x / ray.direction.y
        let horizontalDelta = Vector(x: edgeDistanceX, y: edgeDistanceX / slope)
        let verticalDelta = Vector(x: edgeDistanceY * slope, y: edgeDistanceY)
        if horizontalDelta.length < verticalDelta.length {
            return ray.origin + horizontalDelta
        } else {
            return ray.origin + verticalDelta
        }
    }
}
```

09:29 We're now able to draw a line from the player's position to the next tile it's facing:

```swift
struct Renderer {
    // ...
    mutating func draw(world: World) {
        // ...
        let end = world.map.hitTest(Ray(origin: world.player.position, direction: world.player.direction)) * scale
        bitmap.drawLine(from: world.player.position * scale, to: end, color: .green)
    }
}
```

## Repeating the Process

10:39 We run the game and we see that the line indeed stops after the current tile. This is because we're only finding the point on the first tile edge that the ray crosses. By moving the hit test calculation into a loop that repeats until the next tile is a wall tile, we find the actual hit:

```swift
extension Tilemap {
    func hitTest(_ ray: Ray) -> Vector {
        var position = ray.origin
        repeat {
            var edgeDistanceX: Double
            var edgeDistanceY: Double
            
            if ray.direction.x > 0 {
                edgeDistanceX = position.x.rounded(.down) + 1 - position.x
            } else {
                edgeDistanceX = position.x.rounded(.up) - 1 - position.x
            }
            if ray.direction.y > 0 {
                edgeDistanceY = position.y.rounded(.down) + 1 - position.y
            } else {
                edgeDistanceY = position.y.rounded(.up) - 1 - position.y
            }
            
            let slope = ray.direction.x / ray.direction.y
            let horizontalDelta = Vector(x: edgeDistanceX, y: edgeDistanceX / slope)
            let verticalDelta = Vector(x: edgeDistanceY * slope, y: edgeDistanceY)
            if horizontalDelta.length < verticalDelta.length {
                position += horizontalDelta
            } else {
                position += verticalDelta
            }
        } while // ...
        return position
    }
```

## Hitting a Wall

12:29 After each iteration of this loop, the `position` variable holds a point on the edge of a tile. We have to continue looping as long as the next tile in the direction of the ray is not a wall:

```swift
extension Tilemap {
    func hitTest(_ ray: Ray) -> Vector {
        var position = ray.origin
        repeat {
            // ...
        } while !self.tile(at: position, direction: ray.direction).isWall
        return position
    }
```

14:16 We write a new method on `Tilemap` that returns the tile that a given ray points toward. This method always receives a position on a tile edge, so if the position's x-coordinate is at an integer position, it means we're standing on a vertical tile edge. And vice versa: if the position's y-coordinate is a round number, we're on a horizontal tile edge. Based on this information, along with the ray's direction, we can identify the next tile:

```swift
extension Tilemap {
    func tile(at position: Vector, direction: Vector) -> Tile {
        let x = Int(position.x)
        let y = Int(position.y)
        if position.x.rounded() == position.x {
            return self[direction.x > 0 ? x : x - 1, y]
        } else {
            return self[x, direction.y > 0 ? y : y - 1]
        }
    }
}
```

## Fixing a Bug

17:55 When we run the game, we can no longer move the player because there is (literally) an edge case we haven't considered.

After the first iteration of the hit test loop, we've found a position on the edge of a tile. Then we try to compute the distance to the next tile edge by rounding up if the ray points to the right, but this results in a distance of zero because the current position is itself round. Instead, in order to find the next tile to the right, we should round down and add one to the position:

```swift
extension Tilemap {
    func hitTest(_ ray: Ray) -> Vector {
        var position = ray.origin
        repeat {
            var edgeDistanceX: Double
            var edgeDistanceY: Double
            
            if ray.direction.x > 0 {
                edgeDistanceX = position.x.rounded(.down) + 1 - position.x
            } else {
                edgeDistanceX = position.x.rounded(.up) - 1 - position.x
            }
            if ray.direction.y > 0 {
                edgeDistanceY = position.y.rounded(.down) + 1 - position.y
            } else {
                edgeDistanceY = position.y.rounded(.up) - 1 - position.y
            }
            
            // ...
        } while !self.tile(at: position, direction: ray.direction).isWall
        return position
    }
}
```

19:38 That breaks the infinite loop and now we can move the player around. And we see that the green line is drawn forward from the player's position, all the way to the next wall tile.

## Ready for 3D

20:13 Our game doesn't yet look very 3D, but we've come a long way along the path to doing everything we need in order to render the game in 3D. Casting a ray forward from the player tells us about a single pixel in front of the player. But in order to render a first-person perspective, we need to do this for every pixel of our screen. Let's work on that next week.
