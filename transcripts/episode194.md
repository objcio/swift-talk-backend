00:06 In this episode, we'll add one more detail to our stopwatch app. Previously, we were thinking about adding the possibility of swiping between the analog and digital clocks, but then we noticed that [one of Apple's own tutorials](https://developer.apple.com/tutorials/swiftui/interfacing-with-uikit) already demonstrates how to embed a page view controller in SwiftUI.

00:34 Instead, we want to make the digits of the digital clock scale to fit the available screen width, like in the iOS stopwatch. We don't want to handpick different fonts for the various devices and orientations, but rather automatically scale the text instead.

01:37 Auto-sizing labels are handy not only for supporting various screen sizes, but also for when we have to deal with varying string lengths: the number of digits can increase when the stopwatch shows not only minutes and seconds, but also hours.

We will work on this feature in isolation in a separate project. When we're happy with the result, we can bring it back over to the stopwatch app.

## Specifying a Font

01:54 Let's think about how we want our API to look. It would be nice if we could call a modifier on a `Text` view and pass in a font without specifying a font size. But unfortunately, it's not possible to create a `Font` value without a specific size, nor can we use an arbitrary size and later change the font's size. So, we need a different way of describing the font. What we can do is take in a function that, given a size, returns a font:

```swift
struct ContentView: View {
    var body: some View {
        Text("Hello, World!").flexible({ size in
            Font.system(size: size, weight: .thin)
        })
    }
}
```

03:16 The method we're calling above, `flexible`, wraps the `Text` view in another view:

```swift
extension Text {
    func flexible(_ font: @escaping (CGFloat) -> Font) -> some View {
        FlexibleText(base: self, font: font)
    }
}
```

03:51 The wrapper view, which can be kept private, holds on to the text view and the font function:

```swift
fileprivate struct FlexibleText: View {
    var base: Text
    var font: (CGFloat) -> Font
    
    var body: some View {
        base
    }
}
```

## Measuring Text Size

04:37 We want the `FlexibleText` view to grab the full width of its proposed size. So we use a geometry reader — which always accepts the proposed size — to measure the available width:

```swift
fileprivate struct FlexibleText: View {
    var base: Text
    var font: (CGFloat) -> Font
    
    var body: some View {
        GeometryReader { proxy in
            self.base
        }
    }
}
```

06:36 We need to call `fixedSize` on the `Text` view, which causes the text to not be wrapped or truncated. We also set a font by picking an arbitrary font size of 100 points:

```swift
fileprivate struct FlexibleText: View {
    var base: Text
    var font: (CGFloat) -> Font
    
    var body: some View {
        GeometryReader { proxy in
            self.base
                .fixedSize()
                .font(self.font(100))
        }
    }
}
```

07:14 The idea is to measure the width of the text as it is rendered at font size `100`. Using the text's width and the size reported by the geometry reader, we can calculate the font size that should actually fit in the available space.

08:05 One caveat of this approach is that a font's dimensions can behave non-linearly against the font size, which means that the calculated font size doesn't result in the text having the exact size we expect. We're going to ignore this fact, but if it ends up messing with our layout, we could try setting an explicit maximum width on the text view.

08:35 In order to get the text's size, we add a copy of the text view in a background layer, along with another geometry reader. We then apply the familiar pattern of storing the text's size as a preference using a `PreferenceKey`:

```swift
struct SizePreference: PreferenceKey {
    static func reduce(value: inout CGSize?, nextValue: () -> CGSize?) {
        value = value ?? nextValue()
    }
}

fileprivate struct FlexibleText: View {
    var base: Text
    var font: (CGFloat) -> Font
    
    var body: some View {
        GeometryReader { proxy in
            self.base
                .fixedSize()
                .font(self.font(100))
                .background(
                    self.base
                        .fixedSize()
                        .font(self.font(100))
                        .overlay(GeometryReader { proxy in
                            Color.clear.preference(key: SizePreference.self, value: proxy.size)
                        })
                )
        }
    }
}
```

10:58 And we read the preference's value in `onPreferenceChange` in order to store it in a state property:

```swift
fileprivate struct FlexibleText: View {
    var base: Text
    var font: (CGFloat) -> Font
    @State private var widthAt100Points: CGFloat?
    
    var body: some View {
        GeometryReader { proxy in
            self.base
                .fixedSize()
                .font(self.font(100))
                .background(
                    self.base
                        .fixedSize()
                        .font(self.font(100))
                        .overlay(GeometryReader { proxy in
                            Color.clear.preference(key: SizePreference.self, value: proxy.size)
                        })
                        .onPreferenceChange(SizePreference.self) { size in
                            self.widthAt100Points = size?.width
                        }
                )
        }
    }
}
```

## Calculating Font Size

11:58 Now that we know how wide the text gets with a font size of 100 points, we can calculate the font size needed for the text to have the correct width. Since the measured text size is optional and it starts out as `nil`, we provide a fallback of `1` to make the calculation work: 

```swift
fileprivate struct FlexibleText: View {
    var base: Text
    var font: (CGFloat) -> Font
    @State private var widthAt100Points: CGFloat?
    
    var body: some View {
        GeometryReader { proxy in
            self.base
                .fixedSize()
                .font(self.font(100 * proxy.size.width/(self.widthAt100Points ?? 1)))
                .background(
                    self.base
                        .fixedSize()
                        .font(self.font(100))
                        .overlay(GeometryReader { proxy in
                            Color.clear.preference(key: SizePreference.self, value: proxy.size)
                        })
                        .onPreferenceChange(SizePreference.self) { size in
                            self.widthAt100Points = size?.width
                        }
                )
        }
    }
}
```

13:02 After we hide the background layer that holds the text view used for measuring, we can see that the text is now scaled to fit the available width:

```swift
fileprivate struct FlexibleText: View {
    var base: Text
    var font: (CGFloat) -> Font
    @State private var widthAt100Points: CGFloat?
    
    var body: some View {
        GeometryReader { proxy in
            self.base
                // ...
                .background(
                    self.base
                        // ...
                        .hidden()
                )
        }
    }
}
```

## Setting the Frame Height

13:43 When we add borders to the geometry reader and the rendered text view, we can see that the geometry reader's frame fills the available space, while the text view's frame is only as large as needed — fitted around the text. We want the wrapping geometry reader to adopt the same height as the text view so that it doesn't interfere with the rest of our layout.

14:28 To find the height of the visible text view, we add another geometry reader and preference:

```swift
fileprivate struct FlexibleText: View {
    var base: Text
    var font: (CGFloat) -> Font
    @State private var widthAt100Points: CGFloat?
    @State private var height: CGFloat?
    
    var body: some View {
        GeometryReader { proxy in
            self.base
                .fixedSize()
                .font(self.font(100 * proxy.size.width/(self.widthAt100Points ?? 1)))
                .overlay(
                    GeometryReader { proxy in
                        Color.clear.preference(key: SizePreference.self, value: proxy.size)
                    }
                    .onPreferenceChange(SizePreference.self) { size in
                        self.height = size?.height
                    }
                )
                .border(Color.blue)
                .background(
                    self.base
                        .fixedSize()
                        .font(self.font(100))
                        .overlay(GeometryReader { proxy in
                            Color.clear.preference(key: SizePreference.self, value: proxy.size)
                        })
                        .onPreferenceChange(SizePreference.self) { size in
                            self.widthAt100Points = size?.width
                        }
                        .hidden()
                )
        }
        .border(Color.red)
    }
}
```

16:00 Now we can set the outer geometry reader's frame height:

```swift
fileprivate struct FlexibleText: View {
    var base: Text
    var font: (CGFloat) -> Font
    @State private var widthAt100Points: CGFloat?
    @State private var height: CGFloat?
    
    var body: some View {
        GeometryReader { proxy in
            // ...
        }
        .frame(height: self.height)
        .border(Color.red)
    }
}
```

## Flexible Text in the Stopwatch

16:29 When we run the app, the flexible text seems to work well, so we copy our code into the stopwatch project, and we use it to make the digital clock's text fit the screen:

```swift
struct ContentView: View {
    @ObservedObject var stopwatch = Stopwatch()
    
    var body: some View {
        VStack {
            //Clock(time: stopwatch.total, lapTime: stopwatch.laps.last?.0)
            Text(stopwatch.total.formatted)
                .flexible({ Font.system(size: $0, weight: .thin).monospacedDigit() })
            // ...
        }
    }
}
```

17:30 Finally, we remove the borders that were used for debugging. The text could use some padding, but adding that should be very straightforward, so we leave it to the viewer's imagination.

17:55 There's also some cleaning up to do. For one: generically named preference keys can cause some confusion — after bringing in the new code, our project houses a `SizeKey` as well as a `SizePreference`, and each of these preference keys do something slightly different. We should either improve the naming or find a way around using the keys altogether.

18:15 And then there's the repeated pattern of overlay, geometry reader, `Color.clear`, preference, `onPreferenceChange`, etc. This also adds to the messiness of our code. In an [earlier episode](https://talk.objc.io/episodes/S01E179-building-a-shopping-cart-cleanup-refactoring), we abstracted this pattern away, turning it into a one-liner at the call site, which is something this project could also benefit from.
