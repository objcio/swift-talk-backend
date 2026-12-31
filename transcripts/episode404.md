00:06 Last week, we looked at three different ways to build our animated picker. The one using a matched geometry effect turned out to be the perfect solution for us, but we’d like to explore three more ways, all of which leverage the preference system.

00:28 Preferences, we suspect, are also used under the hood by the matched geometry effect. They enable us to propagate values up the view tree to a common ancestor, e.g. the `Picker` view. From there, we can propagate the value back down to the part where we need the geometry information, e.g. the underline that draws itself in the frame of the selected item. Let's look at how we can implement this.

## Propagating a Preference

00:58 The first thing we need is a preference key for the selected item's frame. The key's `defaultValue` lets us define the type of value we want to propagate. Since we only want to propagate the frame of the selected item, we can use an optional frame, `CGRect?`. In the key's `reduce` method, we take the first non-`nil` value from the view tree:

```swift
struct SelectedItemKey: PreferenceKey {
    static var defaultValue: CGRect? = nil
    static func reduce(value: inout CGRect?, nextValue: () -> CGRect?) {
        value = value ?? nextValue()
    }
}
```

01:25 Instead of calling `matchedGeometryEffect`, we now have to measure the picker items. We do this in the usual way of creating an overlay, adding a geometry reader, taking the view's frame from the geometry proxy, and setting it as a preference on a `Color.clear` view:

```swift
struct Picker: View {
    @State private var selection: UUID?
    var items = ["Inbox", "Sent", "Archive"].map { Item(title: $0) }
    
    var body: some View {
        let selectedItem = selection ?? items[0].id
        HStack {
            ForEach(items) { item in
                Button(item.title) {
                    selection = item.id
                }
                .padding(.bottom, 4)
                .overlay {
                    GeometryReader { proxy in
                        Color.clear
                            .preference(key: SelectedItemKey.self, value: proxy.frame(in: .global))
                    }
                }
            }
        }
        // ...
    }
}
```

When we get the frame from the proxy, we have to specify the coordinate space in which the frame should be defined. Because we want to use this frame at another point in the view tree, we should choose a common frame of reference for both the picker item and the line overlay, so we go for the global coordinate space.

02:08 Instead of calling `onPreferenceChange` to store the value in a state property and then using that property in an overlay, we can do all of it at once by calling `overlayPreferenceValue` with a closure that receives the preference value — i.e. the optional frame — and that returns a view:

```swift
struct Picker: View {
    @State private var selection: UUID?
    var items = ["Inbox", "Sent", "Archive"].map { Item(title: $0) }
    
    var body: some View {
        let selectedItem = selection ?? items[0].id
        HStack {
            // ...
        }
        .overlayPreferenceValue(SelectedItemKey.self, { value in
            

        })
        .buttonStyle(.plain)
        .animation(.default, value: selectedItem)
    }
}
```

02:54 Inside the overlay, we take the width of the received frame, and we use it to specify the width of the line:

```swift
struct Picker: View {
    @State private var selection: UUID?
    var items = ["Inbox", "Sent", "Archive"].map { Item(title: $0) }
    
    var body: some View {
        let selectedItem = selection ?? items[0].id
        HStack {
            // ...
        }
        .overlayPreferenceValue(SelectedItemKey.self, { value in
            if let rect = value {
                Color.accentColor
                    .frame(width: rect.width, height: 1)
                    .frame(maxHeight: .infinity, alignment: .bottom)
            }
        })
        .buttonStyle(.plain)
        .animation(.default, value: selectedItem)
    }
}
```

03:20 We're not yet seeing the correct width because we're propagating the frame of all picker items, but we should do this for the selected item only. So we add a condition around the geometry reader:

```swift
struct Picker: View {
    @State private var selection: UUID?
    var items = ["Inbox", "Sent", "Archive"].map { Item(title: $0) }
    
    var body: some View {
        let selectedItem = selection ?? items[0].id
        HStack {
            ForEach(items) { item in
                Button(item.title) {
                    selection = item.id
                }
                .padding(.bottom, 4)
                .overlay {
                    if selectedItem == item.id {
                        GeometryReader { proxy in
                            Color.clear
                                .preference(key: SelectedItemKey.self, value: proxy.frame(in: .global))
                        }
                    }
                }
            }
        }
        .overlayPreferenceValue(SelectedItemKey.self, { value in
            // ...
        })
        .buttonStyle(.plain)
        .animation(.default, value: selectedItem)
    }
}
```

03:52 Now we can see the width of the line changing as we tap the different picker items.

04:09 Next, we have to position the line horizontally. We use another geometry reader in the overlay to measure the overlay's frame, which matches the frame of the `HStack`. By subtracting the minimum X values from the overlay's frame and the selected picker item's frame, we find the line's X position in the overlay:

```swift
struct Picker: View {
    @State private var selection: UUID?
    var items = ["Inbox", "Sent", "Archive"].map { Item(title: $0) }
    
    var body: some View {
        let selectedItem = selection ?? items[0].id
        HStack {
            // ...
        }
        .overlayPreferenceValue(SelectedItemKey.self, { value in
            if let rect = value {
                GeometryReader { proxy in
                    let selfFrame = proxy.frame(in: .global)
                    let offset = rect.minX - selfFrame.minX
                    Color.accentColor
                        .frame(width: rect.width, height: 1)
                }
            }
        })
        .buttonStyle(.plain)
        .animation(.default, value: selectedItem)
    }
}
```

06:03 The content view of the geometry reader is top-leading-aligned, which places the line at the top of the picker instead of at the bottom. Regardless, we can already place the line at the correct X position by applying the calculated offset:

```swift
Color.accentColor
    .frame(width: rect.width, height: 1)
    .offset(x: offset)
```

06:32 Alternatively, we can position the line by setting a padding on the leading edge:

```swift
Color.accentColor
    .frame(width: rect.width, height: 1)
    .padding(.leading, offset)
```

06:41 A modified alignment guide would also work. These are all different techniques to position a view, but in this particular example, they all have the exact same result.

06:49 To fix the vertical position of the line, we give the geometry reader a height of one point, and we change the alignment of the overlay to `.bottom`:

```swift
struct Picker: View {
    @State private var selection: UUID?
    var items = ["Inbox", "Sent", "Archive"].map { Item(title: $0) }
    
    var body: some View {
        let selectedItem = selection ?? items[0].id
        HStack {
            // ...
        }
        .overlayPreferenceValue(SelectedItemKey.self, alignment: .bottom, { value in
            if let rect = value {
                GeometryReader { proxy in
                    let selfFrame = proxy.frame(in: .global)
                    let offset = rect.minX - selfFrame.minX
                    Color.accentColor
                        .frame(width: rect.width)
                        .padding(.leading, offset)
                }
                .frame(height: 1)
            }
        })
        .buttonStyle(.plain)
        .animation(.default, value: selectedItem)
    }
}
```

## Using a Named Coordinate Space

07:32 The picker now works exactly as it did when we used the matched geometry effect. And we can still simplify our code by defining a coordinate space on the `HStack`:

```swift
struct Picker: View {
    @State private var selection: UUID?
    var items = ["Inbox", "Sent", "Archive"].map { Item(title: $0) }
    
    var body: some View {
        let selectedItem = selection ?? items[0].id
        HStack {
            ForEach(items) { item in
                Button(item.title) {
                    selection = item.id
                }
                .padding(.bottom, 4)
                .overlay {
                    if selectedItem == item.id {
                        GeometryReader { proxy in
                            Color.clear
                                .preference(key: SelectedItemKey.self, value: proxy.frame(in: .named("picker")))
                        }
                    }
                }
            }
        }
        .coordinateSpace(.named("picker"))
        .overlayPreferenceValue(SelectedItemKey.self, alignment: .bottom, { value in
            // ...
        })
        .buttonStyle(.plain)
        .animation(.default, value: selectedItem)
    }
}
```

08:14 Now we can get rid of the offset calculation, because the frame is already defined in the correct coordinate space, and we can directly use the frame's `minX` to position the line:

```swift
struct Picker: View {
    @State private var selection: UUID?
    var items = ["Inbox", "Sent", "Archive"].map { Item(title: $0) }
    
    var body: some View {
        let selectedItem = selection ?? items[0].id
        HStack {
            // ...
        }
        .coordinateSpace(.named("picker"))
        .overlayPreferenceValue(SelectedItemKey.self, alignment: .bottom, { value in
            if let rect = value {
                GeometryReader { proxy in
                    Color.accentColor
                        .frame(width: rect.width)
                        .padding(.leading, rect.minX)
                }
                .frame(height: 1)
            }
        })
        .buttonStyle(.plain)
        .animation(.default, value: selectedItem)
    }
}
```

## Propagating an Anchor

08:53 We can also make use of an anchor to communicate the geometry of the selected item to the underline. Anchors make coordinate transformations between different parts of the view tree very easy, and they eliminate the need to manually measure source views using geometry readers.

09:32 To do this, we first have to change our preference key's value type from a `CGRect?` to an `Anchor<CGRect>?`:

```swift
struct SelectedItemKey: PreferenceKey {
    static var defaultValue: Anchor<CGRect>? = nil
    static func reduce(value: inout Value, nextValue: () -> Value) {
        value = value ?? nextValue()
    }
}
```

10:02 Then, instead of creating an overlay with a geometry reader and manually setting a preference, we call `anchorPreference`. This helper takes a preference key, a specification of the geometry value we're interested in, and a `transform` function. 

The code completion shows us the various points and rects we can choose as the geometry value, and one of those is the view's `.bounds`, which gives us an `Anchor<CGRect>`. 

In the `transform` function, we receive the anchor, and we have to transform it into the type of value our preference key expects. To make the anchor optional, we return the anchor if the current item is the selected one. Otherwise, we return `nil`:

```swift
struct Picker: View {
    @State private var selection: UUID?
    var items = ["Inbox", "Sent", "Archive"].map { Item(title: $0) }

    var body: some View {
        let selectedItem = selection ?? items[0].id
        HStack {
            ForEach(items) { item in
                Button(item.title) {
                    selection = item.id
                }
                .padding(.bottom, 4)
                .anchorPreference(key: SelectedItemKey.self, value: .bounds, transform: { anchor in
                    selectedItem == item.id ? anchor : nil
                })
            }
        }
        .overlayPreferenceValue(SelectedItemKey.self, alignment: .bottom, { value in
            // ...
        })
        .buttonStyle(.plain)
        .animation(.default, value: selectedItem)
    }
}
```

11:22 We check if we have a non-`nil` anchor in the picker's overlay. If we do, we use the geometry reader to resolve the anchor, and we apply the resulting frame's `width` and `minX` position to the underline:

```swift
struct Picker: View {
    @State private var selection: UUID?
    var items = ["Inbox", "Sent", "Archive"].map { Item(title: $0) }

    var body: some View {
        let selectedItem = selection ?? items[0].id
        HStack {
            // ...
        }
        .overlayPreferenceValue(SelectedItemKey.self, alignment: .bottom, { value in
            if let anchor = value {
                GeometryReader { proxy in
                    let rect = proxy[anchor]
                    Color.accentColor
                        .frame(width: rect.width)
                        .padding(.leading, rect.minX)
                }
                .frame(height: 1)
            }
        })
        .buttonStyle(.plain)
        .animation(.default, value: selectedItem)
    }
}
```

## Discussion

12:16 Out of the six implementations we discussed, we prefer the one that uses a matched geometry effect because it eliminates the need for measuring views, propagating values, and converting between coordinate spaces. A preference might give us more freedom to do whatever we want with the measured geometry value, but for this particular use case, we don't really need to do anything other than make two views match their frames.

12:49 Before really understanding the matched geometry effect — we used to think it was just meant for hero transitions — we probably preferred working with anchors and preferences, because they make it clear and explicit what we're trying to do. The matched geometry effect hides away a lot of infrastructure, thus simplifying our code. But to people unfamiliar with the abstraction, it can feel quite magical.

13:27 In any case, it's been very insightful to see the various ways — some more general and powerful, others more limited and succinct — of building a control like our picker. It goes to show that there are lots of ways of doing things in SwiftUI.
