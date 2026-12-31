00:06 [Last week](https://talk.objc.io/episodes/S01E167-building-a-collection-view-part-1), we propagated size information from our collection view's elements up to the parent `CollectionView`:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    var data: Elements
    var content: (Elements.Element) -> Content

    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) {
                PropagateSize(content: self.content($0))
            }
        }
        .onPreferenceChange(CollectionViewSizeKey.self) {
            print($0)
        }
    }
}
```

## Computing Offsets

00:31 We're now ready to compute a layout based on these sizes. The first step is storing the sizes in the collection view as a private state:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    var data: Elements
    var content: (Elements.Element) -> Content
    @State private var sizes: [CGSize] = []
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) {
                PropagateSize(content: self.content($0))
            }
        }
        .onPreferenceChange(CollectionViewSizeKey.self) {
            self.sizes = $0
        }
    }
}
```

01:15 Then we can apply an offset based on the stored sizes to each of the collection view's elements. We write a function that builds a simple, single-line layout from the sizes:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    var data: Elements
    var content: (Elements.Element) -> Content
    @State private var sizes: [CGSize] = []
    
    func layout() -> [CGSize] {
        // todo
    }
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) {
                PropagateSize(content: self.content($0))
                    .offset(self.layout()[/*?*/])
            }
        }
        .onPreferenceChange(CollectionViewSizeKey.self) {
            self.sizes = $0
        }
    }
}
```

02:11 The problem is that we don't know which of the offsets returned from the `layout` function belongs to the element we're laying out without assuming that the array of offsets is in the same order as the elements we're adding to the view.

03:04 Instead of using indices to look up the offset for a given element, it's safer to use the element's identifier. And we have an identifier because we've already specified that the elements are `Identifiable`. And since the protocol declares that the identifier is `Hashable`, we can use it as the key type of a dictionary:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    var data: Elements
    var content: (Elements.Element) -> Content
    @State private var sizes: [Elements.Element.ID: CGSize] = [:]
    
    func layout() -> [Elements.Element.ID: CGSize] {
        // todo
    }
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) {
                PropagateSize(content: self.content($0))
                    .offset(self.layout()[/*?*/])
            }
        }
        .onPreferenceChange(CollectionViewSizeKey.self) {
            self.sizes = $0
        }
    }
}
```

03:47 This means that the type of value stored by the `CollectionViewSizeKey` struct should be a dictionary as well. And for this, we need to add the identifier's type as a generic parameter of the struct:

```swift
struct CollectionViewSizeKey<ID: Hashable>: PreferenceKey {
    typealias Value = [ID: CGSize]
    
    // ...
}
```

04:08 The default value of the preference should now be an empty dictionary, and the `reduce` function needs to merge dictionaries instead of arrays:

```swift
struct CollectionViewSizeKey<ID: Hashable>: PreferenceKey {
    typealias Value = [ID: CGSize]
    
    static var defaultValue: [ID: CGSize] { [:] }
    static func reduce(value: inout [ID:CGSize], nextValue: () -> [ID:CGSize]) {
        value.merge(nextValue(), uniquingKeysWith: { $1 })
    }
}
```

05:14 This compiles again, so we can go back to writing the `layout` function that computes offsets from the element sizes and returns them in a dictionary. In order to lay the elements out on a single line, we keep a running offset and iterate over the elements, assigning the offset to each element and then adjusting the offset with that element's width:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    func layout() -> [Elements.Element.ID: CGSize] {
        var result: [Elements.Element.ID: CGSize] = [:]
        var offset = CGSize.zero
        for element in data {
            result[element.id] = offset
            let size = sizes[element.id] ?? .zero
            offset.width += size.width + 10
        }
        return result
    }
    // ...
}
```

07:52 Then we apply the computed offsets to move each view to its correct place:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) {
                PropagateSize(content: self.content($0))
                    .offset(self.layout()[$0.id] ?? CGSize.zero)
            }
        }
        .onPreferenceChange(CollectionViewSizeKey.self) {
            self.sizes = $0
        }
    }
}
```

08:36 In the `PropagateSize` wrapper view, we're still sending an array to the sizes preference, but the array should be a dictionary. We add an `id` property that we can use in the dictionary:

```swift
struct PropagateSize<V: View, ID: Hashable>: View {
    var content: V
    var id: ID
    var body: some View {
        content.background(GeometryReader { proxy in
            Color.clear.preference(key: CollectionViewSizeKey<ID>.self, value: [self.id: proxy.size])
        })
    }
}
```

09:43 And then we pass the `id` value into the wrapper from the `ContentView`:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) {
                PropagateSize(content: self.content($0), id: $0.id)
                    .offset(self.layout()[$0.id] ?? CGSize.zero)
            }
        }
        .onPreferenceChange(CollectionViewSizeKey.self) {
            self.sizes = $0
        }
    }
}
```

10:00 We run the app and we see a row of labels neatly lined up next to each other. But the row starts out with the first label placed in the center of the screen. When we give the `ZStack` a background color, we can see that it's taking on the size of the widest label:

![](https://d2sazdeahkz1yk.cloudfront.net/images/168-1@2x.png)

10:40 One way of making the `ZStack` grow to fill the screen is by setting its frame to the size we get from a `GeometryReader`:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .topLeading) {
                ForEach(self.data) {
                    PropagateSize(content: self.content($0), id: $0.id)
                        .offset(self.layout()[$0.id] ?? CGSize.zero)
                }
            }
            .onPreferenceChange(CollectionViewSizeKey.self) {
                self.sizes = $0
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
        }
    }
}
```

11:31 Now the `ZStack` has the correct frame, but it still places its content in the center instead of in the top-left corner. By adding a transparent view with a fixed size, the `ZStack` knows how large its content is and it starts laying out the labels in the top-left corner:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .topLeading) {
                ForEach(self.data) {
                    PropagateSize(content: self.content($0), id: $0.id)
                        .offset(self.layout()[$0.id] ?? CGSize.zero)
                }
                Color.clear.frame(width: proxy.size.width, height: proxy.size.height)
            }
            .onPreferenceChange(CollectionViewSizeKey.self) {
                self.sizes = $0
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/168-2@2x.png)

## Pulling the Layout out of CollectionView

12:31 If we pull the layout method out of the `CollectionView`, it becomes a configurable aspect of the view. As a free function, we also need to pass it both the elements (for their IDs) and their sizes:

```swift
func layout<Elements>(for elements: Elements, sizes: [Elements.Element.ID: CGSize]) -> [Elements.Element.ID: CGSize] where Elements: RandomAccessCollection, Elements.Element: Identifiable {
    var result: [Elements.Element.ID: CGSize] = [:]
    var offset = CGSize.zero
    for element in elements {
        result[element.id] = offset
        let size = sizes[element.id] ?? CGSize.zero
        offset.width += size.width + 10
    }
    return result
}
```

14:33 We add a property for the layout function to `CollectionView`:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    var data: Elements
    var layout: (Elements, [Elements.Element.ID: CGSize]) -> [Elements.Element.ID: CGSize]
    var content: (Elements.Element) -> Content
    @State private var sizes: [Elements.Element.ID: CGSize] = [:]
    
    // ...
}
```

15:33 In `ContentView`, we have to now pass in the layout function, which we also give a more descriptive name, `singleLineLayout`:

```swift
struct ContentView: View {
    let strings: [String] = (1...10).map { "Item \($0) " + String(repeating: "x", count: Int.random(in: 0...10)) }
    
    var body: some View {
        CollectionView(data: strings, layout: singleLineLayout) {
            Text($0)
                .padding(10)
                .background(Color.gray)
        }
    }
}
```

## Optimizing

16:14 We can improve the efficiency of our code by calling the layout function only once instead of calling it for each element. It might be tempting to calculate the layout at the moment we receive the elements' sizes in the closure we use in `onPreferenceChange`.

16:33 However, that closure isn't executed when we trigger a layout change — by rotating the device for example. 

The layout actually depends on two pieces of information: the element sizes and the container size that we get from the `GeometryReader`. By writing a helper method that takes these two parameters, we can call it to build the content for the `GeometryReader` when the view gets rendered:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    
    private func bodyHelper(containerSize: CGSize, offsets: [Elements.Element.ID: CGSize]) -> some View {
        ZStack(alignment: .topLeading) {
            ForEach(data) {
                PropagateSize(content: self.content($0), id: $0.id)
                    .offset(offsets[$0.id] ?? CGSize.zero)
            }
            Color.clear
                .frame(width: containerSize.width, height: containerSize.height)
                .fixedSize()
        }
        .onPreferenceChange(CollectionViewSizeKey.self) {
            self.sizes = $0
        }
        .background(Color.red)
    }
    
    var body: some View {
        // ...
    }
}
```

18:20 In the body view, we call the helper with both the container size from the `GeometryReader` and the result from calling the layout function:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    
    var body: some View {
        GeometryReader { proxy in
            self.bodyHelper(containerSize: proxy.size, offsets: self.layout(self.data, self.sizes))
        }
    }
}
```

## Using FlowLayout

18:46 Back in [episode #82](https://talk.objc.io/episodes/S01E82-refactoring-imperative-layout-code), we wrote `FlowLayout`, which is a struct that needs to know the size of the container we want to lay elements out inside of.

In order to have access to the container size, we add it as a parameter to the `layout` function signature:

```swift
func singleLineLayout<Elements>(for elements: Elements, containerSize: CGSize, sizes: [Elements.Element.ID: CGSize]) -> [Elements.Element.ID: CGSize] where Elements: RandomAccessCollection, Elements.Element: Identifiable {
    // ...
}
```

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    var layout: (Elements, CGSize, [Elements.Element.ID: CGSize]) -> [Elements.Element.ID: CGSize]
    // ...
}
```

At this point, it would probably be better to encapsulate the layout logic in a struct instead of in a free function, because the function signature is getting rather complex. But we'll leave it as is for now.

20:32 We write a new layout function that returns a flow layout. One by one, we add each element to the `FlowLayout` value, and out comes the rect for that element. We convert the rect's origin into the offset we need:

```swift
func flowLayout<Elements>(for elements: Elements, containerSize: CGSize, sizes: [Elements.Element.ID: CGSize]) -> [Elements.Element.ID: CGSize] where Elements: RandomAccessCollection, Elements.Element: Identifiable {
    var state = FlowLayout(containerSize: containerSize)
    var result: [Elements.Element.ID: CGSize] = [:]
    for element in elements {
        let rect = state.add(element: sizes[element.id] ?? .zero)
        result[element.id] = CGSize(width: rect.origin.x, height: rect.origin.y)
    }
    return result
}
```

21:43 Where we create the `CollectionView`, we now select `flowLayout` as the layout function:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        CollectionView(data: strings, layout: flowLayout) {
            Text($0)
                .padding(10)
                .background(Color.gray)
        }
    }
}
```

22:00 We forgot to pass the container size into the layout function, but once we do so, the result looks pretty good:

```swift
struct CollectionView<Elements, Content>: View where Elements: RandomAccessCollection, Content: View, Elements.Element: Identifiable {
    // ...
    
    var body: some View {
        GeometryReader { proxy in
            self.bodyHelper(containerSize: proxy.size, offsets: self.layout(self.data, proxy.size, self.sizes))
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/168-3@2x.png)

22:18 We add a default animation to the collection's views, which makes their frames animate when the layout changes:

```swift
    // ...
    PropagateSize(content: self.content($0), id: $0.id)
        .offset(offsets[$0.id] ?? CGSize.zero)
        .animation(.default)
    // ...
```

22:55 To better illustrate how the flow layout behaves, we can quickly add a slider that resizes the container view. We wrap our collection view in an `HStack`, next to a `Rectangle` whose width we manipulate with the slider:

```swift
struct ContentView: View {
    let strings: [String] = (1...10).map { "Item \($0) " + String(repeating: "x", count: Int.random(in: 0...10)) }
    @State var dividerWidth: CGFloat = 100
    
    var body: some View {
        VStack {
            HStack {
                Rectangle()
                    .fill(Color.red)
                    .frame(width: dividerWidth)
                CollectionView(data: strings, layout: flowLayout) {
                    Text($0)
                        .padding(10)
                        .background(Color.gray)
                }
            }
            Slider(value: $dividerWidth, in: 0...500)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/168-4@2x.png)

24:57 It could be interesting to refactor the layout function to return an array of lines of elements and then pass these lines as items to a `List` in order to make `CollectionView` load its content lazily. This way of implementing laziness would then only work with layouts that can be split into vertically stacked rows, like the flow layout.
