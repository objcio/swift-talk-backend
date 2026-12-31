00:06 Today we want to work on getting more control over map views in SwiftUI. It would be cool if we could find a way to bridge the gap between SwiftUI's `Map` — with its limited API — and the `MKMapView` it wraps.

00:30 We've set up a simple app with a `Map` view. We can add annotations to the map, and we can use a binding to set and update the map's visible region:

```swift
struct Annotation: Identifiable {
    var id = UUID()
    var location: CLLocationCoordinate2D
}

let annotations = [
    Annotation(location: .brandenburgerTor)
]

struct ContentView: View {
    @State var region: MKCoordinateRegion = MKCoordinateRegion(center: .brandenburgerTor, latitudinalMeters: 200, longitudinalMeters: 200)
    @State var showOverlay = false
    
    var body: some View {
        Map(coordinateRegion: $region, annotationItems:
            annotations
        , annotationContent: { item in
            MapPin(coordinate: item.location, tint: .blue)
        })
        .toolbar(content: {
            Button("Re-Center") { region.center = .brandenburgerTor }
        })
    }
}
```

00:53 `Map` offers a few different initializers that each unlock a different subset of its features, such as annotations, regions, and user interactions. But other APIs of `MKMapView` are currently not exposed in SwiftUI — for example, the ability to convert between real-world and screen coordinates, or to switch from the standard map type to satellite imagery.

## Proxies

01:42 The same is true for other SwiftUI views and their underlying counterparts; `NSScrollView` (or `UIScrollView`) also has many features that aren't exposed by SwiftUI's `ScrollView`.

02:02 However, since iOS 14, we can wrap a scroll view in a `ScrollViewReader`, whose view builder receives a `ScrollViewProxy` instance. This proxy's single method, `scrollTo`, enables programmatic scrolling. Using a proxy like this is a clever way of exposing some of the missing APIs of the underlying scroll view. We can take the same approach and build a `MapViewReader` and `MapViewProxy` to get access to some functionalities of `MKMapView`. 

02:40 While this is a useful technique that we can make work today, it may not keep working forever because we're relying on private implementation details to dig through the view hierarchy to find the `NSScrollView`.

03:28 As an alternative to building a map view reader, we could wrap `MKMapView` ourselves, like we've discussed in the past (see [episode #195](https://talk.objc.io/episodes/S01E195-wrapping-map-view)). That makes more sense if we want to work with `MKMapView` in a very specific way or use existing AppKit/UIKit code. But today's approach is suitable if SwiftUI's `Map` is already very close to what we need but we just want to add one little piece to it.

## MapViewReader

04:16 Let's outline the structure for `MapViewReader`. It needs to be generic over the type of its content view. Like `GeometryReader`, it wraps a function that receives a proxy and returns the content view:

```swift
struct MapViewReader<Child: View> {
    var run: (MapViewProxy) -> Child
}
```

05:07 The proxy provides some piece of map view functionality. In this case, we include a method to set the map type:

```swift
class MapViewProxy {
    func setMapType(_ type: MKMapType) {

    }
}
```

05:40 For the implementation of the reader and proxy, we need a way to access the `MKMapView` of the `Map` view that lives inside the reader's child view. We'll follow a technique described in an [article](https://swiftui-lab.com/a-powerful-combo/) from The SwiftUI Lab. By conforming the reader to `NSViewRepresentable`, we can create an inspectable hosting view for the map view:

```swift
struct MapViewReader<Child: View>: NSViewRepresentable {
    var run: (MapViewProxy) -> Child
    
    func makeNSView(context: Context) -> NSHostingView<Child> {
        NSHostingView(rootView: run(/* TODO */))
    }
    
    func updateNSView(_ nsView: NSViewType, context: Context) {
        nsView.rootView = run(/* TODO */)
    }
}
```

07:42 The next step is creating a proxy that can be passed into the `run` function. This proxy will need a reference to an `MKMapView` so that it can update the map type. At some point, we'll find the map view in the view hierarchy and assign it to the proxy. 

Since we want the proxy to be persistent across view updates, we store it in an `NSViewRepresentable` coordinator, which we can access through the context passed into the update method:

```swift
struct MapViewReader<Child: View>: NSViewRepresentable {
    var run: (MapViewProxy) -> Child
    
    final class Coordinator {
        let proxy = MapViewProxy()
    }
    
    func makeCoordinator() -> Coordinator {
        Coordinator()
    }
    
    func makeNSView(context: Context) -> NSHostingView<Child> {
        NSHostingView(rootView: run(context.coordinator.proxy))
    }
    
    func updateNSView(_ nsView: NSViewType, context: Context) {
        nsView.rootView = run(context.coordinator.proxy)
    }
}
```

08:59 When we use this `MapViewReader`, the map view shows up in our interface, which means the hosting view is working:

```swift
struct ContentView: View {
    @State var region: MKCoordinateRegion = MKCoordinateRegion(center: .brandenburgerTor, latitudinalMeters: 200, longitudinalMeters: 200)
    @State var showOverlay = false
    
    var body: some View {
        MapViewReader { proxy in
            Map(coordinateRegion: $region, annotationItems:
                annotations
            , annotationContent: { item in
                MapPin(coordinate: item.location, tint: .blue)
            })
            .toolbar(content: {
                Button("Re-Center") { region.center = .brandenburgerTor }
            })
        }
    }
}
```

## Finding MKMapView

09:36 The next step is to find the `MKMapView` inside the `NSHostingView`. In the `updateNSView` method, we print out the subviews of the hosting view to see if we have access to the view hierarchy at all:

```swift
struct MapViewReader<Child: View>: NSViewRepresentable {
    // ...
    
    func updateNSView(_ nsView: NSViewType, context: Context) {
        nsView.rootView = run(context.coordinator.proxy)
        print(nsView.subviews)
    }
}
```

10:29 We write a method on `NSView` (or on `UIView` if we're in UIKit) that recursively goes through the view hierarchy and returns the first view of the given type:

```swift
extension NSView {
    func firstSubview<T: NSView>(with type: T.Type) -> T? {
        if let result = self as? T { return result }
        for v in subviews {
            if let result = v.firstSubview(with: type) { return result }
        }
        return nil
    }
}
```

12:41 We use the above method to find the `MKMapView` inside the hosting view, and we print the result to the console:

```swift
struct MapViewReader<Child: View>: NSViewRepresentable {
    // ...
    
    func updateNSView(_ nsView: NSViewType, context: Context) {
        nsView.rootView = run(context.coordinator.proxy)
        print(nsView.firstSubview(with: MKMapView.self))
    }
}
```

13:00 The first print reads `nil`, but in subsequent update calls, the map view is found. So we can store it in the proxy:

```swift
struct MapViewReader<Child: View>: NSViewRepresentable {
    // ...
    
    func updateNSView(_ nsView: NSViewType, context: Context) {
        nsView.rootView = run(context.coordinator.proxy)
        context.coordinator.proxy.mapView = nsView.firstSubview(with: MKMapView.self)
    }
}
```

13:42 We add a property to store the optional map view, and we change the view's map type in the `setMapType` method:

```swift
class MapViewProxy {
    fileprivate var mapView: MKMapView?
    
    func setMapType(_ type: MKMapType) {
        mapView?.mapType = type
    }
}
```

14:01 The map type can now be changed via a toolbar button, for example:

```swift
struct ContentView: View {
    @State var region: MKCoordinateRegion = MKCoordinateRegion(center: .brandenburgerTor, latitudinalMeters: 200, longitudinalMeters: 200)
    @State var showOverlay = false
    
    var body: some View {
        MapViewReader { proxy in
            Map(coordinateRegion: $region, annotationItems:
                annotations
            , annotationContent: { item in
                MapPin(coordinate: item.location, tint: .blue)
            })
            .toolbar(content: {
                Button("Re-Center") { region.center = .brandenburgerTor }
                Button("Satellite") { proxy.mapType = .satellite }
            })
        }
    }
}
```

## Both Reading and Writing

14:58 Let's try replacing the `setMapType` method with a computed property:

```swift
class MapViewProxy {
    fileprivate var mapView: MKMapView?
    
    var mapType: MKMapType {
        get { mapView?.mapType ?? .standard }
        set { mapView?.mapType = newValue }
    }
}
```

15:28 Now we want to check the current map type to change the button's label accordingly:

```swift
struct ContentView: View {
    @State var region: MKCoordinateRegion = MKCoordinateRegion(center: .brandenburgerTor, latitudinalMeters: 200, longitudinalMeters: 200)
    @State var showOverlay = false
    
    var body: some View {
        MapViewReader { proxy in
            Map(coordinateRegion: $region, annotationItems:
                annotations
            , annotationContent: { item in
                MapPin(coordinate: item.location, tint: .blue)
            })
            .toolbar(content: {
                Button("Re-Center") { region.center = .brandenburgerTor }
                Button(proxy.mapType == .standard ? "Satellite": "Standard") { proxy.mapType = .satellite }
            })
        }
    }
}
```

16:13 Unfortunately, the button label doesn't change after we click it. And this makes sense: since we're mutating the `MKMapView` directly, SwiftUI doesn't know about any state changes, so it doesn't rerender the button.

16:39 We don't yet know exactly how to solve this. Perhaps there's a good reason for geometry readers to use a read-only proxy and for scroll view readers to use a write-only proxy. We can try to learn more about this in a future episode. But as we've seen, the double-wrapping of Swift views is an interesting technique for uncovering some hidden features.
