00:06 Today we'll continue adding routing to our running track app. In this series, we're working on a feature that lets us tap on the map to create custom routes along a graph of tracks.

00:13 [Last week](https://talk.objc.io/episodes/S01E126-rendering-tracks), we rendered our tracks as polygons on the map. Now we want to tap somewhere on the map to set a starting point for a custom route, and this point should "snap" to the closest point on one of the tracks.

00:53 We begin by adding a gesture recognizer to the map view:

```swift
class ViewController: UIViewController {
    let mapView = MKMapView()
    // ...
    
    override func viewDidLoad() {
        // ...
        mapView.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapped)))
    }
    
    @objc func tapped(_ recognizer: UITapGestureRecognizer) {
        
    }

    // ...
}
```

01:33 When we receive a tap, we take its location in the map view, which is a point in the view's coordinate system, and we convert this point into a map coordinate:

```swift
@objc func tapped(_ recognizer: UITapGestureRecognizer) {
    let tapLoc = recognizer.location(in: mapView)
    let tapCoord = mapView.convert(tapLoc, toCoordinateFrom: mapView)
    
}
```

02:36 Finding the closest track point to this coordinate is a two-step process. First, we map over the tracks and we find each track's closest point. Then, we find the track whose closest point is the absolute closest to the coordinate where we tapped.

03:20 In order to compare the distances of a track's coordinates to the tapped coordinate, we have to convert them into `CLLocationCoordinate2D`s. We already did this conversion last week, when we rendered the tracks as polygons. We can pull this logic out into a computed property on `Track` so that we can reuse it today:

```swift
extension Track {
    var clCoordinates: [CLLocationCoordinate2D] {
        return coordinates.map { CLLocationCoordinate2D($0.coordinate) }
    }
}
```

04:34 Now we can map over the tracks and use `min(by:)` to find each track's point that's closest to where we tapped. In this way, we end up with an array of tuples, each of which holds a track and its closest point. Because we know that we have more than zero tracks, we force-unwrap the result of `min(by:)`:

```swift
@objc func tapped(_ recognizer: UITapGestureRecognizer) {
    let tapLoc = recognizer.location(in: mapView)
    let tapCoord = mapView.convert(tapLoc, toCoordinateFrom: mapView)
    let closestTracks: [(track: Track, closest: CLLocationCoordinate2D)] = tracks.keys.map { track in
        let closest = track.clCoordinates.min(by: { c1, c2 in
            c1.distance(to: tapCoord) < c2.distance(to: tapCoord)
        })!
        return (track, closest)
    }

}
```

05:29 The `CLLocationCoordinate2D` type doesn't have a `distance(to:)` method, so we have to write it ourselves. We can calculate the distance between coordinates by converting them to either `MKMapPoint` (a point on the two-dimensional map) or `CLLocation` (a location on the globe). We're not sure which one is more efficient, and we can research that later, but for now we'll just go with `MKMapPoint`, which is fine for the very small distances we're working with:

```swift
extension CLLocationCoordinate2D {
    func distance(to other: CLLocationCoordinate2D) -> CLLocationDistance {
        return MKMapPoint(self).distance(to: MKMapPoint(other))
    }
}
```

07:26 From the array of tracks and their closest points, we find the overall closest of closest points by using `min(by:)` again:

```swift
@objc func tapped(_ recognizer: UITapGestureRecognizer) {
    let tapLoc = recognizer.location(in: mapView)
    let tapCoord = mapView.convert(tapLoc, toCoordinateFrom: mapView)
    let closestTracks: [(track: Track, closest: CLLocationCoordinate2D)] = tracks.keys.map {/*...*/}
    let (track, closestPoint) = closestTracks.min { tc1, tc2 in
        tc1.closest.distance(to: tapCoord) < tc2.closest.distance(to: tapCoord)
    }!

}
```

09:44 Now that we have the information we need, we add a point annotation at the closest point and set the annotation's title to be the track's name:

```swift
@objc func tapped(_ recognizer: UITapGestureRecognizer) {
    // ...
    let annotation = MKPointAnnotation()
    annotation.coordinate = closestPoint
    annotation.title = track.name
    mapView.addAnnotation(annotation)
}
```

10:28 We run the app and try tapping on the map view, and after doing so, we see annotations appear on the map, snapped to the tracks.

## Removing Duplication

11:41 Our code can be improved upon still. We're currently calculating the distance to each track's closest point multiple times: once when we want to find the closest point of each track, and again when we compare all tracks' closest points to each other.

If we first map over the tracks' coordinates and store the distance of each coordinate to the tapped location, we're already removing some duplicate calculations. We also return the distance of the track's closest point:

```swift
let closestTracks: [(track: Track, closest: CLLocationCoordinate2D, distance: CLLocationDistance)] = tracks.keys.map { track in
    let closest = track.clCoordinates.map { ($0, distance: $0.distance(to: coord) )}.min(by: { c1, c2 in
        c1.distance < c2.distance
    })!
    return (track, closest.0, closest.distance)
}
```

13:15 Then we can use that information when we compare tracks:

```swift
let (track, closestPoint, _) = closestTracks.min { tc1, tc2 in
    tc1.distance < tc2.distance
}!
```

## Ignoring Far Away Taps

13:47 We run the app and check that everything still works. We can tap on the map and the annotations snap to one of the routes. This even happens when we tap nowhere near the tracks, which doesn't make much sense. Before we add an annotation, we can check that the distance from the closest track point to the tapped location is within range of the minimum touch target size (44 points, as defined by Apple's interface guidelines). If the closest point we find is more than half of this size away, we'll simply ignore the tap.

14:23 We already calculated the distance of the closest point to where we tapped, but that value is in meters. We're now looking for the distance onscreen, measured in points. So, we have to convert the closest track point, a `CLLocationCoordinate2D`, to a `CGPoint` in the map view's coordinate system, and then we have to calculate the distance between this point and the tap:

```swift
let closestInMapView = mapView.convert(closestPoint, toPointTo: mapView)
if closestInMapView.distance(to: tapLoc) < 44/2 {
    let annotation = MKPointAnnotation()
    annotation.coordinate = closestPoint
    annotation.title = track.name
    mapView.addAnnotation(annotation)
}
```

16:51 All we need now is the `distance(to:)` for a `CGPoint`:

```swift
extension CGPoint {
    func distance(to other: CGPoint) -> CGFloat {
        return (pow(other.x-x, 2) + pow(other.y-y, 2)).squareRoot()
    }
}
```

17:49 Now when we tap far away from any of the tracks, no annotations are added.

## Refactoring the View Controller

18:18 Before we call it a day, we should clean up our view controller, because it's already getting very cluttered with all kinds of calculations that don't need to be there. We create a presenter struct to hold all the logic that isn't quite view logic but that we still need for the presentation. We move the `tracks` dictionary into this struct and we make it private:

```swift
struct Presenter {
    private var tracks: [Track:MKPolygon] = [:]
}

class ViewController: UIViewController {
    let mapView = MKMapView()
    var presenter = Presenter()

    // ...
}
```

19:09 The compiler then helps us out by marking all the lines we need to fix. The first piece of code is in the `updateMapView` method, where we want to add tracks to the map view. We move this logic into the presenter:

```swift
struct Presenter {
    private var tracks: [Track:MKPolygon] = [:]
    
    mutating func add(_ track: Track) -> MKPolygon {
        let coords = track.clCoordinates
        let polygon = MKPolygon(coordinates: coords, count: coords.count)
        tracks[track] = polygon
        return polygon
    }
}

class ViewController: UIViewController {
    let mapView = MKMapView()
    var presenter = Presenter()
    
    // ...
    
    func updateMapView(_ newTracks: [Track]) {
        for t in newTracks {
            let polygon = presenter.add(t)
            mapView.addOverlay(polygon)
        }
        // ...
    }
}
```

20:08 We can also pull out the calculation of the bounding rect of all tracks:

```swift
struct Presenter {
    // ...
    
    var boundingRect: MKMapRect {
        let boundingRects = tracks.values.map { $0.boundingMapRect }
        return boundingRects.reduce(MKMapRect.null) { $0.union($1) }
    }
}

class ViewController: UIViewController {
    let mapView = MKMapView()
    var presenter = Presenter()
    
    // ...
    
    func updateMapView(_ newTracks: [Track]) {
        for t in newTracks {
            let polygon = presenter.add(t)
            mapView.addOverlay(polygon)
        }
        let boundingRect = presenter.boundingRect
        mapView.setVisibleMapRect(boundingRect, edgePadding: UIEdgeInsets(top: 10, left: 10, bottom: 10, right: 10), animated: true)
    }
}
```

20:43 The next line to fix is in the map view delegate method, where we try to find a track for a given polygon. We move this logic over to the presenter as well. In the view controller, we force-unwrapped the result from `first(where:)` because we had the knowledge that we already added tracks. We won't make that assumption in the presenter, so we return an optional track and leave the force unwrapping to the view controller:

```swift
struct Presenter {
    private var tracks: [Track:MKPolygon] = [:]
    
    func track(for polygon: MKPolygon) -> Track? {
        return tracks.first(where: { (track, poly) in poly == polygon })?.key
    }

    // ...
}

extension ViewController: MKMapViewDelegate {
    func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
        guard let p = overlay as? MKPolygon else {
            // ...
        }
        let track = presenter.track(for: p)!
        // ...
    }
}
```

22:26 Finally, the finding of the track and point closest to a given coordinate can be moved entirely to the presenter as well. Like before, we return an optional result, because we'll leave it to the caller to decide if it's safe to assume there is a result:

```swift
struct Presenter {
    private var tracks: [Track:MKPolygon] = [:]
    
    // ...
    
    func closest(to coord: CLLocationCoordinate2D) -> (Track, CLLocationCoordinate2D)? {
        let closestTracks: [(track: Track, closest: CLLocationCoordinate2D, distance: CLLocationDistance)] = tracks.keys.map { track in
            let closest = track.clCoordinates.map { ($0, distance: $0.distance(to: coord) )}.min(by: { c1, c2 in
                c1.distance < c2.distance
            })!
            return (track, closest.0, closest.distance)
        }
        if let (track, closestPoint, _) = closestTracks.min(by: { tc1, tc2 in
            tc1.distance < tc2.distance
        }) {
            return (track, closestPoint)
        }
        return nil
    }
}

class ViewController: UIViewController {
    let mapView = MKMapView()
    var presenter = Presenter()
    
    // ...
    
    @objc func tapped(_ recognizer: UITapGestureRecognizer) {
        let tapLoc = recognizer.location(in: mapView)
        let tapCoord = mapView.convert(tapLoc, toCoordinateFrom: mapView)
        let (track, closestPoint) = presenter.closest(to: tapCoord)!
        let closestInMapView = mapView.convert(closestPoint, toPointTo: mapView)
        if closestInMapView.distance(to: tapLoc) < 44/2 {
            let annotation = MKPointAnnotation()
            annotation.coordinate = closestPoint
            annotation.title = track.name
            mapView.addAnnotation(annotation)
        }
    }
    
    // ...
}
```

## Wrapping Up

24:51 There's still an interesting issue with our logic: we pick the coordinate of a track that's closest to where we tap, but this could lead to weird results, depending on how the coordinates are spaced out.

It would be more correct to find the closest point on the line segment between the two closest coordinates. We'll also need this logic to build up a graph, so let's continue with this challenge next week.
