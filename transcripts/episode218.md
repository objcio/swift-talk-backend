00:06 In [the previous episode](https://talk.objc.io/episodes/S01E217-swiftui-slides-build-steps), we started building a framework for creating slides with SwiftUI. The thing that's bothering us is we had to wrap every slide in an `AnyView` so that we could store all the slides in an array.

00:34 An easy way to remove the use of `AnyView` from our construction of slides would be to move it into our own `Slide` wrapper. But it wouldn't actually remove the `AnyView`; it'd just be hidden away inside `Slide`. Choosing this method would have the downside that we can no longer use any SwiftUI `View` as a slide, because we'd have to wrap every view inside a `Slide` view.

01:14 Our ideal syntax for building up the slides would be that we construct a SwiftUI view using a view builder:

```swift
struct ContentView: View {
    var body: some View {
        SlideContainer(slides: {
            Text("Hello, World!")
            ImageSlide()
        }, theme: MyTheme())
    }
}
```

01:37 SwiftUI's `ViewBuilder` is an example of a function builder, which is a Swift language feature. Function builders are a special kind of closure that allow us to construct a return value with statements.

01:59 When we construct a `VStack` with three different views inside its view builder, those views get combined into a `TupleView` of three elements under the hood. It's almost as if function builders enable multiline return statements.

02:50 We're going to write our own function builder, `SlideBuilder`. We can write it as an enum because we just need to define a namespace. And we mark this enum as `@_functionBuilder` — with an underscore because it's not an official feature yet:

```swift
@_functionBuilder enum SlideBuilder {
    
}
```

03:20 We can take some inspiration from `ViewBuilder` to see how we should implement the function builder. It implements a wide range of build methods, and we copy the first function that we need as well — one that takes a single view and returns a single slide:

```swift
@_functionBuilder enum SlideBuilder {
    public static func buildBlock<Content>(_ content: Content) -> Single<Content> where Content : View {
        
    }
}
```

04:14 We wrap the view because we ultimately want to return `some Slides` from this function, where `Slides` is a protocol to which various wrapper types can conform. And our `Single` wrapper is the first type that conforms to `Slides`:

```swift
protocol Slides {
    
}

struct Single<Content: View>: Slides {
    let view: Content
}
```

05:11 And in the first `buildBlock` method, we wrap the passed-in view in a `Single` and return it:

```swift
@_functionBuilder enum SlideBuilder {
    public static func buildBlock<Content>(_ content: Content) -> Single<Content> where Content : View {
        Single(view: content)
    }
}
```

05:20 We comment out the image slide so that there's only one slide in our slide builder. We then update the slide container to use a `Slides` value instead of an array of views, and we also comment out the current slide in the body view:

```swift
struct SlideContainer<S: Slides, Theme: ViewModifier>: View {
    var slides: S
    // ...
    
    var body: some View {
        VStack(spacing: 30) {
            HStack {
                Button("Previous") { self.previous() }
                Text("Slide \(currentSlide + 1) of \(slides.count) — Step \(currentStep + 1) of \(numberOfSteps)")
                Button("Next") { self.next() }
            }
            //slides[currentSlide]
            Text("TODO")
                .onPreferenceChange(StepsKey.self, perform: {
                    self.numberOfSteps = $0
                })
                .environment(\.currentStep, currentStep)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .modifier(theme)
                .aspectRatio(CGSize(width: 16, height: 9), contentMode: .fit)
                .border(Color.black)
        }
    }
}
```

05:59 By writing a custom initializer on `SlideContainer`, we can change the first argument into a `SlideBuilder` function:

```swift
struct SlideContainer<S: Slides, Theme: ViewModifier>: View {
    var slides: S
    var theme: Theme
    @State var currentSlide = 0
    @State var numberOfSteps = 1
    @State var currentStep = 0
    
    init(@SlideBuilder slides: () -> S, theme: Theme) {
        self.slides = slides()
        self.theme = theme
    }
    
    // ...
}
```

06:40 And we need to do the same in the initializer that takes no theme:

```swift
extension SlideContainer where Theme == EmptyModifier {
    init(@SlideBuilder slides: () -> S) {
        self.init(slides: slides, theme: .identity)
    }
}
```

06:55 The compiler errors we get in the slide container remind us that `Slides` needs to provide a `count` property:

```swift
protocol Slides {
    var count: Int { get }
}
```

07:42 The `Single` slide wrapper obviously returns `1` as its `count`:

```swift
struct Single<Content: View>: Slides {
    let view: Content
    let count = 1
}
```

08:11 In theory, everything should work now, but we get an error with a single statement in the slide builder. We're not sure what causes this problem, but when we add more statements, we'll see that the error goes away, so that's what we'll do.

08:54 We've now implemented one method in `SlideBuilder`, and that method encodes a single statement into a `Slides` value. Next, we copy from `ViewBuilder` the signature of the method that takes two elements and returns a `TupleView`. Our version of this method wraps the two passed-in views in a `Pair`:

```swift
@_functionBuilder enum SlideBuilder {
    public static func buildBlock<Content>(_ content: Content) -> Single<Content> where Content : View {
        Single(view: content)
    }
    
    public static func buildBlock<C0, C1>(_ c0: C0, _ c1: C1) -> Pair<C0, C1> where C0 : View, C1 : View {
        Pair(first: c0, second: c1)
    }
}
```

10:10 `Pair` is our second type that conforms to `Slides`. It holds two elements that are both constrained to be a `View`:

```swift
struct Pair<First: View, Second: View>: Slides {
    let first: First
    let second: Second
    let count = 2
}
```

11:18 Now we can reenable our second slide:

```swift
struct ContentView: View {
    var body: some View {
        SlideContainer(slides: {
            Text("Hello, World!")
            ImageSlide()
        }, theme: MyTheme())
    }
}
```

11:38 And to show the current slide in our UI, we need a way to get a specific slide from the `Slides` type. We define a method on the protocol, `slide(at:)`, and we implement it on the `Single` and `Pair` wrappers:

```swift
protocol Slides {
    associatedtype V: View
    func slide(at index: Int) -> V
    var count: Int { get }
}

struct Single<Content: View>: Slides {
    let view: Content
    let count = 1
    
    func slide(at index: Int) -> some View {
        view
    }
}

struct Pair<First: View, Second: Slides>: Slides {
    let first: First
    let second: Second
    let count = 2
    
    func slide(at index: Int) -> some View {
        Group {
            if index == 0 {
                first
            } else {
                second
            }
        }
    }
}
```

12:57 In the slide container, we can now obtain the current slide from the `Slides` value:

```swift
slides.slide(at: currentSlide)
```

13:25 If we continue down this path and we want to have three slides, we need to write yet another `Slides` wrapper — one that holds three views. But instead of having to keep adding types for every specific number of views, we can build up a linked list that conforms to `Slides`. We do this by modifying `Pair` to hold a first view and a remainder, which is itself a value of type `Slides`:

```swift
struct Pair<First: View, Second: Slides>: Slides {
    let first: First
    let remainder: Second
    var count: Int {
        remainder.count +  1
    }
    
    func slide(at index: Int) -> some View {
        Group {
            if index == 0 {
                first
            } else {
                remainder.slide(at: index-1)
            }
        }
    }
}
```

14:55 We update the second `buildBlock` method of `SlideBuilder` to use the new version of `Pair`:

```swift
@_functionBuilder enum SlideBuilder {
    public static func buildBlock<Content>(_ content: Content) -> Single<Content> where Content : View {
        Single(view: content)
    }
    
    public static func buildBlock<C0, C1>(_ c0: C0, _ c1: C1) -> Pair<C0, C1> where C0 : View, C1 : View {
        Pair(first: c0, remainder: Single(view: c1))
    }
}
```

15:12 Instead of typing out increasingly more complicated return types, we can use `some Slides` as an opaque return type of the build methods:

```swift
@_functionBuilder enum SlideBuilder {
    public static func buildBlock<Content>(_ content: Content) -> some Slides where Content : View {
        Single(view: content)
    }
    
    public static func buildBlock<C0, C1>(_ c0: C0, _ c1: C1) -> some Slides where C0 : View, C1 : View {
        Pair(first: c0, remainder: Single(view: c1))
    }
}
```

15:39 Building in support for three slides is now as easy as writing another `buildBlock` function, which has three views:

```swift
@_functionBuilder enum SlideBuilder {
    // ...
    
    public static func buildBlock<C0, C1, C2>(_ c0: C0, _ c1: C1, _ c2: C2) -> some Slides where C0 : View, C1 : View, C2: View {
        Pair(first: c0, remainder: Pair(first: c1, remainder: Single(view: c2)))
    }
}
```

16:23 And now we can get creative to add a third slide in our content view:

```swift
struct ContentView: View {
    var body: some View {
        SlideContainer(slides: {
            Text("Hello, World!")
            ImageSlide()
            Slide(steps: 2) { step in
                HStack {
                    Text("Hello")
                    if step > 0 {
                        Text("World")
                    }
                }
            }
        }, theme: MyTheme())
    }
}
```

17:13 Working with function builders can feel a little weird at first. It may look like we're writing normal Swift code, but everything we write gets encoded into a complex data structure. Because of this hidden level of abstraction, we aren't actually executing single statements; rather, we're building up a compound structure.

18:03 This enables SwiftUI — and now also our library — to have a concise syntax while still allowing any type of view to be used without the overhead of having to use wrappers.
