00:06 In [the previous episode](https://talk.objc.io/episodes/S01E354-connecting-lines-with-anchors-part-1), we connected the dots in the `DirectionList` view, and we want to improve how these lines are rendered. But we also want to improve our code, because our line-drawing code is tangled up with the rest of the view. 

00:31 The code that draws the lines using `overlayPreferenceValue` currently depends on the `items` array. We need to change this if we want to pull this code out of the view, but it feels a bit clunky to have to pass this array into a helper when we've already iterated over the elements to draw the list items. 

01:00 Ideally, we'd replace `overlayPreferenceValue` with calling something like `drawLines()` to create the overlay, and this helper would get the information it needs from another helper that connects pairs of items, which we call where we render the list items:

```swift
// ...
item.icon
    .frame(width: 40)
    .connect(to: other)
// ...
```

01:21 Making these changes, we also get a chance to improve another aspect of our code. Let's say we have a long list of direction items, but only 10 of them fit onscreen at once. We still iterate over all the items, trying to look up their bounds anchors, even though only the anchors of the 10 visible items would have been propagated. It'd be better if we could iterate over the propagated anchors only and completely ignore the invisible items.

## Propagating Connections

01:57 The first thing we can do is write a `connect(to:)` modifier that propagates up another preference for the connection between two items. In the overlay, we can then read both this connections preference and the bounds preference, and we no longer need access to the `items` array.

02:39 So, we need a new preference key that stores an array of item ID pairs. The key's `reduce` method concatenates two arrays:

```swift
struct ConnectionsKey: PreferenceKey {
    static let defaultValue: [(from: DirectionItem.ID, to: DirectionItem.ID)] = []
    
    static func reduce(value: inout [(from: DirectionItem.ID, to: DirectionItem.ID)], nextValue: () -> [(from: DirectionItem.ID, to: DirectionItem.ID)]) {
        value.append(contentsOf: nextValue())
    }
}
```

03:23 We need to set a preference value — i.e. an array containing a single pair of item IDs — for each icon in the list. For now, we use the same ID for both elements of the pair:

```swift
ForEach(items) { item in
    let previous = item // todo
    HStack {
        item.icon
            .frame(width: 40)
            .anchorPreference(key: ItemBoundsKey.self, value: .bounds, transform: { [item.id: $0] })
            .preference(key: ConnectionsKey.self, value: [(from: previous.id, to: item.id)])

        // ...
    }
    // ...
}
```

## Using a Single Key

04:40 We're propagating up two different preferences now. To get access to both preferences in the overlay, we'd have to read out the connections key and store it in an `@State` property:

```swift
struct DirectionList: View {
    var items: [DirectionItem]

    @State private var connections: Connections

    var body: some View {
        List {
            // ...
        }
        .onPreferenceChange(ConnectionsKey.self) {
            connections = $0
        }
        .overlayPreferenceValue(ItemBoundsKey.self) { bounds in
            // ...
        }
        // ...
}
```

05:26 However, we're trying to pull the overlay code out of the view, so we don't want to add another property to the view. Either we pull the overlay out into a view modifier — where we can have a state property — or we change the structure of our preference keys. By combining the two preference keys into one, it becomes possible to read out a single preference value and create an overlay all at once.

05:54 First, we create a struct, `Connections`, for the value we want to propagate. The struct contains both a dictionary of bounds anchors and an array of connection tuples:

```swift
struct Connections {
    var frames: [DirectionItem.ID: Anchor<CGRect>] = [:]
    var connections: [(from: DirectionItem.ID, to: DirectionItem.ID)] = []
}
```

06:58 Then we change the `ConnectionsKey` to propagate a `Connections` value. In the key's `reduce` method, we call a new `merge` method on `Connections`, which merges the dictionaries and concatenates the arrays of the two values:

```swift
struct ConnectionsKey: PreferenceKey {
    static let defaultValue = Connections()

    static func reduce(value: inout Value, nextValue: () -> Value) {
        value.merge(nextValue())
    }
}

struct Connections {
    var frames: [DirectionItem.ID: Anchor<CGRect>] = [:]
    var connections: [(from: DirectionItem.ID, to: DirectionItem.ID)] = []

    mutating func merge(_ other: Connections) {
        frames.merge(other.frames, uniquingKeysWith: { $1 })
        connections.append(contentsOf: other.connections)
    }
}
```

08:26 We update the call to `anchorPreference` to construct a `Connections` value for a single list item in the `transform` closure:

```swift
ForEach(items) { item in
    let previous = item // todo
    HStack {
        item.icon
            .frame(width: 40)
            .anchorPreference(key: ConnectionsKey.self, value: .bounds, transform: {
                let frames = [item.id: $0]
                let connections: [(from: DirectionItem.ID, to: DirectionItem.ID)] = [(from: previous.id, to: item.id)]
                return Connections(frames: frames, connections: connections)
            })
        // ...
    }
    // ...
}
```

09:41 Finally, we have to update the overlay code to read the new preference value. This `Connections` value provides the pairs of items, so we no longer need to iterate over the array stored in the view's `items` property. We also have to update the `id` key path to point to the pair's first element, i.e. the `from` value. This means we can't have multiple pairs with the same starting point. If we needed to support those, we'd have to somehow combine the `from` and `to` IDs into one:

```swift
// ...
.overlayPreferenceValue(ConnectionsKey.self) { connInfo in
    GeometryReader { proxy in
        let pairs = connInfo.connections
        ForEach(pairs, id: \.from) { (item, next) in
            if let from = connInfo.frames[item], let to = connInfo.frames[next] {
                Line(from: proxy[from][.bottom], to: proxy[to][.top])
                    .stroke()
                    .foregroundColor(.secondary)
            }
        }
    }
}
// ...
```

11:41 Running this, we see lines drawn through each icon, from the icon's top to its bottom. This happens because we still need to find the actual `previous` element for each icon. Instead of iterating over the items, we should iterate over an array of pairs of items.

12:24 In an extension of `Collection`, we write a method that constructs an array of element tuples. Each tuple contains a first element and an optional previous element. We construct these tuples by zipping the collection with a copy of itself that drops the first element. Before this zip, we need to make sure the collection has at least one item. Otherwise, we return an empty array:

```swift
extension Collection {
    func withPrevious() -> [(item: Element, previous: Element?)] {
        guard let f = first else { return [] }
        return [(f, nil)] + Array(zip(self.dropFirst(), self))
    }
}
```

14:13 In the `ForEach` view, we destructure the tuple into `item` and `previous`, and we pass the `previous` ID to the propagated `Connections` value. But we should also check that `previous` isn't `nil`, which is the case for the first element. If there's no `previous`, we pass in an empty array for the `connections` parameter:

```swift
struct DirectionList: View {
    var items: [DirectionItem]

    var body: some View {
        List {
            ForEach(items.withPrevious(), id: \.item.id) { (item, previous) in
                HStack {
                    item.icon
                        .frame(width: 40)
                        .anchorPreference(key: ConnectionsKey.self, value: .bounds, transform: {
                            let frames = [item.id: $0]
                            let connections: [(from: DirectionItem.ID, to: DirectionItem.ID)] = previous == nil ? [] : [(from: previous!.id, to: item.id)]
                            return Connections(frames: frames, connections: connections)
                        })

                    Text(item.text)
                    
                }
                .padding(.vertical, 5)
            }
        }
        // ...
    }
}
```

## Pulling Helpers Out

15:55 This updated code produces the same results as before — it correctly draws lines between the icons — but it's now in good shape to pull out both the `connect` modifier and the drawing code.

16:20 We extend `View` with the `connect(id:to:)` modifier, which will propagate up both the bounds of the current view and the pair of IDs. We copy the `anchorPreference` call into the modifier, cleaning up the `transform` function by using a `map` on the optional `previous` ID:

```swift
extension View {
    func connect(id: DirectionItem.ID, to previous: DirectionItem.ID?) -> some View {
        anchorPreference(key: ConnectionsKey.self, value: .bounds, transform: {
            Connections(frames: [id: $0], connections: previous.map { [(from: $0, to: id)] } ?? [])
        })
    }
}
```

18:09 And we move the `overlayPreferenceValue` call into a helper called `drawLines`:

```swift
extension View {
    // ...

    func drawConnections() -> some View {
        overlayPreferenceValue(ConnectionsKey.self) { connInfo in
            GeometryReader { proxy in
                let pairs = connInfo.connections
                ForEach(pairs, id: \.from) { (item, next) in
                    if let from = connInfo.frames[item], let to = connInfo.frames[next] {
                        Line(from: proxy[from][.bottom], to: proxy[to][.top])
                            .stroke()
                            .foregroundColor(.secondary)
                    }
                }
            }
        }
    }
}

struct DirectionList: View {
    var items: [DirectionItem]

    var body: some View {
        List {
            ForEach(items.withPrevious(), id: \.item.id) { (item, previous) in
                HStack {
                    item.icon
                        .frame(width: 40)
                        .connect(id: item.id, to: previous?.id)

                    Text(item.text)
                    
                }
                .padding(.vertical, 5)
            }
        }
        .listStyle(.inset(alternatesRowBackgrounds: true))
        .drawConnections()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/355-1.png)

18:44 We've hardcoded the `DirectionItem.ID` type, but we could consider turning this into a generic parameter if we wanted to make it work for any type of connection we'd want to draw.

19:00 The code is now very simple; it almost fits on one screen. It's just the list of `HStack`s, in which we call `connect` on each icon. Further down the view, we draw the connections. It's also easy to move the `connect` call to another view, such as the text view. This looks a bit weird in this case, but it makes clear that we could use the new helpers to draw diagrams, for example:

![](https://d2sazdeahkz1yk.cloudfront.net/images/355-2.png)

19:21 And as we mentioned at the beginning of the episode, the advantage of propagating a single `Connection` value is that we're only drawing the connections for the lines currently onscreen. So, if we have a large list and some of these views go out of bounds and the `List` discards those views, then their lines won't get drawn, and we don't needlessly iterate over items whose frames we don't have.

20:04 Next time, we'll try to render dotted lines between the icons.
