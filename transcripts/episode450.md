00:06 Today we want support more key bindings with our token field. We already covered a few to enable selection of tokens by pressing Shift with the arrow keys. It'll be hard to complete this list, because the possible interactions we get in an `NSTextView` are endless, but we'll try to make the stuff work that we ourselves expect.

## Shift + Command

01:03 We can move the cursor one position to the left or to the right by pressing an arrow key, and we can make it jump to the beginning or end by holding Command while we press an arrow key. If we hold Shift and press an arrow key, we can change our selection one token at a time. Now, we want to make it possible to hold Shift and Command together to extend the selection to the beginning or end of the line.

02:13 In the `handleKeyPress` method, we add a new branch to the `.leftArrow` key for when both Shift and Command are held. In this case, we want to extend the current selection's length to include the first token. To achieve this, we set the selection's position to the upper bound of the current selection, and we decrease the (negative) length by this position:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .leftArrow:
            if press.modifiers.contains(.shift) {
                if press.modifiers.contains(.command) {
                    let old = selection
                    selection.location = old.upperBound
                    selection.length -= selection.location
                } else {
                    selection.length -= 1
                }
            } // ...
            return .handled
        case .rightArrow:
            // ...
        }
    }
}
```

03:55 We extend our sample tokens to include some more values so that we have more room to move around:

```swift
let sample = Array("abcdefg").map { MyToken(text: "\($0)") }
```

04:36 We're not quite there, because if we first select tokens to the right of the cursor, and then press Command-Shift-left arrow, the selection doesn't include the very first token. We should set the selection's length by inverting the selection's position:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .leftArrow:
            if press.modifiers.contains(.shift) {
                if press.modifiers.contains(.command) {
                    let old = selection
                    selection.location = old.upperBound
                    selection.length = -selection.location
                } else {
                    selection.length -= 1
                }
            } // ...
            return .handled
        case .rightArrow:
            // ...
        }
    }
}
```

06:08 That works better, so we can move on to the other direction. If we press the right arrow key with Shift and Command, we want to put the cursor at the start of the current selection, i.e. the lower bound, and set the length to the difference between the cursor position and the number of tokens:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .leftArrow:
            // ...
        case .rightArrow:
            if press.modifiers.contains(.shift) {
                if press.modifiers.contains(.command) {
                    let old = selection
                    selection.location = old.lowerBound
                    selection.length = tokens.count - selection.location
                } else {
                    selection.length += 1
                }
            } // ...
            return .handled
        default:
            return .ignored
        }
    }
}
```

06:57 We still need to add the selection's `lowerBound` property, whose value we find by normalizing the selection and returning the location:

```swift
struct TokenSelection {
    var location: Int = 0
    var length: Int = 0

    var normalized: Self {
        guard length < 0 else { return self }
        return TokenSelection(location: location + length, length: abs(length))
    }

    var lowerBound: Int {
        normalized.location
    }

    var upperBound: Int {
        normalized.location + normalized.length
    }
}
```

## Cursor Visibility

07:31 One annoying detail we notice when we move the cursor left or right is that the cursor isn't always visible when we expect it to be. It continues to blink, even when we change its position, which makes it difficult to see where it's moving to. Also, the cursor should stop blinking if we've selected one or more tokens.

08:09 We can quickly fix the latter by checking if the selection length is greater than zero before adding the insertion point to the overlay:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    // ...
    var body: some View {
        HStack(spacing: spacing) {
            let selected = state.selectedItems
            ForEach(state.tokens) { token in
                tokenView(token, selected.contains(token.id))
                    .matchedGeometryEffect(id: AnyHashable(token.id), in: namespace)
            }
        }
        .padding(.trailing, spacing)
        .matchedGeometryEffect(id: "endPosition", in: namespace)
        .overlay {
            if state.selection.length == 0 {
                InsertionPoint()
                    .offset(x: -1)
                    .frame(maxWidth: .infinity, alignment: state.insertionPointBefore == nil ? .trailing : .leading)
                    .matchedGeometryEffect(id: state.insertionPointBefore.map { AnyHashable($0) } ?? AnyHashable("endPosition") , in: namespace, isSource: false)
            }
        }
        .focusable()
        .focusEffectDisabled()
        .onKeyPress { press in
            return state.handleKeypress(press: press)
        }
        .safeAreaInset(edge: .bottom) {
            debugInfo
        }
    }
    // ...
}
```

08:40 And to make sure the cursor isn't in the middle of its blinking animation when it changes position, we use the position as the cursor view's ID. That way, the view is destroyed and recreated each time the position changes, so it starts a fresh animation cycle whenever it moves:

```swift
InsertionPoint()
    .id(state.selection.location)
```

## Deleting Tokens

09:26 Another thing we can add is deletion by responding to presses of the delete and backspace keys. The `KeyPress` type provides autocompletions for a `.delete` key and for a `.deleteForward` key. When we print a message and press the Backspace key with or without holding the Function key, we notice that we only receive the `.deleteForward` key press:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .delete:
            print("delete")
            return .ignored
        case .deleteForward:
            print("delete fw")
            return .ignored
        // ...
        }
    }
}
```

10:30 By printing out the Unicode key code and then pressing the Backspace key, we can see that we have to listen for the code `"\u{7F}"`. If we receive this code and the selection's length equals zero, we want to delete the token before the cursor, which we can only do if the cursor's position is greater than zero:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case "\u{7F}": // backspace
            if selection.location > 0, selection.length == 0 {
                tokens.remove(at: selection.location-1)
                return .handled
            }
            return .ignored
        case .deleteForward:
            print("delete fw")
            return .ignored
        // ...
        }
    }
}
```

11:55 Because the cursor's position represents an index in an array of tokens and we're deleting an element before this position, we also need to decrement the position by one. Otherwise, it'll look like the cursor moves forward when we press Backspace:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case "\u{7F}": // backspace
            if selection.location > 0, selection.length == 0 {
                tokens.remove(at: selection.location-1)
                selection.location -= 1
                return .handled
            }
            return .ignored
        case .deleteForward:
            print("delete fw")
            return .ignored
        // ...
        }
    }
}
```

12:40 Now we can also add deletion of selected tokens. We construct a range of tokens from the normalized selection's location up to its upper bound. After deleting the tokens, we set the selection's length to zero, and we set the position to the start of the previous selection:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case "\u{7F}": // backspace
            if selection.location > 0, selection.length == 0 {
                tokens.remove(at: selection.location-1)
                selection.location -= 1
            } else {
                let n = selection.normalized
                tokens.removeSubrange(n.location..<n.upperBound)
                selection.location = n.location
                selection.length = 0
            }
            return .handled
        case .deleteForward:
            print("delete fw")
            return .ignored
        // ...
        }
    }
}
```

15:07 Next, we can support the `.deleteForward` key. If we have a selection, the code is identical to that of the backspace key. And if there's no selection, we want to remove a single token after the cursor:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        // ...
        case .deleteForward:
            if selection.location < tokens.count - 1, selection.length == 0 {
                tokens.remove(at: selection.location)
            } else {
                let n = selection.normalized
                tokens.removeSubrange(n.location..<n.upperBound)
                selection.location = n.location
                selection.length = 0
            }
            return .handled
        // ...
        }
    }
}
```

16:25 It's now impossible to delete the last token, which means we've made a mistake in the if-statement — we should check that the cursor's location is less than the number of tokens, because the location indicates the index of the token directly after the cursor:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        // ...
        case .deleteForward:
            if selection.location < tokens.count, selection.length == 0 {
                tokens.remove(at: selection.location)
            } else {
                let n = selection.normalized
                tokens.removeSubrange(n.location..<n.upperBound)
                selection.location = n.location
                selection.length = 0
            }
            return .handled
        // ...
        }
    }
}
```

## Discussion

17:22 We've only covered a fraction of the possible keyboard interactions we'd expect to have with a token field. And we're not even considering the fact that key bindings are configurable by the user. Perhaps it'd be interesting to see if we could hijack the key interpretation from Cocoa and support the configured key bindings. We'd then have to handle various Objective-C selectors in our model code.

Trying to recreate all these built-in functionalities — down to the blinking speed of the cursor — makes us wonder if it's such a good idea to build a component like this ourselves. There are just so many details to get right.

18:37 What would be interesting to still see is how we could support mouse or touch events as well, so that we can select tokens by clicking (including the shift and command modifiers) or drag tokens around.
