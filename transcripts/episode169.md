00:06 In the [previous episode](https://talk.objc.io/episodes/S01E168-building-a-collection-view-part-2), we built a flow layout for our SwiftUI-based collection view. Today we'll add the ability to reorder the collection view's items by dragging.

00:19 We know a few different styles of rearranging items by dragging, and the style we choose determines where the dragging should be implemented. For example, we might want to shift items around during the drag action to make room for the dragged item to be dropped. This is what it looks like when we drag an item around in the Finder sidebar. For this style of drag and drop, we need to implement the dragging behavior in our layout logic.

00:56 Alternatively, we could go for the drag style of the Xcode sidebar, where only a cursor is shown where we would be inserting an item, if dropped. This can be implemented directly by the collection view, outside of its layout function, because we only have to update the collection view's layout after we've released the dragged item and the underlying data has been reordered. Since this is a simpler approach, let's start with this one.

## Drag Gesture

01:27 We add a `DragGesture` to the collection view's items:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    private func bodyHelper(containerSize: CGSize, offsets: [Elements.Element.ID: CGSize]) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) {
                PropagateSize(content: self.content($0), id: $0.id)
                    .offset(offsets[$0.id] ?? CGSize.zero)
                    .animation(.default)
                    .gesture(DragGesture().onChanged { value in
                        print(value)
                    })
            }
            // ...
        }
        // ...
    }
    // ...
}
```

01:58 We first just print out the value received from the gesture recognizer, and we see that we get a lot of information, such as the location, velocity, and translation of the gesture. To reposition an item that's being dragged, we need to know the translation of the gesture, and we also need to know which of the items is being dragged. We create a state variable that contains these pieces of information, and we make it optional so that we can set it to `nil` if no item is being dragged:

```swift
@State private var dragState: (id: Elements.Element.ID, translation: CGSize)? = nil
```

04:06 In the gesture's change handler, we assign a value to `dragState`:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    @State private var dragState: (id: Elements.Element.ID, translation: CGSize)? = nil
    
    private func bodyHelper(containerSize: CGSize, offsets: [Elements.Element.ID: CGSize]) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) { element in
                PropagateSize(content: self.content(element), id: element.id)
                    .offset(offsets[element.id] ?? CGSize.zero)
                    .animation(.default)
                    .gesture(DragGesture().onChanged { value in
                        self.dragState = (element.id, value.translation)
                    })
            }
            // ...
        }
        // ...
    }
    // ...
}
```

04:38 And we apply an offset to the item that's being dragged:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    @State private var dragState: (id: Elements.Element.ID, translation: CGSize)? = nil
    
    private func bodyHelper(containerSize: CGSize, offsets: [Elements.Element.ID: CGSize]) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) { element in
                PropagateSize(content: self.content(element), id: element.id)
                    .offset(offsets[element.id] ?? CGSize.zero)
                    .offset(self.dragState?.id == element.id ? self.dragState!.translation : .zero)
                    .animation(.default)
                    .gesture(DragGesture().onChanged { value in
                        self.dragState = (element.id, value.translation)
                    })
            }
            // ...
        }
        // ...
    }
    // ...
}
```

05:39 Now we can grab an item and move it around, but the item is lagging behind because it is being animated to the cursor's position. And, when we release it, the item sticks around where we left it instead of snapping back to its spot in the collection view.

06:02 Instead of using implicit animations, we specifically animate when we receive the size information from the items. This gets rid of the animation of the dragged item's frame:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    private func bodyHelper(containerSize: CGSize, offsets: [Elements.Element.ID: CGSize]) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) { element in
                PropagateSize(content: self.content(element), id: element.id)
                    .offset(offsets[element.id] ?? CGSize.zero)
                    .offset(self.dragState?.id == element.id ? self.dragState!.translation : .zero)
                    .gesture(DragGesture().onChanged { value in
                        self.dragState = (element.id, value.translation)
                    })
            }
            // ...
        }
        .onPreferenceChange(CollectionViewSizeKey.self) { value in
            withAnimation {
                self.sizes = value
            }
        }
        .background(Color.red)
    }
    // ...
}
```

06:46 To make the dragged item snap back to its location when we release it, we set an `onEnded` closure that clears the `dragState` value. By enclosing this statement in an animation block, the item will animate to its location when the drag ends:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    private func bodyHelper(containerSize: CGSize, offsets: [Elements.Element.ID: CGSize]) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) { element in
                PropagateSize(content: self.content(element), id: element.id)
                    .offset(offsets[element.id] ?? CGSize.zero)
                    .offset(self.dragState?.id == element.id ? self.dragState!.translation : .zero)
                    .gesture(DragGesture().onChanged { value in
                        self.dragState = (element.id, value.translation)
                    }.onEnded { _ in
                        withAnimation {
                            self.dragState = nil
                        }
                    })
            }
            // ...
        }
        // ...
    }
    // ...
}
```

07:27 We still find the calculation of the drag offset a bit awkward, and we prefer to pull this out into a method:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    private func dragOffset(for id: Elements.Element.ID) -> CGSize? {
        guard let state = dragState, state.id == id else { return nil }
        return state.translation
    }
    
    private func bodyHelper(containerSize: CGSize, offsets: [Elements.Element.ID: CGSize]) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) { element in
                PropagateSize(content: self.content(element), id: element.id)
                    // ...
                    .offset(self.dragOffset(for: element.id) ?? .zero)
                    // ...
            }
            // ...
        }
        // ...
    }
    // ...
}
```

## Cursor

08:56 The next step is to show a cursor at the drag location. We first add the gesture's location to the `dragState` tuple:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    @State private var dragState: (id: Elements.Element.ID, translation: CGSize, location: CGPoint)? = nil
    // ...
    
    private func bodyHelper(containerSize: CGSize, offsets: [Elements.Element.ID: CGSize]) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) { element in
                PropagateSize(content: self.content(element), id: element.id)
                    // ...
                    .gesture(DragGesture().onChanged { value in
                        self.dragState = (element.id, value.translation, value.location)
                    }.onEnded { _ in
                        withAnimation {
                            self.dragState = nil
                        }
                    })
            }
            // ...
        }
        // ...
    }
    // ...
}
```

09:45 And we add a red rectangle to the `ZStack` that also holds the collection's elements:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    private func bodyHelper(containerSize: CGSize, offsets: [Elements.Element.ID: CGSize]) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) { element in
                // ...
            }
            if dragState != nil {
                Rectangle()
                    .fill(Color.red)
                    .frame(width: 5, height: 20)
                    .offset(dragState!.location)
            }
            // ...
        }
        // ...
    }
    // ...
}
```

10:39 In order to directly use a `CGPoint` for the offset of a view, we add a convenience method on `View` instead of having to assign the x and y coordinates separately:

```swift
extension View {
    func offset(_ point: CGPoint) -> some View {
        return offset(x: point.x, y: point.y)
    }
}
```

11:05 We run the app and — after making the cursor rectangle slightly bigger so that it's visible underneath the mouse pointer — we see that the cursor follows our pointer's location exactly. But we actually want to place the cursor at the insertion point for the dragged item.

12:01 Before we try to find that insertion point, we first want to make some adjustments to `CollectionView`. The layout is currently stored as a dictionary, but in order to find the item that's nearest to the cursor's position, we want the layout to be a sorted array so that we can loop over the items.

12:46 And to make things simpler for now, we remove the `layout` property from `CollectionView` and instead call the free `flowLayout` function directly:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    
    var body: some View {
        GeometryReader { proxy in
            self.bodyHelper(containerSize: proxy.size, offsets: flowLayout(for: self.data, containerSize: proxy.size, sizes: self.sizes))
        }
    }
}
```

13:53 We change the return type of the `flowLayout` function from a dictionary to an array of tuples:

```swift
func flowLayout<Elements>(for elements: Elements, containerSize: CGSize, sizes: [Elements.Element.ID: CGSize]) -> [(Elements.Element.ID, CGSize)] where Elements: RandomAccessCollection, Elements.Element: Identifiable {
    var state = FlowLayout(containerSize: containerSize)
    var result: [(Elements.Element.ID, CGSize)] = []
    for element in elements {
        let rect = state.add(element: sizes[element.id] ?? .zero)
        result.append((element.id, CGSize(width: rect.origin.x, height: rect.origin.y)))
    }
    return result
}
```

14:34 The `bodyHelper` method needs to be updated with this type as well. Instead of looking up an element's offset by ID in a dictionary, we now have to find the tuple whose ID is equal to the element's ID:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    private func bodyHelper(containerSize: CGSize, offsets: [(Elements.Element.ID, CGSize)]) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) { element in
                PropagateSize(content: self.content(element), id: element.id)
                    .offset(offsets.first { element.id == $0.0 }?.1 ?? CGSize.zero)
                    // ...
            }
            // ...
        }
        // ...
    }
    // ...
}
```

16:14 Now we can try to find the insertion point for the current drag location. For this, we have to loop over the offsets of the collection view's items, so, in order to have access to the offsets, we compute the insertion point inside the `bodyHelper` function:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    private func bodyHelper(containerSize: CGSize, offsets: [(Elements.Element.ID, CGSize)]) -> some View {
        var insertionPoint: (id: Elements.Element.ID, offset: CGSize)? {
            guard let ds = dragState else { return nil }
            for offset in offsets {
                if ds.location.x < offset.1.width && ds.location.y < offset.1.height {
                    return offset
                }
            }
            return nil
        }
        
        return ZStack(alignment: .topLeading) {
            // ...
            if insertionPoint != nil {
                Rectangle()
                    .fill(Color.red)
                    .frame(width: 5, height: 20)
                    .offset(insertionPoint!.offset)
            }
            // ...
        }
        // ...
    }
    // ...
}
```

20:20 When we run the app and try dragging an item around, we notice that we're not finding the correct insertion points. We made a mistake in the condition, because we should be iterating over the offsets in reverse order and returning the first offset that's smaller than the drag location:

```swift
var insertionPoint: (id: Elements.Element.ID, offset: CGSize)? {
    guard let ds = dragState else { return nil }
    for offset in offsets.reversed() {
        if offset.1.width < ds.location.x && offset.1.height < ds.location.y {
            return offset
        }
    }
    return nil
}
```

22:08 That works much better. We can now see where the item should be placed when we drop it. The only missing bit is that the insertion point doesn't show up if we try to drag the item after the collection's last item, but we'll ignore this for now.

To finish the drag and drop, we have to change the order of the collection's elements when dragging ends. We find the indices of both the item being dragged and the item at the insertion point, and we pass them into a callback that handles the move:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    var didMove: (Elements.Index, Elements.Index) -> ()
    // ...
    
    private func bodyHelper(containerSize: CGSize, offsets: [(Elements.Element.ID, CGSize)]) -> some View {
        var insertionPoint: (id: Elements.Element.ID, offset: CGSize)? {
            // ...
        }
        
        return ZStack(alignment: .topLeading) {
            ForEach(data) { element in
                PropagateSize(content: self.content(element), id: element.id)
                    .offset(offsets.first { element.id == $0.0 }?.1 ?? CGSize.zero)
                    .offset(self.dragOffset(for: element.id) ?? .zero)
                    .gesture(DragGesture().onChanged { value in
                        self.dragState = (element.id, value.translation, value.location)
                    }.onEnded { _ in
                        if let oldIdx = self.data.firstIndex(where: { $0.id == self.dragState!.id }),
                            let newIdx = self.data.firstIndex(where: { $0.id == insertionPoint!.id }) {
                            self.didMove(oldIdx, newIdx)
                        }
                        withAnimation {
                            self.dragState = nil
                        }
                    })
            }
            // ...
        }
        // ...
    }
    // ...
}
```

25:38 In `ContentView`, we pass in the callback that mutates the data — for which we have to make the `strings` property a mutable state variable:

```swift
struct ContentView: View {
    @State var strings: [String] = (1...10).map { "Item \($0) " + String(repeating: "x", count: Int.random(in: 0...10)) }
    
    var body: some View {
        CollectionView(data: strings, content: {
            Text($0)
                .padding(10)
                .background(Color.gray)
        }, didMove: { old, new in
            self.strings.move(fromOffsets: IndexSet(integer: old), toOffset: new)
        }).padding(20)
    }
}
```

26:53 This technically works, but the animation that occurs when dropping the item is a bit weird. We smoothen it by animating the reordering instead of animating the transition from dragging to not dragging (`self.dragState = nil`):

```swift
withAnimation {
    self.strings.move(fromOffsets: IndexSet(integer: old), toOffset: new)
}
```

27:45 While dragging around, we notice a bug. When we drag to the outside of the Simulator window, the app crashes because we force-unwrap the `dragState` variable. By using an additional `if-let` binding, we simply cancel the reordering instead of crashing:

```swift
.onEnded { _ in
    if let ds = self.dragState,
        let ip = insertionPoint,
        let oldIdx = self.data.firstIndex(where: { $0.id == ds.id }),
        let newIdx = self.data.firstIndex(where: { $0.id == ip.id }) {
        self.didMove(oldIdx, newIdx)
    }
    self.dragState = nil
})
```

## Discussion

29:03 Implementing dragging to reorder has been easy and tricky at the same time. It's easy because we don't have to worry about observers and subscriptions; all we had to do to support dragging was specify the gesture we were interested in for a particular view.

On the downside, the `bodyHelper` method became quite complex and large; for example, we don't like the computed property being inside the method in order to avoid duplicate computations. We can refactor this in the future.
