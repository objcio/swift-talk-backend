00:06 In this episode, we continue working on our stopwatch buttons. Last week, we started out by creating a `ButtonStyle` that makes circle-shaped buttons. But these buttons don't yet adjust their size to fit around their labels. As a result, things would break when the user changed their preferred font size or when we, for example, replaced the "Reset" label with its German translation, "Zurücksetzen."

00:45 We need to make our buttons self-sizing by using a geometry reader to get the size of the label, writing this size to a preference, and using this preference to set the frame of the button.

## Self-Sizing

01:33 We first remove the explicitly defined frame sizes, which has the effect that the buttons take up all the available space:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            Button(action: {}) {
                Text("Stop")
            }
            .foregroundColor(.red)
            Spacer()
            Button(action: {}) {
                Text("Start")
            }
            .foregroundColor(.green)
        }
        .padding()
        .buttonStyle(CircleStyle())
    }
}
```

01:52 Then we update the structure of the `makeBody` function by assigning the background circle and the foreground label to local variables, and we place the `background` view in the background layer of `foreground`:

```swift
struct CircleStyle: ButtonStyle {
    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        let background = Circle()
            .fill()
            .overlay(
                Circle()
                    .fill(Color.white)
                    .opacity(configuration.isPressed ? 0.3 : 0)
            )
            .overlay(
                Circle()
                    .stroke(lineWidth: 2)
                    .foregroundColor(.white)
                    .padding(4)
            )
        
        let foreground = configuration.label
            .foregroundColor(.white)
        
        return foreground
            .background(background)
    }
}
```

02:37 Now we have the same problem as last week, where the circles shrink down to fit inside the label's frame. To prevent this from happening, we use a geometry reader to measure the label's frame size, and then we store it as a preference:

```swift
struct CircleStyle: ButtonStyle {
    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        let background = Circle()
        // ...
        
        let foreground = configuration.label
            .overlay(GeometryReader { proxy in
                Color.clear.preference(key: SizeKey.self, value: proxy.size)
            })
            .foregroundColor(.white)
        
        return foreground
            .background(background)
    }
}
```

03:25 We need to create the key to store the preference. This key's implementation follows the pattern that we've been seeing a lot lately:

```swift
struct SizeKey: PreferenceKey {
    static let defaultValue: CGSize? = nil
    static func reduce(value: inout CGSize?, nextValue: () -> CGSize?) {
        value = value ?? nextValue()
    }
}
```

03:55 Immediately after storing the size as a preference, we read it back and assign it to a state variable of the view:

```swift
struct CircleStyle: ButtonStyle {
    @State var size: CGSize? = nil
    
    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        let background = Circle()
        // ...
        
        let foreground = configuration.label
            .overlay(GeometryReader { proxy in
                Color.clear.preference(key: SizeKey.self, value: proxy.size)
            })
            .onPreferenceChange(SizeKey.self, perform: {
                self.size = $0
            })
            .foregroundColor(.white)
        
        return foreground
            .background(background)
    }
}
```

04:29 Finally, we set the frame on the returned body view:

```swift
struct CircleStyle: ButtonStyle {
    @State var size: CGSize? = nil
    
    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        // ...
        
        return foreground
            .background(background)
            .frame(width: size?.width, height: size?.height)
    }
}
```

04:52 We don't need to provide default values to the `frame` modifier, because if `size` is `nil`, the proposed size is used.

05:12 Unfortunately, it seems that the state variable has no effect inside a `ButtonStyle`. So, we need to pull our view code out into a `ViewModifier` and then apply that modifier in the `ButtonStyle`:

```swift
struct ButtonCircle: ViewModifier {
    @State var size: CGSize? = nil
    
    func body(content: Content) -> some View {
        let background = Circle()
            // ...
        
        let foreground = content
            // ...
        
        return foreground
            .background(background)
            .frame(width: size?.width, height: size?.height)
    }
}
struct CircleStyle: ButtonStyle {
    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        configuration.label.modifier(ButtonCircle())
    }
}
```

07:37 We also need to add a property to the view modifier in order to pass on the button's `isPressed` state:

```swift
struct ButtonCircle: ViewModifier {
    let isPressed: Bool
    @State var size: CGSize? = nil
    
    func body(content: Content) -> some View {
        let background = Circle()
            .fill()
            .overlay(
                Circle()
                    .fill(Color.white)
                    .opacity(isPressed ? 0.3 : 0)
            )
            .overlay(
                Circle()
                    .stroke(lineWidth: 2)
                    .foregroundColor(.white)
                    .padding(4)
            )
        
        // ...
    }
}
struct CircleStyle: ButtonStyle {
    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        configuration.label.modifier(ButtonCircle(isPressed: configuration.isPressed))
    }
}
```

08:09 The circles are still shrinking to fit inside the label's frames, because the layout system asks the labels to render themselves inside the given frames, and after that, the backgrounds get rendered inside the label's frames. We need to turn this around by setting our background layer after having set the frame size.

09:10 Additionally, since we want our circles to be rendered in a square frame, we have to use the same length for both the width and the height of the frame. We choose to use the width of the label for the width and height of the circle, assuming the label's width is always bigger than its height:

```swift
struct ButtonCircle: ViewModifier {
    let isPressed: Bool
    @State var size: CGSize? = nil
    
    func body(content: Content) -> some View {
        // ...
        return foreground
            .frame(width: size?.width, height: size?.width)
            .background(background)
    }
}
```

09:27 We add some padding so that the label doesn't overlap with the circle's border stroke:

```swift
let foreground = content
    .padding(15)
    .overlay(GeometryReader { proxy in
        Color.clear.preference(key: SizeKey.self, value: proxy.size)
    })
    .onPreferenceChange(SizeKey.self, perform: {
        self.size = $0
    })
    .foregroundColor(.white)
```

## Equal Sizes

09:59 We temporarily remove the spacer so that the buttons are right next to each other, and we change the labels so that we can more clearly see that they have different sizes:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            Button(action: {}) {
                Text("Reset")
            }
            .foregroundColor(.red)
            Button(action: {}) {
                Text("Start")
            }
            .foregroundColor(.green)
        }
        .padding()
        .buttonStyle(CircleStyle())
    }
}
```

10:26 In order to make all buttons assume the same size — that of the largest button — we have to propagate each button's size up the view tree, collect all sizes at the `HStack` level, pick the largest one, and propagate this size back down.

11:25 Ideally, we'll write an API that allows us to call `equalSizes` on the `HStack`, which places it in a wrapper that collects all sizes from its children. And on the children that should emit their sizes, we call `equalSize`:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            Button(action: {}) {
                Text("Reset")
            }
            .foregroundColor(.red)
            Button(action: {}) {
                Text("Start")
            }
            .foregroundColor(.green)
        }
        .equalSizes()
        .padding()
        .buttonStyle(CircleStyle())
    }
}
```

```swift
struct ButtonCircle: ViewModifier {
    let isPressed: Bool
    @State var size: CGSize? = nil
    
    func body(content: Content) -> some View {
        // ...
        
        let foreground = content
            .padding(15)
            .equalSize()
            // ...
        
        // ...
    }
}
```

12:15 In order to make this work, we'll use a preference key — one that collects all size values, and not just the first non-`nil` value — to propagate the size up from the `equalSize` helper. Then, the `equalSizes` helper will compute the maximum size and, using the environment, send this value down the view tree. In short, data flows as such: preferences up, environment down.

13:02 We create an extension on `View` with stubs for both helpers:

```swift
extension View {
    func equalSize() -> some View {
        
    }
    
    func equalSizes() -> some View {
        
    }
}
```

13:24 Inside `equalSize`, we paste in the code that overlays a geometry reader and stores the frame size as a preference, and we also paste in the setting of the frame. And in `equalSizes`, we'll be responding to changes to this preference:

```swift
extension View {
    func equalSize() -> some View {
        self.overlay(GeometryReader { proxy in
            Color.clear.preference(key: SizeKey.self, value: proxy.size)
        })
        .frame(width: size?.width, height: size?.width) // Compiler error
    }
    
    func equalSizes() -> some View {
        self.onPreferenceChange(SizeKey.self, perform: {
            self.size = $0 // Compiler error
        })
    }
}
```

13:52 In order to read out an environment variable, we have to be inside a `View` or a `ViewModifier`, so we create a private modifier that we can apply in the `equalSize` helper:

```swift
fileprivate struct EqualSize: ViewModifier {
    @Environment(\.size) private var size
    
    func body(content: Content) -> some View {
        content
            .overlay(GeometryReader { proxy in
                Color.clear.preference(key: SizeKey.self, value: proxy.size)
            })
            .frame(width: size?.width, height: size?.width)
    }
}
```

15:07 We need to create a computed property on `EnvironmentValues` to make the `\.size` key path work, so we add a stub for it. We'll come back to write the implementation shortly:

```swift
extension EnvironmentValues {
    var size: CGSize? {
        get { fatalError() }
        set { fatalError() }
    }
}
```

16:02 The compiler is now happy about the `EqualSize` view modifier:

```swift
extension View {
    func equalSize() -> some View {
        self.modifier(EqualSize())
    }
    
    func equalSizes() -> some View {
        self.onPreferenceChange(SizeKey.self, perform: {
            self.size = $0 // Compiler error
        })
    }
}
```

16:27 Next, we can make `equalSizes` work. In `onPreferenceChange`, we previously assigned the preference size to a state variable, but we can no longer do that now that we're in the `equalSizes` helper method. So we repeat the last step and write a new view modifier, and we move the `size` state variable into it:

```swift
fileprivate struct EqualSizes: ViewModifier {
    @State var size: CGSize?
    func body(content: Content) -> some View {
        content.onPreferenceChange(SizeKey.self, perform: {
            self.size = $0
        })
    }
}
```

17:53 But we also have to update `SizeKey` itself to store an array of sizes, since we'll be collecting values from all the views on which we call `equalSize`. So we change the key's value type to `[CGSize]`, and in the `reduce` function, we append values to the array:

```swift
struct SizeKey: PreferenceKey {
    static let defaultValue: [CGSize] = []
    static func reduce(value: inout [CGSize], nextValue: () -> [CGSize]) {
        value.append(contentsOf: nextValue())
    }
}
```

Now that we're using it to accumulate values in an array, we can clearly see that it makes sense for `PreferenceKey` to have a reducer-style API.

19:34 Where we write a size value to the preference, we now need to wrap this value in an array:

```swift
fileprivate struct EqualSize: ViewModifier {
    @Environment(\.size) private var size
    
    func body(content: Content) -> some View {
        content
            .overlay(GeometryReader { proxy in
                Color.clear.preference(key: SizeKey.self, value: [proxy.size])
            })
            .frame(width: size?.width, height: size?.width)
    }
}
```

19:46 Then we update the `EqualSizes` modifier to take the largest width from the sizes array that we read from the preference:

```swift
fileprivate struct EqualSizes: ViewModifier {
    @State var width: CGFloat?
    func body(content: Content) -> some View {
        content
            .onPreferenceChange(SizeKey.self, perform: { sizes in
                self.width = sizes.map { $0.width }.max()
            })
    }
}
```

20:18 And finally, we construct a size from the optional `width` value and pass it to the environment:

```swift
fileprivate struct EqualSizes: ViewModifier {
    @State var width: CGFloat?
    func body(content: Content) -> some View {
        content
            .onPreferenceChange(SizeKey.self, perform: { sizes in
                self.width = sizes.map { $0.width }.max()
            })
            .environment(\.size, width.map { CGSize(width: $0, height: $0) })
    }
}
```

21:20 The code compiles, but we haven't yet implemented the size property on the environment — there are still some fatal error placeholders. In order to implement the getter and setter of `size`, we need to define an `EnvironmentKey`:

```swift
struct SizeEnvironmentKey: EnvironmentKey {
    static let defaultValue: CGSize? = nil
}

extension EnvironmentValues {
    var size: CGSize? {
        get { self[SizeEnvironmentKey.self] }
        set { self[SizeEnvironmentKey.self] = newValue }
    }
}
```

22:19 Note that the `EnvironmentKey` protocol is very similar to `PreferenceKey` in that it provides a unique type and a default value. The difference is that the environment key doesn't need a reducer: its value travels down the view tree, so it doesn't need to combine values from multiple branches.

23:14 After applying the view modifier, we see that the buttons now have equal sizes:

```swift
extension View {
    func equalSize() -> some View {
        self.modifier(EqualSize())
    }
    
    func equalSizes() -> some View {
        self.modifier(EqualSizes())
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/181-1@2x.png)

## Dynamic Type

23:45 When we adjust the accessibility settings to use a larger font, everything should still work. But the label texts get truncated, because, by default, a label will lay itself out with the proposed size, even if that's smaller than the size needed to display its text. We can prevent this from happening by calling `fixedSize` on the label, which tells it to strictly use the size determined by its text:

```swift
struct ButtonCircle: ViewModifier {
    let isPressed: Bool
    
    func body(content: Content) -> some View {
        let background = Circle()
            .fill()
            .overlay(
                Circle()
                    .fill(Color.white)
                    .opacity(isPressed ? 0.3 : 0)
        )
            .overlay(
                Circle()
                    .stroke(lineWidth: 2)
                    .foregroundColor(.white)
                    .padding(4)
        )
        
        let foreground = content
            .fixedSize()
            .padding(15)
            .equalSize()
            .foregroundColor(.white)
        return foreground
            .background(background)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/181-2@2x.png)

25:10 Our buttons are now in working order. Next time, we'll work on some actual stopwatch-related logic.
