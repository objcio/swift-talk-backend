00:06 Today we'll extend our slides library with a footer that shows the current slide number, the total number of slides, and a progress bar. And rather than having to add these elements to each individual slide, we want to define the footer in the presentation's theme.

00:28 In [the previous episode](https://talk.objc.io/episodes/S01E221-swiftui-slides-customizing-animations), we needed a namespace for the `matchedGeometryEffect` modifier, which meant we had to move the definition of our slides into the scope of a view. This prevented us from using Xcode previews for our slide list. Today we'll find a way to get access to a namespace without having to break the previews.

## Context

00:53 As a first step, we want to aggregate some information — such as the current slide and the number of slides — and pass it through the environment so we can use it in the footer. We're already sending the current step to the environment, but we'll replace this with a `Context` value:

```swift
struct Context {
    var currentStep: Int = 0
    var currentSlide: Int = 0
    var slideCount: Int = 0
}
```

01:57 And we add both the `EnvironmentKey` and the key path needed to access the context on the environment:

```swift
struct ContextKey: EnvironmentKey {
    static let defaultValue = Context()
}

extension EnvironmentValues {
    var context: Context {
        get { self[ContextKey.self] }
        set { self[ContextKey.self] = newValue }
    }
}
```

02:34 In the `Presentation` view, we write a computed property, which produces the context we pass to the environment:

```swift
struct Presentation<S: SlideList, Theme: ViewModifier>: View {
    var slides: S
    @State var currentSlide = 0
    @State var steps: [Animation] = []
    @State var currentStep = 0

    // ...    

    var context: Context {
        Context(currentStep: currentStep, currentSlide: currentSlide, slideCount: slides.count)
    }

    var body: some View {
        VStack(spacing: 30) {
            // ...
            SlideContainer(content: slides.slide(at: currentSlide), theme: theme)
                // ...
                .environment(\.context, context)
                // ...
        }
    }
}
```

03:03 In the `Slide` view, which needs to know the current step, we only have to update the key path to point to the correct property on the context:

```swift
struct Slide<Content: View>: View {
    var steps: [Animation] = []
    let content: (Int) -> Content
    @Environment(\.context.currentStep) var step: Int
    
    var body: some View {
        content(step)
            .preference(key: StepsKey.self, value: steps)
    }
}
```

## Footer

03:22 Now we can use the information from the context in a footer. We add an overlay to the theme modifier, specifying a `.bottom` alignment, which places the overlay, centered at the bottom of the screen:

```swift
struct MyTheme: ViewModifier {
    @Environment(\.context) var context
    
    func body(content: Content) -> some View {
        content
            .overlay(
                Text("Slide \(context.currentSlide + 1)/\(context.slideCount)"),
                alignment: .bottom
            )
            .foregroundColor(.white)
            .background(Color.blue)
            .font(.custom("Avenir", size: 48))
            .headerStyle({
                $0.padding(50).border(Color.white, width: 5)
            })
    }
}
```

04:39 Getting a little fancier, we can add an animating progress bar along the bottom edge. We use a geometry reader to determine the slide's width, and we draw a rectangle with a width that's proportional to the presentation progress. We give the geometry reader a fixed height, otherwise it'd consume all available space in the footer overlay:

```swift
struct MyTheme: ViewModifier {
    @Environment(\.context) var context
    
    func body(content: Content) -> some View {
        content
            .overlay(
                VStack {
                    Text("Slide \(context.currentSlide + 1)/\(context.slideCount)")
                    GeometryReader { proxy in
                        Rectangle()
                            .fill(Color.white)
                            .frame(width: proxy.size.width * CGFloat(context.currentSlide + 1) / CGFloat(context.slideCount))
                    }.frame(height: 10)    
                },
                alignment: .bottom
            )
            // ...
    }
}
```

07:01 Where we calculate the progress bar's width, we add `1` to the zero-based `currentSlide` value so that the bar becomes visible on the first slide and it fills the entire width on the last one.

07:29 As an alternative to using a geometry reader, we can implement the progress bar as a `Shape`. In the shape's `path(in:)` method, we divide the frame into two parts at the distance from the left edge that's proportional to the progress. (For right-to-left layouts, we'd have to divide the frame from `.maxXEdge` instead of `.minXEdge`.) This operation returns a tuple containing two rects: `slice` and `remainder`. The `slice` is the rectangle nearest the edge we specified, so we use this one to draw our path:

```swift
struct Progress: Shape {
    var progress: CGFloat
    func path(in rect: CGRect) -> Path {
        Path {
            $0.addRect(rect.divided(atDistance: rect.size.width * progress, from: .minXEdge).slice)
        }
    }
}
```

08:44 We then include the shape in the footer, and we give it a fixed height:

```swift
struct MyTheme: ViewModifier {
    @Environment(\.context) var context
    
    func body(content: Content) -> some View {
        content
            .overlay(
                VStack {
                    Text("Slide \(context.currentSlide + 1)/\(context.slideCount)")
                    Progress(progress: CGFloat(context.currentSlide + 1) / CGFloat(context.slideCount))
                        .fill(Color.white)
                        .frame(height: 10)
                },
                alignment: .bottom
            )
            // ...
    }
}
```

09:19 This works, but the progress bar no longer animates. Before, we constrained the progress bar's frame to indicate that the progress and frames are implicitly animated. Now we have to tell SwiftUI how to animate the progress bar shape:

```swift
struct Progress: Shape {
    var progress: CGFloat
    var animatableData: CGFloat {
        get { progress  }
        set { progress = newValue }
    }
    func path(in rect: CGRect) -> Path {
        Path {
            $0.addRect(rect.divided(atDistance: rect.size.width * progress, from: .minXEdge).slice)
        }
    }
}
```

## Namespace

09:58 We commented out the previews of our slides because we had to move the slides into `ContentView`, where we have access to a namespace. Before, the slides definition existed outside the scope of a view so that we could use Xcode previews for each individual slide.

10:44 Now that we have `Context`, perhaps we can use it to get access to a namespace:

```swift
struct Context {
    var currentStep: Int = 0
    var currentSlide: Int = 0
    var slideCount: Int = 0
    var namespace: Namespace.ID!
}
```

11:11 We need to be able to provide a default value of `Context` for the environment key, but we can't only create a namespace inside a view, so we have to make the context's namespace property optional. Although `namespace` starts out as `nil` by default, it'll always have a value before we access it, so we make the property an implicitly unwrapped optional.

11:34 In `Presentation`, we pass a namespace to the context to propagate it down the view tree:

```swift
struct Presentation<S: SlideList, Theme: ViewModifier>: View {
    // ...
    
    @Namespace var namespace
    var context: Context {
        Context(currentStep: currentStep, currentSlide: currentSlide, slideCount: slides.count, namespace: namespace)
    }

    // ...
}
```

11:57 The question is, what do we do with the top-level slide list? From there, we can't access the environment, so we still don't have a namespace. The environment is only available when these views get inserted into the presentation. 

12:26 We can create our own version of `matchedGeometryEffect` that lets us define an identifier for the matched geometry effect without needing a namespace value:

```swift
@SlideBuilder var slides: some SlideList {
    Header {
        Text("Hello, World!")
    }
    .matchedGeometryEffect(id: "title")
    VStack(spacing: 100) {
        Header {
            Text("Hello, World!")
        }
        .matchedGeometryEffect(id: "title")
        Text("Some more body text")
    }
    Slide(numberOfSteps: 2) { step in
        HStack {
            Text("Hello")
            if step > 0 {
                Text("World")
            }
        }
    }
}
```

13:10 The view modifier that makes this possible takes the namespace from the environment and applies the actual matched geometry effect using a generic ID parameter:

```swift
struct PresentationGeometryEffect<ID: Hashable>: ViewModifier {
    @Environment(\.context.namespace) var namespace
    let id: ID
    func body(content: Content) -> some View {
        content.matchedGeometryEffect(id: id, in: namespace!)
    }
}
```

14:35 We add a method on `View` that takes an ID and wraps the view in our custom `PresentationGeometryEffect` view:

```swift
extension View {
    func matchedGeometryEffect<ID: Hashable>(id: ID) -> some View {
        modifier(PresentationGeometryEffect(id: id))
    }
}
```

15:32 The only thing to keep in mind is that our custom extension on `View` only works with our `Presentation` view as an ancestor. If we apply it anywhere else, our code will break. We can see this in action if we reenable our previews:

```swift
struct ContentView_Previews: PreviewProvider {
    static var previews: some View {
        ForEach(0..<slides.count) { ix in
            SlideContainer(content: AnyView(slides.slide(at: ix)), theme: MyTheme())
                .previewLayout(.fixed(width: 320, height: 180))
                .previewDisplayName("Slide \(ix+1)")
        }
    }
}
```

16:03 Now the slides can't find a `Context` on the environment because there's no `Presentation` view that passes one in. We might try to fix this by providing a context for the preview, but we can't create a namespace inside a preview provider. Instead, we can write another view modifier specifically for the previews:

```swift
struct PreviewModifier: ViewModifier {
    @Namespace var ns
    
    func body(content: Content) -> some View {
        content.environment(\.context, Context(currentStep: 0, currentSlide: 0, slideCount: 0, namespace: ns))
    }
}

struct ContentView_Previews: PreviewProvider {
    static var previews: some View {
        ForEach(0..<slides.count) { ix in
            SlideContainer(content: AnyView(slides.slide(at: ix)), theme: MyTheme())
                .modifier(PreviewModifier())
                .previewLayout(.fixed(width: 320, height: 180))
                .previewDisplayName("Slide \(ix+1)")
        }
    }
}
```

17:48 We aren't yet using the correct slide numbers, but at least this fixes the crashing previews. If we need a more broadly applicable solution, we could pass the necessary information for the context to the `SlideContainer` that wraps each slide and let this view pass a context to the environment.

## Conclusion

18:36 The slides library is really coming together. Classic presentation apps still have other features that we don't support, like a visual way of drawing diagrams and shapes. It is possible to add elements like diagrams and shapes, but we'd have to build these things in code.

18:58 But that's also the plus side of our library: we can program more interesting things than we'd typically see in a slideshow. For instance, we could dynamically change the background of the slides based on the progress, or we could add buttons and create interactive slides.
