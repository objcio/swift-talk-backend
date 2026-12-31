00:06 Today, we want to finish up our anchor reimplementation. One big piece that's still missing: we need to take into account any transformations applied to views, such as scale or rotation effects. 

We can see how ignoring these transformations is a problem if we use a `.trailing` anchor and apply a rotation effect to the view:

```swift
Text("Hello, world!")
    .anchorPreference(key: PointKey.self, value: .trailing, transform: { $0 })
    .myAnchorPreference(key: MyPointKey.self, value: .trailing, transform: { $0 })
    .rotationEffect(.degrees(45))
```

01:09 `MyAnchor` shows the original, unrotated position, whereas SwiftUI's anchor takes the rotation into account and shows the correct position:

![](https://d2sazdeahkz1yk.cloudfront.net/images/353-1.png)

01:19 SwiftUI's anchor measures the trailing point of the rotated view. Our implementation, on the other hand, takes the rotated view, measures the view's bounding box, and then computes the trailing point, which is wrong. So how do we fix this?

01:46 We can't figure out the view's transformation via the geometry proxy. In other words, computing the transformation at the point where we resolve the anchor is impossible, because we don't know what kind of effects are applied to the source view. Instead, we need to make sure to measure and propagate the correct point in the global coordinate space.

02:24 Currently, we're measuring the frame of the view we apply our anchor to by overlaying the view with a geometry reader. This gives us the view's frame, which we use to compute anchor values. But if the view is rotated by 45 degrees, the frame we get is the bounding box around the rotated view, and we can't find the correct points, such as `topLeading` or `trailing`, in the coordinate space of the rotated view. The only way to find the correct coordinates is by inserting a helper view.

## Refactoring Measurements

03:39 In `myAnchorPreference`, we currently create an overlay with a geometry reader, which fills the bounding box of the underlying view:

```swift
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

04:04 But we want to move the overlay with the geometry reader into a nested overlay, in which we create a `Color.clear` view with an explicit size and offset:

```swift
extension View {
    func myAnchorPreference<Value, Key: PreferenceKey>(key: Key.Type, value: MyAnchor<Value>.Source, transform: @escaping (MyAnchor<Value>) -> Key.Value) -> some View {
        overlay(alignment: .topLeading) {
            Color.clear
                .frame(width: nil, height: nil)
                .offset(x: 0, y: 0)
                .overlay(GeometryReader { proxy in
                    let frame = proxy.frame(in: .global)
                    let anchorValue = value.measure(frame)
                    let anchor = MyAnchor(value: anchorValue, convertToLocal: value.convertToLocal)
                        Color.clear.preference(key: key, value: transform(anchor))
                    })
            }
        }
    }
}
```

05:58 The width, height, and offset will have to be provided by the anchor's source. So we add two more properties to `MyAnchor<Value>.Source` — an optional size, and an offset. By default, the size can be `nil`, and the offset can be `.zero`:

```swift
public struct MyAnchor<Value> {
    var value: Value
    var convertToLocal: (Value, GeometryProxy) -> Value

    public struct Source {
        var size: CGSize? = nil
        var offset: CGPoint = .zero
        var measure: (CGRect) -> Value
        var convertToLocal: (Value, GeometryProxy) -> Value
    }
}
```

07:07 With the anchor source providing the above properties, we can now set the size and offset on the measuring view:

```swift
extension View {
    func myAnchorPreference<Value, Key: PreferenceKey>(key: Key.Type, value: MyAnchor<Value>.Source, transform: @escaping (MyAnchor<Value>) -> Key.Value) -> some View {
        overlay(alignment: .topLeading) {
            Color.clear
                .frame(width: value.size?.width, height: value.size?.height)
                .offset(x: value.offset.x, y: value.offset.y)
                .overlay(GeometryReader { proxy in
                    let frame = proxy.frame(in: .global)
                    let anchorValue = value.measure(frame)
                    let anchor = MyAnchor(value: anchorValue, convertToLocal: value.convertToLocal)
                        Color.clear.preference(key: key, value: transform(anchor))
                    })
            }
        }
    }
}
```

07:24 For the `.bounds` source, we set the size to `nil`, so that we don't modify the clear view's frame and it becomes the same size as the view it's overlaid on. The same goes for the offset: by using offset zero, we'll measure the bounds.

## Rotated Sample

07:59 We create a new sample view with a rotation effect to try this out:

```swift
fileprivate struct PointKey: PreferenceKey {
    static var defaultValue: Anchor<CGPoint>?

    static func reduce(value: inout Anchor<CGPoint>?, nextValue: () -> Anchor<CGPoint>?) {
        value = value ?? nextValue()
    }
}

fileprivate struct MyPointKey: PreferenceKey {
    static var defaultValue: MyAnchor<CGPoint>?

    static func reduce(value: inout Value, nextValue: () -> Value) {
        value = value ?? nextValue()
    }
}

struct Sample2: View {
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
                .rotationEffect(.degrees(45))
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

08:52 And we add the new sample to the sidebar:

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
                NavigationLink(destination: {
                    Sample2()
                }, label: {
                    Text("Sample 2")
                })
            }
            .listStyle(.sidebar)

            Text("Select a sample")
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
```

09:25 We now have a rotated sample view, and it's still broken because we aren't yet providing the correct size and offset from the `.trailing` anchor source; we're only specifying the `measure` and `convertToLocal` functions. Since we're measuring points now, we can use `.zero` for the size:

```swift
extension MyAnchor<CGPoint>.Source {
    public static func unitPoint(_ p: UnitPoint) -> Self {
        Self(size: .zero, offset: /*...*/, measure: { $0[p] }, convertToLocal: { sourcePoint, proxy in
            let s = proxy.frame(in: .global).origin
            let o = sourcePoint
            return o.applying(.init(translationX: -s.x, y: -s.y))
        })
    }

    public static var center: Self {
        unitPoint(.center)
    }

    public static var trailing: Self {
        unitPoint(.trailing)
    }
}
```

10:14 We need an absolute value for the offset, but we only have a unit point. Since we don't yet know the view's actual size when we define this source, we should delay the offset computation by changing the `offset` property into a function that receives a `CGSize`. We can still return `.zero` by default:

```swift
public struct MyAnchor<Value> {
    var value: Value
    var convertToLocal: (Value, GeometryProxy) -> Value

    public struct Source {
        var size: CGSize? = nil
        var offset: (CGSize) -> CGPoint = { _ in .zero }
        var measure: (CGRect) -> Value
        var convertToLocal: (Value, GeometryProxy) -> Value
    }
}
```

11:02 In the `unitPoint` helper method, we can now compute the offset from the size we receive. The `measure` function also changes; it no longer needs to compute a unit point's position within a rect. Since the offset already puts the clear measuring view at the correct spot, `measure` just needs to return the view's origin:

```swift
extension MyAnchor<CGPoint>.Source {
    public static func unitPoint(_ p: UnitPoint) -> Self {
        Self(size: .zero, offset: { size in
            .init(x: size.width * p.x, y: size.height * p.y)
        }, measure: { $0.origin }, convertToLocal: { sourcePoint, proxy in
            let s = proxy.frame(in: .global).origin
            let o = sourcePoint
            return o.applying(.init(translationX: -s.x, y: -s.y))
        })
    }
    // ...
}
```

11:55 In `myAnchorPreference`, we need to pass a size into the `offset` function, but we don't have a size, so we need another geometry reader:

```swift
extension View {
    func myAnchorPreference<Value, Key: PreferenceKey>(key: Key.Type, value: MyAnchor<Value>.Source, transform: @escaping (MyAnchor<Value>) -> Key.Value) -> some View {
        overlay(alignment: .topLeading) {
            GeometryReader { outerProxy in
                let offset = value.offset(outerProxy.size)
                Color.clear
                    .frame(width: value.size?.width, height: value.size?.height)
                    .offset(x: offset.x, y: offset.y)
                    .overlay(GeometryReader { innerProxy in
                        let frame = innerProxy.frame(in: .global)
                        let anchorValue = value.measure(frame)
                        let anchor = MyAnchor(value: anchorValue, convertToLocal: value.convertToLocal)
                        Color.clear.preference(key: key, value: transform(anchor))
                    })
            }
        }
    }
}
```

12:43 The code compiles, and the bounds sample still works correctly. But the trailing point in the second sample isn't where it should be: the measured point seems to always be the top-leading point. So, somehow our offset isn't working right.

13:15 We need to move the offset line down to after the geometry reader overlay, so that the overlay is actually on top of the offset pixel:

```swift
extension View {
    func myAnchorPreference<Value, Key: PreferenceKey>(key: Key.Type, value: MyAnchor<Value>.Source, transform: @escaping (MyAnchor<Value>) -> Key.Value) -> some View {
        overlay(alignment: .topLeading) {
            GeometryReader { outerProxy in
                let offset = value.offset(outerProxy.size)
                Color.clear
                    .frame(width: value.size?.width, height: value.size?.height)
                    .overlay(GeometryReader { innerProxy in
                        let frame = innerProxy.frame(in: .global)
                        let anchorValue = value.measure(frame)
                        let anchor = MyAnchor(value: anchorValue, convertToLocal: value.convertToLocal)
                        Color.clear.preference(key: key, value: transform(anchor))
                    })
                    .offset(x: offset.x, y: offset.y)
            }
        }
    }
}
```

13:24 Now the trailing position is back, for both the unrotated and the rotated view.

13:35 In `Sample1`, we check if our updates have done anything to get rid of the differences in the measured center points, but they're still there, unfortunately. The center point measured by our anchor and that of SwiftUI are still off by a quarter pixel, which seems to be a rounding issue. The SwiftUI implementation probably doesn't use geometry readers and preferences, but it uses the actual layout system, where pixel alignment can work slightly differently.

## Rect Anchors

14:13 Our anchors now work well with rotation effects, and scale effects were already being handled correctly. But what we don't have yet are anchor sources that let us specify a rect in absolute coordinates. Let's see if we can add this source type and if it works with view transformations.

14:50 The missing anchor source is called `rect`, and it's a function that takes a `CGRect` in absolute coordinates in the view's local coordinate space:

```swift
extension MyAnchor<CGRect>.Source {
    public static func rect(_ r: CGRect) -> Self {
        
    }
}
```

15:59 We set the source's size and offset to the rect's dimensions and origin, respectively:

```swift
extension MyAnchor<CGRect>.Source {
    public static func rect(_ r: CGRect) -> Self {
        Self(size: r.size, offset: { _ in
            r.origin
        }, measure: {
            $0
        }, convertToLocal: { sourceRect, proxy in
            let s = proxy.frame(in: .global)
            let o = sourceRect
            return o.offsetBy(dx: -s.origin.x, dy: -s.origin.y)
        })
    }
```

17:19 We duplicate `Sample0` and replace the anchor with a `rect` anchor:

```swift
fileprivate struct HighlightKey: PreferenceKey {
    static var defaultValue: Anchor<CGRect>?

    static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) {
        value = value ?? nextValue()
    }
}

fileprivate struct MyHighlightKey: PreferenceKey {
    static var defaultValue: MyAnchor<CGRect>?

    static func reduce(value: inout MyAnchor<CGRect>?, nextValue: () -> MyAnchor<CGRect>?) {
        value = value ?? nextValue()
    }
}

struct Sample3: View {
    @State var myVisibility = true
    var body: some View {
        VStack {
            Toggle("Show MyAnchor implementation", isOn: $myVisibility)
                .padding(.bottom, 30)
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundColor(.accentColor)
            Text("Hello, world!")
                .anchorPreference(key: HighlightKey.self, value: .rect(.init(x: 10, y: 10, width: 20, height: 20)), transform: { $0 })
                .myAnchorPreference(key: MyHighlightKey.self, value: .rect(.init(x: 10, y: 10, width: 20, height: 20)), transform: { $0 })
        }
        .padding()
        // ...
    }
}
```

We can also change how the anchor is rendered in this sample — we remove the padding, and we replace the ellipse with a rectangle:

``swift
struct Sample3: View {
    @State var myVisibility = true
    var body: some View {
        VStack {
            // ...
        }
        .padding()
        .overlayPreferenceValue(HighlightKey.self) { value in
            if let value {
                GeometryReader { proxy in
                    let frame = proxy[value]
                    Rectangle()
                        .stroke(Color.red, lineWidth: 2)
                        .frame(width: frame.width, height: frame.height)
                        .offset(x: frame.origin.x, y: frame.origin.y)
                        .opacity(myVisibility ? 0 : 1)
                }
            }
        }
        .overlayPreferenceValue(MyHighlightKey.self) { value in
            if let value {
                GeometryReader { proxy in
                    let frame = proxy[value]
                    Rectangle()
                        .stroke(Color.red, lineWidth: 2)
                        .frame(width: frame.width, height: frame.height)
                        .offset(x: frame.origin.x, y: frame.origin.y)
                        .opacity(myVisibility ? 1 : 0)
                }
            }
        }
    }
}
```

17:46 We add `Sample3` to `ContentView`:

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
                NavigationLink(destination: {
                    Sample2()
                }, label: {
                    Text("Sample 2")
                })
                NavigationLink(destination: {
                    Sample3()
                }, label: {
                    Text("Sample 3")
                })
            }
            .listStyle(.sidebar)
            
            Text("Select a sample")
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
```

18:57 Our implementation draws the same result as SwiftUI, so it's looking good. Now let's also try and see if everything keeps working when we apply scale and rotation effects:

```swift
struct Sample3: View {
    @State var myVisibility = true
    var body: some View {
        VStack {
            // ...
            Text("Hello, world!")
                .anchorPreference(key: HighlightKey.self, value: .rect(.init(x: 10, y: 10, width: 20, height: 20)), transform: { $0 })
                .myAnchorPreference(key: MyHighlightKey.self, value: .rect(.init(x: 10, y: 10, width: 20, height: 20)), transform: { $0 })
                .scaleEffect(2)
                .rotationEffect(.degrees(30))

        }
        .padding()
        // ...
}
```

19:31 That works fine too. The anchor shows the bounding box of the rotated and scaled rectangle within the text view's coordinate space:

![](https://d2sazdeahkz1yk.cloudfront.net/images/353-2.png)

## Discussion

19:58 As we said, SwiftUI anchors probably aren't implemented in the same way we did it, but we can actually replicate their API and behavior in SwiftUI. And in doing so, we got a better understanding of what anchors are, how they can be used, and what their limitations are.

20:28 Some parts of the API are still missing. Specific point anchor sources, like `.top` and `.bottom`, can easily be added using the `unitPoint` helper. SwiftUI's anchors also allow us to provide multiple points at once. For example, we can create a source that provides both the `.topLeading` and `.bottomTrailing` points. We'll leave adding this as an exercise for the interested viewer.
