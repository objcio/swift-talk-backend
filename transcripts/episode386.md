00:06 Today, we want to make our `Tweakable` modifier generic so that we can also use it to tweak values of types other than `CGFloat`. It'd be nice if we could tweak a `Color`, for example.

00:21 Currently, the `tweakable` helper hardcodes a `CGFloat` value:

```swift
extension View {
    func tweakable<Output: View>(_ label: String, initialValue: CGFloat, @ViewBuilder content: @escaping (AnyView, CGFloat) -> Output) -> some View {
        modifier(Tweakable(label: label, initialValue: initialValue, run: content))
    }
}
```

00:41 Since we want this helper to make various types of values tweakable, we need a protocol to which those types can conform. The protocol allows each type to specify an editor view for in the tweakable UI — e.g. a slider for `CGFloat` and a color picker for `Color`.

## TweakableType

00:59 We call the protocol `TweakableType`, and we add a static function that takes a label and a binding for the tweakable value. We add the type of view returned by the `edit` function to the protocol as an associated type, and this makes the protocol generic:

```swift
protocol TweakableType {
    associatedtype V: View
    static func edit(label: String, binding: Binding<Self>) -> V
}
```

02:54 We conform `CGFloat` by returning the same kind of slider we were already using before:

```swift
extension CGFloat: TweakableType {
    static func edit(label: String, binding: Binding<Self>) -> some View {
        Slider(value: binding, in: 0...300) { Text(label) }
    }
}
```

04:08 Then we update the `tweakable` helper to work with any value type that conforms to `TweakableType`:

```swift
extension View {
    func tweakable<Value: TweakableType, Output: View>(_ label: String, initialValue: Value, @ViewBuilder content: @escaping (AnyView, Value) -> Output) -> some View {
        modifier(Tweakable(label: label, initialValue: initialValue, run: content))
    }
}
```

04:41 We also update the properties of the `Tweakable` modifier, and we'll fix the implementation of `body` in a bit:

```swift
struct Tweakable<Value: TweakableType, Output: View>: ViewModifier {
    var label: String
    var initialValue: Value
    @ViewBuilder var run: (AnyView, Value) -> Output
    @Environment(\.tweakables) var tweakables

    func body(content: Content) -> some View {
        // ...
    }
}
```

## Updating the Preference Key

05:00 The difficult part is changing the preference and environment keys to work with any tweakable type. We might have to create a type-erased wrapper for the tweakable values, since we'll be collecting values of different conforming types. But we can first see how far we can get when we store the values of the dictionary as `any TweakableType`:

```swift
struct TweakablePreference: PreferenceKey {
    static var defaultValue: [String: any TweakableType] = [:]
    static func reduce(value: inout Value, nextValue: () -> Value) {
        value.merge(nextValue(), uniquingKeysWith: { $1 })
    }
}

struct TweakableValuesKey: EnvironmentKey {
    static var defaultValue: [String: any TweakableType] = [:]
}
```

07:59 In the `Tweakable` modifier, where we take a value out of the dictionary, we need to cast it from `any TweakableType` to `Value`. This works as long as we don't have two values of different types that use the same label, and if the cast fails, we can fall back to the initial value:

```swift
struct Tweakable<Value: TweakableType & Equatable, Output: View>: ViewModifier {
    var label: String
    var initialValue: Value
    @ViewBuilder var run: (AnyView, Value) -> Output
    @Environment(\.tweakables) var tweakables

    func body(content: Content) -> some View {
        run(AnyView(content), (tweakables[label] as? Value) ?? initialValue)
            .transformPreference(TweakablePreference.self) { value in
                value[label] = initialValue
            }
    }
}
```

## Constructing the Form

08:16 We also have to update the `TweakableGUI` modifier that creates the interface for tweaking values. Specifically, in the `ForEach`, we now end up with a `Binding<any TweakableType>` by subscripting into the `values` dictionary, and the question is, how we do we extract an editor view from it for the form:

```swift
struct TweakableGUI: ViewModifier {
    @State private var values: [String: any TweakableType] = [:]

    func body(content: Content) -> some View {
        content
            .environment(\.tweakables, values)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .safeAreaInset(edge: .bottom) {
                Form {
                    ForEach(values.keys.sorted(), id: \.self) { key in
                        let b: Binding<any TweakableType> = 
                        Binding($values[key])!
                        // ?
                    }
                }
                .frame(maxHeight: 200)
            }
            .onPreferenceChange(TweakablePreference.self, perform: { value in
                values = value
            })
    }
}
```

08:29 We could try writing a helper in an extension of `Binding`:

```swift
extension Binding where Value: TweakableType {
    func edit() -> some View {
        Value.edit(label: "TODO", binding: self)
    }
}
```

09:52 But then we still can't call `b.edit`, because a binding of `any TweakableType` isn't the same as a binding of `TweakableType`.

## Propagating Editor Views

10:01 We've worked ourselves into a corner by propagating `any TweakableType` values and we need a different approach. Let's see what happens when we wrap tweakable values together with the editor views and thus propagate them up together.

10:27 Inside the wrapper, we can still store `any Tweakable`, but by making the wrapper's initializer generic, we get type safety at the call site where we use the wrapper:

```swift
struct PreferenceValue {
    var initialValue: any TweakableType
    var edit: (String, Binding<any TweakableType>) -> AnyView

    init<T: TweakableType>(initialValue: T) {
        self.initialValue = initialValue
        self.edit = // ...
    }
}
```

11:51 We just have to construct the `edit` function that receives a `Binding<any TweakableType>`. Since, inside the initializer, we know the concrete value type — i.e. `T` — we're able to transform the passed-in binding into a `Binding<T>` by casting the value in the getter to `T`. And once we have the right type of binding, we can pass it to the `edit` function on `T` to get an editor view:

```swift
struct PreferenceValue {
    var initialValue: any TweakableType
    var edit: (String, Binding<any TweakableType>) -> AnyView

    init<T: TweakableType>(initialValue: T) {
        self.initialValue = initialValue
        self.edit = { label, binding in
            let b: Binding<T> = Binding(
                get: { binding.wrappedValue as! T }, 
                set: { binding.wrappedValue = $0 }
            )
            return AnyView(T.edit(label: label, binding: b))
        }
    }
}
```

14:12 Now we need to use `PreferenceValue` in the preference key's dictionary:

```swift
struct TweakablePreference: PreferenceKey {
    static var defaultValue: [String: PreferenceValue] = [:]
    static func reduce(value: inout Value, nextValue: () -> Value) {
        value.merge(nextValue(), uniquingKeysWith: { $1 })
    }
}
```

14:49 The environment key doesn't need to change, because we just want to propagate editor views up as preferences, not down through the environment:

```swift
struct TweakableValuesKey: EnvironmentKey {
    static var defaultValue: [String:any TweakableType] = [:]
}
```

15:08 Where we actually set the preference, we have to wrap the initial value in a `PreferenceValue`:

```swift
struct Tweakable<Value: TweakableType, Output: View>: ViewModifier {
    var label: String
    var initialValue: Value
    @ViewBuilder var run: (AnyView, Value) -> Output
    @Environment(\.tweakables) var tweakables

    func body(content: Content) -> some View {
        run(AnyView(content), (tweakables[label] as? Value) ?? initialValue)
            .transformPreference(TweakablePreference.self) { value in
                value[label] = .init(initialValue: initialValue)
            }
    }
}
```

15:41 In the `TweakableGUI` modifier, we have to match the type of the state property to the preference key's values. This is also where we pass the values to the environment, and for that, we have to map the dictionary's values from `PreferenceValue`s to their wrapped values. The name of the `initialValue` property is perhaps badly chosen, given the fact that we assign new values to this property as well, but it works for now:

```swift
struct TweakableGUI: ViewModifier {
    @State private var values: [String: PreferenceValue] = [:]

    func body(content: Content) -> some View {
        content
            .environment(\.tweakables, values.mapValues { $0.initialValue })
            // ...
    }
}
```

17:03 For the form UI, we can now get the editor view for each tweakable value from its `PreferenceValue`. To do so, we can first create a `Binding<PreferenceValue>` from the dictionary value, and then append the `initialValue` property to turn it into a `Binding<any TweakableType` that can be passed to the `edit` closure of the `PreferenceValue`:

```swift
struct TweakableGUI: ViewModifier {
    @State private var values: [String: PreferenceValue] = [:]

    func body(content: Content) -> some View {
        content
            .environment(\.tweakables, values.mapValues { $0.initialValue })
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .safeAreaInset(edge: .bottom) {
                Form {
                    ForEach(values.keys.sorted(), id: \.self) { key in
                        let b: Binding<PreferenceValue> = 
                        Binding($values[key])!
                        values[key]!.edit(key, b.initialValue)
                    }
                }
                .frame(maxHeight: 200)
            }
            .onPreferenceChange(TweakablePreference.self, perform: { value in
                values = value
            })
    }
}
```

18:24 This doesn't yet compile because `onPreferenceChange` requires `PreferenceValue` to be `Equatable` so that it can compare values and determine that they've changed. We can't make `PreferenceValue` conform to `Equatable` automatically because it stores a function, but we could provide our own implementation that always returns `true`:

```swift
struct PreferenceValue: Equatable {
    var initialValue: any TweakableType
    var edit: (String, Binding<any TweakableType>) -> AnyView

    init<T: TweakableType>(initialValue: T) {
        // ...
    }

    static func ==(lhs: Self, rhs: Self) -> Bool {
        true // todo we can't compare closures
    }
}
```

19:14 Ignoring the `edit` function in the comparison isn't ideal, because if we'd want to dynamically change our editor while the view is onscreen, it won't update.

19:48 The compiler now only complains that `Double` should conform to `TweakableType`, because it infers the `10` value to be a `Double` instead of a `CGFloat`. We can fix this by simply moving the conformance over to `Double`:

```swift
extension Double: TweakableType {
    static func edit(label: String, binding: Binding<Self>) -> some View {
        Slider(value: binding, in: 0...300) { Text(label) }
    }
}
```

## The Equatable Issue

20:18 The code compiles and we can run our app, but the sliders are stuck — they don't move at all. So something is wrong, but we couldn't have made a mistake with the bindings, because the force-casting we do would cause our app to crash. The problem might have to do with the `Equatable` conformance of `PreferenceValue`: by always returning `true` from `==`, SwiftUI thinks the tweakable values don't change, so it doesn't update the view.

21:39 We can improve the `Equatable` conformance slightly by comparing the `initialValue` properties instead of blindly returning `true`:

```swift
struct PreferenceValue: Equatable {
    var initialValue: any TweakableType
    var edit: (String, Binding<any TweakableType>) -> AnyView

    init<T: TweakableType>(initialValue: T) {
        // ...
    }

    static func ==(lhs: Self, rhs: Self) -> Bool {
        lhs.initialValue == rhs.initialValue // todo we can't compare closures
    }
}
```

22:16 But we're only allowed to do this if the `initialValue` is `Equatable`. We could consider making `TweakableType` inherit from `Equatable`, but then we're still dealing with `any TweakableType`, which isn't the same as `TweakableType`. Another approach could be that we assign a comparing function in the initializer:

```swift
struct PreferenceValue: Equatable {
    var initialValue: any TweakableType
    var edit: (String, Binding<any TweakableType>) -> AnyView
    var compare: (any TweakableType, any TweakableType) -> Bool

    init<T: TweakableType & Equatable>(initialValue: T) {
        self.initialValue = initialValue
        self.compare = { l, r in
            guard let l1 = l as? T, let r1 = r as? T else { return false }
            return l1 == r1
        }
        self.edit = // ...
    }

    static func ==(lhs: Self, rhs: Self) -> Bool {
        lhs.compare(lhs.initialValue, rhs.initialValue) // todo we can't compare closures
    }
}
```

## Tweakable Colors

24:20 Now the sliders work again, because SwiftUI knows when the tweakable values change. Another way to achieve this, which would also allow us to get rid of the `Equatable` conformance, is to separate the descriptions of the tweakable values of the preference key from the values we edit and propagate down to the environment.

24:47 This would have the advantage that we can also conform non-equatable types to `TweakableType`. For example, we're not sure if `Color` is `Equatable`, so let's test that:

```swift
extension Color: TweakableType {
    static func edit(label: String, binding: Binding<Self>) -> some View {
        ColorPicker(label, selection: binding)
    }
}
```

25:14 And then we add a tweakable foreground color to `ContentView`:

```swift
struct ContentView: View {
    var body: some View {
        Text("Hello, world!")
            .tweakable("padding", initialValue: 10) {
                $0.padding($1)
            }
            .tweakable("offset", initialValue: 10) {
                $0.offset(x: $1)
            }
            .tweakable("foreground color", initialValue: Color.white) {
                $0.foregroundStyle($1)
            }
            .background(Color.blue)
            .modifier(TweakableGUI())
    }
}
```

26:01 This actually runs as expected, which means that `Color` does conform to `Equatable`. We can also make the background tweakable:

```swift
struct ContentView: View {
    var body: some View {
        Text("Hello, world!")
            .tweakable("padding", initialValue: 10) {
                $0.padding($1)
            }
            .tweakable("offset", initialValue: 10) {
                $0.offset(x: $1)
            }
            .tweakable("foreground color", initialValue: Color.white) {
                $0.foregroundStyle($1)
            }
            .tweakable("background", initialValue: Color.blue) {
                $0.background($1)
            }
//            .background(Color.blue)
            .modifier(TweakableGUI())
    }
}
```

## Coming Up

27:38 It was quite tricky to get the types right, but it finally works. And the trickiness and all the type-casting is hidden away in the library, which means we don't need to know about it when we use the `tweakable` modifier.

27:52 But there are also some weak points in the API. One is that it's easy to break the library if we use the same label for two different tweakable values. For example, if we repeat the "padding" label, we don't see a crash, but the padding entry gets overwritten in the preference dictionary, which means we don't get a slider for the view's padding:

```swift
struct ContentView: View {
    var body: some View {
        Text("Hello, world!")
            .tweakable("padding", initialValue: 10) {
                $0.padding($1)
            }
            .tweakable("offset", initialValue: 10) {
                $0.offset(x: $1)
            }
            .tweakable("foreground color", initialValue: Color.white) {
                $0.foregroundStyle($1)
            }
            .tweakable("padding", initialValue: Color.blue) {
                $0.background($1)
            }
//            .background(Color.blue)
            .modifier(TweakableGUI())
    }
}
```

28:20 That's something we should fix. We also want to drop the `Equatable` requirement for `TweakableType`, because that would allow us to tweak a view's alignment, or any other property that isn’t `Equatable`.
