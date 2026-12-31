00:06 In the last episode, we built a scroll view with sticky headers that seemed to work well. But there are some issues hiding in there, and we need to clean up our code.

00:19 What we've built so far could also be done with `LazyVStack`, which allows us to pin section headers and footers. Our approach, however, lets us pin any view in the scroll view.

## Rounding Errors

00:46 But there's a problem with our sticky views. We noticed that the headers would sometimes flicker when scrolling lots of complex content. When we print the calculated offset for a sticky view, we notice something isn't quite right:

```swift
struct Sticky: ViewModifier {
    // ...
    
    var offset: CGFloat {
        guard isSticking else { return 0 }
        var o = -frame.minY
        if let idx = stickyRects.firstIndex(where: { $0.minY > frame.minY && $0.minY < frame.height }) {
            let other = stickyRects[idx]
            o -= frame.height - other.minY
        }
        print(o)
        return o
    }
    
    // ...
}

/*
-33.0
0.5794270833333286
-33.0
1.24609375
-32.33333333333334
2.5794270833333286
-32.66666666666667
3.5794270833333286
-33.0
4.24609375
-33.000000000000014
4.912760416666657
-33.0
5.579427083333329
...
*/
```

02:04 Instead of continuously increasing numbers, we see values that alternate between what seems to be the correct offset and an offset around `-33.0`. Our math is correct, but the way we look for the next sticky header has a problem: occasional rounding errors in the frame coordinates cause us to find the currently sticking view instead of the one below it.

04:46 In short, identifying views by their position in the scroll view doesn't work. We instead need a unique and stable identifier for each view. This means we shouldn't only store an array of measured frames, but a dictionary with view IDs as keys and frames as values.

## Identifying Views

05:41 In the `Sticky` view modifier, we set the preference. Here, we need an ID for the view we're modifying. If we'd create a `UUID` in the view, the ID would be a different value each time the view is rendered, so that won't work. Instead, we can experiment with using `@Namespace`. The documentation tells us a namespace is tied to the persistent identity of an object, which sounds exactly like what we need:

```swift
struct Sticky: ViewModifier {
    // ...
    @State var frame: CGRect = .zero
    @Namespace private var id

    // ...
}
```

07:37 Next, we need to change our code to work with a dictionary of identifiers and frames. Thanks to static typing, we can change the preference key's value type and let the subsequent compiler errors guide us to all the parts that need updating:

```swift
struct FramePreference: PreferenceKey {
    static var defaultValue: [Namespace.ID: CGRect] = [:]

    static func reduce(value: inout Value, nextValue: () -> Value) {
        value.merge(nextValue()) { $1 }
    }
}

// ...

struct Sticky: ViewModifier {
    var stickyRects: [Namespace.ID: CGRect]
    @State var frame: CGRect = .zero
    @Namespace private var id

    // ...

    func body(content: Content) -> some View {
        content
            .offset(y: offset)
            .zIndex(isSticking ? .infinity : 0)
            .overlay(GeometryReader { proxy in
                let f = proxy.frame(in: .named("container"))
                Color.clear
                    .onAppear { frame = f }
                    .onChange(of: f) { frame = $0 }
                    .preference(key: FramePreference.self, value: [id: frame])
            })
    }
}

extension View {
    func sticky(_ stickyRects: [Namespace.ID: CGRect]) -> some View {
        modifier(Sticky(stickyRects: stickyRects))
    }
}

// ...

struct ContentView: View {
    @State private var frames: [Namespace.ID: CGRect] = [:]

    var body: some View {
        ScrollView {
            contents
        }
        .coordinateSpace(name: "container")
        .onPreferenceChange(FramePreference.self, perform: {
            frames = $0
        })
    }

    // ...
}
```

09:34 Previously, we sorted the measured frames by their `minY` position to find the first sticky header whose `minY` is greater than ours and whose `minY` is less than our `height`. These conditions are still correct, but we need an additional one to exclude ourselves from the found views. By requiring `key != id`, we actually get the next sticky header, and not the current one:

```swift
struct Sticky: ViewModifier {
    var stickyRects: [Namespace.ID: CGRect]
    @State var frame: CGRect = .zero
    @Namespace private var id

    // ...

    var offset: CGFloat {
        guard isSticking else { return 0 }
        var o = -frame.minY
        if let other = stickyRects.first(where: { (key, value) in
            key != id && value.minY > frame.minY && value.minY < frame.height

        }) {
            o -= frame.height - other.value.minY
        }
        return o
    }

    // ...
}
```

11:06 We can get away with not sorting the frames, because there can be only one view whose `minY` lies between the currently sticking view's `minY` and `height` values. Technically, if we had sticky views of different heights, there could be multiple views for which the conditions hold true. But in our case, all sticky views have the same height, so we won't run into that edge case.

12:11 The headers are now still sticking correctly, and we don't see any weird values being printed to the console anymore.

## Using the Environment

12:49 Now that we've defined identifiers for the sticky views, we could also calculate the sticky view's offset at the scroll view's level and only propagate an ID and an offset down to the `Sticky` modifiers. This would be more efficient than letting every `Sticky` instance make this calculation.

13:34 However, we don't like the fact that we have to pass sticky rects or any other value around, so let's try to abstract this away. The goal is that we can just call `sticky()` on the header views, without any parameters. A second view modifier, which gets called on the scroll view, will enable the sticky behavior.

14:12 We first create an environment key to propagate the dictionary of frames down the view hierarchy:

```swift
enum StickyRects: EnvironmentKey {
    static var defaultValue: [Namespace.ID: CGRect]? = nil
}

extension EnvironmentValues {
    var stickyRects: StickyRects.Value {
        get { self[StickyRects.self] }
        set { self[StickyRects.self] = newValue }
    }
}
```

15:34 The `Sticky` modifier will pick the frames up from the environment, so we can remove the parameter of the `sticky` helper method:

```swift
struct Sticky: ViewModifier {
    @Environment(\.stickyRects) var stickyRects
    // ...
}

extension View {
    func sticky() -> some View {
        modifier(Sticky())
    }
}
```

15:52 In `ContentView`, we set the frames on the environment:

```swift
struct ContentView: View {
    @State private var frames: StickyRects.Value = [:]

    var body: some View {
        ScrollView {
            contents
        }
        .environment(\.stickyRects, frames)
        .coordinateSpace(name: "container")
        .onPreferenceChange(FramePreference.self, perform: {
            frames = $0
        })
    }

    @ViewBuilder var contents: some View {
        Image(systemName: "globe")
            .imageScale(.large)
            .foregroundColor(.accentColor)
            .padding()
        ForEach(0..<50) { ix in
            Text("Heading \(ix)")
                .font(.title)
                .frame(maxWidth: .infinity)
                .background(.regularMaterial)
                .sticky()
            Text("Lorem ipsum dolor sit amet, consectetur adipiscing elit. Fusce ut turpis tempor, porta diam ut, iaculis leo. Phasellus condimentum euismod enim fringilla vulputate. Suspendisse sed quam mattis, suscipit ipsum vel, volutpat quam. Donec sagittis felis nec nulla viverra, et interdum enim sagittis. Nunc egestas scelerisque enim ac feugiat. ")
                .padding()
        }
    }
}
```

16:21 Finally, we can pull the `frames` state and the `environment` call into a view modifier:

```swift
struct UseStickyHeaders: ViewModifier {
    @State private var frames: StickyRects.Value = [:]

    func body(content: Content) -> some View {
        content
            .onPreferenceChange(FramePreference.self, perform: {
                frames = $0
            })
            .environment(\.stickyRects, frames)
    }
}

extension View {
    func useStickyHeaders() -> some View {
        modifier(UseStickyHeaders())
    }
}

struct ContentView: View {
    var body: some View {
        ScrollView {
            contents
        }
        .useStickyHeaders()
        .coordinateSpace(name: "container")
    }

    // ...
}
```

## Warning

18:14 The `sticky` modifier of the headers won't work if we forget to call `useStickyHeaders` on the scroll view, so it might be a good idea to log a warning when this happens. We make the value of the `StickyRects` environment key optional so that we can verify a value has been set:

```swift
enum StickyRects: EnvironmentKey {
    static var defaultValue: [Namespace.ID: CGRect]? = nil
}

// ...

struct Sticky: ViewModifier {
    @Environment(\.stickyRects) var stickyRects
    // ...

    var offset: CGFloat {
        guard isSticking else { return 0 }
        guard let stickyRects else {
            print("Warning: Using .sticky() without .useStickyHeaders()")
            return 0
        }
        // ...
    }

    // ...
}
```

20:29 The sticky views feature is now much nicer to use. We're ready to go back to the original challenge and see what else we need to implement. Let's do that next week.
