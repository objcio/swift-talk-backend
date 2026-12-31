00:06 It's time to wrap up our series about routing. In the previous episodes, we loaded running tracks from GPX files to build a graph, we implemented tapping on the map to select points in the graph, and we used a flood-fill algorithm to visualize the graph's reachability. Today, we're combining all of the above to implement pathfinding.

00:33 In the current version of the app, we show the running tracks on the map as we build a graph from the tracks in the background. We can tap anywhere near a track and an annotation is added to the closest point on any of the tracks. When the graph is built, we take a random starting point in the graph and we trace all the edges that can be reached from that point.

01:07 We added this visualization to demonstrate that the individual tracks are connected parts of a single graph. Now, we want to change things around and make it so that we can tap to select two (or more) points in the graph, after which point the app will draw the shortest path between the selected points.

## Finding a Path between Tapped Points

01:22 In the view controller, we show a map annotation after a tap by asking the presenter for a point in the graph that's close enough to the tapped coordinate. We'll tweak the presenter's method to return a route based on the tapped points instead:

```swift
@objc func tapped(_ recognizer: UITapGestureRecognizer) {
    let tapLoc = recognizer.location(in: mapView)
    let tapCoord = mapView.convert(tapLoc, toCoordinateFrom: mapView)
    if let shortestPath = presenter.tapped(tapCoord) {
        // todo
    }
}
```

02:11 We update the signature of `tapped(_:)` to return a `[Coordinate]?`. The result value is optional, because we might not yet have a graph or we might not be able to find a path:

```swift
func tapped(_ coord: CLLocationCoordinate2D) -> [Coordinate]? {
    // ...
}
```

02:35 When building a graph from the tracks, we slightly change the tracks' points in order to make connections between the individual tracks. To find the shortest path through the graph, the presenter needs access to the built graph, but we currently just store the running tracks. So we add a property for the graph and we let the view controller assign its built graph to that property:

```swift
struct Presenter {
    private var tracks: [Track:MKPolygon] = [:]
    var graph: Graph?
    
    // ...
}

class ViewController: UIViewController {
    // ...
    override func viewDidLoad() {
        // ...
        DispatchQueue.global(qos: .userInitiated).async {
            let graph = buildGraph(tracks: tracks)
            DispatchQueue.main.async {
                self.presenter.graph = graph
            }
        }
        // ...
    }
    // ...
}
```

03:33 Then, in the presenter's `tapped` method, we can check whether or not we already have a graph:

```swift
func tapped(_ coord: CLLocationCoordinate2D) -> [Coordinate]? {
    guard let g = graph else { return nil }
    
}
```

03:43 If we have a graph, we continue by finding the closest point to the tapped coordinate. For this, we have to convert the tapped `CLLocationCoordinate2D` into a `Coordinate`, which we do using our helper initializer:

```swift
func tapped(_ coord2d: CLLocationCoordinate2D) -> [Coordinate]? {
    guard let g  = graph else { return nil }
    let coord = Coordinate(coord2d)
    let closest = g.edges.keys.map { ($0, distance: $0.distance(to: coord)) }.min(by: { c1, c2 in
        c1.distance < c2.distance
    })!
    
}
```

04:55 In order to construct a path, the presenter has to keep track of the tapped points by appending them to an array. This requires us to mark the `tapped` method as mutating:

```swift
struct Presenter {
    // ...
    var tappedPoints: [Coordinate] = []
    
    mutating func tapped(_ coord2d: CLLocationCoordinate2D) -> [Coordinate]? {
        // ...
        let (closest, _) = g.edges.keys.map { ($0, distance: $0.distance(to: coord)) }.min(by: { c1, c2 in c1.distance < c2.distance })!
        tappedPoints.append(closest)
        
    }
}
```

06:59 If we have at least two tapped points, we can take the last two for finding and returning a path:

```swift
mutating func tapped(_ coord2d: CLLocationCoordinate2D) -> [Coordinate]? {
    guard let g  = graph else { return nil }
    // ...

    if tappedPoints.count >= 2 {
        return g.shortestPath(from: tappedPoints[tappedPoints.endIndex-2], to: tappedPoints[tappedPoints.endIndex-1])
    }
    return nil
}
```

## Shortest Path Algorithm

08:01 The graph's `shortestPath(from:to:)` method is where we implement the pathfinding algorithm. The method takes two coordinates and returns an optional array of coordinates that make up the shortest path between the two passed-in coordinates:

```swift
extension Graph {
    func shortestPath(from: Coordinate, to: Coordinate) -> [Coordinate]? {

    }
}
```

08:31 In our case, we should be able to find a path between any two nodes because we're working with a connected graph, but that might not always be the case in the future. So, instead of assuming or requiring a connected graph, we return an optional result.

We can, however, assert that the source and destination coordinates are indeed nodes in the graph, because if they aren't, it means we've made a mistake elsewhere in the code:

```swift
func shortestPath(from: Coordinate, to: Coordinate) -> [Coordinate]? {
    assert(edges[from] != nil)
    assert(edges[to] != nil)
    
}
```

09:17 We're going to implement [Dijkstra's algorithm](https://en.wikipedia.org/wiki/Dijkstra%27s_algorithm) for finding the shortest path. This is a well-known and widely used algorithm. A few different variations can be found, but the general principle is always the same.

It works by taking the source node, `from`, and all its connected nodes, and putting them in a queue. The queue is then sorted by distance to the source point, and we keep repeating this process with the first node in the queue until we've found the destination node, `to`.

10:39 We need to keep track of the nodes we've already seen, by which we mean that we've taken these nodes out of the queue and we've inspected all their connected nodes:

```swift
var seen: Set<Coordinate> = []
```

11:08 We also need to store distances of seen nodes. Each time we look at a node, we store both its distance to the source point and the previous point from which we reached the node, so that we can build the entire path from source to destination by backtracking from the destination node:

```swift
var distances: [Coordinate:(distance: CLLocationDistance, previous: Coordinate)] = [:]
```

12:21 For our queue, we use an array containing coordinates and their distances to the source point. We create the array with the source point itself as the first element:

```swift
var queue: [(coordinate: Coordinate, distance: CLLocationDistance)] = [(coordinate: from, distance: 0)]
```

## Processing the Queue

12:57 Now we process the queue until it's empty. When we take a coordinate out of the queue, we add it to the set of seen coordinates. Then we have to go through all of the coordinate's connected nodes and add them to the queue if necessary, which we'll do in a bit. 

After we're done with a coordinate, we re-sort the queue from longest to shortest distance. We use a descending order because we're popping elements off the end of the queue and we always have to inspect the coordinate with the shortest distance first:

```swift
while let (coordinate, distance) = queue.popLast() {
    seen.insert(coordinate)
    // ...
    queue.sort { $0.distance > $1.distance }
}
```

It's not very efficient to sort the entire array after appending just a few elements to it. It would be a big optimization to insert items at the correct place in the array — for example, by using a data structure like `SortedArray`, which we discussed in a [number of episodes with Károly Lőrentey](https://talk.objc.io/collections/data-structures).

15:36 Before processing a coordinate from the queue, we check that we haven't already seen it. This is a choice we make: when we process a node, we add all of its connected nodes to the queue without checking if we've already seen them. Instead, we do this check when we take a node out of the queue. Since we keep the queue sorted by distance, we know that we can safely skip a coordinate if we've already seen it:

```swift
while let (coordinate, dist) = queue.popLast() {
    guard !seen.contains(coordinate) else { continue }
    seen.insert(coordinate)
    // ...
    queue.sort { $0.distance > $1.distance }
}
```

16:51 That completes the outer loop, and now we have to look up all the edges connected to the current coordinate, which gives us all the nodes that can be reached in one step from the current coordinate. These nodes have to be added to the queue.

For that, we need to know each node's distance to the source point, which is equal to the currently processed coordinate's distance to the source point plus the distance from this current coordinate to the connected node.

We check if we've already stored a distance in the `distances` dictionary — which is possible because multiple paths can lead to a node — and whether this stored distance is shorter than the current path's distance. If so, then we can ignore the node this time, because we've already found a shorter path to it. But if the stored distance is larger than the distance over the current path — or if there is no stored distance at all — then we store the new distance and we add the node to the queue:

```swift
while let (coordinate, dist) = queue.popLast() {
    guard !seen.contains(coordinate) else { continue }
    seen.insert(coordinate)
    for dest in edges[coordinate] ?? [] {
        let newDist = dist + dest.distance
        if let (existingDist, _) = distances[dest.coordinate], existingDistance < newDist {
            continue
        }
        distances[dest.coordinate] = (distance: newDist, previous: coordinate)
        queue.append((coordinate: dest.coordinate, distance: newDist)
    }
    queue.sort { $0.distance > $1.distance }
}
```

22:41 After the while loop, the destination coordinate should be in the `distances` dictionary, as long as it can be reached from the source coordinate. We return `nil` if we can't find the destination:

```swift
guard let (distance, previous) = distances[to] else {
    return nil
}
```

## Creating the Path

23:25 At this point, we're no longer interested in the distance; we only need the previous node to construct the path back to the source node. So we rewrite the guard statement to only take the previous node from the dictionary value, and we assign it to a variable that we can use in another loop:

```swift
guard var current = distances[to]?.previous else {
    return nil
}
```

24:19 Then we create a result array to build up the path, starting with the destination. We keep appending the `current` coordinate to the path and continue with its preceding node until we find our way back to the source node:

```swift
var result: [Coordinate] = [to]
while current != from {
    result.append(current)
    current = distances[current]!.previous
}
```

24:58 The while loop stops when the `current` coordinate is the source node. To complete the path, we append the source node to the result array, and we reverse the array before returning it so that it's in the correct order from source to destination:

```swift
result.append(from)
return result.reversed()
```

## Rendering the Path

25:38 In the view controller, we can now use the shortest path returned by the graph. We convert the path into an array of `CLLocationCoordinate2D`s in order to create an `MKPolyline` overlay:

```swift
@objc func tapped(_ recognizer: UITapGestureRecognizer) {
    let tapLoc = recognizer.location(in: mapView)
    let tapCoord = mapView.convert(tapLoc, toCoordinateFrom: mapView)
    if let shortestPath = presenter.tapped(tapCoord) {
        let coords = shortestPath.map { CLLocationCoordinate2D($0) }
        let line = MKPolyline(coordinates: coords, count: coords.count)
        mapView.addOverlay(line)
    }
}
```

26:33 We run the app, but nothing happens when we tap on the map a few times. We pause the app and see that the app is stuck in the final while loop. We haven't made a mistake in the code of the while loop itself, so the problem must be caused by a cycle in the `distances` dictionary. We solve it by limiting the processing of connected nodes to the ones we haven't already seen:

```swift
while let (coordinate, dist) = queue.popLast() {
    guard !seen.contains(coordinate) else { continue }
    seen.insert(coordinate)
    for dest in edges[coordinate] ?? [] where !seen.contains(dest.coordinate) {
        // ...
    }
    queue.sort { $0.distance > $1.distance }
}
```

27:42 Now the shortest path between two tapped points is drawn on the map. In some cases, it can look as if there's a shorter path than the one drawn, but that's because the graph is directional, so any path we find follows the direction of the tracks:

![](https://d2sazdeahkz1yk.cloudfront.net/images/132-1.png)

## Optimizing

28:24 There are a few things we can still do to improve the code. For one, we can stop processing the queue if we hit the destination:

```swift
while let (coordinate, dist) = queue.popLast() {
    guard coordinate != to else { break }
    // ...
}
```

28:56 This makes the pathfinding faster for short paths especially. If we're looking for a long path, it's likely that we have to look at most points in the graph anyway, but for a shorter path, we probably stumble upon the destination before we finish the entire queue.

29:25 We could also still optimize the graph itself. We've blindly inserted all the coordinates from the GPX files, but there could be long, straight stretches without any intersections where we don't need all the in-between points.

29:48 Another idea is to store the built graph on disk and load it from there instead of rebuilding the graph each time the app launches.

29:59 Something we can't really optimize is the shortest path algorithm itself. We can't easily divide the work over multiple cores, because the queue has to be processed serially. Luckily, the algorithm works fast enough for our use case.

30:33 We've reached our goal for this series, for now! In the future, we might follow up with more features and optimizations.
