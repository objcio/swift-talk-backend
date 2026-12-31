00:06 Today we'll finish this series on tweakable values by fixing an issue where values are overwritten if they have identical labels. Each tweakable value has a label, and we currently use this label as the value's key in the dictionary of values.

00:43 To allow the same label to be used for different values, for each use of the `tweakable` function, we should automatically generate a unique key. We do this by using the file name, line number, and column number of the call site.

## Unique Keys

01:04 We add parameters for the file name, the line number, and the column number to `tweakable` using special literals — `#file`, `#line`, and `#column`, respectively — for the default values of those parameters:

```swift
extension View {
    func tweakable<Value: TweakableType, Output: View>(
        _ label: String,
        initialValue: Value,
        line: UInt8 = #line,
        column: UInt8 = #column,
        file: String = #file,
        @ViewBuilder content: @escaping (AnyView, Value) -> Output
    ) -> some View {
        // ...
    }

    // ...
}
```

01:32 Together, these three values represent a unique location in the source code, so we can bundle them up in a `TweakableKey` struct and use that as an identifier:

```swift
struct TweakableKey: Hashable {
    var line: UInt8
    var column: UInt8
    var file: String
}
```

02:02 Now we can create a key in each of the `tweakable` functions:

```swift
extension View {
    func tweakable<Value: TweakableType, Output: View>(_ label: String, initialValue: Value, line: UInt8 = #line, column: UInt8 = #column, file: String = #file, @ViewBuilder content: @escaping (AnyView, Value) -> Output) -> some View {
        let key = TweakableKey(line: line, column: column, file: file)
        return modifier(Tweakable(label: label, initialValue: initialValue, edit: Value.edit, key: key, run: content))
    }

    func tweakable<Value, Editor: View, Output: View>(_ label: String, initialValue: Value, line: UInt8 = #line, column: UInt8 = #column, file: String = #file, edit: @escaping (String, Binding<Value>) -> Editor, @ViewBuilder content: @escaping (AnyView, Value) -> Output) -> some View {
        let key = TweakableKey(line: line, column: column, file: file)
        return modifier(Tweakable(label: label, initialValue: initialValue, edit: edit, key: key, run: content))
    }
}
```

02:41 We add a property to the `Tweakable` modifier so that we can store a key in it:

```swift
struct Tweakable<Value, Editor: View, Output: View>: ViewModifier {
    var label: String
    var initialValue: Value
    var edit: (String, Binding<Value>) -> Editor
    var key: TweakableKey
    @ViewBuilder var run: (AnyView, Value) -> Output
    @Environment(\.tweakables) var tweakables

    func body(content: Content) -> some View {
        run(AnyView(content), (tweakables[key] as? Value) ?? initialValue)
            .transformPreference(TweakablePreference.self) { value in
                value[key] = .init(initialValue: initialValue, label: label, edit: { AnyView(edit($0, $1)) })
            }
    }
}
```

03:04 We change the dictionary key type to `TweakableKey` in both the preference key and the environment key. And since we're no longer using a label as the key, we have to add a `label` parameter to `PreferenceValue`:

```swift
struct PreferenceValue: Equatable {
    var initialValue: Any
    var label: String
    var edit: (String, Binding<Any>) -> AnyView

    init<T>(initialValue: T, label: String, edit: @escaping (String, Binding<T>) -> AnyView) {
        self.initialValue = initialValue
        self.label = label
        self.edit = { label, binding in
            let b: Binding<T> = Binding(get: { binding.wrappedValue as! T }, set: { binding.wrappedValue = $0 })
            return edit(label, b)
        }
    }

    // ...
}

struct TweakablePreference: PreferenceKey {
    static var defaultValue: [TweakableKey: PreferenceValue] = [:]
    static func reduce(value: inout Value, nextValue: () -> Value) {
        value.merge(nextValue(), uniquingKeysWith: { $1 })
    }
}

struct TweakableValuesKey: EnvironmentKey {
    static var defaultValue: [TweakableKey: Any] = [:]
}
```

03:38 In `Tweakable`, we have to pass a label into the `PreferenceValue`, and we have to use the `key` property to set the preference value into the dictionary:

```swift
struct Tweakable<Value, Editor: View, Output: View>: ViewModifier {
    var label: String
    var initialValue: Value
    var edit: (String, Binding<Value>) -> Editor
    var key: TweakableKey
    @ViewBuilder var run: (AnyView, Value) -> Output
    @Environment(\.tweakables) var tweakables

    func body(content: Content) -> some View {
        run(AnyView(content), (tweakables[key] as? Value) ?? initialValue)
            .transformPreference(TweakablePreference.self) { value in
                value[key] = .init(initialValue: initialValue, label: label, edit: { AnyView(edit($0, $1)) })
            }
    }
}
```

04:05 In `TweakableGUI`, we update the dictionary key type for the `definitions` and `values` properties:

```swift
struct TweakableGUI: ViewModifier {
    @State private var definitions: [TweakableKey: PreferenceValue] = [:]
    @State private var values: [TweakableKey: Any] = [:]

    func body(content: Content) -> some View {
        // ...
    }
}
```

04:17 To be able to sort the dictionary's keys in `TweakableGUI`, we have to conform `TweakableKey` to `Comparable`:

```swift
struct TweakableKey: Hashable, Comparable {
    var line: UInt8
    var column: UInt8
    var file: String

    static func <(lhs: Self, rhs: Self) -> Bool {
        if lhs.file < rhs.file { return true }
        if lhs.file > rhs.file { return false }

        if lhs.line < rhs.line { return true }
        if lhs.line > rhs.line { return false }

        if lhs.column < rhs.column { return true }
        if lhs.column > rhs.column { return false }

        return false
    }
}
```

05:43 For the tweakable interface, we need to pass a label into the `edit` function of each definition, so we look up the tweakable value's definition by its key:

```swift
struct TweakableGUI: ViewModifier {
    @State private var definitions: [TweakableKey: PreferenceValue] = [:]
    @State private var values: [TweakableKey: Any] = [:]

    func body(content: Content) -> some View {
        content
            .environment(\.tweakables, values)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .safeAreaInset(edge: .bottom) {
                ScrollView {
                    VStack {
                        ForEach(values.keys.sorted(), id: \.self) { key in
                            let b = Binding($values[key])!
                            let def = definitions[key]!
                            def.edit(def.label, b)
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

06:27 When we run the app, we now see both tweakable values with the "padding" label:

![](https://d2sazdeahkz1yk.cloudfront.net/images/388-1.png)

06:43 To make it clearer which tweakable value is which, we can also display information from the key, e.g. the file name and the line number where the value is created:

```swift
// ...
VStack {
    def.edit(def.label, b)
    let filename = (key.file as NSString).lastPathComponent

    Text("\(filename):\(key.line)")
        .font(.caption)
        .foregroundStyle(.secondary)
}
// ...
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/388-2.png)

## Tweakable Views

08:28 It could be useful if our library didn't just allow us to tweak modifier views, but also container views. That way, we could switch between different texts, or we could swap out a text view for an image and see what that looks like.

09:15 Let's first type out how we want this to work. Since we're already using the name "Tweakable" for the view modifier, we'll name the container "TweakableView." It takes a label, an initial value, and a view builder that receives the tweaked value. The view builder closure can return different views based on the value it receives:

```swift
struct ContentView: View {
    var body: some View {
        TweakableView("Content", initialValue: true) { value in
            if value {
                Text("Hello, world!")
            } else {
                Image(systemName: "globe")
            }
        }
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

10:42 We implement the `TweakableView` container with type parameters for the tweakable value and a content view. We add properties for the label, the initial value, and the `content` view builder. We also add an initializer so that we can remove the first parameter's label:

```swift
struct TweakableView<Value: TweakableType, Content: View>: View {
    var label: String
    var initialValue: Value
    @ViewBuilder var content: (Value) -> Content

    init(_ label: String, initialValue: Value, @ViewBuilder content: @escaping (Value) -> Content) {
        self.label = label
        self.initialValue = initialValue
        self.content = content
    }

    var body: some View {
        
    }
}
```

12:45 To execute the `content` closure, we need to look up a value in the dictionary that's passed through the environment. And for this lookup, we have to construct a `TweakableKey` in the initializer:

```swift
struct TweakableView<Value: TweakableType, Content: View>: View {
    var label: String
    var initialValue: Value
    @ViewBuilder var content: (Value) -> Content
    private var key: TweakableKey
    @Environment(\.tweakables) private var tweakables

    init(_ label: String, initialValue: Value, file: String = #file, line: UInt8 = #line, column: UInt8 = #column, edit: @escaping (String, Binding<Value>) -> Editor, @ViewBuilder content: @escaping (Value) -> Content) {
        self.label = label
        self.initialValue = initialValue
        self.content = content
        self.key = .init(line: line, column: column, file: file)
    }

    var body: some View {
        
    }
}
```

14:48 Then in `body`, we run the `content` closure with the tweakable value to produce our view:

```swift
struct TweakableView<Value: TweakableType, Content: View>: View {
    // ...

    var body: some View {
        content((tweakables[key] as? Value) ?? initialValue)

    }
}
```

15:13 We also have to add the tweakable value to the dictionary by transforming the preference. And for this, we have to store an `edit` function in the initializer:

```swift
struct TweakableView<Value: TweakableType, Editor: View, Content: View>: View {
    var label: String
    var initialValue: Value
    var edit: (String, Binding<Value>) -> Editor
    @ViewBuilder var content: (Value) -> Content
    private var key: TweakableKey
    @Environment(\.tweakables) private var tweakables

    init<Editor: View>(_ label: String, initialValue: Value, file: String = #file, line: UInt8 = #line, column: UInt8 = #column, edit: @escaping (String, Binding<Value>) -> Editor, @ViewBuilder content: @escaping (Value) -> Content) {
        self.label = label
        self.initialValue = initialValue
        self.edit = edit
        self.content = content
        self.key = .init(line: line, column: column, file: file)
    }

    var body: some View {
        content((tweakables[key] as? Value) ?? initialValue)
            .transformPreference(TweakablePreference.self) { value in
                value[key] = .init(initialValue: initialValue, label: label, edit: { AnyView(edit($0, $1)) })
            }
    }
}
```

16:25 In an extension of `TweakableView`, we add a specialized initializer for value types conforming to `TweakableType`. This initializer doesn't need the `edit` parameter, because we can take the edit functionality from the protocol conformance:

```swift
struct TweakableView<Value, Editor: View, Content: View>: View {
    var label: String
    var initialValue: Value
    var edit: (String, Binding<Value>) -> AnyView
    @ViewBuilder var content: (Value) -> Content
    private var key: TweakableKey
    @Environment(\.tweakables) private var tweakables

    init(_ label: String, initialValue: Value, file: String = #file, line: UInt8 = #line, column: UInt8 = #column, edit: @escaping (String, Binding<Value>) -> Editor, @ViewBuilder content: @escaping (Value) -> Content) {
        self.label = label
        self.initialValue = initialValue
        self.edit = { AnyView(edit($0, $1)) }
        self.content = content
        self.key = .init(line: line, column: column, file: file)
    }

    // ...
}

extension TweakableView where Value: TweakableType {
    init(_ label: String, initialValue: Value, file: String = #file, line: UInt8 = #line, column: UInt8 = #column, @ViewBuilder content: @escaping (Value) -> Content) {
        self.init(label, initialValue: initialValue, edit: Value.edit, content: content)
    }
}
```

17:44 The compiler doesn't know the type of the editor view in this extension. We should either add it to the extension as a constraint, or we can type-erase the edit function to produce an `AnyView`. We choose to do the latter, so we update the stored closure's signature, and we add a generic type parameter to the initializer:

```swift
struct TweakableView<Value, Content: View>: View {
    var label: String
    var initialValue: Value
    var edit: (String, Binding<Value>) -> AnyView
    @ViewBuilder var content: (Value) -> Content
    private var key: TweakableKey
    @Environment(\.tweakables) private var tweakables

    init<Editor: View>(_ label: String, initialValue: Value, file: String = #file, line: UInt8 = #line, column: UInt8 = #column, edit: @escaping (String, Binding<Value>) -> Editor, @ViewBuilder content: @escaping (Value) -> Content) {
        self.label = label
        self.initialValue = initialValue
        self.edit = { AnyView(edit($0, $1)) }
        self.content = content
        self.key = .init(line: line, column: column, file: file)
    }

    var body: some View {
        content((tweakables[key] as? Value) ?? initialValue)
            .transformPreference(TweakablePreference.self) { value in
                value[key] = .init(initialValue: initialValue, label: label, edit: { AnyView(edit($0, $1)) })
            }
    }
}

extension TweakableView where Value: TweakableType {
    init(_ label: String, initialValue: Value, file: String = #file, line: UInt8 = #line, column: UInt8 = #column, @ViewBuilder content: @escaping (Value) -> Content) {
        self.init(label, initialValue: initialValue, edit: { Value.edit(label: $0, binding: $1) }, content: content)
    }
}
```

19:16 Finally, we need to conform `Bool` to `TweakableType` so that we can tweak Boolean values:

```swift
extension Bool: TweakableType {
    static func edit(label: String, binding: Binding<Self>) -> some View {
        Toggle(label, isOn: binding)
    }
}
```

19:53 Now we use the toggle in our tweakable interface to switch between the text view and the globe icon. And everything else still works — the padding, the offset, and the background color.

## About the API

20:24 Let's consider the API of the original proposal. We could try to make the following work, where instead of calling `.tweakable` with a modifier closure, we call a helper on the value itself:

```swift
Text("Hello, world!")
    .padding(10.tweakable)
```

It's possible to make this work by adding an override for `padding` that takes a custom type created by the expression `10.tweakable` — e.g. `TweakableValue<Double>`. The custom `padding` modifier then needs to observe changes to the tweakable value.

21:15 This would make the call site a little shorter, but we'd be dealing with an explosion of combinations. We'd probably have to support all variants of the `padding` modifier — the one that takes an `edges` parameter, and the one that takes `EdgeInsets`. For each variant, we'd need to add an override that takes a `TweakableValue` and an override that takes a non-tweakable value and a custom editor. And we'd have to repeat this for any other modifier we want to support.

21:50 The advantage of our current approach is that we don't have to touch SwiftUI's APIs. The `.tweakable` modifier as we wrote it is more universal — the call site is slightly longer, but it can be used to tweak any modifier, so it seems like a good tradeoff to us.
