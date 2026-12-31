00:06 There are some issues with our `LazyVStack` reimplementation we want to fix today. For one, we're only seeing an initial range of subviews that's needed to fill the screen, but nothing else loads when we try to scroll down. Also, we have a problem with our `onGeometryChange` calls.

## Geometry Logic

00:28 We call the method twice: once to measure the `maxY` of the scroll view's bounds in the coordinate space of our lazy stack view, and another time to measure the height of the stack view's layout. As we scroll, the action closure of the first `onGeometryChange` is called, and this updates the `maxY` property, but it doesn't trigger the other action closure, in which we increment the number of subviews.

00:56 To improve this, we can use the `maxY` value in the transform closure of the second call — namely, we subtract the layout's height from the `maxY`. That way, changes to `maxY` also trigger this call's action closure:

```swift
struct MyLazyVStack<Content: View>: View {
    @ViewBuilder var content: Content
    
    @State private var numberOfSubviewsVisible = 1
    @State private var maxY: CGFloat = 0

    var body: some View {
        LazyVStackLayout {
            Group(subviews: content) { coll in
                coll[0..<numberOfSubviewsVisible]
            }
        }
        .onGeometryChange(for: CGFloat.self) { proxy in
                proxy.bounds(of: .scrollView)!.maxY
        } action: { newValue in
            maxY = newValue
        }
        .onGeometryChange(for: CGFloat.self, of: { maxY - $0.size.height }, action: { newValue in
            if newValue > 0 {
                numberOfSubviewsVisible += 1
            }
        })
    }
}
```

01:19 Now, we're loading more subviews as we scroll down, but we aren't yet computing the correct height for the scroll view, because the scroll indicator keeps jumping around. We also get a crash when the range of subview indices goes out of bounds at the end of the scroll view — we fix this by taking a prefix from the subviews collection instead of using the collection's subscript:

```swift
struct MyLazyVStack<Content: View>: View {
    // ...

    var body: some View {
        LazyVStackLayout {
            Group(subviews: content) { coll in
                coll.prefix(numberOfSubviewsVisible)
            }
        }
        // ...
    }
}
```

## Estimating the Total Height

01:59 Next, let's try to fix the scroll indicator. The jumping makes sense because a lazy view like this one doesn't know its overall height until all of its subviews are laid out. To smoothen the indicator, the view needs to estimate the height as we scroll and update the estimation along the way.

02:35 Let's calculate the average height of the views we've loaded so far, multiply that with the total number of subviews, and wrap the container's content in a frame of that estimated height.

03:10 We can add another `onGeometryChange` call to measure just the height of the subviews that are already added to the lazy stack — though it might be a good idea to unify our measurements into a single call at some point. Whenever we get notified of a height change, we store the new height in a new state property, `currentHeight`:

```swift
struct MyLazyVStack<Content: View>: View {
    @ViewBuilder var content: Content
    
    @State private var numberOfSubviewsVisible = 1
    @State private var maxY: CGFloat = 0
    @State private var currentHeight: CGFloat = 0

    var body: some View {
        LazyVStackLayout {
            Group(subviews: content) { coll in
                coll.prefix(numberOfSubviewsVisible)
            }
        }
        .onGeometryChange(for: CGFloat.self) { proxy in
                proxy.bounds(of: .scrollView)!.maxY
        } action: { newValue in
            maxY = newValue
        }
        .onGeometryChange(for: CGFloat.self, of: { maxY - $0.size.height }, action: { newValue in
            if newValue > 0 {
                numberOfSubviewsVisible += 1
            }
        })
        .onGeometryChange(for: CGFloat.self, of: { $0.size.height }) { newValue in
            currentHeight = newValue
        }
    }
}
```

04:16 Then, we wrap our view in a frame with the estimated total height (and a top alignment). We place this frame after the `onGeometryChange` calls so that it doesn't interfere with those measurements. The height we give to the frame is the average height of the subviews — i.e. `currentHeight` divided by `numberOfSubviewsVisible` — multiplied by the total number of subviews. We only have access to the total number of subviews inside the `Group` view's builder closure. This means we have to swap our views around so that the `LazyVStackLayout` is nested inside the `Group`:

```swift
struct MyLazyVStack<Content: View>: View {
    @ViewBuilder var content: Content
    
    @State private var numberOfSubviewsVisible = 1
    @State private var maxY: CGFloat = 0
    @State private var currentHeight: CGFloat = 0

    var body: some View {
        Group(subviews: content) { coll in
            LazyVStackLayout {
                coll.prefix(numberOfSubviewsVisible)
            }
            .onGeometryChange(for: CGFloat.self) { proxy in
                proxy.bounds(of: .scrollView)!.maxY
            } action: { newValue in
                maxY = newValue
            }
            .onGeometryChange(for: CGFloat.self, of: { maxY - $0.size.height }, action: { newValue in
                if newValue > 0 {
                    numberOfSubviewsVisible += 1
                    print(numberOfSubviewsVisible)
                }
            })
            .onGeometryChange(for: CGFloat.self, of: { $0.size.height }) { newValue in
                currentHeight = newValue
            }
            .frame(height: currentHeight / .init(numberOfSubviewsVisible) * .init(coll.count), alignment: .top)
        }
    }
}
```

06:12 The scroll indicator's height and position now update smoothly as we scroll down. But for some reason, we aren't able to scroll all the way down to the last subview. Perhaps our total height calculation is a bit off, but we can work around that by setting a minimum height on the outer frame instead of a fixed height:

```swift
// ...
.frame(minHeight: currentHeight / .init(numberOfSubviewsVisible) * .init(coll.count), alignment: .top)
// ...
```

07:14 That fixes the scrolling, but we still have a problem in our calculations — the value of `numberOfSubviewsVisible` keeps increasing every time we scroll to the bottom of the stack. Even though it might not have a visible effect on our layout, we can see it if we print the property to the console:

```swift
// ...
.onGeometryChange(for: CGFloat.self, of: { maxY - $0.size.height }, action: { newValue in
    if newValue > 0 {
        numberOfSubviewsVisible += 1
        print(numberOfSubviewsVisible)
    }
})
// ...
```

07:52 The number indeed keeps going up beyond the total number of subviews. That explains how the outer frame's height can be incorrect, because we use this number to estimate the average height of the subviews. The fix is pretty easy; we only want to increment `numberOfSubviewsVisible` if it's lower than the total number of subviews:

```swift
// ...
.onGeometryChange(for: CGFloat.self, of: { maxY - $0.size.height }, action: { newValue in
    if newValue > 0 && numberOfSubviewsVisible < coll.count {
        numberOfSubviewsVisible += 1
        print(numberOfSubviewsVisible)
    }
})
// ...
```

## Constant Spacing

08:55 We haven't implemented spacing in `MyLazyVStack` yet. If we draw a red border around the subviews, we'll see that they all touch each other:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            MyLazyVStack {
                ForEach(0..<100) { ix in
                    Text("item \(ix)")
                        .frame(maxWidth: .infinity)
                        .frame(height: 50)
                        .border(Color.red)
                        .onAppear { print("onAppear", ix) }
                }
            }
        }
    }
}
```

09:08 Let's first add the ability to define a constant, vertical spacing. We give our instance of the stack view a spacing of 16 points:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            MyLazyVStack(spacing: 16) {
                ForEach(0..<100) { ix in
                    Text("item \(ix)")
                        .frame(maxWidth: .infinity)
                        .frame(height: 50)
                        .border(Color.red)
                        .onAppear { print("onAppear", ix) }
                }
            }
        }
    }
}
```

09:19 Inside `MyLazyVStack`, we can define a default spacing of 8 points for if no other value is specified at the call site. We also pass the value on to the `LazyVStackLayout`:

```swift
struct MyLazyVStack<Content: View>: View {
    var spacing: CGFloat = 8
    @ViewBuilder var content: Content
    
    @State private var numberOfSubviewsVisible = 1
    @State private var maxY: CGFloat = 0
    @State private var currentHeight: CGFloat = 0

    var body: some View {
        Group(subviews: content) { coll in
            LazyVStackLayout(spacing: spacing) {
                coll.prefix(numberOfSubviewsVisible)
            }
            // ...
        }
    }
}
```

09:37 In the layout struct, we add the spacing to the overall height computed in `sizeThatFits`:

```swift
struct LazyVStackLayout: Layout {
    var spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        var result: CGSize = .zero

        for s in subviews {
            let size = s.sizeThatFits(.init(width: proposal.width, height: nil))
            result.height += size.height
            result.width = max(result.width, size.width)
        }

        result.height += spacing * .init(subviews.count-1)

        return result
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        // ...
    }
}
```

10:09 And in `placeSubviews`, we add the spacing to `currentY` after each subview placement:

```swift
struct LazyVStackLayout: Layout {
    var spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        // ...
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var currentY: CGFloat = 0
        for s in subviews {
            var point = bounds.origin
            point.y += currentY
            let prop = ProposedViewSize(width: proposal.width, height: nil)
            let size = s.sizeThatFits(prop)
            s.place(at: point, proposal: prop)
            currentY += size.height
            currentY += spacing
        }
    }
}
```

## Variable Spacing

10:49 We now have the ability to add constant spacing to our lazy stack view, but SwiftUI's built-in version can actually apply spacing in a more sophisticated way. If we don't specify any spacing, the default spacing becomes variable and tailored to each adjacent pair of subviews. For example, text views in a `LazyVStack` are rendered very close to each other, as if they're lines of text in a single view:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            LazyVStack() {
                ForEach(0..<100) { ix in
                    Text("item \(ix)")
//                        .frame(maxWidth: .infinity)
//                        .frame(height: 50)
//                        .border(Color.red)
                        .onAppear { print("onAppear", ix) }
                }
            }
        }
    }
}
```

11:36 But if we alternate text views and shapes, we'll see that the stack view adds more spacing to create a better visual balance:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            LazyVStack() {
                ForEach(0..<100) { ix in
                    Text("item \(ix)")
//                        .frame(maxWidth: .infinity)
//                        .frame(height: 50)
//                        .border(Color.red)
                        .onAppear { print("onAppear", ix) }
                    Color.blue
                }
            }
        }
    }
}
```

12:03 The system defines how much spacing is appropriate between each pair of views, and this can differ per platform. For example, we get two points between text views on iOS, and zero points on macOS. What it comes down to is that we have to ask the system for the spacing between each of the view pairs in `MyLazyVStack`.

12:38 To replicate this behavior, we make our spacing property optional, and we change the default value to `nil`. That way, we can choose to set the spacing to any constant value, including zero, or we can set it to `nil` to get the system spacing:

```swift
struct MyLazyVStack<Content: View>: View {
    var spacing: CGFloat? = nil
    // ...
}
```

13:02 Within the layout struct, we now have to compute the spacing based on the subviews. We write a helper method that takes the subviews collection and returns an array of `CGFloat`s. The shortest way to write this is to map over the indices of the subviews collection, dropping the last index, and asking each subview for its preferred spacing to the next subview:

```swift
struct LazyVStackLayout: Layout {
    var spacing: CGFloat?

    func spacings(for subviews: Subviews) -> [CGFloat] {
        subviews.indices.dropLast().map { idx in
            subviews[idx].spacing.distance(to: subviews[idx+1].spacing, along: .vertical)
        }
    }

    // ...
}
```

14:46 However, if the `spacing` property is set to a non-`nil` value, we should return that value instead for every subview:

```swift
struct LazyVStackLayout: Layout {
    var spacing: CGFloat?

    func spacings(for subviews: Subviews) -> [CGFloat] {
        subviews.indices.dropLast().map { idx in
            spacing ?? subviews[idx].spacing.distance(to: subviews[idx+1].spacing, along: .vertical)
        }
    }

    // ...
}
```

15:19 We call the helper in `sizeThatFits`, we reduce the array of spacings to add them all up, and we add the result to the returned height:

```swift
struct LazyVStackLayout: Layout {
    // ...

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        var result: CGSize = .zero
        let spaces = spacings(for: subviews)

        for s in subviews {
            let size = s.sizeThatFits(.init(width: proposal.width, height: nil))
            result.height += size.height
            result.width = max(result.width, size.width)
        }

        result.height += spaces.reduce(0, +)

        return result
    }

    // ...
}
```

16:08 In `placeSubviews`, we call the helper to get an array of spacings again. As we loop over the subviews, we update `currentY` with the spacing element at the same index as the current subview. This doesn't work for the last subview though, because the spacings array is one element shorter than the subviews collection, so we have to add an if statement to skip adding the spacing after we place the last subview:

```swift
struct LazyVStackLayout: Layout {
    // ...

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var currentY: CGFloat = 0
        let spaces = spacings(for: subviews)
        for (offset, s) in subviews.enumerated() {
            var point = bounds.origin
            point.y += currentY
            let prop = ProposedViewSize(width: proposal.width, height: nil)
            let size = s.sizeThatFits(prop)
            s.place(at: point, proposal: prop)
            currentY += size.height
            if offset < subviews.count - 1 {
                currentY += spaces[offset]
            }
        }
    }
}
```

17:04 This looks good. If our stack view contains all text views, the spacing is very small. But if we add a blue rectangle and an image, the spacing changes to the system-defined values:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            MyLazyVStack() {
                ForEach(0..<100) { ix in
                    Text("item \(ix)")
//                        .frame(maxWidth: .infinity)
//                        .frame(height: 50)
                        .border(Color.red)
                        .onAppear { print("onAppear", ix) }
                    Color.blue
                    Image(systemName: "globe")
                }
            }
        }
    }
}
```

18:00 We can verify that `MyLazyVStack` has the same spacing as `LazyVStack` if we put both side-by-side in an `HStack`:

```swift
struct ContentView: View {
    var body: some View {
        ScrollView {
            HStack(alignment: .top) {
                LazyVStack() {
                    Image(systemName: "globe")
                    ForEach(0..<100) { ix in
                        Text("item \(ix)")
                            .border(Color.red)
                            .onAppear { print("onAppear", ix) }
                        Color.blue
                    }
                }
                MyLazyVStack() {
                    Image(systemName: "globe")
                    ForEach(0..<100) { ix in
                        Text("item \(ix)")
                            .border(Color.red)
                            .onAppear { print("onAppear", ix) }
                        Color.blue
                    }
                }
            }
        }
    }
}
```

## Proof of Concept

19:19 Our goal with this series was to create a proof of concept of being able to implement laziness into our own views. Our implementation isn't battle-tested, and there's probably more to explore in our `LazyVStack` reimplementation, but this feels like a good foundation for building other lazy containers. Perhaps we could try building a Pinterest-style layout with this as well.
