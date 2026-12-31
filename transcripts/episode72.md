00:06 Today we'll introduce an app we wrote and add some new features to it. Then, in a few upcoming episodes, we'll continue to experiment with some architectural improvements.

![](https://d2sazdeahkz1yk.cloudfront.net/images/72-screenshot.jpg)


00:27 We're working on a map-based app that shows [running routes close to Berlin](http://www.laufpark-stechlin.de/home.html). When we select a route, we'd like to get some information, including the route's distance and elevation profile. This is the feature we're building today — in the simplest form — and in the process, we'll catch a glimpse of how the app is built.

## Adding a Custom View

01:20 We create a new view that can show information about a `Track` — our data model type holding the GPX data that makes up a route. (It could be argued that we should add an extra layer of abstraction, but we choose to save some time by using the model type directly in the view.) The view should draw itself when a track is set, and we override `layoutSubviews` to trigger the display pass when the layout changes:

```swift
final class TrackInfoView: UIView {
    var track: Track? {
        didSet {
            setNeedsDisplay()
        }
    }
    
    override func layoutSubviews() {
        super.layoutSubviews()
        setNeedsDisplay()
    }

    override func draw(_ rect: CGRect) {
        // TODO
    }
}
```

02:51 We add the new view to the view controller using standard UIKit boilerplate code. We lay out the view in `viewDidLoad` over the bottom of the map view:

```swift
final class ViewController: UIViewController {
    // ...
    private let trackInfoView = TrackInfoView()
    // ...
    override func viewDidLoad() {
        // ...
        view.addSubview(trackInfoView)
        trackInfoView.backgroundColor = .white
        trackInfoView.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            trackInfoView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            trackInfoView.leftAnchor.constraint(equalTo: view.leftAnchor),
            trackInfoView.rightAnchor.constraint(equalTo: view.rightAnchor),
            trackInfoView.heightAnchor.constraint(equalToConstant: 120)
        ])
        // ...
    }
    // ...
}
```

## Drawing an Elevation Profile

05:36 We run the app and see the empty view at the bottom of the map. Back in the view class, we still have to add the actual drawing code. We first check if we have a context to draw in:

```swift
override func draw(_ rect: CGRect) {
    guard let context = UIGraphicsGetCurrentContext() else { return }

}
```

06:20 We want to flip the coordinate system to make the drawing of a graph easier. Normally, when you draw a graph on paper, the origin of the graph is at the bottom left, but our view's origin is at the top left. We transform the coordinate system by translating and scaling the context:

```swift
override func draw(_ rect: CGRect) {
    // ...
    context.translateBy(x: 0, y: bounds.size.height)
    context.scaleBy(x: 1, y: -1)
    
}
```

07:33 We're now ready to draw a graph. Each `Track` has an `elevationProfile`: an array of tuples with a distance and an elevation, both in meters. We normalize each distance into a unit point between 0 and 1 — 0 being the start of the route and 1 being the total distance of the route. We also normalize the elevation values by comparing each point's elevation to the route's maximum elevation. The normalized values can then be scaled to the size of our view.

09:00 To normalize each value, we need the total distance of the track and the minimum and maximum elevation:

```swift
override func draw(_ rect: CGRect) {
    // ...
    let profile = track.map { $0.elevationProfile } ?? []
    var (maxX, minY, maxY): (Double, Double, Double) = (0, .greatestFiniteMagnitude, 0)
    for value in profile {
        maxX = max(maxX, value.distance)
        minY = min(minY, value.elevation)
        maxY = max(maxY, value.elevation)
    }
    
}
```

10:51 We map each elevation profile tuple into a graph point tuple of an x and y between 0 and 1:

```swift
override func draw(_ rect: CGRect) {
    // ...
    let points = profile.map { (CGFloat(($0.distance / maxX)), CGFloat(($0.elevation - minY) / (maxY - minY))) }
    
}
```

12:56 We could've used a `CGPoint` to represent these two numbers, but by using a tuple, we hint at the fact that the numbers don't yet make up a coordinate in the view.

13:42 To turn the normalized points into screen points, we multiply them by the size of the view's bounds. Finally, we draw a line:

```swift
override func draw(_ rect: CGRect) {
    // ...
    let screenPoints = points.map { CGPoint(x: $0.0 * bounds.size.width, y: $0.1 * bounds.size.height) }
    UIColor.black.setStroke()
    if let start = screenPoints.first {
        context.move(to: start)
        for p in screenPoints.dropFirst() {
            context.addLine(to: p)
        }
        context.strokePath()
    }
}
```

15:43 Before we can see a graph, we have to set the view's `track` property when a selection occurs. This gives us a chance to see how the app currently works. Our view controller defines a `State` struct, which represents the view state of the app. `State` has a `selection` property. If the view controller's state property is set — e.g. by changing the selection — `didSet` calls the `update` method. 

16:29 Inside the `update` method, we check for a selection change. We can make use of this check to set the `track` on the info view. The state's `selection` property holds an `MKPolygon`, but we have a dictionary of polygons from which we can look up the track. We use `flatMap` to collapse the combination of the optional `state.selection` and the optional dictionary lookup result:

```swift
private func update(old: State) {
    // ...
    if state.selection != old.selection {
        trackInfoView.track = state.selection.flatMap { polygons[$0] }
        // ...
    }
    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/72-screenshot-graph@2x.jpg)

18:30 We run the app and select a track and we see the new graph. Nice! However, when no track is selected, the view stays white. Also, it'd be prettier if the info view were to animate in and out of view based on whether or not we've selected a track. 

## Animating Layout Changes

19:03 There are a couple of ways to animate the info view: we can add another constraint with a high priority that pushes the view down, or we can animate the height constraint — though it might be weird to see the graph collapse, and it'd demand a lot of redraws in our current implementation. The easiest solution is to offset the bottom anchor.

19:36 We turn the bottom anchor into a property on the view controller that can be updated to animate the layout:

```swift
final class ViewController: UIViewController {
    // ...
    private let trackInfoView = TrackInfoView()
    private var trackInfoBottomConstraint: NSLayoutConstraint? = nil
    // ...
    override func viewDidLoad() {
        // ...
        trackInfoBottomConstraint = trackInfoView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        NSLayoutConstraint.activate([
            trackInfoBottomConstraint!,
            trackInfoView.leftAnchor.constraint(equalTo: view.leftAnchor),
            trackInfoView.rightAnchor.constraint(equalTo: view.rightAnchor),
            trackInfoView.heightAnchor.constraint(equalToConstant: 120)
        ])
        // ...
    }
    // ...
}
```

20:39 In the `update` method, we set the constraint's constant. We have to store the hardcoded view height as a property, which we can use to set the bottom constraint at various places in the code. We only want to update the constraint if our selection goes from `nil` to a value or vice versa. For this, we can compare the state's `hasSelection` Boolean:

```swift
private let trackInfoViewHeight: CGFloat = 120

private func update(old: State) {
    // ...
    if state.hasSelection != old.hasSelection {
        trackInfoBottomConstraint?.constant = state.hasSelection ? 0 : trackInfoViewHeight
    }
}
```

22:56 The view now toggles when we select and deselect a track. But the view is already visible before we make a first selection, so we fix the initial constraint value in `viewDidLoad`:

```swift
trackInfoBottomConstraint = trackInfoView.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: trackInfoViewHeight)
```

23:36 In the `update` method, we animate the layout change:

```swift
private func update(old: State) {
    // ...
    if state.hasSelection != old.hasSelection {
        trackInfoBottomConstraint?.constant = state.hasSelection ? 0 : trackInfoViewHeight
        UIView.animate(withDuration: 0.2) {
            self.view.layoutIfNeeded()
        }
    }
}
```

## About the View State

24:18 All information flows from the user's actions, through the view state, and to the views themselves. Using a state struct that controls the entire state of the app is helpful in many ways. It allows us to easily make reproducible states for debugging, or for example, to programmatically create screenshots of an app.

24:51 Updating the view hierarchy based on a state change also helps keep our code clean, which makes the program easier to understand. Instead of changing values in multiple places, we have a single update method that performs all changes in one place.

## Position Annotation

25:13 We want to add one more feature today. Looking at the elevation graph, we can't yet tell where each point is located on the map, so we're going to use a pan gesture recognizer to show a pin on the map that corresponds to the touched graph point.

25:40 In the info view, we add a gesture recognizer. For the sake of brevity, we expose this recognizer to the view controller instead of using a delegate pattern:

```swift
final class TrackInfoView: UIView {
    let panGestureRecognizer = UIPanGestureRecognizer()
    // ...
    init() {
        super.init(frame: .zero)
        addGestureRecognizer(panGestureRecognizer)
    }
    
    required init?(coder aDecoder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }
    // ...
}
```

26:53 We add a target action to the info view's gesture recognizer, which is where we set up the view in the view controller:

```swift
override func viewDidLoad() {
    // ...
    trackInfoView.panGestureRecognizer.addTarget(self, action: #selector(didPanProfile))
    // ...
}

@objc func didPanProfile(sender: UIPanGestureRecognizer) {
    // TODO
}
```

27:37 In `didPanProfile`, we need to take the position inside the view and find its corresponding point on the track. We're only interested in the position's x, which we divide by the view's width in order to normalize it. To ensure the value is between 0 and 1, we clamp it to those bounds. Instead of directly modifying the view hierarchy, we set the track position on the state struct:

```swift
@objc func didPanProfile(sender: UIPanGestureRecognizer) {
    let normalizedPosition = (sender.location(in: trackInfoView).x / trackInfoView.bounds.size.width).clamped(to: 0.0...1.0)
    state.trackPosition = normalizedPosition
}
```

29:13 In the `update` method, we react to changes in the track position. We unwrap the optional track position and selection and, like before, we look up the track belonging to the selected polygon. We calculate the distance that belongs to the track position, and we ask the track for a point at this distance. If we find a track point, we assign its coordinate to a position annotation that we've prepared. If we don't make it through the if statement, we move the annotation out of view:

```swift
private func update(old: State) {
    // ...
    if state.trackPosition != old.trackPosition {
        if let position = state.trackPosition,
          let selection = state.selection,
            let track = polygons[selection] {
            let distance = Double(position) * track.distance
            if let point = track.point(at: distance) {
                positionAnnotation.coordinate = point.coordinate
            }
        } else {
            positionAnnotation.coordinate = CLLocationCoordinate2D()
        }
    }
}
```

31:52 When we run the app and pan over the elevation profile, we see the map pin moving along the track. We can now easily see where the elevation is on the map.

## Conclusion

32:12 The view state approach makes it easy to know which code goes where, and we were able to add features quickly because of this. What we don't like is that the code gets somewhat spread out. For example, to make the info view slide in and out of view using a constraint, we had to add code in `viewDidLoad`, we needed a property in the view controller, and we had to animate in the `update` method. It'd be nice if we could better isolate all code that belongs to a feature, so we'll try to do this next time.
