00:06 Let's continue with our reimplementation of the matched geometry effect. Last time, we matched up the sizes of views, and now we'll also match up their positions.

## Namespace and Identifier

00:20 Before we get to that, we want to take a look at how the API uses a namespace and identifier to group views together.

00:31 When we add another circle view and assign it a different ID than the other views use, we see that SwiftUI's matched geometry effect doesn't affect this new circle, but our implementation does:

```swift
struct Sample: View {
    var builtin = true
    @Namespace var ns

    var body: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(Color.red)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns)
                .frame(width: 100, height: 100)
            Circle()
                .fill(Color.green)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, isSource: false)
                .frame(height: 50)
                .border(Color.blue)
            Circle()
                .fill(Color.blue)
                .frame(width: 25, height: 25)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID2", in: ns, isSource: false)
        }
        .frame(width: 150, height: 100)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/259-1.png)

01:25 The `FrameKey` preference key we use to propagate geometry information up from the source view is no longer good enough. In addition to storing a single `CGRect`, we need to keep track of a dictionary that maps namespaces and identifiers to frames:

```swift
typealias GeometryEffectDatabase = [GeometryKey: CGRect]
```

02:24 For the dictionary's key, we need a `Hashable` type that combines a namespace and an identifier:

```swift
struct GeometryKey: Hashable {
    var namespace: Namespace.ID
    var id: AnyHashable
}
```

02:24 We erase the identifier's type by using `AnyHashable` because we don't want to add a generic parameter that would prevent us from storing keys with different types of identifiers together in a single dictionary.

02:59 Now we can refactor `FrameKey` into a `GeometryEffectKey`. The key's default value is an empty dictionary. Its `reduce` method merges two dictionaries into one while also printing a warning if duplicate keys are found, because this means that multiple source views exist in the same namespace and with the same identifier:

```swift
struct GeometryEffectKey: PreferenceKey, EnvironmentKey {
    static var defaultValue: GeometryEffectDatabase = [:]
    static func reduce(value: inout Value, nextValue: () -> Value) {
        value.merge(nextValue(), uniquingKeysWith: {
            print("Duplicate isSource views")
            return $1
        })
    }
}
```

03:56 With this new preference key in place, we also have to update the extension of `EnvironmentValues`:

```swift
extension EnvironmentValues {
    var geometryEffectDatabase: GeometryEffectKey.Value {
        get { self[GeometryEffectKey.self] }
        set { self[GeometryEffectKey.self] = newValue }
    }
}
```

04:30 We update our `MatchedGeometryEffect` view modifier to work with the new geometry database. We read the geometry database from the environment, we use a computed property to pick the frame out of this database, and we apply the frame to the destination view. Or, if `isSource` is set to `true`, we use the `GeometryEffectKey` to propagate the source geometry up through the preferences:

```swift
struct MatchedGeometryEffect<ID: Hashable>: ViewModifier {
    var id: ID
    var namespace: Namespace.ID
    var isSource: Bool = true
    @Environment(\.geometryEffectDatabase) var database
    
    var key: GeometryKey {
        GeometryKey(namespace: namespace, id: id)
    }
    
    var frame: CGRect? { database[key] }
    
    func body(content: Content) -> some View {
        Group {
            if isSource {
                content
                    .overlay(GeometryReader { proxy in
                        let f = proxy.frame(in: .global)
                        Color.clear.preference(key: GeometryEffectKey.self, value: [key: f])
                    })
            } else {
                content
                    .hidden()
                    .overlay(
                        content
                            .frame(width: frame?.size.width, height: frame?.size.height)
                        , alignment: .topLeading
                    )
            }
        }
    }
}
```

05:50 Finally, we update the `ApplyGeometryEffects` view modifier to pass the geometry database down the view tree through the environment:

```swift
struct ApplyGeometryEffects: ViewModifier {
    @State var database: GeometryEffectDatabase = [:]
    
    func body(content: Content) -> some View {
        content
            .environment(\.geometryEffectDatabase, database)
            .onPreferenceChange(GeometryEffectKey.self) {
                database = $0
            }
    }
}
```

06:37 The code now compiles and the two implementations produce the same results:

![](https://d2sazdeahkz1yk.cloudfront.net/images/259-2.png)

The green circle's size is matched with the rectangle's size, but the blue circle isn't affected because it uses a different identifier. If we give the blue circle the same identifier, it too adopts the rectangle's size. And if we give it a different namespace, it goes back to being unaffected by the geometry effect.

## Matching Positions

07:20 Next, we want to also match the views' positions. The green circle needs to be offset to be aligned with the red rectangle. For this, we need to measure the original frame and compute the difference between this frame's origin and the rectangle's origin.

08:28 We write a function that measures a view and calls us back with the frame. Within the `onPreferenceChange` block, we can force-unwrap the optional frame value from the `FrameKey` preference because we know it's there:

```swift
struct FrameKey: PreferenceKey {
    static var defaultValue: CGRect?
    static func reduce(value: inout CGRect?, nextValue: () -> CGRect?) {
        value = value ?? nextValue()
    }
}

extension View {
    func onFrameChange(_ f: @escaping (CGRect) -> ()) -> some View {
        overlay(GeometryReader { proxy in
            Color.clear.preference(key: FrameKey.self, value: proxy.frame(in: .global))
        }).onPreferenceChange(FrameKey.self, perform: {
            f($0!)
        })
    }
}
```

09:44 We call the above function on the original content view, and we store the received frame in a state variable:

```swift
struct MatchedGeometryEffect<ID: Hashable>: ViewModifier {
    var id: ID
    var namespace: Namespace.ID
    var isSource: Bool = true
    @Environment(\.geometryEffectDatabase) var database
    
    var key: GeometryKey {
        GeometryKey(namespace: namespace, id: id)
    }
    
    var frame: CGRect? { database[key] }
    @State var originalFrame: CGRect?
    
    func body(content: Content) -> some View {
        Group {
            if isSource {
                // ...
            } else {
                content
                    .onFrameChange {
                        self.originalFrame = $0
                    }
                    .hidden()
                    .overlay(
                        content
                            .frame(width: frame?.size.width, height: frame?.size.height)
                        , alignment: .topLeading
                    )
            }
        }
    }
}
```

10:15 Now we can compare this to the frame from the source view. By subtracting the origin of the original view's frame from the source frame's origin, we calculate the offset needed to align the view to the source view. We apply this offset to the overlay view:

```swift
struct MatchedGeometryEffect<ID: Hashable>: ViewModifier {
    var id: ID
    var namespace: Namespace.ID
    var isSource: Bool = true
    @Environment(\.geometryEffectDatabase) var database
    
    var key: GeometryKey {
        GeometryKey(namespace: namespace, id: id)
    }
    
    var frame: CGRect? { database[key] }
    @State var originalFrame: CGRect?
    var offset: CGSize {
        guard let target = frame, let original = originalFrame else {
            return .zero
        }
        return CGSize(width: target.minX - original.minX, height: target.minY - original.minY)
    }
    
    func body(content: Content) -> some View {
        Group {
            if isSource {
                // ...
            } else {
                content
                    .onFrameChange {
                        self.originalFrame = $0
                    }
                    .hidden()
                    .overlay(
                        content
                            .offset(offset)
                            .frame(width: frame?.size.width, height: frame?.size.height)
                        , alignment: .topLeading
                    )
            }
        }
    }
}
```

12:00 After we update the built-in matched geometry effect to use `.frame` as its `properties` parameter (to synchronize both position and size), it produces the same results as our implementation:

![](https://d2sazdeahkz1yk.cloudfront.net/images/259-3.png)

12:22 Now we want to see what happens if we synchronize just the position or just the size. So we add a `properties` parameter to `myMatchedGeometryEffect`, and we pass its value on to both the built-in effect and our view modifier:

```swift
extension View {
    func myMatchedGeometryEffect<ID: Hashable>(useBuiltin: Bool = true, id: ID, in ns: Namespace.ID, properties: MatchedGeometryProperties = .frame, isSource: Bool = true) -> some View {
        Group {
            if useBuiltin {
                self.matchedGeometryEffect(id: id, in: ns, properties: properties, isSource: isSource)
            } else {
                modifier(MatchedGeometryEffect(id: id, namespace: ns, properties: properties, isSource: isSource))
            }
        }
    }
}
```

```swift
struct MatchedGeometryEffect<ID: Hashable>: ViewModifier {
    var id: ID
    var namespace: Namespace.ID
    var properties: MatchedGeometryProperties
    // ...
}
```

13:09 From the sample view, where we call `myMatchedGeometryEffect`, we pass in a `properties` value:

```swift
struct Sample: View {
    var builtin = true
    var properties: MatchedGeometryProperties
    @Namespace var ns

    var body: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(Color.red)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties)
                .frame(width: 100, height: 100)
            Circle()
                .fill(Color.green)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, isSource: false)
                .frame(height: 50)
                .border(Color.blue)
        }
        .frame(width: 150, height: 100)
    }
}
```

13:53 To switch between different `properties` values, we add a picker to `ContentView`:

```swift
struct ContentView: View {
    @State var properties: MatchedGeometryProperties = .frame
    
    var body: some View {
        VStack {
            Picker("Properties", selection: $properties) {
                Text("Position").tag(MatchedGeometryProperties.position)
                Text("Size").tag(MatchedGeometryProperties.size)
                Text("Frame").tag(MatchedGeometryProperties.frame)
            }
            Sample(builtin: true, properties: properties)
            Sample(builtin: false, properties: properties)
        }
        .modifier(ApplyGeometryEffects())
        .padding(100)
    }
}
```

15:02 And to tag the picker's options with `MatchedGeometryProperties` values, we have to conform this type to `Hashable`:

```swift
extension MatchedGeometryProperties: Hashable {}
```

## Non-Flexible Views

15:20 Before we move on to handling the various settings for `properties`, let's keep playing with the default `.frame` setting and look at an issue with our implementation that occurs when we try to apply the matched geometry effect to non-flexible views. 

16:03 We add another circle, we give it a fixed frame, and we apply the effect to that frame:

```swift
struct Sample: View {
    var builtin = true
    var properties: MatchedGeometryProperties
    @Namespace var ns

    var body: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(Color.red)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties)
                .frame(width: 100, height: 100)
            Circle()
                .fill(Color.green)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, isSource: false)
                .frame(height: 50)
                .border(Color.blue)
            Circle()
                .fill(Color.blue)
                .frame(width: 25, height: 25)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, isSource: false)
                .border(Color.blue)
        }
        .frame(width: 150, height: 100)
    }
}
```

Now the effect proposes a frame using the source view's geometry to the circle's fixed frame, but the fixed frame still draws itself at 25 by 25 pixels:

![](https://d2sazdeahkz1yk.cloudfront.net/images/259-4.png)

16:40 We center the blue circle, but SwiftUI puts it at the top-right corner for some reason. And when we switch to matching only the positions or sizes, more differences show up between SwiftUI and our implementation.

17:03 However, as long as the destination view is flexible, our implementation of the matched geometry effect works the same as the built-in one. In the next episode, we'll take care of the glitches with fixed-sized views.
