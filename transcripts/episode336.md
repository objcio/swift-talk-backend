00:06 Today, we'll try to restore the scroll position when we switch between the tabs of our sticky picker. This should be as easy as updating the scroll view's scroll position using `onChange(of:perform:)`.

## Restoring Scroll Offset

00:29 To set the scroll position, we need to wrap our scroll view in a `ScrollViewReader`. This name can be misleading because — unlike `GeometryReader` — this view doesn't provide us with any values about the scroll view. Instead, `ScrollViewReader`'s proxy gives us a method to scroll to a view with a certain ID.

01:01 We pass the selected tab to `onChange(of:perform:)` and — inside the `perform` closure — we want to scroll to the previously stored offset of the new tab:

```swift
truct ContentView: View {
    @State private var selectedTab = Tab.photos
    @State private var scrollOffset: [Tab: CGFloat] = [:]

    let items1 = (0...50).map { _ in Item() }
    let items2 = (0...50).map { _ in Item(saturation: 0.3) }

    var body: some View {
        ScrollViewReader { scrollViewProxy in
            ScrollView {
                contents
                    .measureTop(in: .named("OutsideScrollView")) { top in
                        scrollOffset[selectedTab] = top
                    }
            }
            .onChange(of: selectedTab) { newValue in
                print("Scroll to", scrollOffset[selectedTab])
            }
        }
        .coordinateSpace(name: "OutsideScrollView")
        .useStickyHeaders()
        // ...
    }

    // ...
}
```

02:07 But the proxy's `scrollTo` method only accepts the ID of a view inside the scroll view. We want to scroll to a precise offset, rather than the nearest item, for example. So the only thing we can do is insert a view, position it at the desired offset, and scroll to that view:

```swift
struct ContentView: View {
    @State private var selectedTab = Tab.photos
    @State private var scrollOffset: [Tab: CGFloat] = [:]

    let items1 = (0...50).map { _ in Item() }
    let items2 = (0...50).map { _ in Item(saturation: 0.3) }

    var body: some View {
        ScrollViewReader { scrollViewProxy in
            ScrollView {
                contents
                    .measureTop(in: .named("OutsideScrollView")) { top in
                        scrollOffset[selectedTab] = top
                    }
                    .overlay(alignment: .top) {
                        Color.clear
                            .frame(height: 0)
                            .id("scrollTarget")
                            .offset(y: -(scrollOffset[selectedTab] ?? 0))
                    }
            }
            .onChange(of: selectedTab) { newValue in
                scrollViewProxy.scrollTo("scrollTarget", anchor: .top)
            }
        }
        .coordinateSpace(name: "OutsideScrollView")
        .useStickyHeaders()
        // ...
    }

    // ...
}
```

04:19 Now, when we switch tabs, we scroll to the stored offset for the selected tab, or `0` — i.e. the top of the scroll view — if we haven't yet stored an offset for this tab. But this isn't quite what we want.

## Correcting the Scroll Position for the Picker

04:50 It feels weird for the picker to move down from its sticky position when we switch to a new tab. In fact, we don't expect the picker to ever move when we switch between the tabs.

05:46 Since the logic for updating the scroll position is getting more complicated, we'll move it into a method. First, we create a state property to store the scroll target offset:

```swift
struct ContentView: View {
    @State private var selectedTab = Tab.photos
    @State private var scrollOffset: [Tab: CGFloat] = [:]
    @State private var scrollTargetOffset: CGFloat = 0

    // ...
}
```

06:33 We write a method, `restoreScrollPosition`, that takes the `ScrollViewProxy` we get from the `ScrollViewReader`. And we call this method when the selected tab changes:

```swift
struct ContentView: View {
    @State private var selectedTab = Tab.photos
    @State private var scrollOffset: [Tab: CGFloat] = [:]
    @State private var scrollTargetOffset: CGFloat = 0

    let items1 = (0...50).map { _ in Item() }
    let items2 = (0...50).map { _ in Item(saturation: 0.3) }
    
    func restoreScrollPosition(proxy: ScrollViewProxy) {
        scrollTargetOffset = -(scrollOffset[selectedTab] ?? 0)
        proxy.scrollTo("scrollTarget", anchor: .top)
    }

    var body: some View {
        ScrollViewReader { scrollViewProxy in
            ScrollView {
                contents
                    .measureTop(in: .named("OutsideScrollView")) { top in
                        scrollOffset[selectedTab] = top
                    }
                    .overlay(alignment: .top) {
                        Color.clear
                            .frame(height: 0)
                            .id("scrollTarget")
                            .offset(y: scrollTargetOffset)
                    }
            }
            .onChange(of: selectedTab) { newValue in
                restoreScrollPosition(proxy: scrollViewProxy)
            }
        }
        .coordinateSpace(name: "OutsideScrollView")
        .useStickyHeaders()
        // ...
    }

    // ...
}
```

08:13 Next, we need to know the position of the picker to determine whether or not it's sticking to the top. So, we need to measure the picker's position in the scroll view's outer frame and update a Boolean state property:

```swift
struct ContentView: View {
    @State private var selectedTab = Tab.photos
    @State private var scrollOffset: [Tab: CGFloat] = [:]
    @State private var scrollTargetOffset: CGFloat = 0
    @State private var pickerIsSticking: Bool = false

    // ...

    var body: some View {
        // ...
    }

    @ViewBuilder var contents: some View {
        // ...
        Picker("Tab", selection: $selectedTab) {
            ForEach(Tab.allCases) { tab in
                tab.image
            }
        }
        .measureTop(in: .named("OutsideScrollView")) {
            pickerIsSticking = $0 == 0
        }
        .background(.background)
        .pickerStyle(.segmented)
        .sticky()
        // ...
    }
}
```

10:53 We can quickly check if our logic is correct by drawing a red border around the picker if it's sticking to the top:

```swift
struct ContentView: View {
    // ...

    @ViewBuilder var contents: some View {
        // ...
        Picker("Tab", selection: $selectedTab) {
            ForEach(Tab.allCases) { tab in
                tab.image
            }
        }
        .measureTop(in: .named("OutsideScrollView")) {
            pickerIsSticking = $0 == 0
        }
        .border(pickerIsSticking ? .red : .green)
        .background(.background)
        .pickerStyle(.segmented)
        .sticky()
        // ...
    }
}
```

12:28 If the picker isn't sticking to the top before we switch tabs, we don't need to change the scroll position. But if it is, we need to make sure we don't scroll any further than the picker so that it stays at the top of the view. Let's start with the first case — we guard against changing the scroll position if the picker isn't sticking to the top:

```swift
struct ContentView: View {
    // ...
    
    func restoreScrollPosition(proxy: ScrollViewProxy) {
        guard pickerIsSticking else { return }
        scrollTargetOffset = -(scrollOffset[selectedTab] ?? 0)
        proxy.scrollTo("scrollTarget", anchor: .top)
    }

    // ...
}
```

14:53 If we make it past the guard statement, it means the picker is sticking to the top. In this case, we need to adjust the scroll position we're restoring so that the picker stays at the top. In other words, if the scroll offset is less than the picker's position, we scroll to the picker's position:

```swift
struct ContentView: View {
    // ...
    
    func restoreScrollPosition(proxy: ScrollViewProxy) {
        guard pickerIsSticking else { return }
        scrollTargetOffset = -(scrollOffset[selectedTab] ?? 0)
        if scrollTargetOffset < pickerTop {
            scrollTargetOffset = pickerTop
        }
        proxy.scrollTo("scrollTarget", anchor: .top)
    }

    // ...
}
```

15:49 We add the `pickerTop` state property, and we define a coordinate space to measure the picker's position in terms of the scroll view's contents. The call to `measureTop` should be placed outside the `sticky` modifier, because that's where we get the view's position before `sticky` applies an offset:

```swift
struct ContentView: View {
    @State private var selectedTab = Tab.photos
    @State private var scrollOffset: [Tab: CGFloat] = [:]
    @State private var scrollTargetOffset: CGFloat = 0
    @State private var pickerIsSticking: Bool = false
    @State private var pickerTop: CGFloat = 0 // in terms of the scroll view contents

    // ...

    var body: some View {
        ScrollViewReader { scrollViewProxy in
            ScrollView {
                contents
                    .coordinateSpace(name: "ScrollView")
                    // ...
            }
            .onChange(of: selectedTab) { newValue in
                restoreScrollPosition(proxy: scrollViewProxy)
            }
        }
        // ...
    }

    @ViewBuilder var contents: some View {
        // ...
        Picker("Tab", selection: $selectedTab) {
            ForEach(Tab.allCases) { tab in
                tab.image
            }
        }
        // ...
        .sticky()
        .measureTop(in: .named("ScrollView")) {
            pickerTop = $0
        }
        // ...
    }
}
```

## Extracting TabbedScrollView

17:38 We've now implemented the behavior we want for the scroll view. And it should be easy to extract a reusable `TabbedScrollView`. We create view builder properties for the header, picker, and content views:

```swift
struct TabbedScrollView<Header: View, Picker: View, Contents: View>: View {
    @ViewBuilder var header: Header
    @ViewBuilder var picker: Picker
    @ViewBuilder var contents: Contents

    var body: some View {
        
    }
}
```

18:47 `TabbedScrollView` also needs to know which tab is selected. Any type may be used for the tab, as long as it's `Hashable`, because we need to use tabs as the keys of the `scrollOffset` dictionary:

```swift
struct TabbedScrollView<Header: View, Picker: View, Contents: View, T: Hashable>: View {
    var currentTab: T
    @ViewBuilder var header: Header
    @ViewBuilder var picker: Picker
    @ViewBuilder var contents: Contents

    var body: some View {
        
    }
}
```

19:50 We also move over the other state properties, the `restoreScrollPosition` method, and most of the `body` view. In `body`, we wrap the passed-in `header`, `picker`, and `contents` in a `VStack`:

```swift
struct TabbedScrollView<Header: View, Picker: View, Contents: View, T: Hashable>: View {
    @State private var scrollOffset: [T: CGFloat] = [:]
    @State private var scrollTargetOffset: CGFloat = 0
    @State private var pickerIsSticking = false
    @State private var pickerTop: CGFloat = 0 // in terms of the scroll view contents

    var currentTab: T
    @ViewBuilder var header: Header
    @ViewBuilder var picker: Picker
    @ViewBuilder var contents: Contents

    var body: some View {
        ScrollViewReader { scrollViewProxy in
            ScrollView {
                VStack(spacing: 0) {
                    header
                    picker
                        .measureTop(in: .named("OutsideScrollView")) {
                            pickerIsSticking = $0 == 0
                        }
                        .sticky()
                        .measureTop(in: .named("ScrollView"), perform: {
                            pickerTop = $0
                        })
                    contents
                }
                .coordinateSpace(name: "ScrollView")
                .measureTop(in: .named("OutsideScrollView")) { top in
                    scrollOffset[currentTab] = top
                }
                .overlay(alignment: .top) {
                    Color.clear
                        .frame(height: 0)
                        .id("scrollTarget")
                        .offset(y: scrollTargetOffset)
                }
            }
            .onChange(of: currentTab, perform: { _ in
                restoreScrollPosition(proxy: scrollViewProxy)
            })
        }
        .coordinateSpace(name: "OutsideScrollView")
        .useStickyHeaders()
    }

    func restoreScrollPosition(proxy: ScrollViewProxy) {
        guard pickerIsSticking else { return }
        scrollTargetOffset = -(scrollOffset[currentTab] ?? 0)
        if scrollTargetOffset < pickerTop {
            scrollTargetOffset = pickerTop
        }
        proxy.scrollTo("scrollTarget", anchor: .top)
    }
}
```

21:42 Finally, we use `TabbedScrollView` in `ContentView`:

```swift
struct ContentView: View {
    @State private var selectedTab = Tab.photos

    let items1 = (0...50).map { _ in Item() }
    let items2 = (0...50).map { _ in Item(saturation: 0.3) }

    var body: some View {
        TabbedScrollView(currentTab: selectedTab, header: {
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundColor(.accentColor)
                .padding()
            Text("Hello, World!")
                .font(.title)

        }, picker: {
            Picker("Tab", selection: $selectedTab) {
                ForEach(Tab.allCases) { tab in
                    tab.image
                }
            }
            .pickerStyle(.segmented)
            .background(.background)
        }, contents: {
            contents
        })
    }

    @ViewBuilder var contents: some View {
        LazyVGrid(columns: [.init(.adaptive(minimum: 100))]) {
            ForEach(selectedTab == .photos ? items1 : items2) { item in
                item.color
                    .aspectRatio(1, contentMode: .fit)
            }
        }
    }
}
```

23:23 We could still clean up the internals of `TabbedScrollView`, but the code fits on one screen, so that's not too bad. 

Another part of the challenge was to enable swiping between the tabs. That's unfortunately not so easy in SwiftUI, especially when there are multiple simultaneous gestures, e.g. dragging to scroll, swiping to switch tabs, and perhaps tapping on individual items to drill down. We'll give it a try and then determine if we'll come back to this.
