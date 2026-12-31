00:06 Today, we'll take a stab at the `Layout` protocol. In the previous episode, we copied the code from our `HStack` layout computer's `sizeThatFits` function to write its `place` function. We can get rid of this duplication by adding a `Layout` protocol, but that also requires us to implement the layout logic for `HStack` more properly — i.e. without hardcoded subviews.

## MyLayout

00:30 Our version of the `Layout` protocol, `MyLayout`, has the same functions as the original — `sizeThatFits` and `place`. Both functions have a parameter for an array of subviews, which are of type `LayoutProxy`. This type should gives us access to a subview's `sizeThatFits` and `place` methods — exactly the functions our `LayoutComputer` has — so we can let `LayoutProxy` be a type alias of `LayoutComputer`:

```swift
typealias LayoutProxy = LayoutComputer

protocol MyLayout {
    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize
    func place(in rect: CGRect, subviews: [LayoutProxy])
}
```

01:28 We set up an `HStackLayout` struct with stubs for the protocol's methods:

```swift
struct HStackLayout: MyLayout {
    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        return .zero
    }

    func place(in rect: CGRect, subviews: [LayoutProxy]) {

    }
}
```

01:44 The logic we wrote for the `hstackLayoutComputer` node will move into this layout struct. In the node, we create an instance of the layout, and we ask it for a layout computer, passing in the subviews:

```swift
let hstackLayoutComputer = graph.rule(name: "hstack layoutComputer") {
    let subviews = [redLayoutComputer.wrappedValue, nestedLayoutComputer.wrappedValue]
    let hstackLayout = HStackLayout()
    return hstackLayout.layoutComputer(subviews)
}
```

03:17 That means we need a way to turn a layout struct into a layout computer:

```swift
extension MyLayout {
    func layoutComputer(_ subviews: [LayoutProxy]) -> LayoutComputer {
        fatalError() // todo
    }
}
```

03:58 Implementing this function is straightforward, because we can construct a `LayoutComputer` using the functions defined by the `MyLayout` protocol — we simply forward the calls:

```swift
extension MyLayout {
    func layoutComputer(_ subviews: [LayoutProxy]) -> LayoutComputer {
        LayoutComputer { proposal in
            self.sizeThatFits(proposedSize: proposal, subviews: subviews)
        } place: { rect in
            self.place(in: rect, subviews: subviews)
        }
    }
}
```

05:06 We now have a way to turn any layout into a layout computer. And we can take a look at our graph, but we aren't yet computing anything in the `HStackLayout` struct, so we aren't seeing any correct values yet.

## HStack Layout

05:41 We have to write a generic version of an `HStack` layout. It could be computationally efficient to write two different implementations for `sizeThatFits` and for `place`, but as we've seen in the past, it's very convenient to first write a helper method that computes subview frames for a given proposed size:

```swift
struct HStackLayout: MyLayout {
    func frames(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> [CGRect] {
        return []
    }

    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        return .zero
    }

    func place(in rect: CGRect, subviews: [LayoutProxy]) {

    }
}
```

07:08 We won't worry about layout priorities yet, so let's start by calculating the flexibility of each subview, i.e. the difference between its minimum and maximum widths. `HStack` does this so that it can propose sizes to the subviews in order of least to most flexible. In our case, we want to start laying out the nested view, because it has a fixed frame and the red shape view is infinitely flexible:

```swift
    /*
     struct Nested: View {
     @State var toggle = false
     var body: some View {
         Color.blue.frame(width: toggle ? 50 : 100)
     }

     struct ContentView: View {
         var body: some View {
            HStack {
                Color.red
                Nested()
            }
         }
     }
     */
```

08:11 To compute the subviews' flexibilities, we map over the subviews, proposing a width of `.infinity` to see how wide the view can become, proposing a width of zero to see how narrow it can become, and then subtracting the two widths. For the proposed height, we use the same height as proposed to the stack view:

```swift
struct HStackLayout: MyLayout {
    func frames(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> [CGRect] {
        let flexibilities = subviews.map { s in
            let max = s.sizeThatFits(.init(width: .infinity, height: proposedSize.height)).width
            let min = s.sizeThatFits(.init(width: 0, height: proposedSize.height)).width
            return max - min
        }

        return []
    }

    // ...
}
```

10:27 We enumerate `flexibilities` — this gives us an array of tuples, each tuple containing an index and a flexibility value — and we want to sort these tuples from least to most flexible:

```swift
struct HStackLayout: MyLayout {
    func frames(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> [CGRect] {
        let flexibilities = subviews.map { s in
            let max = s.sizeThatFits(.init(width: .infinity, height: proposedSize.height)).width
            let min = s.sizeThatFits(.init(width: 0, height: proposedSize.height)).width
            return max - min
        }
        let sorted = flexibilities.enumerated().sorted {
            $0.element < $1.element
        }

        return []
    }

    // ...
}
```

11:27 We turn the sorted array into a variable so that we can remove elements from it as we process them in a while loop. This way, the number of elements in `sorted` gives us the number of remaining subviews over which we have to divide the remaining width in each iteration:

```swift
struct HStackLayout: MyLayout {
    func frames(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> [CGRect] {
        let flexibilities = subviews.map { s in
            let max = s.sizeThatFits(.init(width: .infinity, height: proposedSize.height)).width
            let min = s.sizeThatFits(.init(width: 0, height: proposedSize.height)).width
            return max - min
        }
        var sorted = flexibilities.enumerated().sorted {
            $0.element < $1.element
        }
        var remainingWidth = proposedSize.width

        while let (index, flexibility) = sorted.first {
            defer { sorted.removeFirst() }
            
        }

        return []
    }

    // ...
}
```

12:55 Inside the loop, we divide the remaining width by the number of remaining subviews to find the width we'll propose to the current subview. The width proposed to the stack view can be `nil`, so `remainingWidth` can also be `nil`, which means we have to map over the optional value:

```swift
struct HStackLayout: MyLayout {
    func frames(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> [CGRect] {
        let flexibilities = subviews.map { s in
            let max = s.sizeThatFits(.init(width: .infinity, height: proposedSize.height)).width
            let min = s.sizeThatFits(.init(width: 0, height: proposedSize.height)).width
            return max - min
        }
        var sorted = flexibilities.enumerated().sorted {
            $0.element < $1.element
        }
        var remainingWidth = proposedSize.width

        while let (index, flexibility) = sorted.first {
            defer { sorted.removeFirst() }
            let proposedWidth = remainingWidth.map { $0 / .init(sorted.count) }

        }

        return []
    }

    // ...
}
```

13:38 We propose the size to the subview by calling `sizeThatFits`, and the subview reports back the actual size it decides to become. We can now subtract the subview's width from the remaining width:

```swift
struct HStackLayout: MyLayout {
    func frames(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> [CGRect] {
        let flexibilities = subviews.map { s in
            let max = s.sizeThatFits(.init(width: .infinity, height: proposedSize.height)).width
            let min = s.sizeThatFits(.init(width: 0, height: proposedSize.height)).width
            return max - min
        }
        var sorted = flexibilities.enumerated().sorted {
            $0.element < $1.element
        }
        var remainingWidth = proposedSize.width

        while let (index, flexibility) = sorted.first {
            defer { sorted.removeFirst() }
            let proposedWidth = remainingWidth.map { $0 / .init(sorted.count) }
            let subview = subviews[index]
            let size = subview.sizeThatFits(.init(width: proposedWidth, height: proposedSize.height))
            // todo assign
            remainingWidth = remainingWidth.map { $0 - size.width }
        }

        return []
    }

    // ...
}
```

14:31 We also have to store the reported size in a result array. We initialize this array before the while loop, and we assign the size at the subview's index from inside the loop. Because we're going through the subviews in order of flexibility, and not in order of appearance in the stack view, we don't yet know the position of each subview, as this depends on the widths of the subviews before it. That's why we only assign a size to each frame, and we keep the origin at zero:

```swift
struct HStackLayout: MyLayout {
    func frames(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> [CGRect] {
        let flexibilities = subviews.map { s in
            let max = s.sizeThatFits(.init(width: .infinity, height: proposedSize.height)).width
            let min = s.sizeThatFits(.init(width: 0, height: proposedSize.height)).width
            return max - min
        }
        var sorted = flexibilities.enumerated().sorted {
            $0.element < $1.element
        }
        var remainingWidth = proposedSize.width
        var result: [CGRect] = Array(repeating: .zero, count: subviews.count)
        while let (index, flexibility) = sorted.first {
            defer { sorted.removeFirst() }
            let proposedWidth = remainingWidth.map { $0 / .init(sorted.count) }
            let subview = subviews[index]
            let size = subview.sizeThatFits(.init(width: proposedWidth, height: proposedSize.height))
            result[index].size = size
            remainingWidth = remainingWidth.map { $0 - size.width }
        }

        return result
    }

    // ...
}
```

16:24 The computed frames all still have `.zero` as their origins, but we can already implement `sizeThatFits` by joining the subviews' frames and returning the size of the union:

```swift
struct HStackLayout: MyLayout {
    // ...

    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        return frames(proposedSize: proposedSize, subviews: subviews).reduce(CGRect.null) { $0.union($1) }.size
    }

    // ...
}
```

17:17 In `place`, we call the `frames` helper again, passing along the subviews and a proposal created from the passed-in rect's size. Then we loop over an enumeration of the array of frames, and we call `place` on each subview, making sure to translate the frame to the given rect's origin:

```swift
struct HStackLayout: MyLayout {
    // ...

    func place(in rect: CGRect, subviews: [LayoutProxy]) {
        let result = frames(proposedSize: .init(rect.size), subviews: subviews)
        for (index, frame) in result.enumerated() {
            subviews[index].place(frame.offsetBy(dx: rect.minX, dy: rect.minY))
        }
    }
}
```

18:16 We still haven't computed the correct origins for the subviews, which is why the attribute graph shows the wrong coordinates and sizes. Before we fix that, we can get rid of some compiler warnings. For example, the flexibility value isn't used in the while loop of `frames`, so we should replace the variable with an underscore:

```swift
while let (index, _) = sorted.first {
    // ...
}
```

## Subview Placement

19:29 To fix the placement of the subviews, we have to loop over the array of frames and update their origins. We start by keeping track of a `currentX` — we only need an X position because we aren't worrying about alignment yet. Because we want to update the array as we loop over it, we enumerate the `result` array to get an index for each frame. We assign `currentX` to the frame's X position, after which we add the frame's width to `currentX`:

```swift
struct HStackLayout: MyLayout {
    func frames(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> [CGRect] {
        // ...
        var result: [CGRect] = Array(repeating: .zero, count: subviews.count)
        while let (index, _) = sorted.first {
            // ...
        }
        var currentX: Double = 0
        for (index, rect) in result.enumerated() {
            result[index].origin.x = currentX
            currentX += rect.width
        }
        return result
    }

    // ...
}
```

21:01 Now the stack and its subviews display the correct origins and size in the attribute graph visualization. When the toggle is flipped and the layout is recomputed, the nested view becomes 50 points wide and its origin is at 150 points. Going one step further, the input size is changed to 300 points wide, and the subviews become 250 and 50 points wide, respectively.

21:52 We now have a simplified version of the layout algorithm of `HStack` — the space distribution works correctly, but it doesn't yet support layout priorities, spacing, or alignment.

22:34 What's really cool about SwiftUI is that once we have a custom layout, we can easily combine it with other building blocks — such as frames, padding, offset, and `ZStack` — and create more complex layouts.

23:23 Next, we can try to add some of these modifiers. The fixed `frame` and `padding` modifiers should be pretty simple to build, while flexible frames are a bit more messy to implement.
