00:06 In the [previous episode](https://talk.objc.io/episodes/S01E129-building-the-graph-part-1), we started building the graph we need for routing over our running tracks, but we left some problems to solve.

When we added a visualization of how the graph is connected, we noticed that each individual track is a closed loop with its end connected to its start, but the tracks still aren't connected to each other.

## Zooming In On the Problem

00:47 By zooming in, it becomes clear that the points tracks seem to share aren't actually the exact same coordinates; they're just so close together that it looks like the tracks are connected. When we add each track point to the graph, we should look for a close enough point that's already in the graph that we can use instead.

01:27 To be more precise, we're going to check if any line segment of the graph is within a certain distance of the point we want to add. If we find such a line segment, we'll use a point on that line segment instead. The vector math operations we wrote in [episode #128](https://talk.objc.io/episodes/S01E128-shortest-distance-from-point-to-line) are going to help us out now.

01:52 In the `buildGraph` function, we looped over the tracks and naively constructed edges from all of the tracks' points:

```swift
func buildGraph(tracks: [Track]) -> Graph {
    var result = Graph()
    for track in tracks {
        for (from, to) in zip(track.coordinates, track.coordinates.dropFirst() + [track.coordinates[0]]) {
            result.addEdge(from: from.coordinate, to: to.coordinate)
        }
    }
    return result
}
```

## Finding Close Points

02:22 This is where we have to tweak the coordinates in order to connect the tracks to each other. We write a function that looks for a close enough point to use instead of the passed-in coordinate. If there's no point nearby, it returns the original coordinate:

```swift
extension Graph {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        // ...
    }
}
```

03:25 We first look at all line segments in the graph and find the one that's closest. We collect all segments in one flat array by using `flatMap` on the edges dictionary.

As a side note, we won't worry about performance yet, because we want to focus on writing the algorithm in an understandable way first. Later, we'll come back and optimize this code:

```swift
extension Graph {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        let segments = edges.flatMap { sourceDests in
            sourceDests.value.map { dest in
                (sourceDests.key, dest.coordinate)
            }
        }
        // ...
    }
}
```

05:58 We now have to find the line segment that's closest. We compute each segment's distance to the coordinate we're adding before calling `min` to find the shortest distance:

```swift
extension Graph {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        let segments = edges.flatMap { sourceDests in
            sourceDests.value.map { dest in
                (sourceDests.key, dest.coordinate)
            }
        }
        let distances = segments.map { seg in
            (seg, coord.distance(to: seg))
        }
        // ...
    }
}
```

07:22 We don't have a `distance(to:)` method on `Coordinate` yet, but we already got close last time when we conformed `CLLocationCoordinate2D` to `Vector2`. It turns out that we don't need that conformance, so we can reuse the code for `Coordinate` instead. And we need to fix one detail: we mistakenly used the vector's `x` as `latitude` and `y` as `longitude` in the initializer, but these values should be swapped:

```swift
extension Coordinate: Vector2 {
    var x: Double { return longitude }
    var y: Double { return latitude }

    typealias Component = Double

    init(x: Component, y: Component) {
        self.init(latitude: y, longitude: x)
    }
}
```

08:44 By conforming `Coordinate` to `Vector2`, we get access to the `closestPoint(on:)` method, which we use to find the closest point on a line. Then we calculate the distance to that closest point:

```swift
extension Coordinate {
    func distance(to: (Coordinate, Coordinate)) -> CLLocationDistance {
        return distance(to: closestPoint(on: to))
    }
}
```

09:15 Now that we have an array of tuples of segments and their distances, we can select the segment with the shortest distance using `min(by:)`:

```swift
extension Graph {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        let segments = edges.flatMap { sourceDests in
            sourceDests.value.map { dest in
                (sourceDests.key, dest.coordinate)
            }
        }
        let distances = segments.map { seg in
            (seg, distance: coord.distance(to: seg))
        }
        let (segment, distance) = distances.min(by: { $0.distance < $1.distance })
        // ...
    }
}
```

09:57 We add a check that the graph has edges to the beginning of the function, because if there aren't yet any edges, we can simply return the original coordinate. After we pass this check, we can force-unwrap the result from `min(by:)`:

```swift
extension Graph {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        guard !edges.isEmpty else { return coord }
        // ...
        let distances = segments.map { seg in
            (seg, distance: coord.distance(to: seg))
        }
        let (segment, distance) = distances.min(by: { $0.distance < $1.distance })!
        // ...
    }
}
```

10:37 If the distance of the closest segment is below a certain value, epsilon, we can return a point on that segment. Otherwise, we return the original coordinate:

```swift
extension Graph {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        // ...
        if distance < epsilon {
            return // todo
        } else {
            return coord
        }
    }
}
```

11:01 The question is, which point on the found line segment do we return? Ideally, we return the closest point on the segment, but that point isn't necessarily part of the graph yet. So for now, we'll just pick the first point of the line segment:

```swift
extension Graph {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        // ...
        if distance < epsilon {
            return segment.0 // todo return closest point on segment (and add to the graph)
        } else {
            return coord
        }
    }
}
```

11:54 We still have to test which value for epsilon works well with the source data, but we estimate seven meters to be a good margin of error:

```swift
extension Graph {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        let epsilon = 7 as CLLocationDistance
        // ...
    }
}
```

12:21 In the `buildGraph` method, we can now use the graph's `closeEnough` method for both endpoints of the edge we're adding:

```swift
func buildGraph(tracks: [Track]) -> Graph {
    var result = Graph()
    for track in tracks {
        for (from, to) in zip(track.coordinates, track.coordinates.dropFirst() + [track.coordinates[0]]) {
            result.addEdge(from: result.closeEnough(to: from.coordinate), to: result.closeEnough(to: to.coordinate))
        }
    }
    return result
}
```

13:11 We run the app and hope to see the graph being drawn from a random point, but we get a very weird result. It looks like there's a connection between every two points in the graph.

## Fixing Issues

13:55 As we build the graph and add each track's points, we ask the graph for a close enough point. But it's very likely that the previous point from the track we just added is close enough, and that's not the effect we're looking for. We should only consider the existing points from other graphs, so, in each track iteration, we should use a "static" copy of the graph to find close enough points from the other tracks:

```swift
func buildGraph(tracks: [Track]) -> Graph {
    var result = Graph()
    for track in tracks {
        let copy = result
        for (from, to) in zip(track.coordinates, track.coordinates.dropFirst() + [track.coordinates[0]]) {
            result.addEdge(from: copy.closeEnough(to: from.coordinate), to: copy.closeEnough(to: to.coordinate))
        }
    }
    return result
}
```

14:52 That changes the result, but it's still not correct. Another issue in our code has to do with how we calculate the distance between a point and a line.

The lambda value defines where on the given line the closest point lies. If lambda is zero, it means the closest point is the beginning of the line segment, and if it's one, then the closest point is the end of the line segment. What we didn't yet do is clamp lambda to zero and one, so we're actually calculating the distance from point A to an infinite line through B and C, instead of the distance to the line segment that's limited by B and C as endpoints.

16:04 We fix it by limiting lambda to a value between zero and one:

```swift
extension Vector2 where Component: FloatingPoint {
    func closestPoint(on lineSegment: (Self, Self)) -> Self {
        let s1 = lineSegment.0
        let s2 = lineSegment.1 - s1
        let p = self - s1
        let lambda = s2.dot(p) / s2.dot(s2)
        let clamped = min(1, max(0, lambda))
        return s1 + clamped * s2
    }
}
```

## Performance

17:00 We run the app and see that the graph is now being drawn correctly. The black line starts at a random point, and it follows along the graph while branching out in all directions when it encounters a fork in the road. We definitely have connections between our tracks now.

17:09 But we can also see that the visualization starts to slow down as more and more of the graph is being drawn, because we're adding thousands of line overlays to the map view. The building of the graph itself isn't very efficient either, and we're still only using a small selection of the tracks.

17:31 Theoretically, we could now take two random points on the graph and look for the shortest route between them. But before we get to that, we should look at how we can optimize the performance. Next time, we'll profile the graph building and see what we can do to improve it.
