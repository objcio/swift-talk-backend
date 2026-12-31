00:06 We're still working on our slides framework. So far, we've been using absolute sizes for the elements on a slide — such as images and fonts — but the slides themselves are sized relative to the available space.

00:46 This means that different screen sizes cause text and images to take up different portions of the slide they're on, making it hard to lay out slides. So we face the question: should we also use relative sizes for a slide's elements, or should the slide get an absolute size?

01:21 Sizing everything relatively isn't a good solution because rendering text at different font sizes can result in different glyphs being used, which means lines of text can break in different places depending on the screen size.

01:51 Using a fixed slide size, as well as fixed sizes for the elements on a slide, works better because it lets us lay out everything exactly how we want, and then we can scale down the whole slide to fit the screen. This is also how a presentation app like Keynote works.

02:14 The downside is we have to scale up the slide if the screen is larger than the fixed slide size. SwiftUI doesn't seem to support rendering a view to a PDF while preserving vectors, so we'd have to use a larger slide size to avoid pixelation on larger screens. But we won't worry about this for now.

## Fixed Slide Size

03:18 The `SlideContainer` view currently fills up the available space with an aspect ratio of 16:9, but we want to give it a fixed frame size of 1920 by 1080 points:

```swift
struct SlideContainer<S: SlideList, Theme: ViewModifier>: View {
    // ...

    var body: some View {
        VStack(spacing: 30) {
            // ...
            slides.slide(at: currentSlide)
                .onPreferenceChange(StepsKey.self, perform: {
                    self.numberOfSteps = $0
                })
                .environment(\.currentStep, currentStep)
                .frame(width: 1920, height: 1080)
                .modifier(theme)
                .aspectRatio(CGSize(width: 16, height: 9), contentMode: .fit)
                .border(Color.black)
        }
    }
}
```

04:16 If we run the app, we can see that the slide is larger than the screen. So we need to scale the slide down, and to know the scale factor, we need a geometry reader to measure the available space.

05:04 Before adding the geometry reader, we want to reorganize our code slightly. So we rename `SlideContainer` to `Presentation`, and we give the name `SlideContainer` to a new view that applies a fixed frame size to an individual slide:

```swift
struct SlideContainer<Content: View>: View {
    let content: Content
    
    var body: some View {
        self.content
            .frame(width: 1920, height: 1080)
    }
}
```

06:42 In this same view, we add the geometry reader and we calculate the scale factor needed to make the slide fit the available space:

```swift
struct SlideContainer<Content: View>: View {
    let content: Content
    
    var body: some View {
        GeometryReader { proxy in
            self.content
                .frame(width: 1920, height: 1080)
                .scaleEffect(min(proxy.size.width/self.size.width, proxy.size.height/self.size.height))
        }
    }
}
```

08:30 We define the fixed size in a property to avoid scattering hardcoded values throughout the code:

```swift
struct SlideContainer<Content: View>: View {
    let size = CGSize(width: 1920, height: 1080)
    let content: Content
    
    var body: some View {
        GeometryReader { proxy in
            self.content
                .frame(width: self.size.width, height: self.size.height)
                .scaleEffect(min(proxy.size.width/self.size.width, proxy.size.height/self.size.height))
                .frame(width: proxy.size.width, height: proxy.size.height)
        }
    }
}
```

09:05 Within `Presentation`, we wrap the current slide in a `SlideContainer`. Also, we need to pass the theme modifier into `SlideContainer` so that it can apply the modifier before scaling down the slide:

```swift
struct Presentation<S: SlideList, Theme: ViewModifier>: View {
    // ...
    
    var body: some View {
        VStack(spacing: 30) {
            // ...
            SlideContainer(content: slides.slide(at: currentSlide), theme: theme)
                .onPreferenceChange(StepsKey.self, perform: {
                    self.numberOfSteps = $0
                })
                .environment(\.currentStep, currentStep)
                .aspectRatio(CGSize(width: 16, height: 9), contentMode: .fit)
                .border(Color.black)
        }
    }
}

struct SlideContainer<Content: View, Theme: ViewModifier>: View {
    let size = CGSize(width: 1920, height: 1080)
    let content: Content
    let theme: Theme
    
    var body: some View {
        GeometryReader { proxy in
            self.content
                .frame(width: self.size.width, height: self.size.height)
                .modifier(self.theme)
                .scaleEffect(min(proxy.size.width/self.size.width, proxy.size.height/self.size.height))
        }
    }
}
```

10:31 This isn't quite right yet because the slide is now scaled down and centered within its 1920x1080 frame, causing it to end up in a seemingly arbitrary place within the layout. We have to make the slide stick to the top-leading corner:

```swift
struct SlideContainer<Content: View, Theme: ViewModifier>: View {
    let size = CGSize(width: 1920, height: 1080)
    let content: Content
    let theme: Theme
    
    var body: some View {
        GeometryReader { proxy in
            self.content
                .frame(width: self.size.width, height: self.size.height)
                .modifier(self.theme)
                .scaleEffect(min(proxy.size.width/self.size.width, proxy.size.height/self.size.height), anchor: .topLeading)
        }
    }
}
```

11:28 The scale effect is just that: an effect. The scaling only affects the presentation and not the view's actual frame. To make the view work well with the rest of the layout system, we should also explicitly set the frame size. The layout system can then correctly center the slide view, and the scale effect can use the (default) center anchor again:

```swift
struct SlideContainer<Content: View, Theme: ViewModifier>: View {
    let size = CGSize(width: 1920, height: 1080)
    let content: Content
    let theme: Theme
    
    var body: some View {
        GeometryReader { proxy in
            self.content
                .frame(width: self.size.width, height: self.size.height)
                .modifier(self.theme)
                .scaleEffect(min(proxy.size.width/self.size.width, proxy.size.height/self.size.height))
                .frame(width: proxy.size.width, height: proxy.size.height)
        }
    }
}
```

## Slide Previews

12:35 Since we're writing our slides in SwiftUI, it should be easy to use Xcode to preview our slides. Let's first pull the slides out to a separate variable:

```swift
@SlideBuilder var slides: some SlideList {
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
}

struct ContentView: View {
    var body: some View {
        Presentation(slides: slides, theme: MyTheme())
    }
}
```

13:48 We add an initializer to `Presentation` that takes a `SlideList` value instead of a `@SlideBuilder` function:

```swift
struct Presentation<S: SlideList, Theme: ViewModifier>: View {
    var slides: S
    var theme: Theme
    @State var currentSlide = 0
    @State var numberOfSteps = 1
    @State var currentStep = 0
    
    init(@SlideBuilder slides: () -> S, theme: Theme) {
        self.slides = slides()
        self.theme = theme
    }
    
    init(slides: S, theme: Theme) {
        self.slides = slides
        self.theme = theme
    }

    // ...
}
```

14:51 We can't simply use `ForEach` to output individual slide previews because the slides in the slide list have different types. Wrapping each slide in a `SlideContainer` doesn't yet solve this issue either because that wrapper is generic — we also have to wrap each slide in an `AnyView` for previewing:

```swift
struct ContentView_Previews: PreviewProvider {
    static var previews: some View {
        ForEach(0..<slides.count) { ix in
            SlideContainer(content: AnyView(slides.slide(at: ix)), theme: MyTheme())
        }
    }
}
```

16:39 By default, each slide is now displayed in a virtual iPad, which isn't what we want for our slide previews. Applying the `previewLayout` modifier removes the device bezels and lets us define a preview size. And we can adjust the preview display name to show a caption with each slide's number:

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

## Discovering a Bug

17:57 Looking at the slide previews, we become aware of a mistake we made earlier. The tortoise image in slide two is displayed at the right edge, which is that slide's second build step. We defined a default value of `1` for `CurrentStepKey`, but that should be `0` because we use zero-based step indices:

```swift
struct CurrentStepKey: EnvironmentKey {
    static let defaultValue = 0
}
```

18:39 There's a lot more we could do, and we'll continue in another episode.
