00:06 Last week we started a drag-and-drop implementation for our token field. We can already pick up tokens and drag them around, and we're able to track the location of the drag, but we're not yet dropping.

TODO screenshot at 00:25 

01:01 We need to find the index of the token over which we're currently holding the dragged item, so that we can display an insertion point at the position where the token would be dropped. If we're between the midpoints of token C and token D, we want to drop the dragged token in between the two, and if we move to the right past D's midpoint, we want to start dropping it in the next slot. So, we need to first know the `midX` of each of the token views' frames. We'll use an anchor preference to collect these values.

## Anchor Preference

01:43 We write a preference key whose value type is a dictionary with token IDs as keys and rect anchors as values. We make the key generic over a `TokenID` type so that it can be used for any type of token. In the key's `merge` function, we merge the dictionaries from the leaf views into one:

```swift
struct TokenPreference<TokenID: Hashable>: PreferenceKey {
    static var defaultValue: [TokenID: Anchor<CGRect>] { [:] }
    static func reduce(value: inout [TokenID : Anchor<CGRect>], nextValue: () -> [TokenID : Anchor<CGRect>]) {
        value.merge(nextValue(), uniquingKeysWith: { $1 })
    }
}
```

02:40 On each token view, we call `anchorPreference` to create a bounds anchor. In the modifier's transform closure, we wrap the anchor in a dictionary with the token's ID, which is the type of value our preference key expects:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...
    var body: some View {
        HStack(spacing: spacing) {
            let selected = state.selectedItems
            ForEach(state.tokens) { token in
                tokenView(token, selected.contains(token.id))
                    .anchorPreference(key: TokenPreference<Token.ID>.self, value: .bounds, transform: { [token.id: $0] })
                    .draggable("\(token.id)")
                    .matchedGeometryEffect(id: AnyHashable(token.id), in: namespace)
            }
        }
        // ...
    }
}
```

03:16 Now we need an overlay in which we can resolve the anchors and draw an insertion point. Let's first see if we're collecting the anchors correctly:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...

    var body: some View {
        HStack(spacing: spacing) {
            // ...
        }
        .overlayPreferenceValue(TokenPreference<Token.ID>.self, { value in
            Text("\(value)")
                .font(.caption)
                .fixedSize()
                .monospaced()
            }
        })
        // ...
    }
}
```

04:17 This places a long description of the anchors dictionary over our view, so we know we can now do something with those anchors. To resolve them for the coordinate space of the token view, we need a geometry reader. Inside the geometry reader's view builder, we map over the values of the dictionary to get a dictionary of token IDs to `CGRect`s:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...
    var body: some View {
        HStack(spacing: spacing) {
            // ...
        }
        .overlayPreferenceValue(TokenPreference<Token.ID>.self, { value in
            GeometryReader { proxy in
                let frames = value.mapValues { proxy[$0] }

            }
        })
        // ...
    }
    // ...
}
```

We further drill into each rect and get the `midX` of each one so that we end up with a dictionary of IDs to corresponding center X values of the token views:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...
    var body: some View {
        HStack(spacing: spacing) {
            // ...
        }
        .overlayPreferenceValue(TokenPreference<Token.ID>.self, { value in
            GeometryReader { proxy in
                let midXs = value.mapValues { proxy[$0].midX }

            }
        })
        // ...
    }
    // ...
}
```

## Finding the Drag Location

05:31 We also need the drag location in this overlay. We can get this from our drop delegate, which keeps track of this location when the drag updates. We can make sure to also clear out this location when the drag exits the drop destination:

```swift
@Observable
class TokenDropDelegate: DropDelegate {
    var isActive = false
    var location: CGPoint?

    func dropExited(info: DropInfo) {
        isActive = false
        location = nil
    }

    func dropEntered(info: DropInfo) {
        isActive = true
    }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        location = info.location
        return .init(operation: .move)
    }

    // ...
}
```

06:05 Now we can check if we have a location before adding the geometry reader to the overlay:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...
    var body: some View {
        HStack(spacing: spacing) {
            // ...
        }
        .overlayPreferenceValue(TokenPreference<Token.ID>.self, { value in
            if let dropLoc = dropDelegate.location {
                GeometryReader { proxy in
                    let midXs = value.mapValues { proxy[$0].midX }

                }
            }
        })
        // ...
    }
    // ...
}
```

06:25 We sort the dictionary's values in ascending order, which converts the type into an array of tuples, with each tuple holding a token ID and an X value:

```swift
let midXs = value.mapValues { proxy[$0].midX }.sorted { $0.value < $1.value }
```

06:57 Now we can find the first token ID whose X is larger than the current drop location's X. This is the ID of the token before which we should insert the dragged item:

```swift
let insertBeforeID = midXs.first { $0.value > dropLoc.x }?.key
```

08:19 This ID is optional because we could be dropping the item behind the last token view, but we already wrote this logic for our insertion point. Let's extract that code into a method that generates an insertion point view, given an optional token ID before which the insertion point should be drawn:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...

    func insertionPoint(for id: Token.ID?) -> some View {
        InsertionPoint()
            .offset(x: -1)
            .frame(maxWidth: .infinity, alignment: id == nil ? .trailing : .leading)
            .matchedGeometryEffect(id: id.map { AnyHashable($0) } ?? AnyHashable("endPosition") , in: namespace, isSource: false)
    }

    // ...
}
```

10:12 We now call the method to draw the old insertion point:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...

    var body: some View {
        HStack(spacing: spacing) {
            // ...
        }
        .overlayPreferenceValue(TokenPreference<Token.ID>.self, { value in
            // ...
        })
        .padding(.trailing, spacing)
        .matchedGeometryEffect(id: "endPosition", in: namespace)
        .onDrop(of: [.plainText], delegate: dropDelegate)
        .overlay {
            if state.selection.length == 0 {
                insertionPoint(for: state.insertionPointBefore)
                    .id(state.selection.location)
            }
        }
        // ...
    }
    // ...
}
```

10:54 And also to draw the insertion point during a drop operation:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...

    var body: some View {
        HStack(spacing: spacing) {
            // ...
        }
        .overlayPreferenceValue(TokenPreference<Token.ID>.self, { value in
            if let dropLoc = dropDelegate.location {
                GeometryReader { proxy in
                    let midXs = value.mapValues { proxy[$0].midX }.sorted { $0.value < $1.value }
                    let insertBeforeID = midXs.first { $0.value > dropLoc.x }?.key
                    insertionPoint(for: insertBeforeID)
                }
            }
        })
        // ...
    }
    // ...
}
```

11:07 While we're dragging, we should hide the other insertion point:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...

    var body: some View {
        HStack(spacing: spacing) {
            // ...
        }
        // ...
        .overlay {
            if state.selection.length == 0 && !dropDelegate.isActive {
                insertionPoint(for: state.insertionPointBefore)
                    .id(state.selection.location)
            }
        }
        // ...
    }
    // ...
}
```

11:25 The insertion point shouldn't blink during a drag, so we add an `animated` parameter with a default value of `true` to the helper method:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...

    func insertionPoint(for id: Token.ID?, animated: Bool = true) -> some View {
        InsertionPoint(animated: animated)
            // ...
    }

    var body: some View {
        HStack(spacing: spacing) {
            // ...
        }
        .overlayPreferenceValue(TokenPreference<Token.ID>.self, { value in
            if let dropLoc = dropDelegate.location {
                GeometryReader { proxy in
                    // ...
                    insertionPoint(for: insertBeforeID, animated: false)
                }
            }
        })
        // ...
    }
    // ...
}
```

12:34 In the `InsertionPoint` view, we only start animating if `animated` is `true`:

```swift
struct InsertionPoint: View {
    var animated: Bool
    @State private var didAppear = false

    var body: some View {
        Color.blue
            .frame(width: 2)
            .opacity(didAppear ? 0 : 1)
            .onAppear {
                guard animated else { return }
                withAnimation(.linear(duration: 8/60).delay(0.4).repeatForever()) {
                    didAppear = true
                }
            }
    }
}
```

## Dropping

15:38 The last step is to perform a drop. The drop delegate will be called to do this, but since we want to update our view's token state, we'll need to pass a closure into the delegate:

```swift
@Observable
class TokenDropDelegate: DropDelegate {
    var isActive = false
    var location: CGPoint?

    // ...

    var performDrop_: ((DropInfo) -> ())?

    func performDrop(info: DropInfo) -> Bool {
        if let performDrop_ = performDrop_ {
            performDrop_(info)
            return true
        }
        return false
    }
}
```

17:30 We can set this closure on the delegate in an `onChange(of:)` block that executes when the computed insertion point changes in the geometry reader:

```swift
// ...
let insertBeforeID = midXs.first { $0.value > dropLoc.x }?.key
insertionPoint(for: insertBeforeID, animated: false)
    .onChange(of: insertBeforeID, initial: true) {
        dropDelegate.performDrop_ = { _ in
            print(insertBeforeID)
        }
    }
// ...
```

19:01 We reset the closure in the delegate's `dropExited` method:

```swift
@Observable
class TokenDropDelegate: DropDelegate {
    var isActive = false
    var location: CGPoint?

    func dropExited(info: DropInfo) {
        isActive = false
        location = nil
        performDrop_ = nil
    }

    // ...
}
```

19:14 When we drag a token and drop it somewhere, we see a token ID printed to the console. Now we should be able to call a `move` method on our state struct to change the order in the tokens array:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    @Binding var state: TokenFieldState<Token>
    
    @ViewBuilder var tokenView: (Token, Bool) -> TokenView
    @Namespace private var namespace
    
    @State var dropDelegate = TokenDropDelegate()
    
    // ...
    
    var body: some View {
        HStack(spacing: spacing) {
            // ...
        }
        .overlayPreferenceValue(TokenPreference<Token.ID>.self, { value in
            if let dropLoc = dropDelegate.location {
                GeometryReader { proxy in
                    let midXs = value.mapValues { proxy[$0].midX }.sorted { $0.value < $1.value }
                    let insertBeforeID = midXs.first { $0.value > dropLoc.x }?.key
                    insertionPoint(for: insertBeforeID, animated: false)
                        .onChange(of: insertBeforeID, initial: true) {
                            dropDelegate.performDrop_ = { _ in
                                state.move(toBefore: insertBeforeID)
                            }
                        }
                }
            }
        })
        // ...
    }
    // ...
}
```

20:08 We'll also need to know the ID of the token being dragged, but let's first find the index where we want to move it to. If the given ID is `nil`, we want to move the dragged item to the end, so we default to the end index of the tokens array:

```swift
struct TokenFieldState<Token: Identifiable> {
    var tokens: [Token]
    // ...

    mutating func move(toBefore: Token.ID?) {
        let ix = tokens.firstIndex { $0.id == toBefore } ?? tokens.endIndex
        print("move to before", ix)
    }

    // ...
}
```

21:17 The correct indices are printed when we drop a token in a few different places.

## Transferable Tokens

21:55 To actually make this move, we need to know which token is being dragged. Currently, we only have a string interpolation of the token's ID, which is being transferred through the drag-and-drop mechanism. If we look into the `DropInfo` value, we see that it holds an item provider from which we can retrieve the token.

22:38 To work with the item provider, we need to conform our token type to `Transferable` — types conforming to this protocol have the ability to be serialized. For the implementation, we have to provide a `transferRepresentation`. By also conforming to `Codable`, we can make use of the automatically synthesized `CodableRepresentation` of our type:

```swift
struct MyToken: Identifiable, Codable, Transferable {
    var id = UUID()
    var text: String

    static var transferRepresentation: some TransferRepresentation {
        CodableRepresentation(contentType: .plainText) // todo
    }
}
```

On a side note: we should define a custom content type for our token representation to prevent other types from being dropped into our token field, but we'll just stick with `.plainText` for now.

23:12 After we constrain the generic `Token` type of our `TokenField` to `Transferable` types, we can pass a token directly into the `draggable` modifier. Then, in the `performDrop_` closure, we can try reading out the token from the item providers in the `DropInfo` value:

```swift
struct TokenField<Token: Identifiable & Transferable, TokenView: View>: View {
    // ...
    
    var body: some View {
        HStack(spacing: spacing) {
            let selected = state.selectedItems
            ForEach(state.tokens) { token in
                tokenView(token, selected.contains(token.id))
                    // ...
                    .draggable(token)
                    // ...
            }
        }
        .overlayPreferenceValue(TokenPreference<Token.ID>.self, { value in
            if let dropLoc = dropDelegate.location {
                GeometryReader { proxy in
                    let midXs = value.mapValues { proxy[$0].midX }.sorted { $0.value < $1.value }
                    let insertBeforeID = midXs.first { $0.value > dropLoc.x }?.key
                    insertionPoint(for: insertBeforeID, animated: false)
                        .onChange(of: insertBeforeID, initial: true) {
                            dropDelegate.performDrop_ = { info in
                                info.itemProviders(for: [.plainText]).first?.loadTransferable(type: Token.self) { result in
                                    guard case let .success(item) = result else { return }
                                    state.move(item, toBefore: insertBeforeID)
                                    
                                }
                            }
                        }
                }
            }
        })
        // ...
    }
}
```

24:08 If we receive a `.success` case in the completion handler of `loadTransferable`, it means we have successfully unwrapped a token from the drop operation, and we can pass the token into our `move` method on the state struct.

25:01 In `move`, we can look up the old index of the passed-in token and move it to the new index:

```swift
struct TokenFieldState<Token: Identifiable> {
    var tokens: [Token]
    // ...

    mutating func move(_ token: Token, toBefore: Token.ID?) {
        let ix = tokens.firstIndex { $0.id == toBefore } ?? tokens.endIndex
        let oldIndex = tokens.firstIndex(where: { $0.id == token.id })!
        tokens.move(fromOffsets: [oldIndex], toOffset: ix)
    }

    // ...
}
```

25:47 And it works — we can drag tokens and drop them in other spots in the token field. It's a little tricky to drop items in the correct spot, but that should be fixable by adding some padding.

26:15 We don't use the `move(fromOffsets:toOffset)` API, defined on `MutableCollection`, very often. What's nice about it is that we don't have to worry about invalidating indices after first removing an element from the array and then inserting it at another index as a separate step.

26:56 Dropping has been quite tricky to implement. We did the hardest part off-camera: figuring out the interplay between `Transferable` and `NSItemProvider`, and hooking all of it up. And then there are all the different APIs for dragging and dropping, besides the variant with the drop delegate we're using now. But once everything’s in place, it works very well!
