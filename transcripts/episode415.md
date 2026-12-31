00:06 Today we're doing another episode about lazy containers. Last week, we got the basic idea working — we saw that if we display one, or a few, of the subviews that get handed to our lazy container, only these views are initialized, and not the other subviews. This makes our container lazy in the sense that nodes in the render tree are only created for the views we want to actually display.

## LazyVStackLayout

00:38 Now, we want to see how far we can get reimplementing something like `LazyVStack`. Let's start with easy part — the layout:

```swift
struct LazyVStackLayout: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        // ...
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        // ...
    }
}
```

01:05 The `LazyVStack` seems to propose a height of `nil` to its subviews to have them render at their ideal sizes. We can quickly test this by adding a red rectangle to a `LazyVStack`. We'll see that the rectangle takes the width of the stack, and it becomes 10 points tall — i.e. is the default size for shapes — which confirms that it gets proposed `nil` for the height:

```swift
struct ContentView: View {
    var body: some View {
        LazyVStack {
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundStyle(.tint)
            Text("Hello, world")
            Color.red
        }
        .padding()
    }
}
```

02:04 The `sizeThatFits` method of our layout needs to return a `CGSize` for the given proposal. We now know what size to propose to the subviews of `LazyVStackLayout` — the same width it got proposed and a `nil` height — and we do so in a for loop, adding up the heights reported by the subviews and adopting the maximum width of the subviews:

```swift
struct LazyVStackLayout: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        var result: CGSize = .zero
        for s in subviews {
            let size = s.sizeThatFits(.init(width: proposal.width, height: nil))
            result.height += size.height
            result.width = max(result.width, size.width)
        }
        return result
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {


    }
}
```

03:35 Then we implement `placeSubviews`. Starting with zero, we keep track of a current Y position while we loop over the subviews. We propose the same size as before to each subview, and we place the view at the current Y position:

```swift
struct LazyVStackLayout: Layout {
    // ...

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var currentY: CGFloat = 0
        for s in subviews {
            var point = bounds.origin
            point.y += currentY
            s.place(at: point, proposal: .init(width: proposal.width, height: nil))

        }
    }
}
```

04:58 We still have to modify `currentY` after each subview placement, because otherwise the views all get placed at the stack view's origin:

```swift
struct LazyVStackLayout: Layout {
    // ...

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var currentY: CGFloat = 0
        for s in subviews {
            var point = bounds.origin
            point.y += currentY
            let prop = ProposedViewSize(width: proposal.width, height: nil)
            let size = s.sizeThatFits(prop)
            s.place(at: point, proposal: prop)
            currentY += size.height
        }
    }
}
```

06:01 We now have a very basic `LazyVStackLayout` working. It doesn't really have anything to do with laziness, because as a layout, it just places the views we give to it. The lazy logic will be implemented in a container view that uses this layout.

## MyLazyVStack

06:35 That container, `MyLazyVStack`, receives a content view through a view builder, and it places this content in a `LazyVStackLayout`:

```swift
struct MyLazyVStack<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        LazyVStackLayout {
            content
        }
    }
}
```

07:22 We swap out the layout for a `MyLazyVStack` in our app's `ContentView`, but it won't make much of a difference yet — all we've done is wrap the layout in a subview. If we create a hundred subviews in the view builder closure, they all show up even though they are many more views than can fit onscreen:

```swift
struct ContentView: View {
    var body: some View {
        MyLazyVStack {
            ForEach(0..<100) { ix in
                Text("item \(ix)")
                    .frame(height: 50)
            }
        }
        .padding()
    }
}
```

08:30 Also, we're still missing a scroll view, so let's add that next. We wrap the stack view, including the padding, in a `ScrollView`. Then, to copy the layout behavior of `LazyVStack`, we add a flexible frame with a maximum width of `.infinity` around our text views so that they extend horizontally to fill the available width. This enables us to scroll anywhere, and not just on the text itself:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            MyLazyVStack {
                ForEach(0..<100) { ix in
                    Text("item \(ix)")
                        .frame(maxWidth: .infinity)
                        .frame(height: 50)
                }
            }
            .padding()
        }
    }
}
```

09:28 Next, we want to restrict the range of subviews we're going to display in `MyLazyVStack`. The first thing we need for that is a `Group` view that passes the subviews of the `content` view into a `transform` closure. Inside the closure, we can output a hardcoded range of the first four subviews. If we let the subviews print a message in `onAppear`, we'll see that we only get four prints now:

```swift
struct MyLazyVStack<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        LazyVStackLayout {
            Group(subviews: content) { coll in
                coll[0...3]
            }
        }
    }
}
```

## Scroll Position

10:35 To determine how many subviews should be added, we need to know where in the scrollview we currently are. We've already done this quite a few times using a geometry reader in an overlay and an `onChange(of:)` call, but we can now do that with a new API that seems to wrap it all up in a single helper method: `onGeometryChange`.

11:58 This method expects an `Equatable.Type` as its first parameter. This is the type of value we want to measure and track for changes. We're looking for a Y coordinate, so we pass in `CGFloat.self`.

12:43 The second parameter is a closure that receives the geometry proxy of the view on which we call the method. Following autocompletion, we see that we have access to the `bounds(of:)` method of the proxy, and we can select the bounds of the scroll view the view is wrapped in. This gives us the bounds of the scroll view in terms of our local coordinate system. Let's try returning the `maxY` of these bounds.

13:55 The third parameter is a closure that receives changes to the selected value, and we can just print the value to see what we get:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            MyLazyVStack {
                ForEach(0..<100) { ix in
                    Text("item \(ix)")
                        .frame(maxWidth: .infinity)
                        .frame(height: 50)
                        .onAppear { print("onAppear", ix) }
                }
            }
            .padding()
            .onGeometryChange(for: CGFloat.self) { proxy in
                proxy.bounds(of: .scrollView)!.maxY
            } action: { newValue in
                print(newValue)
            }
        }
    }
}
```

14:12 The first value printed is `759`, and it increases when we scroll down. So, we now know the bottom coordinate of the scroll view's viewport, but we still need to measure the height of our layout to figure out how many subviews to add to it.

## Filling the Scroll View

14:38 All the geometry stuff should eventually be hidden inside `MyLazyVStack`, so let's move the `onGeometryChange` call into it, and let's get rid of the padding for now:

```swift
struct MyLazyVStack<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        LazyVStackLayout {
            Group(subviews: content) { coll in
                coll
            }
        }
        .onGeometryChange(for: CGFloat.self) { proxy in
            proxy.bounds(of: .scrollView)!.maxY
        } action: { newValue in
            print(newValue)
        }
    }
}

struct ContentView: View {
    var body: some View {
        ScrollView {
            MyLazyVStack {
                ForEach(0..<100) { ix in
                    Text("item \(ix)")
                        .frame(maxWidth: .infinity)
                        .frame(height: 50)
//                        .onAppear { print("onAppear", ix) }
                }
            }
        }
    }
}
```

15:05 We add another `onGeometryChange` to measure the view's own height:

```swift
struct MyLazyVStack<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        LazyVStackLayout {
            Group(subviews: content) { coll in
                coll
            }
        }
        .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { newValue in
            print("Our height", newValue)
        })
        .onGeometryChange(for: CGFloat.self) { proxy in
            proxy.bounds(of: .scrollView)!.maxY
        } action: { newValue in
            print(newValue)
        }
    }
}
```

15:31 The number of subviews we display should be stored in a state property so that we can adjust this number as we measure things. If we implement this, starting with one visible subview, we see a height of 50 points printed to the console:

```swift
struct MyLazyVStack<Content: View>: View {
    @ViewBuilder var content: Content
    @State var numberOfSubviewsVisible = 1

    var body: some View {
        LazyVStackLayout {
            Group(subviews: content) { coll in
                coll[0..<numberOfSubviewsVisible]
            }
        }
        .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { newValue in
            print("Our height", newValue)
        })
        .onGeometryChange(for: CGFloat.self) { proxy in
            proxy.bounds(of: .scrollView)!.maxY
        } action: { newValue in
            print(newValue)
        }
    }
}
```

16:11 We also store the measured `maxY` of the scroll view's bounds so that we can increment the number of visible subviews by one if our measured height is lower:

```swift
struct MyLazyVStack<Content: View>: View {
    @ViewBuilder var content: Content
    @State var numberOfSubviewsVisible = 1
    @State var maxY: CGFloat = 0

    var body: some View {
        LazyVStackLayout {
            Group(subviews: content) { coll in
                coll[0..<numberOfSubviewsVisible]
            }
        }
        .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { newValue in
            if newValue < maxY {
                numberOfSubviewsVisible += 1
            }
        })
        .onGeometryChange(for: CGFloat.self) { proxy in
            proxy.bounds(of: .scrollView)!.maxY
        } action: { newValue in
            maxY = newValue
        }
    }
}
```

16:45 This doesn't work yet, and it might be an issue that the `onGeometryChange` calls are in the wrong order. We don't want to depend on the order of these calls, so we should move the computation of `numberOfSubviewsVisible` somewhere else at some point. But for now, we test if we can get it to work by swapping the calls:

```swift
struct MyLazyVStack<Content: View>: View {
    @ViewBuilder var content: Content
    @State var numberOfSubviewsVisible = 1
    @State var maxY: CGFloat = 0

    var body: some View {
        LazyVStackLayout {
            Group(subviews: content) { coll in
                coll[0..<numberOfSubviewsVisible]
            }
        }
        // todo sequence is important
        .onGeometryChange(for: CGFloat.self) { proxy in
            proxy.bounds(of: .scrollView)!.maxY
        } action: { newValue in
            maxY = newValue
        }
        .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { newValue in
            if newValue < maxY {
                numberOfSubviewsVisible += 1
            }
        })
    }
}
```

17:37 Now we get enough subviews to fill the 800-points-tall scroll view, but we can't get any more views to appear when we try to scroll, so that's something to fix in the next episode. But we're off to a good start: the subviews are created lazily, dependent on the available space.
