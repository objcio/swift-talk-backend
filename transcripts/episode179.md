00:06 In this final episode of the SwiftUI-based shopping cart series, we'll be refactoring and cleaning up our code.

00:27 We received [some feedback](https://twitter.com/thomaskrajacic/status/1192849501381373952) on Twitter, bringing up the fact that we ended up with a huge amount of declarative code, and that this could have been prevented by implementing the same thing in UIKit. We agree that the code is currently quite messy, and working in SwiftUI can still feel very foreign, but it would be interesting to actually see a UIKit implementation and compare the two versions.

01:18 A lot of noise is added to our code by the scattered use of preferences, overlays, and geometry readers, but luckily, we can do something about it.

## Preference Keys

01:36 For an easy first win, we can abstract away the various keys we use to store preferences. Each type of value we want to store as a preference requires us to define a unique key, but the implementation of all these keys is more or less the same. We can avoid some of this code duplication by introducing a generic key.

02:23 We add a `TaggedKey` that takes two generic parameters — one for the value it stores, and one to make the key a unique type. This key can be used to store any preference whose first non-`nil` value we're interested in:

```swift
// This key takes the first non-`nil` value
struct TaggedKey<Value, Tag>: PreferenceKey {
    static var defaultValue: Value? { nil }
    static func reduce(value: inout Value?, nextValue: () -> Value?) {
        value = value ?? nextValue()
    }
}
```

03:34 Now we need two different types to tag the key with. Since these types don't need to do anything — they're only there as an identifier — we can use empty enums:

```swift
enum DragRect {}
enum DropRect {}
```

04:04 And just to make sure that the rest of our code keeps compiling, we define a type alias to replace each of the keys we were using:

```swift
typealias DragRectKey = TaggedKey<CGRect, DragRect>
typealias DropRectKey = TaggedKey<CGRect, DropRect>
```

04:40 Even though we've introduced a few extra types, we've defined the common behavior of the keys in a single place. And strictly speaking, we didn't have to create the type aliases: we also could've updated the call sites to use the `TaggedKey` type directly.

05:13 There's another key in our code that we can maybe get rid of:

```swift
struct AnchorKey<A>: PreferenceKey {
    typealias Value = Anchor<A>?
    static var defaultValue: Value { nil }
    
    static func reduce(value: inout Value, nextValue: () -> Value) {
        value = nextValue()
    }
}
```

05:29 We can rewrite this key as a type alias and use `Anchor<A>` as the tag:

```swift
typealias AnchorKey<A> = TaggedKey<Anchor<A>, Anchor<A>>
```

05:55 Since we only use this key inside `overlayWithAnchor`, we can move the type alias into the same scope. This also allows us to use a void type for the tag, since we're only using the key locally:

```swift
extension View {
    func overlayWithAnchor<A, V: View>(value: Anchor<A>.Source, transform: @escaping (Anchor<A>) -> V) -> some View {
        typealias AnchorKey<A> = TaggedKey<Anchor<A>, Anchor<A>>

        return self
            .anchorPreference(key: AnchorKey<A>.self, value: value, transform: { $0 })
            .overlayPreferenceValue(AnchorKey<A>.self, { anchor in
                transform(anchor!)
            })
    }
}
```

06:28 Furthermore, since we don't use `AnchorKey<A>` anywhere else, we can simply assign the type to a local variable and use that variable instead:

```swift
extension View {
    func overlayWithAnchor<A, V: View>(value: Anchor<A>.Source, transform: @escaping (Anchor<A>) -> V) -> some View {
        let key = TaggedKey<Anchor<A>, ()>.self

        return self
            .anchorPreference(key: key, value: value, transform: { $0 })
            .overlayPreferenceValue(key, { anchor in
                transform(anchor!)
            })
    }
}
```

06:49 There's one more thing we can do to be good SwiftUI citizens, and that is to reset a preference value after we use it so that it doesn't escape the context where we need it.

We can follow the good example of a stack view like `HStack` or `VStack`, which reads local preferences from its subviews to decide the order in which to lay out the subviews. The stack view then clears those preferences so that they don't propagate up the view tree any further.

By resetting the preference back to `nil`, we make it explicit that the value is only used locally:

```swift
extension View {
    func overlayWithAnchor<A, V: View>(value: Anchor<A>.Source, transform: @escaping (Anchor<A>) -> V) -> some View {
        let key = TaggedKey<Anchor<A>, ()>.self

        return self
            .anchorPreference(key: key, value: value, transform: { $0 })
            .overlayPreferenceValue(key, { anchor in
                transform(anchor!)
            })
            .preference(key: key, value: nil)
    }
}
```

## Overlays, Geometry Readers, and Preferences

08:26 Another pattern we use in a couple of places is that of a `GeometryReader` inside an overlay that stores some geometric value as a preference. We subsequently read this using `onPreferenceChange` in order to store the value as a state property:

```swift
struct ContentView: View {
    // ...
    @State var dragRect: CGRect? = nil
    @State var dropRect: CGRect? = nil
    
    var body: some View {
        VStack {
            // ...
            HStack {
                // ...
            }
            .frame(height: 50)
            .padding()
            .background(Color(white: isInDropZone ? 0.7 : 0.5))
            .overlay(GeometryReader { proxy in
                Color.clear.preference(key: DropRectKey.self, value: proxy.frame(in: .global))
            })
        }
        .onPreferenceChange(DragRectKey.self) { self.dragRect = $0 }
        .onPreferenceChange(DropRectKey.self) { self.dropRect = $0 }
    }
    
    // ...
}
```

09:40 The overlay is particularly useful because it takes on the layout of the view it's overlaying, and by placing a `GeometryReader` inside the overlay, we get access to that layout's information. Placing the `GeometryReader` in a view's background layer would have the same effect, because just like an overlay, a background layer adopts the frame of its original view.

10:46 Let's encapsulate the described pattern in a helper method that takes care of both storing a geometric value as a preference and reading it back. We make this method generic over a `Value` type that represents the value we're interested in:

```swift
extension View {
    func onGeometryChange<Value>() -> some View {
        self.overlay(GeometryReader { proxy in
            // set preference ...
        })
    }
}
```

11:52 We take a function parameter that can produce a value from the geometry proxy, and we again turn to `TaggedKey` to store the preference:

```swift
extension View {
    func onGeometryChange<Value>(compute: @escaping (GeometryProxy) -> Value) -> some View {
        let key = TaggedKey<Value, ()>.self
        return self.overlay(GeometryReader { proxy in
            Color.clear.preference(key: key, value: compute(proxy))
        })
    }
}
```

12:50 We then take a second function that gets access to the stored value from our call to `onPreferenceChange`. And because we're calling `onPreferenceChange`, the `Value` type needs to conform to `Equatable`:

```swift
extension View {
    func onGeometryChange<Value>(compute: @escaping (GeometryProxy) -> Value, onChange: @escaping (Value) -> ()) -> some View where Value: Equatable {
        let key = TaggedKey<Value, ()>.self
        return self.overlay(GeometryReader { proxy in
            Color.clear.preference(key: key, value: compute(proxy))
        }).onPreferenceChange(key) { value in
            onChange(value!)
        }
    }
}
```

13:52 We might ask ourselves why we need two separate functions: one to produce a value, and one to use the value. It would be faster to simply use a value from the proxy directly. But in doing so, we'd be modifying the view's state while the view is being rendered, which, as the compiler would tell us, can result in undefined behavior. However, we are allowed to modify the view state inside `onPreferenceChange`, so we call our `onChange` callback from there.

14:47 As a last step, we clear out the preference by setting it to `nil`:

```swift
extension View {
    func onGeometryChange<Value>(compute: @escaping (GeometryProxy) -> Value, onChange: @escaping (Value) -> ()) -> some View where Value: Equatable {
        let key = TaggedKey<Value, ()>.self
        return self.overlay(GeometryReader { proxy in
            Color.clear.preference(key: key, value: compute(proxy))
        }).onPreferenceChange(key) { value in
            onChange(value!)
        }.preference(key: key, value: nil)
    }
}
```

15:06 Note that the force-unwrap of the preference value is now safely hidden away inside this helper.

15:21 Back in the `ContentView`, we can now make use of the helper:

```swift
HStack {
    // ...
}
.frame(height: 50)
.padding()
.background(Color(white: isInDropZone ? 0.7 : 0.5))
.onGeometryChange(compute: { $0.frame(in: .global) }, onChange: { self.dropRect = $0 })
```

16:03 With that in place, we can remove the `DropRect` enum and the `DropRectKey` type alias.

## Drag Rect

16:14 It's a little bit trickier to use the new helper to obtain the dragged item's frame. Currently, we're creating an overlay inside `Draggable`, but we're not reading back the preference; we do this in `ContentView` instead. And it's a bit weird to have these two actions so loosely coupled in this case.

16:59 By using the helper, we effectively move the call to `onPreferenceChange` inside `Draggable`, and then we use another callback to pass out the dragged rect:

```swift
struct Draggable<Content: View>: View {
    // ...
    var body: some View {
        let translation = state?.translation ?? .zero
        return ZStack {
            // ...
            if state != nil {
                content
                    .onGeometryChange(compute: { $0.frame(in: .global) }, onChange: onDragged)
                    .offset(state?.translation ?? .zero)
                    .animation(.default)
                    .transition(.offset(snapBack ? -(state?.translation ?? .zero) : .zero))
            }
        }
    }
}
```

17:42 We add the `onDragged` function as a property on the `Draggable` view:

```swift
struct Draggable<Content: View>: View {
    let content: Content
    let snapBack: Bool
    let onDragged: (CGRect) -> ()
    let onTapped: (Anchor<CGPoint>) -> ()
    let onEnded: (Anchor<CGPoint>) -> ()
    
    @GestureState private var state: DragGesture.Value = nil
    
    var body: some View {
        // ...
    }
}
```

17:59 We also add the `onDragged` function as a parameter of the `draggable` helper method:

```swift
extension View {
    func draggable(snapBack: Bool, onDragged: @escaping (CGRect) -> (), onTapped: @escaping (Anchor<CGPoint>) -> (), onEnded: @escaping (Anchor<CGPoint>) -> ()) -> some View {
        Draggable(content: self, snapBack: snapBack, onDragged: onDragged, onTapped: onTapped, onEnded: onEnded)
    }
}
```

18:42 Where we call `draggable` on the shopping item, we can now store the `CGRect` to the state property, which is what we were doing before in `onPreferenceChange`. This actually improves the API, because the dragging logic is now less spread out over our code:

```swift
ShoppingItem(index: index)
    .draggable(snapBack: !self.isInDropZone, onDragged: {
        self.dragRect = $0
    }, onTapped: { anchor in
        self.cartItems.append((index: index, anchor: anchor))
    }, onEnded: { anchor in
        guard self.isInDropZone else { return }
        self.dragRect = nil
        self.cartItems.append((index, anchor))
    })
```

19:30 By replacing separate calls to `preference` and `onPreferenceChange` with the `onGeometryChange` helper, we've eliminated the need for the `DragRect` tag and the other type alias, `DragRectKey`, so we can remove those two types again.

## Conclusion

19:56 Looking at the shopping cart's implementation, we see that we've eliminated all `GeometryReader`s from this part. Our code has gotten more declarative and less messy.

20:20 The `onGeometryChange` helper may not be useful for all contexts, but it definitely makes sense in this one. But generally speaking, it can be a smart idea to abstract away a pattern like this. Doing so makes the code much more expressive and readable.

## Exercise

20:59 There's still something in our project that could be improved upon, and we'll leave this as an exercise for our viewers. In the beginning of the series, we wrote the `AppearFrom` wrapper, which animates a view into its place from a certain starting point.

21:56 Because the wrapper places its contents inside a `GeometryReader`, which uses up all available space that its parent view proposes to it, we have to repeat setting the frame to the same size as the original `ShoppingItem`:

```swift
ShoppingItem(index: item.index)
    .appearFrom(anchor: item.anchor)
    .animation(.default)
    .frame(width: 50, height: 50) // :(
    .transition(.identity)
```

22:32 This makes `AppearFrom` a bad wrapper, because it unexpectedly messes with the frame of its wrapped view. It's possible to refactor `AppearFrom` in such a way that the `GeometryReader` doesn't wrap the content view, but so that it's tucked away in an overlay or background of the view. When doing so, `onAppear` unfortunately stops working, so another way to manage the view's state has to be found.
