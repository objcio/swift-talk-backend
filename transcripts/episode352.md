00:06 Last time, we started working on our anchor reimplementation, but we only got as far as implementing the `.bounds` rect anchor. Today, we want to look at adding support for point anchors, such as `.topLeading` and `.center`.

00:34 It'd be best to write good tests for our anchors, but for now, we'll just create a list of examples in our Mac app and overlay our implementation with SwiftUI's.

## Samples

00:50 We create a new file called `Sample0.swift`, and we put the sample code — `HighlightKey`, `MyHighlightKey`, and `ContentView` — in it. We rename the view to `Sample0`.

01:20 It could make sense to pull out the toggle that switches between our implementation and SwiftUI, but we'll just copy it for each sample.

01:31 We write a new `ContentView`, with a `NavigationView` containing a link to the first sample. We add a second view to the navigation view, which will be displayed in the content area of the navigation view before the first sample is selected:

```swift
struct ContentView: View {
    var body: some View {
        NavigationView {
            NavigationLink(destination: {
                Sample0()
            }, label: {
                Text("Sample 0")
            })

            Text("Select a sample")
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
```

02:21 We add a second sample, `Sample1`, and a preference key, `PointKey`, so that we can propagate the `.topLeading` anchor of the text view:

```swift
struct PointKey: PreferenceKey {
    static var defaultValue: Anchor<CGPoint>?

    static func reduce(value: inout Anchor<CGPoint>?, nextValue: () -> Anchor<CGPoint>?) {
        value = value ?? nextValue()
    }
}

struct Sample1: View {
    @State var myVisibility = true
    var body: some View {
        VStack {
            Toggle("Show MyAnchor implementation", isOn: $myVisibility)
                .padding(.bottom, 30)
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundColor(.accentColor)
            Text("Hello, world!")
                .anchorPreference(key: PointKey.self, value: .topLeading, transform: { $0 })
        }
        .padding()
        .overlayPreferenceValue(PointKey.self) { value in
            // ...
        }
    }
}
```

03:04 Then, we need a different way to visualize the measured anchor. Before, we used an ellipse to show the bounds anchor, but for point anchors, it makes more sense to draw a point:

```swift
struct PointKey: PreferenceKey {
    static var defaultValue: Anchor<CGPoint>?

    static func reduce(value: inout Anchor<CGPoint>?, nextValue: () -> Anchor<CGPoint>?) {
        value = value ?? nextValue()
    }
}

struct Sample1: View {
    @State var myVisibility = true
    var body: some View {
        VStack {
            Toggle("Show MyAnchor implementation", isOn: $myVisibility)
                .padding(.bottom, 30)
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundColor(.accentColor)
            Text("Hello, world!")
                .anchorPreference(key: PointKey.self, value: .topLeading, transform: { $0 })
        }
        .padding()
        .overlayPreferenceValue(PointKey.self) { value in
            if let value {
                GeometryReader { proxy in
                    let position = proxy[value]
                    Circle()
                        .frame(width: 5, height: 5)
                        .foregroundColor(.green)
                        .offset(x: -2.5, y: -2.5)
                        .offset(x: position.x, y: position.y)
                        .opacity(myVisibility ? 0 : 1)
                }
            }
        }
    }
}
```

04:32 In the navigation view, we wrap the link to the first sample in a list, and we add a link to the second sample to the list:

```swift
struct ContentView: View {
    var body: some View {
        NavigationView {
            List {
                NavigationLink(destination: {
                    Sample0()
                }, label: {
                    Text("Sample 0")
                })
                NavigationLink(destination: {
                    Sample1()
                }, label: {
                    Text("Sample 1")
                })
            }
            .listStyle(.sidebar)

            Text("Select a sample")
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
```

05:08 Perhaps it'd be more interesting to use a point other than `.topLeading`, so we let the anchor measure the `.trailing` point instead:

```swift
.anchorPreference(key: PointKey.self, value: .trailing, transform: { $0 })
```

## Trailing Source

05:36 To also make this work for `MyAnchor`, we need both a `.trailing` constant on `MyAnchor.Source` and a subscript for `MyAnchor<CGPoint>` on `GeometryProxy`.

06:08 First, we extend `MyAnchor<CGPoint>.Source` to define the `.trailing` point. To construct a `Source`, we need to provide a `measure` function. This function receives the frame of a view in the global coordinate space, and it should return the trailing point of this frame:

```swift
extension MyAnchor<CGPoint>.Source {
    public static var trailing: Self {
        Self(measure: { CGPoint(x: $0.maxX, y: $0.midY) })
    }
}
```

07:28 Because we'll need to extract various points from a rect, we extend `CGRect` with a subscript that takes a unit point:

```swift
extension CGRect {
    subscript(_ p: UnitPoint) -> CGPoint {
        CGPoint(x: origin.x + width * p.x, y: origin.y + height * p.y)
    }
}
```

08:18 Now we can get the trailing point from a rect by passing the `.trailing` unit point to the subscript. This will make it easy to add the other points later:

```swift
extension MyAnchor<CGPoint>.Source {
    public static var trailing: Self {
        Self(measure: { $0[.trailing] })
    }
}
```

08:31 We duplicate the preference key so that we have a version that uses `MyAnchor` instead of `Anchor`, and we also add a `myAnchorPreference` modifier that takes the new key:

```swift
struct MyPointKey: PreferenceKey {
    static var defaultValue: MyAnchor<CGPoint>?

    static func reduce(value: inout Value, nextValue: () -> Value) {
        value = value ?? nextValue()
    }
}

struct Sample1: View {
    @State var myVisibility = true
    var body: some View {
        VStack {
            Toggle("Show MyAnchor implementation", isOn: $myVisibility)
                .padding(.bottom, 30)
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundColor(.accentColor)
            Text("Hello, world!")
                .anchorPreference(key: PointKey.self, value: .trailing, transform: { $0 })
                .myAnchorPreference(key: MyPointKey.self, value: .trailing, transform: { $0 })
        }
        .padding()
        .overlayPreferenceValue(PointKey.self) { value in
            // ...
        }
    }
}
```

09:32 The code now compiles, but it's not doing anything yet. Before we can display the propagated anchor, we need a subscript on `GeometryProxy` that can resolve point anchors.

## Resolving Point Anchors

09:56 To resolve a point anchor, we need to know the frame of the proxy's own view and the frame of the source view, both in the global coordinate space. We also need a function that can compute a value from these two frames.

11:15 How this result should be computed falls in the domain of `MyAnchor.Source`, because that knows what kind of `CGPoint` it needs to produce. Given a value and a geometry proxy, the source can turn a global value into a local one:

```swift
public struct MyAnchor<Value> {
    var value: Value

    public struct Source {
        var measure: (CGRect) -> Value
        var convertToLocal: (Value, GeometryProxy) -> Value
    }
}
```

12:44 We now need to add this second parameter to the `.bounds` source. In this closure, we receive a source rect and a proxy, and we can do more or less the same as what we did in the subscript — we use the proxy to get the current view's frame in the global coordinate space, and we offset the source rect by the frame's origin to convert it to the local coordinate space:

```swift
extension MyAnchor<CGRect>.Source {
    public static var bounds: Self {
        Self(measure: { $0 }) { sourceRect, proxy in
            let s = proxy.frame(in: .global)
            let o = sourceRect
            return o.offsetBy(dx: -s.origin.x, dy: -s.origin.y)
        }
    }
}
```

14:03 For `.trailing`, the `convertToLocal` function follows the same principle. We get the current view's origin in the global coordinate space, and we offset the source point to convert it to the local coordinate space of the current view:

```swift
extension MyAnchor<CGPoint>.Source {
    public static var trailing: Self {
        Self(measure: { $0[.trailing] }) { sourcePoint, proxy in
            let s = proxy.frame(in: .global).origin
            let o = sourcePoint
            return o.applying(CGAffineTransform(translationX: -s.x, y: -s.y))
        }
    }
}
```

15:50 The next challenge is to make the subscript on `GeometryProxy` generic. We've written it for `MyAnchor<CGRect>` specifically, but we want to be able to call it with any kind of anchor:

```swift
extension GeometryProxy {
    subscript<Value>(_ anchor: MyAnchor<Value>) -> Value {
        // ...
    }
}
```

16:10 We can get the value from the anchor, but that will be a global value, and we need to return a local value. So we need to pass on the `convertToLocal` function from the source:

```swift
public struct MyAnchor<Value> {
    var value: Value
    var convertToLocal: (Value, GeometryProxy) -> Value

    public struct Source {
        var measure: (CGRect) -> Value
        var convertToLocal: (Value, GeometryProxy) -> Value
    }
}

// ...

extension View {
    func myAnchorPreference<Value, Key: PreferenceKey>(key: Key.Type, value: MyAnchor<Value>.Source, transform: @escaping (MyAnchor<Value>) -> Key.Value) -> some View {
        overlay(GeometryReader { proxy in
            let frame = proxy.frame(in: .global)
            let anchorValue = value.measure(frame)
            let anchor = MyAnchor(value: anchorValue, convertToLocal: value.convertToLocal)
            Color.clear.preference(key: key, value: transform(anchor))
        })
    }
}
```

16:46 In the subscript, we can now call `convertToLocal` on the anchor, passing in the anchor's value and `self` as the proxy:

```swift
extension GeometryProxy {
    subscript<Value>(_ anchor: MyAnchor<Value>) -> Value {
        anchor.convertToLocal(anchor.value, self)
    }
}
```

16:59 As a short recap: at the point where we set the anchor preference, we specify the anchor's source. We then take the `convertToLocal` function from the source, and we pack it up in the anchor so that it travels with the anchor up the view hierarchy and down to where we want to use it.

17:23 We're now ready to render the measured point. We duplicate the `overlayPreferenceValue` modifier, replacing `PointKey.self` with `MyPointKey.self`:

```swift
struct Sample1: View {
    @State var myVisibility = true
    var body: some View {
        VStack {
            Toggle("Show MyAnchor implementation", isOn: $myVisibility)
                .padding(.bottom, 30)
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundColor(.accentColor)
            Text("Hello, world!")
                .anchorPreference(key: PointKey.self, value: .trailing, transform: { $0 })
                .myAnchorPreference(key: MyPointKey.self, value: .trailing, transform: { $0 })
        }
        .padding()
        .overlayPreferenceValue(PointKey.self) { value in
            if let value {
                GeometryReader { proxy in
                    let position = proxy[value]
                    Circle()
                        .frame(width: 5, height: 5)
                        .foregroundColor(.green)
                        .offset(x: -2.5, y: -2.5)
                        .offset(x: position.x, y: position.y)
                        .opacity(myVisibility ? 0 : 1)
                }
            }
        }
        .overlayPreferenceValue(MyPointKey.self) { value in
            if let value {
                GeometryReader { proxy in
                    let position = proxy[value]
                    Circle()
                        .frame(width: 5, height: 5)
                        .foregroundColor(.green)
                        .offset(x: -2.5, y: -2.5)
                        .offset(x: position.x, y: position.y)
                        .opacity(myVisibility ? 1 : 0)
                }
            }
        }
    }
}
```

## Center Source

18:02 Let's quickly add a `.center` anchor as well:

```swift
extension MyAnchor<CGPoint>.Source {
    public static var center: Self {
        Self(measure: { $0[.center] }) { sourcePoint, proxy in
            let s = proxy.frame(in: .global).origin
            let o = sourcePoint
            return o.applying(CGAffineTransform(translationX: -s.x, y: -s.y))
        }
    }
    
    public static var trailing: Self {
        Self(measure: { $0[.trailing] }) { sourcePoint, proxy in
            let s = proxy.frame(in: .global).origin
            let o = sourcePoint
            return o.applying(CGAffineTransform(translationX: -s.x, y: -s.y))
        }
    }
}
```

18:48 The only difference between these two constants is the unit point used to measure. So we can create a static method that returns a point anchor for any unit point and get rid of the code duplication:

```swift
extension MyAnchor<CGPoint>.Source {
    public static func unitPoint(_ p: UnitPoint) -> Self {
        Self(measure: { $0[p] }) { sourcePoint, proxy in
            let s = proxy.frame(in: .global).origin
            let o = sourcePoint
            return o.applying(CGAffineTransform(translationX: -s.x, y: -s.y))
        }
    }
    public static var center: Self {
        unitPoint(.center)
    }

    public static var trailing: Self {
        unitPoint(.trailing)
    }
}
```

19:24 It works, but there's a subpixel difference between our center point and that of SwiftUI. If we `dump` the anchor's value, we can perhaps see where this comes from:

```swift
struct Sample1: View {
    @State var myVisibility = true
    var body: some View {
        VStack {
            // ...
        }
        .padding()
        .overlayPreferenceValue(PointKey.self) { value in
            if let value {
                let _ = dump(value)
                GeometryReader { proxy in
                    // ...
                }
            }
        }
        .overlayPreferenceValue(MyPointKey.self) { value in
            if let value {
                let _ = dump(value)
                GeometryReader { proxy in
                    // ...
                }
            }
        }
    }
}
```

20:13 Running this, we see there's a difference of `0.25` points in both directions between `MyAnchor` and `Anchor`. So there's definitely something funny going on, and we'll keep this in mind as we continue our reimplementation of `Anchor` — it might be fixed automatically along the way.
