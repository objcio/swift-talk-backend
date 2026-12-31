00:06 We're still working on a [challenge](https://twitter.com/SethSandler/status/1591953882913312768) to make a scroll view containing a header, a sticky picker, and contents, all divided over multiple tabs. The sticky helper we built over the past two episodes is one part of this. Today, we'll get started making the tabbed contents work.

00:53 But first, we have to do a bit more cleaning up — we uncomment the call to `useStickyHeaders`, and we move the definition of the scroll view's coordinate space into the `UseStickyHeaders` modifier:

```swift
struct UseStickyHeaders: ViewModifier {
    @State private var frames: StickyRects.Value = [:]

    func body(content: Content) -> some View {
        content
            .onPreferenceChange(FramePreference.self, perform: {
                frames = $0
            })
            .environment(\.stickyRects, frames)
            .coordinateSpace(name: "container")
    }
}

// ...

struct ContentView: View {
    var body: some View {
        ScrollView {
            contents
        }
        .useStickyHeaders()
    }

    @ViewBuilder var contents: some View {
        // ...
    }
}
```

## Setting Up Tabs

01:31 The first two things we'll need to switch between tabs are a picker and some state. For the state, we write a `Tab` enum, and we define an image for each case. We'll use these images for the picker's tab buttons:

 ```swift
enum Tab: CaseIterable {
    case photos
    case videos

    var image: Image {
        switch self {
        case .photos: return Image(systemName: "photo")
        case .videos: return Image(systemName: "video")
        }
    }
}
```

02:35 In `ContentView`, we add a picker to switch tabs and a state property for storing the selected tab:

```swift
struct ContentView: View {
    @State var selectedTab = Tab.photos

    var body: some View {
        ScrollView {
            contents
        }
        .useStickyHeaders()
    }

    @ViewBuilder var contents: some View {
        // ...
        Picker("Tab", selection: $selectedTab) {
            ForEach(Tab.allCases) { tab in
                tab.image
            }
        }
        .pickerStyle(.segmented)
        .sticky
        // ...
    }
}
```

03:35 Because we want to iterate over `Tab` cases in a `ForEach`, we conform the enum to `Identifiable`. By also conforming to `Hashable`, we can return the enum case as its own identifier:

```swift
enum Tab: Hashable, CaseIterable, Identifiable {
    case photos
    case videos

    var id: Self { self }

    var image: Image {
        switch self {
        case .photos: return Image(systemName: "photo")
        case .videos: return Image(systemName: "video")
        }
    }
}
```

04:04 We don't need to explicitly set a tag on each selectable item, because `ForEach` does this automatically when it iterates over an `Identifiable` type.

![](https://d2sazdeahkz1yk.cloudfront.net/images/335-1.png)

## Contents

05:00 For the scroll view's header, we bring back the boilerplate code that comes with new projects. For the contents below the tab picker, we want to generate randomly colored squares and display them in a `LazyVGrid`:

```swift
struct ContentView: View {
    // ...

    @ViewBuilder var contents: some View {
        Image(systemName: "globe")
            .imageScale(.large)
            .foregroundColor(.accentColor)
            .padding()
        Text("Hello, World!")
            .font(.title)

        Picker("Tab", selection: $selectedTab) {
            ForEach(Tab.allCases) { tab in
                tab.image
            }
        }
        .pickerStyle(.segmented)
        .sticky()

        LazyVGrid(columns: [.init(.adaptive(minimum: 100))]) {
            ForEach(0..<50) { ix in

            }
        }
    }
}
```

06:31 In a new file, we define `Item` — which stores a random hue value and produces a `Color` from that value — and we conform it to `Identifiable`:

```swift
import SwiftUI

struct Item: Identifiable {
    var saturation: CGFloat = 0.8
    var hue = CGFloat.random(in: 0...1)
    var id = UUID()

    var color: Color {
        Color(hue: hue, saturation: saturation, brightness: 0.9)
    }
}
```

07:50 We generate two arrays of items to be displayed in the two tabs. The items in the second array get a lower saturation so that we can distinguish between the two:

```swift
struct ContentView: View {
    // ...

    let items1 = (0...50).map { _ in Item() }
    let items2 = (0...50).map { _ in Item(saturation: 0.3) }

    // ...
}
```

08:55 In the `ForEach`, we now iterate over the array for the selected tab, rendering each item's color as a rectangle and giving the shape an aspect ratio of `1` to turn it into a square:

```swift
struct ContentView: View {
    // ...

    @ViewBuilder var contents: some View {
        // ...

        LazyVGrid(columns: [.init(.adaptive(minimum: 100))]) {
            ForEach(selectedTab == .photos ? items1 : items2) { item in
                item.color
                    .aspectRatio(1, contentMode: .fit)
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/335-2.png)

09:47 We give the picker a solid background so that it stays visible when the content scrolls underneath it. By using the `.background` style, the background automatically adapts to the system's color scheme:

```swift
Picker("Tab", selection: $selectedTab) {
    ForEach(Tab.allCases) { tab in
        tab.image
    }
}
.background(.background)
.pickerStyle(.segmented)
.sticky()
```

10:20 When we switch to the second tab, we see the squares with a lower saturation:

![](https://d2sazdeahkz1yk.cloudfront.net/images/335-3.png)

## Scroll Position

10:36 That completes our setup. Next, we need to be able to track the scroll position per tab. Currently, when we switch between tabs, the content is replaced but we keep the same scroll position. This isn't what we want — when we scroll down on the first tab and then switch to the second tab, we expect to be at the top of the content of that second tab. So we'll need to restore the scroll position when switching tabs.

11:29 To track the current offset of the scroll view, we'll add a top-aligned overlay with a geometry reader and define a coordinate space outside the scroll view. We'll be measuring the top offset of multiple views, so we create a helper for it:

```swift
struct ContentView: View {
    // ...

    var body: some View {
        ScrollView {
            contents
                .measureTop(in: .named("OutsideScrollView")) { top in

                }
        }
        .coordinateSpace(name: "OutsideScrollView")
        .useStickyHeaders()
    }

    // ...
}
```

13:18 This helper is a function that takes a coordinate space and a `perform` closure to which we can pass the measured offset. We do so in `onAppear`, but since the offset can change after the view is rendered for the first time, we also need to call `perform` in an `onChange` block:

```swift
extension View {
    func measureTop(in coordinateSpace: CoordinateSpace, perform: @escaping (CGFloat) -> ()) -> some View {
        overlay(alignment: .top) {
            GeometryReader { proxy in
                let top = proxy.frame(in: coordinateSpace).minY
                Color.clear
                    .onAppear {
                        perform(top)
                    }
                    .onChange(of: top, perform: perform)
            }
        }
    }
}
```

16:28 We check if this works by temporarily displaying the measured scroll offset in an overlay:

```swift
struct ContentView: View {
    @State private var selectedTab = Tab.photos
    @State private var scrollOffset: CGFloat

    // ...

    var body: some View {
        ScrollView {
            contents
                .measureTop(in: .named("OutsideScrollView")) { top in
                    scrollOffset = top
                }
        }
        .coordinateSpace(name: "OutsideScrollView")
        .useStickyHeaders()
        .overlay {
            Text("\(Int(scrollOffset))")
                .foregroundColor(.white)
                .padding(2)
                .background(.black)
        }
    }

    // ...
}
```

## Scroll Position per Tab

17:43 The last thing we can do today is store a scroll position per tab. We change the `scrollOffset` property to be a dictionary:

```swift
struct ContentView: View {
    @State var selectedTab = Tab.photos
    @State var scrollOffset: [Tab: CGFloat] = [:]

    // ...

    var body: some View {
        ScrollView {
            contents
                .measureTop(in: .named("OutsideScrollView")) { top in
                    scrollOffset[selectedTab] = top
                }
        }
        .coordinateSpace(name: "OutsideScrollView")
        .useStickyHeaders()
        .overlay {
            // ...
        }
    }

    @ViewBuilder var contents: some View {
        // ...
    }
}
```

18:25 To display the stored values, we map the values of the dictionary to `Int`s, and then we switch to the `Text.init(verbatim:)` initializer to output the entire dictionary using string interpolation:

```swift
struct ContentView: View {
    // ...

    var body: some View {
        ScrollView {
            contents
                .measureTop(in: .named("OutsideScrollView")) { top in
                    scrollOffset[selectedTab] = top
                }
        }
        .coordinateSpace(name: "OutsideScrollView")
        .useStickyHeaders()
        .overlay {
            Text(verbatim: "\(scrollOffset.mapValues { Int($0) })")
                .foregroundColor(.white)
                .padding(2)
                .background(.black)
        }
    }

    // ...
}
```

20:13 We now have a scroll position for each tab. Next time, we'll try to restore this position when switching between the tabs.
