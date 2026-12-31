00:06 In this episode, we'll start building a graph of our running tracks, and we'll visualize the graph so that we can see what we're doing. We'll connect each track's point to the next one in that track, but we won't yet use [last week's](https://talk.objc.io/episodes/S01E128-shortest-distance-from-point-to-line) mathematics to connect the tracks to each other.

00:41 Since last week, we've pasted the code from the vector operations playground into our project. We've also conformed `CLLocationCoordinate2D` to `Vector2`, which is an acceptable simplification for our use case: because we're working with coordinates in a very small area, we can ignore the fact that they're actually points on a sphere (the Earth).

## Defining Graph

01:28 The first step now is to write the data structure of a graph, i.e. a collection of edges between vertices. We represent a vertex with our own type, `Coordinate`. The reason why we don't directly use the map view's coordinate type, `CLLocationCoordinate2D`, is that we need a `Hashable` type that can serve as the keys of a dictionary, and we don't want to make `CLLocationCoordinate2D` conform to `Hashable` ourselves.

02:22 A graph edge connects a vertex to one or more other vertices, and we can model this as a dictionary from one vertex to an array of vertices. In the future, we'll also need to know the distance to each vertex, so we immediately wrap up a vertex and its distance in a struct called `Destination`:

```swift
struct Graph {
    struct Destination {
        var coordinate: Coordinate
        var distance: CLLocationDistance
    }
    var edges: [Coordinate:[Destination]]
}
```

03:22 Storing the distance for each connected vertex is an optimization because we only have to compute the distance once instead of every time we need it. And we'll need it quite a few times.

03:48 Now let's write a method to add an edge to the graph. We make the setter of `edges` private, in order to make it clear that this property shouldn't be modified directly. Then, in the `addEdge` method, we can calculate the distance between the two passed-in coordinates. Using the default subscript, we look up the starting point's destinations in the `edges` dictionary — or we default to an empty array if the starting point isn't in the dictionary yet — and we append the new destination:

```swift
struct Graph {
    struct Destination {
        var coordinate: Coordinate
        var distance: CLLocationDistance
    }
    private(set) var edges: [Coordinate:[Destination]] = [:]
    
    mutating func addEdge(from: Coordinate, to: Coordinate) {
        let dist = from.distance(to: to)
        edges[from, default: []].append(Destination(coordinate: to, distance: dist))
    }
}
```

## Building a Graph from Tracks

05:54 Next, we can start building a graph from our tracks. Our final goal is to take all tracks and build one interconnected graph from them. But as a first draft, we focus on adding the tracks to our graph as separate loops without making connections between these loops.

To add a single track, we need to iterate over its array of coordinates in pairs, adding edges between each coordinate and its successor in the array. Because our tracks are loops, we also need to connect the last coordinate to the first one. We can do both these things by zipping the array with itself, offset by one element:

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

08:35 When using `zip`, we have to make sure we pass in two sequences with the same number of elements. Otherwise, the function would just zip pairs until it's done with the shortest of the two sequences, thereby failing silently.

By copying the array, removing its first element, and appending it to the end, we're sure that the two sequences match up. This way, we're combining the first element with the second, the second with the third, and so on, until finally the last element is combined with the first element, which closes the loop. So, although the tracks aren't connected to each other yet, each track becomes a part of the graph that's connected to itself.

## Visualizing the Graph

09:50 The code compiles, but we have no idea if it works correctly. We go to our view controller and, after we load and display the tracks on the map, we build a graph and call a render method:

```swift
class ViewController: UIViewController {
    // ...
    
    override func viewDidLoad() {
        // ...
        DispatchQueue.global(qos: .userInitiated).async {
            let tracks = Track.load()
            DispatchQueue.main.async {
                self.updateMapView(tracks)
                
                DispatchQueue.global(qos: .userInitiated).async {
                    let graph = buildGraph(tracks: tracks)
                    DispatchQueue.main.async {
                        self.renderGraph(graph)
                    }
                }
            }
        }
        // ...
    }
```

And in order to not crash the simulator, we'll focus on a small subset of the tracks — the pink colored ones in the northeast corner:

```swift
let tracks = Track.load().filter { $0.color == .pink }
```

11:30 In the `renderGraph` method, we add a line overlay for each of the graph's edges. We're just doing this for debugging purposes, so we won't worry about performance right now. We loop over the vertices stored in `edges`, and for each vertex, we loop over its destinations, adding an `MKPolyline` for each edge:

```swift
func renderGraph(_ graph: Graph) {
    for (vertex, edges) in graph.edges {
        for edge in edges {
            let line = MKPolyline(coordinates: [CLLocationCoordinate2d(vertex), CLLocationCoordinate2D(edge.coordinate)], count: 2)
            mapView.addOverlay(line)
        }
    }
}
```

15:03 We've already prepared a renderer for `MKPolyline`s, which now draws them as black lines on top of the track polygons. When we zoom in on the map, we see that the black lines overlap in some places, but they don't exactly match up.

## Debugging Connected Vertices

15:40 In order to visualize the way the graph is connected, we want to apply something called a flood fill algorithm: we draw the edges in steps by starting at a random point on the graph, drawing each of its connected edges, and continuing by taking the destinations as the next step's starting points. We repeat this process until there's nothing more to draw.

16:59 We want to see the graph being drawn in a kind of animated way, which will reveal how the graph's vertices are connected. We write a function that takes a vertex as a starting point and returns an array of arrays of vertices, grouping all of the graph's vertices by the number of steps it takes to reach them from the given starting point:

```swift
extension Graph {
    func debug_connectedVertices(vertex from: Coordinate) -> [[(Coordinate, Coordinate)]] {
        // ...
    }
}
```

18:08 We start out with an array that contains an empty array, in which we can collect the first step's vertices:

```swift
extension Graph {
    func debug_connectedVertices(vertex from: Coordinate) -> [[(Coordinate, Coordinate)]] {
        var result: [[(Coordinate, Coordinate)]] = [[]]
        
        for edge in edges[from] ?? [] {
            result[result.endIndex-1].append((from, edge.coordinate))
        }
        
        return result
    }
}
```

19:40 This only works for the first step, but we want to continue collecting vertices until we've collected all steps that can be taken from the starting point. In other words, we now want to take the `edge.coordinate`s from this step and use them as starting points for the next step. So instead of looping over the destinations of a hardcoded starting point, we keep an array of starting points and fill it with the destinations we encounter:

```swift
extension Graph {
    func debug_connectedVertices(vertex from: Coordinate) -> [[(Coordinate, Coordinate)]] {
        var result: [[(Coordinate, Coordinate)]] = [[]]
        
        var sourcePoints = [from]
        while !sourcePoints.isEmpty {
            var newSourcePoints: [Coordinate] = []
            for source in sourcePoints {
                for edge in edges[source] ?? [] {
                    result[result.endIndex-1].append((source, edge.coordinate))
                    newSourcePoints.append(edge.coordinate)
                }
            }
            result.append([])
            sourcePoints = newSourcePoints
        }
        
        return result
    }
}
```

22:49 And in order to not get stuck in an infinite loop — given that our tracks run in circles — we have to make sure to only look at each starting point once. We keep track of the "seen" coordinates by storing them in a set, and before we store the next step's starting points, we filter out those coordinates:

```swift
extension Graph {
    func debug_connectedVertices(vertex from: Coordinate) -> [[(Coordinate, Coordinate)]] {
        var result: [[(Coordinate, Coordinate)]] = [[]]
        var seen: Set<Coordinate> = []
        
        var sourcePoints = [from]
        while !sourcePoints.isEmpty {
            var newSourcePoints: [Coordinate] = []
            for source in sourcePoints {
                seen.insert(source)
                for edge in edges[source] ?? [] {
                    result[result.endIndex-1].append((source, edge.coordinate))
                    newSourcePoints.append(edge.coordinate)
                }
            }
            result.append([])
            sourcePoints = newSourcePoints.filter { !seen.contains($0) }
        }
        
        return result
    }
}
```

## Drawing in Steps from a Random Point

24:35 In the view controller, we replace the rendering of the graph with our new visualization. We take a starting point by getting a random element from the keys of the graph's `edges` dictionary, and we call the debug method to get the steps from this starting point:

```swift
func renderGraph(_ graph: Graph) {
    let startingPoint = graph.edges.keys.randomElement()!
    let steps = graph.debug_connectedVertices(vertex: startingPoint)
    
}
```

25:43 Next we want to add the lines from each step with a small delay, in order to get a nice animation that draws the graph. We create a helper function that draws the first step and then calls itself recursively with the remainder of the steps. 

In this function, we'll remove the first element and continue with the rest of the element, and by using `ArraySlice` as the parameter's type, we don't have to keep converting from and to `Array`. This means we need an `ArraySlice` containing the entire array for the initial call, which we get by using the triple-dot subscript:

```swift
func renderGraph(_ graph: Graph) {
    let startingPoint = graph.edges.keys.randomElement()!
    let steps = graph.debug_connectedVertices(vertex: startingPoint)
    
    func drawStep(_ remainder: ArraySlice<[(Coordinate, Coordinate)]>) {
        // ...
        drawStep(remainder.dropFirst())
    }
    
    drawStep(steps[...])
}
```

28:18 To draw a step, we first check that the remainder is not empty. If we can get the first element, we loop over its edges and add a line to the map view for each edge:

```swift
func renderGraph(_ graph: Graph) {
    let startingPoint = graph.edges.keys.randomElement()!
    let steps = graph.debug_connectedVertices(vertex: startingPoint)
    
    func drawStep(_ remainder: ArraySlice<[(Coordinate, Coordinate)]>) {
        guard let step = remainder.first else { return }
        for edge in step {
            let line = MKPolyline(coordinates: [CLLocationCoordinate2D(edge.0), CLLocationCoordinate2D(edge.1)], count: 2)
            mapView.addOverlay(line)
        }
        drawStep(remainder.dropFirst())
    }
    
    drawStep(steps[...])
}
```

29:32 Before we run this, we want to defer the recursive call with a short delay. Since this code is only meant for visual debugging, we can make it easy for ourselves and use the `asyncAfter` API to introduce a 0.1 millisecond delay:

```swift
DispatchQueue.main.asyncAfter(deadline: .now() + 0.0001) {
    drawStep(remainder.dropFirst())
}
```

30:19 We run the app and we see a black line gradually drawing one of the tracks until it completes the loop. Only one of the tracks is drawn, which proves that our tracks aren't connected to each other.

Ideally, when we reach a fork in the road, the line should continue in all directions, branching out until the entire graph is drawn. To make this work, our next step will be to detect where the tracks overlap and make connections between them.
