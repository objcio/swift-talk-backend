00:06 In today's episode, we want to design a few semantic wrappers for slide elements like headers or body texts. Using these wrappers, we can include global styles for the element types in our theme while still allowing the style of an individual element to be overridden.

## Header Element

01:17 This is the API we'd like to use for defining a header element on a slide:

```swift
@SlideBuilder var slides: some SlideList {
    Header {
        Text("Hello, World!")
    }
    ImageSlide()
    Slide(steps: 2) { step in
        HStack {
            Text("Hello")
            if step > 0 {
                Text("World")
            }
        }
    }
}
```

01:27 Let's start by writing a header wrapper:

```swift
struct Header<Content: View>: View {
    var content: Content
    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }
    var body: some View {
        content
    }
}
```

02:23 Then we want to be able to style the header. Rather than writing our own mechanism for styling a view, we want to use a `ViewModifier`, because it already encapsulates all the logic we might need. So we'll have to find a way to pass a view modifier to each header view via the environment:

```swift
struct Header<Content: View>: View {
    @Environment(\.headerStyle) var headerStyle: ViewModifier // error
    var content: Content
    // ...
}
```

03:47 Unfortunately, the value passed through the environment can't simply be typed as `ViewModifier` because this is a protocol with an associated type. As such, it may only be used as a constraint on a generic parameter. And defining the modifier as a generic parameter isn't possible either, because when we create the `Header` view, we don't yet know the view modifier's type.

04:55 Our only option is to use a type-erased view modifier. We write an `AnyViewModifier` type that applies a transform function to a view and wraps the result in an `AnyView`:

```swift
struct AnyViewModifier: ViewModifier {
    let apply: (Content) -> AnyView
    init<V: View>(transform: @escaping (Content) -> V) {
        self.apply = { AnyView(transform($0)) }
    }
    func body(content: Content) -> AnyView {
        apply(content)
    }
}
```

07:20 To pass an `AnyViewModifier` through the environment, we need to define an `EnvironmentKey` for it:

```swift
struct HeaderStyleKey: EnvironmentKey {
    static let defaultValue = AnyViewModifier { $0 }
}
```

07:55 For the key's default value, we use the identity function to not modify header views at all. At this point, we could also define some default style that makes sense for headers, e.g. a larger font size. This default style could then be overridden by a theme.

08:17 We also need to define a property that gives us a key path to access the header style on the environment:

```swift
extension EnvironmentValues {
    var headerStyle: AnyViewModifier {
        get { self[HeaderStyleKey.self] }
        set { self[HeaderStyleKey.self] = newValue }
    }
}
```

## Header Styling by the Theme

09:33 Now we can add a header style to our theme by setting an `AnyViewModifier` on the environment. Inside the modifier's transform function, we give the header view some padding and a white border:

```swift
struct MyTheme: ViewModifier {
    func body(content: Content) -> some View {
        content
            .foregroundColor(.white)
            .background(Color.blue)
            .font(.custom("Avenir", size: 48))
            .environment(\.headerStyle, AnyViewModifier {
                $0.padding(50).border(Color.white, width: 5)
            })
    }
}
```

10:31 Finally, the `Header` view needs to apply the header style it gets from the environment:

```swift
struct Header<Content: View>: View {
    @Environment(\.headerStyle) var headerStyle: AnyViewModifier
    var content: Content
    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }
    var body: some View {
        content.modifier(headerStyle)
    }
}
```

10:54 It may feel like a lot of work for some simple styling, but we now have a semantic definition of a header. And the way we style a header feels familiar in SwiftUI: it uses the same syntax we use for styling buttons and other controls.

## Header Style Abstraction

11:14 But it's not so nice that we need to define the style with an `AnyViewModifier`. We can abstract this type away with a `headerStyle` helper function. This function takes in the transform function that `AnyViewModifier` needs:

```swift
extension View {
    func headerStyle<In: View, V: View>(_ transform: @escaping (In) -> V) -> some View {
        self.environment(\.headerStyle, AnyViewModifier(transform: transform))
    }
}
```

12:42 The way these generic parameters work in SwiftUI can sometimes be a bit funny. Even though `AnyViewModifier`'s transform function takes in any type of `View` — which the above code snippet tries to express with a generic type `V` that conforms to `View` — we have to actually type the generic parameter as `AnyViewModifier.Content` to make the function compile:

```swift
extension View {
    func headerStyle<V: View>(_ transform: @escaping (AnyViewModifier.Content) -> V) -> some View {
        self.environment(\.headerStyle, AnyViewModifier(transform: transform))
    }
}
```

13:33 Now we can rewrite the theme's header style without explicitly using an `AnyViewModifier`:

```swift
struct MyTheme: ViewModifier {
    func body(content: Content) -> some View {
        content
            .foregroundColor(.white)
            .background(Color.blue)
            .font(.custom("Avenir", size: 48))
            .headerStyle({
                $0.padding(50).border(Color.white, width: 5)
            })
    }
}
```

## Discussion

13:56 The same technique can also be used for all kinds of different elements, like quotes and body texts. We could try to write a single wrapper that's reusable for any kind of element, but this won't give us the SwiftUI-style API of adding a specific element to a slide. In the end, there won't be too many different kinds of elements, and it might be easier to just write a separate wrapper for each of them.

14:52 And perhaps switching themes isn't that important in practice. It would also be easy to write a custom header view type that has all the appropriate styling built in, without having to use our wrapper or the environment at all. But at least we've learned how modifiers like `ButtonStyle` work.
