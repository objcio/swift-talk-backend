00:06 Today we'll continue working on our token field. Specifically, we'd like to support some touch or mouse interactions. The first thing that comes to mind is selecting tokens by clicking with Shift, but that should be trivial to add now that we've seen how to select tokens using the keyboard (although the selection model would have to be altered to support this). We're more interested in some SwiftUI APIs we don't use every day, and those are to enable dragging and dropping individual tokens.

## Dragging

01:25 Making tokens draggable is actually very easy — we can call `draggable` on our token view, passing in the token's ID:

```swift
ForEach(state.tokens) { token in
    tokenView(token, selected.contains(token.id))
        .draggable("\(token.id)")
        // ...
}
```

The payload we pass to `draggable` determines what we can drop. Internally, the ID is useful because we'll be able to identify the corresponding token in our model. But if we wanted to drop the token view elsewhere, it'd make more sense to set the token's text as the payload. At this point, we basically have an exporting functionality for free — we can drag one of our tokens into TextEdit, for example, and we'll see the token's ID appear in our text document.

## Drop Destination

02:39 So, enabling dragging is quite straightforward. We can further customize the functionality by providing a custom view as the preview, but we're fine with the default look. What's more difficult is the dropping part, because we want to first detect where the draggable item is currently located, then find the appropriate insertion point to visualize where the token would be dropped, and eventually update the sorting of the tokens in our model.

03:09 The first step is to turn our `HStack` of tokens into a drop destination. There are a few different modifiers that do this, including the `dropDestination` modifier:

```swift
HStack(spacing: spacing) {
    let selected = state.selectedItems
    ForEach(state.tokens) { token in
        tokenView(token, selected.contains(token.id))
            .draggable("\(token.id)")
            .matchedGeometryEffect(id: AnyHashable(token.id), in: namespace)
    }
}
.padding(.trailing, spacing)
.matchedGeometryEffect(id: "endPosition", in: namespace)
.dropDestination(
    for: /* Transferable.Type */, 
    action: /* ([Transferable], CGPoint) -> Bool */, 
    isTargeted: /* (Bool) -> Void */
)
```

With this modifier, we get to provide a function that receives a `CGPoint` in our view where the item is dropped. But this isn't enough for us, because we want to display and move an insertion point while the drag is happening.

## Drop Delegate

04:09 For this reason, we chose an overload of `onDrop` that allows us to implement a delegate, which is a rare pattern for SwiftUI:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...
    var body: some View {
        HStack(spacing: spacing) {
            let selected = state.selectedItems
            ForEach(state.tokens) { token in
                tokenView(token, selected.contains(token.id))
                    .draggable("\(token.id)")
                    .matchedGeometryEffect(id: AnyHashable(token.id), in: namespace)
            }
        }
        .padding(.trailing, spacing)
        .matchedGeometryEffect(id: "endPosition", in: namespace)
        .onDrop(of: [.plainText], delegate: dropDelegate)
        // ...
    }
    // ...
}
```

04:40 We can start implementing this delegate by writing a new struct and conforming it to the `DropDelegate` protocol. The only hard requirement of this protocol is the `performDrop` method:

```swift
struct TokenDropDelegate: DropDelegate {
    func performDrop(info: DropInfo) -> Bool {
        print(info)
        return true
    }
}
```

05:07 In our view, we can now create the delegate. We imagine this might have to become an `@State` property, because the delegate will be mutated during the drag gesture, but we'll see:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...
    var dropDelegate = TokenDropDelegate()
    // ...
}
```

05:28 This works — when we pick up a token and drop it somewhere over the `HStack`, a `DropInfo` value is printed to the console. Next, let's see how can get more information about the drag gesture before the drop.

## More Delegate Methods

05:48 The `DropDelegate` protocol allows us to implement additional methods to be called when a view that's being dragged enters, moves over, or exits the drop destination. Let's add all of them and print some messages to see what we get:

```swift
struct TokenDropDelegate: DropDelegate {
    func dropExited(info: DropInfo) {
        print("exit")
    }

    func dropEntered(info: DropInfo) {
        print("entered")
    }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        print("updated", info)
        return .init(operation: .move)
    }

    func performDrop(info: DropInfo) -> Bool {
        print(info)
        return true
    }
}
```

The `dropUpdated` method needs to return an optional `DropProposal?`. We can use this to tell the system which outcome the drop will have — e.g. that the item will be copied or moved into this destination — so that it can update the cursor as a hint to the user.

07:04 There's also a method to validate a drop, which allows us to verify that the item being dropped has the expected type:

```swift
struct TokenDropDelegate: DropDelegate {
    // ...

    func validateDrop(info: DropInfo) -> Bool {
        guard info.hasItemsConforming(to: [.plainText]) else { return false }
        return true
    }
}
```

08:25 We're now getting prints when we drag a token in to and out of the `HStack`, as well as when the position inside the `HStack` changes. In `dropUpdated`, we can print out the location from the `DropInfo` to see which point is being reported to us:

```swift
struct TokenDropDelegate: DropDelegate {
    // ...
    func dropUpdated(info: DropInfo) -> DropProposal? {
        print("updated", info.location)
        return .init(operation: .move)
    }
    // ...
}
```

When we drag a token to the top-leading corner of the `HStack`, the location's coordinates go to zero. That means the location is defined in terms of the drop destination's coordinate system, which makes sense:

![](https://d2sazdeahkz1yk.cloudfront.net/images/451-1.jpg)

09:43 While a token is being dragged, we'll want to compare the location of the drag with the geometries of the token view to find the nearest insertion point. That means we'll have to measure the frames of the token views and propagate them up with the preference system. But let's first store the location of the drag in our delegate. To do so, we have to mark the methods as mutating, otherwise we get a compiler error about the struct being immutable:

```swift
struct TokenDropDelegate: DropDelegate {
    var isActive = false
    var location: CGPoint?

    mutating func dropExited(info: DropInfo) {
        isActive = false
    }

    mutating func dropEntered(info: DropInfo) {
        isActive = true
    }

    mutating func dropUpdated(info: DropInfo) -> DropProposal? {
        location = info.location
        return .init(operation: .move)
    }

    // ...
}
```

11:45 We use the delegate's `isActive` property to draw a border around our `HStack` to indicate that a token is being dragged:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...

    var dropDelegate = TokenDropDelegate()

    var spacing: CGFloat = 6

    var body: some View {
        HStack(spacing: spacing) {
            let selected = state.selectedItems
            ForEach(state.tokens) { token in
                tokenView(token, selected.contains(token.id))
                    .draggable("\(token.id)")
                    .matchedGeometryEffect(id: AnyHashable(token.id), in: namespace)
            }
        }
        .padding(.trailing, spacing)
        .matchedGeometryEffect(id: "endPosition", in: namespace)
        .border(Color.orange, width: dropDelegate.isActive ? 2 : 0)
        .onDrop(of: [.plainText], delegate: dropDelegate)
        // ...
    }
    // ...
}
```

12:15 When we try this out, the cursor shows a green "plus" symbol when we drag a token around, and the border of the `HStack` doesn't change. We might have to change our delegate property into a state property, since we're now mutating the delegate:

```swift
@State var dropDelegate = TokenDropDelegate()
```

12:35 But that doesn't fix the problem — even though our delegate is now stored in a state property so it gets persisted across view updates, it's no longer being called by SwiftUI. This is due to the fact that we made the methods mutating: a mutating method doesn't conform to a protocol method that's marked as non-mutating.

## Observable Class

13:22 Since the delegate's methods may not be mutating, we have to change the delegate from a struct into an observable class:

```swift
@Observable
class TokenDropDelegate: DropDelegate {
    var isActive = false
    var location: CGPoint?

    func dropExited(info: DropInfo) {
        isActive = false
    }

    func dropEntered(info: DropInfo) {
        isActive = true
    }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        location = info.location
        return .init(operation: .move)
    }

    func validateDrop(info: DropInfo) -> Bool {
        guard info.hasItemsConforming(to: [.plainText]) else { return false }
        return true
    }

    func performDrop(info: DropInfo) -> Bool {
        print(info)
        return true
    }
}
```

13:46 Our instance of the class is still stored in an `@State` property, and now we're getting called again and the view is updated when the delegate's properties change.

13:54 In addition to the orange border, we can also draw the location of the dragged item as a red circle:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...

    @State var dropDelegate = TokenDropDelegate()

    var spacing: CGFloat = 6

    var body: some View {
        HStack(spacing: spacing) {
            // ...
        }
        .padding(.trailing, spacing)
        .matchedGeometryEffect(id: "endPosition", in: namespace)
        .border(Color.orange, width: dropDelegate.isActive ? 2 : 0)
        .onDrop(of: [.plainText], delegate: dropDelegate)
        .overlay {
            if let loc = dropDelegate.location, dropDelegate.isActive {
                Circle()
                    .fill(.red)
                    .frame(width: 8, height: 8)
                    .position(x: loc.x, y: loc.y)

            }
        }
        // ...
    }
    // ...
}
```

The circle shows up directly underneath the cursor while the drag is happening:

![](https://d2sazdeahkz1yk.cloudfront.net/images/451-2.jpg)

15:06 We now know whether or not we're dragging a token, and we have the location of the current drag. The next steps would be to figure out the locations of the token views and to compute the insertion point — if we're dragging the item to the left of the center of token A, the insertion point should go before token A, and if we're anywhere between the middle of A and the middle of the B, the insertion point should come right in between the two items. Let's tackle that next time.
