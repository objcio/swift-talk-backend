00:06 Today we'll look at animating our slides. We're already using an implicit animation to transition between build steps of a single slide, but we'd like to have more control over these animations. It would also be nice if we could animate the transition from one slide to the next.

## Build Step Animations

00:54 Let's start with build step animations. We already animate from one step to the next using the `.default` animation. But we don't have a way of specifying custom animations in our definition of slides:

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

01:16 Instead of specifying the number of steps of a slide, we could specify an array of animations that describe the transitions between steps. This way, the number of steps can be deduced from the length of the array, and we can provide a custom animation curve for each step:

```swift
struct ImageSlide: View {
    var body: some View {
        Slide(steps: [Animation.easeInOut(duration: 5)]) { step in
            Image(systemName: "tortoise")
                .frame(maxWidth: .infinity, alignment: step > 0 ? .trailing :  .leading)
                .padding(50)
        }
            
    }
}
```

02:02 We change our slide's `steps` property to hold an array of animations, and we update the value type of the preference key that the slide uses to send its steps configuration to the `Presentation` view:

```swift
struct Slide<Content: View>: View {
    var steps: [Animation] = []
    let content: (Int) -> Content
    @Environment(\.currentStep) var step: Int
    
    var body: some View {
        content(step)
            .preference(key: StepsKey.self, value: steps)
    }
}
```

```swift
struct StepsKey: PreferenceKey {
    static let defaultValue: [Animation] = []
    static func reduce(value: inout Value, nextValue: () -> Value) {
        value = nextValue()
    }
}
```

03:06 On the other side, the `Presentation` view now receives an array of animations from the current slide, so instead of storing a number of steps, this view now also stores an array of animations in a state variable. And because we still need the number of steps in a few places, we bring back `numberOfSteps` as a computed property:

```swift
struct Presentation<S: SlideList, Theme: ViewModifier>: View {
    var slides: S
    var theme: Theme
    @State var currentSlide = 0
    @State var steps: [Animation] = []
    @State var currentStep = 0
    
    var numberOfSteps: Int { steps.count + 1 }
    
    // ...
    
    var body: some View {
        VStack(spacing: 30) {
            // ...
            SlideContainer(content: slides.slide(at: currentSlide), theme: theme)
                .onPreferenceChange(StepsKey.self, perform: {
                    self.steps = $0
                })
                .environment(\.currentStep, currentStep)
                .aspectRatio(CGSize(width: 16, height: 9), contentMode: .fit)
                .border(Color.black)
        }
    }
}
```

03:56 We need to change our slides list definition slightly to make the code compile. For the third slide, we pass in an array containing a single animation in order to have two build steps:

```swift
@SlideBuilder var slides: some SlideList {
    Header {
        Text("Hello, World!")
    }
    ImageSlide()
    Slide(steps: [Animation.default]) { step in
        HStack {
            Text("Hello")
            if step > 0 {
                Text("World")
            }
        }
    }
}
```

04:31 The code now builds, but we aren't yet applying the custom animations. In `Presentation`, we need to take the animation curve that should be used as the transition and pass it to the `withAnimation` block that wraps the incrementing of `currentStep`:

```swift
struct Presentation<S: SlideList, Theme: ViewModifier>: View {
    // ...
    
    func next() {
        if currentStep + 1 < numberOfSteps {
            withAnimation(steps[currentStep]) {
                currentStep += 1
            }
        } else if currentSlide + 1 < slides.count {
            currentSlide += 1
            currentStep = 0
        }
    }
    
    // ...
}
```

05:18 By adding the following initializer, we can still use the old API to define a number of steps if we want the default animation between all steps:

```swift
extension Slide {
    init(numberOfSteps: Int, content: @escaping (Int) -> Content) {
        self.init(steps: Array(repeating: .default, count: numberOfSteps-1), content: content)
    }
}
```

```swift
@SlideBuilder var slides: some SlideList {
    Header {
        Text("Hello, World!")
    }
    ImageSlide()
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

## Slide Transitions

06:48 Next, we want to look at animating the transition between slides. An easy first step is wrapping the mutation of `currentSlide` in an animation block:

```swift
struct Presentation<S: SlideList, Theme: ViewModifier>: View {
    // ...
    
    func next() {
        if currentStep + 1 < numberOfSteps {
            withAnimation(steps[currentStep]) {
                currentStep += 1
            }
        } else if currentSlide + 1 < slides.count {
            withAnimation(.default) {
                currentSlide += 1
            }
            currentStep = 0
        }
    }
    
    // ...
}
```

07:38 We can repeat the same trick we used with the build step animations and let `Presentation` observe and use an animation preference from the current slide. But for now, we get the default crossfading animation, which is the result of simultaneously fading out the old slide and fading in the new one.

07:57 Interestingly, we also see the blue background color fade, even though we're replacing only the content. The background color comes from a view higher up the view tree than the content view, yet SwiftUI also removes the background along with the old content view and reinserts it with the new view.

09:08 It turns out this problem goes away if we wrap the slide's content in a `VStack`:

```swift
struct SlideContainer<Content: View, Theme: ViewModifier>: View {
    let size = CGSize(width: 1920, height: 1080)
    let content: Content
    let theme: Theme
    
    var body: some View {
        GeometryReader { proxy in
            VStack {
                self.content
            }
            .frame(width: self.size.width, height: self.size.height)
            .modifier(self.theme)
            .scaleEffect(min(proxy.size.width/self.size.width, proxy.size.height/self.size.height))
            .frame(width: proxy.size.width, height: proxy.size.height)
        }
    }
}
```

09:36 This has the effect that the background color view — along with the other wrapper views that come from the applied view modifiers — no longer gets removed and reinserted, but sticks around while the content view gets replaced.

10:09 In testing this behavior, we noticed that when we wrap the content view with any stack view — `ZStack`, `VStack`, or `HStack` — SwiftUI somehow becomes smarter about which parts of the view hierarchy need to be updated. But we don't get the same smart behavior when using a custom wrapper instead of a stack view.

## Matched Geometry Effect

10:38 Another thing that would be cool is to use a "magic move" animation between two slides that have some elements in common. For example, this repeated header should move up to make space for the body text on the second slide:

```swift
@SlideBuilder var slides: some SlideList {
    Header {
        Text("Hello, World!")
    }
    VStack(spacing: 100) {
        Header {
            Text("Hello, World!")
        }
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

11:22 And that's exactly what SwiftUI's matched geometry effect does. But to use it, we need to define a namespace, which is a property wrapper that only works in the scope of a view struct. So we have to move the slides list back into `ContentView`, and we have to comment out the slide previews for the time being:

```swift
struct ContentView: View {
    @Namespace var ns

    @SlideBuilder var slides: some SlideList {
        Header {
            Text("Hello, World!")
        }
        .matchedGeometryEffect(id: "title", in: ns)
        VStack(spacing: 100) {
            Header {
                Text("Hello, World!")
            }
            .matchedGeometryEffect(id: "title", in: ns)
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

    var body: some View {
        Presentation(slides: slides, theme: MyTheme())
    }
}

//struct ContentView_Previews: PreviewProvider {
//    static var previews: some View {
//        ForEach(0..<slides.count) { ix in
//            SlideContainer(content: AnyView(slides.slide(at: ix)), theme: MyTheme())
//                .previewLayout(.fixed(width: 320, height: 180))
//            .previewDisplayName("Slide \(ix+1)")
//        }
//    }
//}
```

13:17 To get access to the `Namespace` property wrapper, we need to make sure to set the project's deployment target to iOS 14 or newer.

13:29 Now the header moves from its position on the first slide to its final position on the second slide. It might be surprising how well the effect works. But all it really does is take the views with matching identifiers, moving their frames from the first to the second position and size, while at the same time fading away the old view and fading in the new view. 

14:29 The "magic" goes away if we change the font size of the header on the second slide, because now we can clearly see two separate views crossfading.

16:22 Next time, we want to do something about our quick hack of moving the slides list back into `ContentView`. Perhaps there's a better way to get access to a namespace — one that allows us to keep using Xcode previews for our slides. And we'd also like to have some shared elements on slides, such as the slide number and a footer.
