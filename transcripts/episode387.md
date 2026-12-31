00:06 Today we want to make it possible to specify a custom editor for a tweakable value. So instead of the hardcoded slider for a `Double` value, we could choose to provide an input field. Also, we want to allow editing values that don't conform to `Equatable` or `TweakableType`.

00:26 We already propagate up an editor view through our preference key, so it should be possible to pass a view in rather than relying on a value's default editor defined in the conformance to the `TweakableType` protocol.

## Removing Equatable

00:56 The first step is to get rid of the `Equatable` constraints in the `PreferenceValue` wrapper, in the `tweakable` helper function, and in the `Tweakable` view modifier:

```swift
struct PreferenceValue: Equatable {
    var initialValue: any TweakableType
    var edit: (String, Binding<any TweakableType>) -> AnyView
    init<T: TweakableType>(initialValue: T) {
        self.initialValue = initialValue
        self.edit = { label, binding in
            let b: Binding<T> = Binding(get: { binding.wrappedValue as! T }, set: { binding.wrappedValue = $0 })
            return AnyView(T.edit(label: label, binding: b))
        }
    }

    static func ==(lhs: Self, rhs: Self) -> Bool {
        return true // todo we can't compare closures
    }
}
```

01:57 This breaks our UI again; the sliders can't be moved because we can now only return `true` when comparing `PreferenceValue`s.

02:21 But we can fix this in `TweakableGUI`. We duplicate the state property so that we can separately store the definitions and the live values of our tweakables. In the `value` dictionary, we store `any TweakableType` values without their `PreferenceValue` wrappers. Then, in the `Form` view, we take the `values` entry to construct a binding, and we use the `definitions` entry to get an editor view:

```swift
struct TweakableGUI: ViewModifier {
    @State private var definitions: [String: PreferenceValue] = [:]
    @State private var values: [String: any TweakableType] = [:]

    func body(content: Content) -> some View {
        content
            .environment(\.tweakables, values)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .safeAreaInset(edge: .bottom) {
                Form {
                    ForEach(values.keys.sorted(), id: \.self) { key in
                        let b = Binding($values[key])!
                        definitions[key]!.edit(key, b)
                    }
                }
                .frame(maxHeight: 200)
            }
            .onPreferenceChange(TweakablePreference.self, perform: { value in
                values = value.mapValues { $0.initialValue }
                definitions = value
            })
    }
}
```

03:36 Now we can move sliders and pick colors again. And we got rid of the `Equatable` constraint, but we did so at the cost of the `.tweakable` modifiers becoming static. This means we can change the values at runtime, but not the modifiers or the editors.

## Custom Editors

04:10 Next, we want to have the option to pass in an editor view at the point where we write `.tweakable`. For example, we might want to tweak a frame by picking one of a few predetermined alignment options:

```swift
struct ContentView: View {
    var body: some View {
        Text("Hello, world!")
            .frame(maxWidth: .infinity, alignment: .center)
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
            .modifier(TweakableGUI())
    }
}
```

04:51 We could try conforming `Alignment` to `TweakableType` and provide a default editor, but it would be difficult to enumerate all possible alignment values. And sometimes, we just want to consider a few specific options anyway.

05:27 Basically, we want to have a second variant of the `tweakable` helper that takes in an edit function. This version doesn't have the `TweakableType` requirement, which we'd only use to extract the default editor implementation:

```swift
extension View {
    func tweakable<Value: TweakableType, Output: View>(_ label: String, initialValue: Value, @ViewBuilder content: @escaping (AnyView, Value) -> Output) -> some View {
        modifier(Tweakable(label: label, initialValue: initialValue, edit: Value.edit, run: content))
    }

    func tweakable<Value, Editor: View, Output: View>(_ label: String, initialValue: Value, edit: @escaping (String, Binding<Value>) -> Editor, @ViewBuilder content: @escaping (AnyView, Value) -> Output) -> some View {
        modifier(Tweakable(label: label, initialValue: initialValue, edit: edit, run: content))
    }
}
```

06:59 Then we add an `Editor` type parameter to the `Tweakable` modifier so that we can pass on the `edit` function. From the original `tweakable` helper, we pass in the default editor from the `Value` type:

```swift
struct Tweakable<Value, Editor: View, Output: View>: ViewModifier {
    var label: String
    var initialValue: Value
    var edit: (String, Binding<Value>) -> Editor
    @ViewBuilder var run: (AnyView, Value) -> Output
    @Environment(\.tweakables) var tweakables

    func body(content: Content) -> some View {
        run(AnyView(content), (tweakables[label] as? Value) ?? initialValue)
            .transformPreference(TweakablePreference.self) { value in
                value[label] = .init(initialValue: initialValue, edit: { AnyView(edit($0, $1)) })
            }
    }
}
```

09:10 `PreferenceValue` can drop the `any TweakableType` requirements and use `Any` values instead. The initializer now needs an `edit` parameter, because we can no longer take it from the wrapped value's type:

```swift
struct PreferenceValue: Equatable {
    var initialValue: Any
    var edit: (String, Binding<Any>) -> AnyView
    init<T>(initialValue: T, edit: @escaping (String, Binding<T>) -> AnyView) {
        self.initialValue = initialValue
        self.edit = { label, binding in
            let b: Binding<T> = Binding(get: { binding.wrappedValue as! T }, set: { binding.wrappedValue = $0 })
            return edit(label, b)
        }
    }

    static func ==(lhs: Self, rhs: Self) -> Bool {
        return true // todo we can't compare closures
    }
}
```

11:06 Finally, we replace `any TweakableType` with `Any`, both in the `TweakableGUI` modifier and in the environment key:

```swift
struct TweakableValuesKey: EnvironmentKey {
    static var defaultValue: [String: Any] = [:]
}

// ...

struct TweakableGUI: ViewModifier {
    @State private var definitions: [String: PreferenceValue] = [:]
    @State private var values: [String: Any] = [:]

    func body(content: Content) -> some View {
        // ...
    }
}
```

12:00 Now we can try using a custom editor for the frame's alignment:

```swift
struct ContentView: View {
    var body: some View {
        Text("Hello, world!")
            .tweakable("alignment", initialValue: Alignment.center, edit: { \*...*\ }) {
                $0.frame(maxWidth: .infinity, alignment: $1)
            }
            // ...
            .modifier(TweakableGUI())
    }
}
```

12:34 The `edit` closure receives the label and a binding, and it should return an editor view — since we already pass a label into the `tweakable` helper, we can probably improve our API by removing the same parameter from the closure later on. For the editor view, we return a stack of buttons that each set a different alignment on the binding:

```swift
struct ContentView: View {
    var body: some View {
        Text("Hello, world!")
            .tweakable("alignment", initialValue: Alignment.center, edit: { title, binding in
                HStack {
                    Button("Leading") { binding.wrappedValue = .leading }
                    Button("Center") { binding.wrappedValue = .center }
                    Button("Trailing") { binding.wrappedValue = .trailing }
                }
            }) {
                $0.frame(maxWidth: .infinity, alignment: $1)
            }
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
            .modifier(TweakableGUI())
    }
}
```

14:44 Tapping the buttons doesn't work well inside a `Form`, so we replace the `Form` with a `VStack`:

```swift
struct TweakableGUI: ViewModifier {
    @State private var definitions: [String: PreferenceValue] = [:]
    @State private var values: [String: Any] = [:]

    func body(content: Content) -> some View {
        content
            .environment(\.tweakables, values)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .safeAreaInset(edge: .bottom) {
                ScrollView {
                    VStack {
                        ForEach(values.keys.sorted(), id: \.self) { key in
                            let b = Binding($values[key])!
                            definitions[key]!.edit(key, b)
                        }
                    }
                }
                .frame(maxHeight: 200)
            }
            .onPreferenceChange(TweakablePreference.self, perform: { value in
                values = value.mapValues { $0.initialValue }
                definitions = value
            })
    }
}
```

15:39 Now we can change the alignment by tapping the buttons:

![](https://d2sazdeahkz1yk.cloudfront.net/images/387-1.png)

## Next Time

15:47 We still have an issue with duplicate labels of tweakable values. If two or more values use the same label, e.g. "padding," then only the last value will be included in the tweakable UI, because we overwrite the same key in the preference dictionary. It'd be better to generate a unique key for each instance of the `Tweakable` modifier.
