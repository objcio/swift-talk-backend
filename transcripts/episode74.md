00:06 [Last time](https://talk.objc.io/episodes/S01E73-view-bindings-in-pure-swift), we improved how the loading indicator is used in our app by wrapping it in a `Box` that observes the app state and updates the loading indicator. In this episode, we'll continue to experiment with this technique and apply it to other parts of the app.

00:30 We want to add the ability to toggle between the standard and satellite map type. Switching to the satellite map should also update the track info view by enabling its dark mode.

## Toggling the Map Type

01:03 The first thing we need to toggle the map type is a button. We won't worry about making it pretty; we'll use a system button and constrain it to the top-right corner of the map view:

```swift
let button = UIButton(type: .system)
button.setTitle("Toggle", for: .normal)
mapView.addSubview(button)
button.translatesAutoresizingMaskIntoConstraints = false
NSLayoutConstraint.activate([
    button.topAnchor.constraint(equalTo: mapView.safeAreaLayoutGuide.topAnchor),
    button.trailingAnchor.constraint(equalTo: mapView.safeAreaLayoutGuide.trailingAnchor)
])
```

03:15 This adds the button to the view, but it doesn't make it work yet. To do that, we have to add an action:

```swift
button.addTarget(self, action: #selector(toggleSatellite), for: .touchUpInside)
```

04:19 The easiest way to toggle the map view would be to update its type directly in the `toggleSatellite` method. However, we should follow the architecture of the app and let the data flow through the view state property, thereby triggering the UI updates. That way, we can later let the track info view hook into the map type as well. We add a new Boolean property to `State` and flip the button's action:

```swift
struct State: Equatable {
    // ...
    var satellite: Bool = false
    // ...
}

final class ViewController: UIViewController {
    // ...
    @objc func toggleSatellite() {
        _state.satellite = !_state.satellite
    }
    // ...
}
```

05:45 Now we have to react to this change. In the place where we set up the map view, we observe the state to update the map view's type:

```swift
override func viewDidLoad() {
    // ...
    // Layout
    view.addSubview(mapView)
    mapView.translatesAutoresizingMaskIntoConstraints = false
    mapView.addConstraintsToSizeToParent()
    mapView.delegate = self
    state.map { $0.satellite }.observe { isSatellite in
        self.mapView.mapType = isSatellite ? .satellite : .standard
    }
    // ...
}
```

06:39 This won't work yet, because we have to keep the observer in scope by storing a reference to it. As with the loading indicator, we have to wrap the map view in a `Box` that also holds the observer. To make sure the rest of the code doesn't break, we rename the old `mapView` property to `_mapView` and turn it into a computed property that returns the map view from the `Box`:

```swift
final class ViewController: UIViewController {
    private let mapView = Box(buildMapView())
    private var _mapView: MKMapView { return mapView.unbox }
    // ...
}
```

07:50 In an extension of `Box`, we add a way to bind the map type of the contained `MKMapView`:

```swift
extension Box where A: MKMapView {
    func bindMapType(to mapType: I<MKMapType>) {
        references.append(mapType.observe { [unowned self] value in
            self.unbox.mapType = value
        })
    }
}
```

08:40 In order to use this method, we map the view state's `satellite` Boolean to an `MKMapType` and bind the boxed map view's type to it:

```swift
override func viewDidLoad() {
    // ...
    // Layout
    view.addSubview(mapView)
    _mapView.translatesAutoresizingMaskIntoConstraints = false
    _mapView.addConstraintsToSizeToParent()
    _mapView.delegate = self
    mapView.bindMapType(to: state.map { $0.satellite ? .satellite : .standard })
    // ...
}
```

09:12 When we update the `satellite` Boolean on the view state, we still have to make sure our UI update is triggered. When the state is set, we check whether or not it actually changed by comparing it to the old value, but we haven't yet added the `satellite` property to the equality function:

```swift
static func ==(lhs: State, rhs: State) -> Bool {
    return lhs.selection == rhs.selection && lhs.trackPosition == rhs.trackPosition && lhs.tracks == rhs.tracks && lhs.satellite == rhs.satellite
}
```

09:48 We run the app and see that the button now switches the map type from standard to satellite and back.

## Keeping TargetAction in the Box

10:02 By creating a callback-based version of the button, we can define the button's action where we create the button instead of depending on a separate function in our view controller. We use a technique from a previous episode, called [UI Elements with Callbacks](https://talk.objc.io/episodes/S01E54-ui-elements-with-callbacks), in which we defined a dedicated `TargetAction` helper class:

```swift
final class TargetAction {
    let handler: () -> ()
    init(_ handler: @escaping () -> ()) {
        self.handler = handler
    }
    @objc func action() {
        handler()
    }
}
```

11:47 We can remove the view controller's `toggleSatellite` function and use an instance of `TargetAction` as the button's target:

```swift
let target = TargetAction {
    self._state.satellite = !self._state.satellite
}
```

12:25 This `TargetAction` instance has to be held on to somehow. If we box up the button, we can add the `TargetAction` to the box's references. We write another convenience method on `Box` to add a target to its contained button. This extension could be constrained to boxes that contain a `UIButton`, but we can make it work for any `UIControl`:

```swift
extension Box where A: UIControl {
    func handle(_ events: UIControlEvents, handler: @escaping () -> ()) {
        let target = TargetAction(handler)
        references.append(target)
        unbox.addTarget(target, action: #selector(TargetAction.action), for: events)
    }
}
```

14:48 The code in our view controller is now a bit cleaner and more local. We create a boxed button, define its action, and add the boxed button to the boxed map view:

```swift
let button = UIButton(type: .system)
let boxedButton = Box(button)
button.setTitle("Toggle", for: .normal)
boxedButton.handle(.touchUpInside) { [unowned self] in
    self._state.satellite = !self._state.satellite
}
mapView.addSubview(boxedButton)
```

## Binding with Key Paths

16:27 We've prepared a dark mode of `TrackInfoView`, which will make the view look better over the satellite map. The dark mode can be set with a simple Boolean, which we bind to the view state's `satellite` Boolean.

17:01 It gets old to have to add a method for each bindable property to `Box`, but we can write a generic binding method that takes a key path. Because we're writing a value to this key path, it has to be a `WritableKeyPath`. Also, `unbox` is defined as a `let` variable, which means it can't be mutated. That's fine as long as we're working with objects — which we can specify with a `ReferenceWritableKeyPath`:

```swift
extension Box {
    func bind<Property>(_ keyPath: ReferenceWritableKeyPath<A, Property>, to value: I<Property>) {
        references.append(value.observe { [unowned self] newValue in
            self.unbox[keyPath: keyPath] = newValue
        })
    }
}
```

18:38 We can delete the other two specific binding methods and update the code to work with the generic one:

```swift
mapView.bind(\.mapType, to: state.map { $0.satellite ? .satellite : .standard })
```

```swift
trackInfoConstraintBox.bind(\.isActive, to: state.map { $0.hasSelection })
```

19:14 Finally, we can bind the track info view's `darkMode` to the state's map type:

```swift
trackInfoBox.bind(\.darkMode, to: state.map { $0.satellite })
```

## Results

19:41 Our efforts are clearly paying off now that we can add the dark mode feature with a one-liner. We defined each component of the view controller with one compact block of code, and we didn't use any instance properties or global variables.

20:14 We could've achieved the same result the standard way — setting the map type or dark mode in a view controller action — and it would've been much faster. But once we got through all the plumbing that allows us to write more declarative code, we were able to pull out a lot of glue code between properties and the view hierarchy.

20:53 Next time, we'll deal with all the layout code we find ourselves writing and repeating throughout the app.