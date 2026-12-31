00:06 Today we'll make our graph-building code from [last week](https://talk.objc.io/episodes/S01E130-building-the-graph-part-2) more efficient. It takes a long time to build a graph from our running tracks, and we're not even using all the tracks yet.

## Measuring Execution Time

00:57 We first want to measure the performance of the current version of our code. We've prepared a helper function that takes a label and a closure, and it measures the time it takes to execute the closure:

```swift
let graph = measure("build graph", { buildGraph(tracks: tracks) })
```

01:24 When the graph building is done, the measured time is printed to the console: 5.8 seconds. That's pretty slow, especially when we consider that we still have to add many more tracks to the graph. The main reason for this slow performance is that each time we add a line segment to the graph, we look at every other segment already in the graph. So, as the graph grows, our current algorithm takes up exponentially more time.

## Pulling Out Data Transformation

02:11 There are a couple of things we can do better. The first has to do with how our data is structured. For each point of each track we add to the graph, we're calling the graph's `closeEnough(to:)` method. In this method, we build an array of all segments, and we map over this array to calculate the distance from a coordinate to each segment:

```swift
extension Graph {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        // ...
        let segments = edges.flatMap { sourceDests in
            sourceDests.value.map { dest in
                (sourceDests.key, dest.coordinate)
            }
        }
        let mapped = segments.map { seg in
            (seg, distance: coord.distance(to: seg))
        }
        // ...
    }
}
```

03:14 It's a bad idea to build the array of segments within this inner function. So our first step is to pull this out into a computed property on `Graph`:

```swift
typealias Segment = (Coordinate, Coordinate)

extension Graph {
    var allSegments: [Segment] {
        return edges.flatMap { sourceDests in
            sourceDests.value.map { dest in
                (sourceDests.key, dest.coordinate)
            }
        }
    }
}
```

04:00 Then we move the `closeEnough` method to work on an array of segments:

```swift
extension Array where Element == Segment {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        let epsilon = 7 as CLLocationDistance
        guard !self.isEmpty else { return coord }
        let mapped = self.map { seg in
            (seg, distance: coord.distance(to: seg))
        }
        let (segment, distance) = mapped.min(by: { $0.distance < $1.distance })!
        if distance < epsilon {
            return segment.0 // todo return closest point on segment (and add to the graph)
        } else {
            return coord
        }
    }
}
```

04:37 In the `buildGraph` function, we can now take the segments array from the graph and work with it both times we need a close enough point:

```swift
func buildGraph(tracks: [Track]) -> Graph {
    var result = Graph()
    for track in tracks {
        let segments = result.allSegments
        for (from, to) in zip(track.coordinates, track.coordinates.dropFirst() + [track.coordinates[0]]) {
            result.addEdge(from: segments.closeEnough(to: from.coordinate), to: segments.closeEnough(to: to.coordinate))
        }
    }
    return result
}
```

05:04 By first transforming the data of our graph into an array of segments, and then reusing this static array when we work with it, we almost half the execution time: from 5.8 seconds down to 3.1 seconds.

## Filtering by Bounding Boxes

05:29 Next, we want to limit the number of line segments to look at for each point added to the graph. We want to do so by storing a bounding box with each line segment and using the box to filter the segments by whether or not they're within range of a track or a point.

05:35 We add a type alias, `SegmentAndBox`, for the tuple of a segment and its bounding box. We use `MKMapRect` as the box's type, in order to save some time converting from and to a custom type:

```swift
import MapKit
typealias Segment = (Coordinate, Coordinate)
typealias SegmentAndBox = (segment: Segment, box: MKMapRect)
```

06:47 We change the `allSegments` property to return an array of `SegmentAndBox`. To create the segment's rect, we first make zero-size rects from the two endpoints, and then we call `union` to construct a rect that encloses both points:

```swift
extension Graph {
    var allSegments: [SegmentAndBox] {
        return edges.flatMap { sourceDests in
            sourceDests.value.map { dest in
                let segment = (sourceDests.key, dest.coordinate)
                let rect1 = MKMapRect(origin: MKMapPoint(CLLocationCoordinate2D(segment.0)), size: .init())
                let rect2 = MKMapRect(origin: MKMapPoint(CLLocationCoordinate2D(segment.1)), size: .init())
                let rect = rect1.union(rect2)
                return (segment, expanded)
            }
        }
    }
}
```

09:04 The two points of the line segment are now on opposite corners of the segment's bounding box. 

Our goal is to find the closest segments by checking which line segments' rects intersect with the track point we're adding, because finding intersections is very cheap. If we expand the line segments' bounding boxes by our margin of error, then we no longer have to calculate any distances in order to find "close enough" line segments.

10:08 We expand each segment's bounding box by calling `inset(by:)` with a negative amount of map points. To get this amount, we have to convert our margin of error, epsilon, which is in meters. MapKit gives us the conversion factor based on the latitude of the segment's first coordinate:

```swift
fileprivate let epsilon = 7 as CLLocationDistance

extension Graph {
    var allSegments: [SegmentAndBox] {
        guard !edges.isEmpty else { return [] }
        let mapPointsPerMeter = MKMapPointsPerMeterAtLatitude(edges.first!.key.latitude)
        let inset = mapPointsPerMeter * epsilon
        return edges.flatMap { sourceDests in
            sourceDests.value.map { dest in
                // ...
                let rect = rect1.union(rect2)
                let expanded = rect.insetBy(dx: -inset, dy: -inset)
                return (segment, expanded)
            }
        }
    }
    
}
```

12:50 We have to update the `closeEnough` method to work on arrays of `SegmentAndBox`:

```swift
extension Array where Element == SegmentAndBox {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        let mapPoint = MKMapPoint(CLLocationCoordinate2D(coord))
        let mapped = self.filter { seg in
            seg.box.contains(mapPoint)
        }.map { seg in
            (seg, distance: coord.distance(to: seg.segment))
        }
        if let (segment, distance) = mapped.min(by: { $0.distance < $1.distance }), distance < epsilon {
            return segment.segment.0 // todo return closest point on segment (and add to the graph)
        } else {
            return coord
        }
    }
}
```

13:33 Now we can use the stored bounding boxes around the graph's edges to filter out all edges that aren't overlapping with the track that's being added to the graph. 

We already have some code in our view controller that constructs a bounding box around a track by first creating a polygon of the track's coordinates:

```swift
let coords = track.clCoordinates
let polygon = MKPolygon(coordinates: coords, count: coords.count)
let rect = polygon.boundingMapRect
```

15:14 We filter the `allSegments` array to include the segments whose bounding box intersects with the track's bounding box:

```swift
func buildGraph(tracks: [Track]) -> Graph {
    var result = Graph()
    for track in tracks {
        let coords = track.clCoordinates
        let polygon = MKPolygon(coordinates: coords, count: coords.count)
        let rect = polygon.boundingMapRect
        let segments = result.allSegments.filter {
            $0.box.intersects(rect)
        }
        // ...
    }
    return result
}
```

15:41 The time it takes to build our graph just dropped down to 0.77 seconds — that's almost an order of magnitude faster than how long it took at the start of the episode. Let's take one more step before we include the rest of the tracks in our graph.

## Filtering Segments Close to a Single Point

16:17 We're filtering out all line segments that don't intersect with the track we're working on, and we can use the same trick when we're working on a single point in the `closeEnough(to:)` method.

17:20 We create an `MKMapPoint` from the coordinate and filter out the line segments whose bounding box doesn't contain this point. We move the guard statement to after the filtering, because we need to check that the filtered segments array isn't empty:

```swift
extension Array where Element == SegmentAndBox {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        let mapPoint = MKMapPoint(CLLocationCoordinate2D(coord))
        let mapped = self.filter { seg in
            seg.box.contains(mapPoint)
        }.map { seg in
            (seg, distance: coord.distance(to: seg.segment))
        }
        guard !self.isEmpty else { return coord }
        let (segment, distance) = mapped.min(by: { $0.distance < $1.distance })!
        if distance < epsilon {
            return segment.segment.0 // todo return closest point on segment (and add to the graph)
        } else {
            return coord
        }
    }
}
```

18:18 When we run the app, we see that we build our graph in just 0.18 seconds, so we're now confident about building a graph from all the running tracks.

18:43 Before we do that, we want to rewrite the `isEmpty` check. If we change the guard statement into an if-let, we don't have to force-unwrap the result of `min(by:)`:

```swift
extension Array where Element == SegmentAndBox {
    func closeEnough(to coord: Coordinate) -> Coordinate {
        // ...
        if let (segment, distance) = mapped.min(by: { $0.distance < $1.distance }), distance < epsilon {
            return segment.segment.0 // ...
        } else {
            return coord
        }
    }
}
```

## Adding All Tracks

19:05 In the view controller, we remove the filtering of the tracks so that we add all of them to the graph:

```swift
let tracks = Track.load()
```

19:25 We run the app and we see all tracks rendered on the map again. And the building of this complete graph takes seven seconds. When we tried this before today's optimizations, it took around five minutes, so we've made a big improvement.

19:51 We can see the black lines slowly drawing the entire graph, starting at a random point and finding every connected edge from there. The bottleneck of this visualization is MapKit, which makes sense, because we're adding a huge amount of `MKPolyLine` overlays.

20:08 Now that we have a connected graph from our entire network of tracks, we can think about the next step: implementing a shortest-path algorithm. That should be fun!
