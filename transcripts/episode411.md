00:06 Let's continue the work on our bento box layout. We've already decoupled the layout definition from the views being rendered, but we're just showing placeholder views, and we want to replace these with actual views that get passed in from the outside.

## SubviewsCollection

00:24 First, we rename the recursive `Bento` view to `BentoHelper`, and we call this helper from a new `Bento` view:

```swift
struct Bento: View {
    var split: SplitItem

    var body: some View {
        BentoHelper(split: split)
    }
}

struct BentoHelper: View {
    var split: SplitItem
    var axis: Axis = .vertical

    var body: some View {
        let layout = axis == .vertical ? AnyLayout(VStackLayout()) : .init(HStackLayout())
        layout {
            if split.children.count == 0 {
                Color.blue
            } else {
                ForEach(0..<split.children.count, id: \.self) { idx in
                    BentoHelper(split: split.children[idx], axis: axis.other)
                }
            }
        }
    }
}
```

00:59 We add a view builder parameter, `content`, to `Bento`, so that we can pass some subviews into it from `ContentView`. In the `body` of `Bento`, we use a new API — `Group(subviewsOf:`) — which gives us a `SubviewsCollection` to work with.

01:37 In `BentoHelper`, we'll pass around different slices of the collection for each of the `SplitItem` children at each recursion. Since we have to work with a subcollection in this helper view, we create an initial slice of the entire collection using the `[...]` operator:

```swift
struct Bento<Content: View>: View {
    var split: SplitItem
    @ViewBuilder var content: Content

    var body: some View {
        Group(subviewsOf: content) { collection in
            BentoHelper(split: split, collection: collection[...])
        }

    }
}

struct BentoHelper: View {
    var split: SplitItem
    var axis: Axis = .vertical
    var collection: SubviewsCollection.SubSequence

    // ...
}
```

02:20 Instead of the `Color.blue` placeholder, we now render the first subview of the collection:

```swift
struct BentoHelper: View {
    var split: SplitItem
    var axis: Axis = .vertical
    var collection: SubviewsCollection.SubSequence

    var body: some View {
        let layout = axis == .vertical ? AnyLayout(VStackLayout()) : .init(HStackLayout())
        layout {
            if split.children.count == 0 {
                collection[0]
            } else {
                ForEach(0..<split.children.count, id: \.self) { idx in
                    BentoHelper(split: split.children[idx], axis: axis.other, collection: collection)
                }
            }
        }
    }
}
```

02:37 Let's see what happens when we pass a number of colored rectangles into the `Bento` view:

```swift
struct ContentView: View {
    var body: some View {
        Bento(split: sample) {
            Color.blue
            Color.green
            Color.yellow
            Color.teal
            Color.black
        }
    }
}
```

03:20 The first view, `Color.blue`, is now rendered in every slot of the layout because we're not modifying the collection; we're passing on the entire collection with each recursion, only picking off the first element to render. Instead, we need to compute the range of subviews that goes with each child of the current `SplitItem` and that should be passed down to each nested `BentoHelper` view.

## Computing Subview Ranges

04:20 We'll write a helper method that, for a given index into the current split item's children, returns a range of indices of the subview collection:

```swift
struct BentoHelper: View {
    var split: SplitItem
    var axis: Axis = .vertical
    var collection: SubviewsCollection.SubSequence

    func subviewRange(for index: Int) -> Range<Int> {
        fatalError()
    }

    var body: some View {
        let layout = axis == .vertical ? AnyLayout(VStackLayout()) : .init(HStackLayout())
        layout {
            if split.children.count == 0 {
                collection[0]
            } else {
                ForEach(0..<split.children.count, id: \.self) { idx in
                    BentoHelper(split: split.children[idx], axis: axis.other, collection: collection[subviewRange(for: idx)])
                }
            }
        }
    }
}
```

04:56 The number of elements in the returned range should equal the number of views that the child item at the given index will lay out. For the index `0`, the range starts at the collection's start index, and to find the range's end, we have to add the number of children to the start index. So, we need to be able to ask each `SplitItem` how many views it's rendering. This can be computed recursively:

```swift
struct SplitItem {
    var children: [SplitItem] = []

    var numberOfChildren: Int {
        children.isEmpty ? 1 : children.reduce(0) {
            $0 + $1.numberOfChildren
        }
    }
}
```

06:35 Now we can implement the `subviewRange` helper for the `SplitItem` child at index `0`:

```swift
struct BentoHelper: View {
    var split: SplitItem
    var axis: Axis = .vertical
    var collection: SubviewsCollection.SubSequence

    func subviewRange(for index: Int) -> Range<Int> {
        if index == 0 {
            return collection.startIndex..<(collection.startIndex + split.children[0].numberOfChildren)
        } else {


        }
    }

    // ...
}
```

07:41 For subsequent children, we start the subview range at the end of the previous child's range:

```swift
struct BentoHelper: View {
    var split: SplitItem
    var axis: Axis = .vertical
    var collection: SubviewsCollection.SubSequence

    func subviewRange(for index: Int) -> Range<Int> {
        if index == 0 {
            return collection.startIndex..<(collection.startIndex + split.children[0].numberOfChildren)
        } else {
            let previous = subviewRange(for: index - 1)
            return previous.upperBound..<(previous.upperBound + split.children[index].numberOfChildren)
        }
    }

    // ...
}
```

## Fixing an Out-of-Bounds Exception

08:44 If we run this now, we get a crash where we're accessing `collection[0]` in the `BentoHelper` view:

```swift
struct BentoHelper: View {
    var split: SplitItem
    var axis: Axis = .vertical
    var collection: SubviewsCollection.SubSequence

    // ...

    var body: some View {
        let layout = axis == .vertical ? AnyLayout(VStackLayout()) : .init(HStackLayout())
        layout {
            if split.children.count == 0 {
                collection[0]
            } else {
                ForEach(0..<split.children.count, id: \.self) { idx in
                    BentoHelper(split: split.children[idx], axis: axis.other, collection: collection[subviewRange(for: idx)])
                }
            }
        }
    }
}
```

09:23 It's wrong to use the `0` index to get the first element of a subsequence, because it might start with a different index. Instead, we should ask the sequence for its `first` element:

```swift
struct BentoHelper: View {
    var split: SplitItem
    var axis: Axis = .vertical
    var collection: SubviewsCollection.SubSequence

    // ...

    var body: some View {
        let layout = axis == .vertical ? AnyLayout(VStackLayout()) : .init(HStackLayout())
        layout {
            if split.children.count == 0 {
                collection.first
            } else {
                ForEach(0..<split.children.count, id: \.self) { idx in
                    BentoHelper(split: split.children[idx], axis: axis.other, collection: collection[subviewRange(for: idx)])
                }
            }
        }
    }
}
```

## Results

10:10 Now the various colored rectangles are laid out in the bento box layout. And because the `first` element of the subviews collection returns `nil` if the collection is empty, we see empty slots in the layout if there are more `SplitItem`s than there are views:

```swift
let sample = SplitItem(children: [
    .init(children: [
        .init(),
        .init(children: [
            .init(),
            .init(),
        ])
    ]),
    .init(children: [
        .init(children: [
            .init(),
            .init()
        ]),
        .init(),
    ]),
    .init(),
])
```

10:36 What's nice about decoupling the layout from the actual views is that we can generate these layouts as well. We could, for example, use a pseudo-random number generator and have it generate a layout for each number of items.

11:07 The only requirement we currently have is that the views are completely flexible. However, it's still possible to set an explicit frame on one of the views if we want it to take up more or less space in its direct parent stack view:

```swift
struct ContentView: View {
    var body: some View {
        Bento(split: sample) {
            Color.blue
            Color.green
            Color.yellow
            Color.teal
                .frame(height: 20)
            Color.black
            Color.blue
            Color.green
            Color.yellow
            Color.teal
            Color.black
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/411-1.jpeg)

11:50 The bento box layout will animate nicely if we rotate our device, or if the available space changes due to the keyboard appearing. But there won't be an animation if the collection of subviews changes — if we remove the first blue rectangle, the other views will get different positions in the view tree, and they'll likely lose their identities. We can try to fix this and make the subviews stable, but we'll probably have to stop using the `HStack`/`VStack` composition and create a custom `Layout` instead.

12:44 We can also experiment with some of the new APIs presented at WWDC. There's one that lets us place tags on views, which can then be used for selection. Or we can use container values to define weights for the different views — for example, to specify that a split item should take up one third of the space. Let's look at these things in the next episode.
