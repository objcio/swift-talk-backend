00:06 Today, we'll add a basic form of selection to our token field. And it's quite surprising how much work it is to get this right.

00:24 Let's first pull the state out of the view and into its own structure. Currently, this just consists of a number representing the position of our insertion point. Because we'll want to put the selection logic in this state struct, we also move the array of tokens into it. That means the state struct becomes generic over a token type:

```swift
struct TokenFieldState<Token: Identifiable> {
    var tokens: [Token]
    var selection = 0
}
```

01:13 We update the view to work with a binding to `TokenFieldState`. We're using a binding instead of a state property so that we can keep access to and control the state from outside the token field:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    @Binding var state: TokenFieldState<Token>

    // ...
}
```

02:00 We move the `selectedID` property and the handling of key presses into the state struct:

```swift
struct TokenFieldState<Token: Identifiable> {
    var tokens: [Token]
    var selection = 0

    var selectedID: Token.ID? {
        guard selection < tokens.count else { return nil }
        return tokens[selection].id
    }

    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .leftArrow:
            // ...
            return .handled
        case .rightArrow:
            // ...
            return .handled
        default:
            return .ignored
        }
    }
}
```

03:33 In `ContentView`, we add a state property to store a `TokenFieldState`, and we pass a binding into the token field:

```swift
struct ContentView: View {
    @State var state = TokenFieldState(tokens: sample)
    
    var body: some View {
        TokenField(state: $state) { token in
            Text(token.text)
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(Color.blue.opacity(0.2), in: .rect(cornerRadius: 4))
        }
        .padding()
    }
}
```

## Selection Length

04:15 The next step is to change the integer state for the selection into something that can represent both a location and a length. If we look at other native apps, we can see that holding down shift while pressing the right arrow grows the selection to the right of the cursor. If we then hold shift and press the left arrow, the selection shrinks again until we pass the insertion point and make the selection grow in the other direction.

This suggests it's not enough to store a length of our selection; we also need a way to store the direction in which we're moving from the insertion point. One way of doing so is to store the length as a number that can be positive or negative, with a negative value meaning we're moving the selection to the left of the insertion point.

05:57 First, we create a new struct to represent the selection:

```swift
struct TokenSelection {
    var location: Int = 0
    var length: Int = 0
}
```

06:39 We update `TokenFieldState` to use this struct, which means we now have to write `selection.location` where we previously wrote `selection`:

```swift
struct TokenFieldState<Token: Identifiable> {
    var tokens: [Token]
    var selection = TokenSelection()

    var selectedID: Token.ID? {
        guard selection.location < tokens.count else { return nil }
        return tokens[selection.location].id
    }

    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        // ...
    }
}
```

07:15 Now that we have a way to represent a range, we can update our key press handling to modify the selection. Let's start by incrementing the selection's length by one when we receive a press of the right arrow while shift is being held:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...

    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .leftArrow:
            // ...
        case .rightArrow:
            if press.modifiers.contains(.shift) {
                selection.length += 1
            } else if press.modifiers.contains(.command) {
                selection.location = tokens.count
            } else if selection.location < tokens.count {
                selection.location += 1
            }
            return .handled
        default:
            return .ignored
        }
    }
}
```

09:05 We'll also need to take the bounds of our tokens array into account, because if, for example, the position is already at the end of the tokens, we shouldn't be able to grow the selection to the right. But let's do these kinds of checks later, when we've covered more possible mutations of the selection.

## Selected Tokens

09:54 Now that our selection can contain a range of positions, we want to show which tokens are selected. Currently, we have a computed property, `selectedID`, but that's not the right name, because it actually holds the ID of the token before which the insertion point sits. We rename the property to `insertionPointBefore`.

10:20 Then we add a new property that returns a set of IDs of the selected tokens. We have to construct this set from the selection's position and length. Since the selection's length can be a negative number, we first write a helper to convert the selection to a value whose length is always positive. If the selection's length is positive to begin with, we can return the selection as-is. But if the selection's length is negative, we move its position to the start of the selection and invert the length:

```swift
struct TokenSelection {
    var location: Int = 0
    var length: Int = 0

    var normalized: Self {
        guard length < 0 else { return self }
        return TokenSelection(location: location + length, length: abs(length))
    }
}
```

11:43 We want to iterate from the selection's position to its upper bound to build up a set of selected token IDs, so we add another helper to return the upper bound:

```swift
struct TokenSelection {
    // ...

    var upperBound: Int {
        normalized.location + normalized.length
    }
}
```

12:41 Now we can easily construct a range of token indices from the selection, iterate over the range, and collect the IDs of these tokens:

```swift
struct TokenFieldState<Token: Identifiable> {
    var tokens: [Token]
    var selection = TokenSelection()

    var insertionPointBefore: Token.ID? {
        guard selection.location < tokens.count else { return nil }
        return tokens[selection.location].id
    }

    var selectedItems: Set<Token.ID> {
        var result: Set<Token.ID> = []
        for idx in selection.normalized.location..<selection.upperBound {
            result.insert(tokens[idx].id)
        }
        return result
    }

    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        // ...
    }
}
```

13:24 We add a Boolean parameter to the token view builder so that we can highlight the selected token. Inside the view builder in `ContentView`, we make the blue background darker, and we make the text color white if the token is selected:

```swift
struct TokenField<Token: Identifiable, TokenView: View>: View {
    @Binding var state: TokenFieldState<Token>
    @ViewBuilder var tokenView: (Token, Bool) -> TokenView

    // ...

    var body: some View {
        HStack(spacing: spacing) {
            let selected = state.selectedItems
            ForEach(state.tokens) { token in
                tokenView(token, selected.contains(token.id))
                    .matchedGeometryEffect(id: AnyHashable(token.id), in: namespace)
            }
        }
        // ...
    }
}

struct ContentView: View {
    @State var state = TokenFieldState(tokens: sample)
    
    var body: some View {
        TokenField(state: $state) { token, selected in
            Text(token.text)
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .foregroundStyle(selected ? .white : .primary)
                .background(Color.blue.opacity(selected ? 0.8 : 0.2), in: .rect(cornerRadius: 4))
        }
        .padding()
    }
}
```

14:27 We can now select tokens by pressing the right arrow key while holding down Shift, and we see that the tokens are selected because they get highlighted:

![](https://d2sazdeahkz1yk.cloudfront.net/images/449-1.jpg)

14:47 We also notice that if we then press the arrow key again without holding Shift, the entire selection jumps one position to the right, which isn't the correct behavior. Whenever we move the cursor, the selection's length should reset to zero:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .leftArrow:
            // ...
        case .rightArrow:
            if press.modifiers.contains(.shift) {
                selection.length += 1
            } else if press.modifiers.contains(.command) {
                selection.location = tokens.count
                selection.length = 0
            } else if selection.location < tokens.count {
                selection.location += 1
                selection.length = 0
            }
            return .handled
        default:
            return .ignored
        }
    }
}
```

15:29 But that's not enough. Now, if we select two tokens and press the right arrow, the selection clears and the cursor moves one position to the right from the start of the selection, meaning it's now in between the two previously selected tokens. Because we're so used to how selection and cursors work, it's immediately clear when something's not behaving like we expect it to. If we move the cursor while something is selected, the cursor should move all the way to the end of the selection:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .leftArrow:
            // ...
        case .rightArrow:
            if press.modifiers.contains(.shift) {
                selection.length += 1
            } else if press.modifiers.contains(.command) {
                selection.location = tokens.count
                selection.length = 0
            } else if selection.location < tokens.count {
                if selection.length == 0 {
                    selection.location += 1
                } else {
                    selection.location = selection.upperBound
                }
                selection.length = 0
            }
            return .handled
        default:
            return .ignored
        }
    }
}
```

16:43 When we select tokens and then press the left arrow, the cursor jumps one position to the left, which is also wrong. Instead, the selection's length should be reset to zero and the cursor should move to where the selection started:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .leftArrow:
            if press.modifiers.contains(.command) {
                selection.location = 0
                selection.length = 0
            } else if selection.location > 0 {
                if selection.length == 0 {
                    selection.location -= 1
                } else {
                    selection.location = selection.normalized.location
                }
                selection.length = 0
            }
            return .handled
        case .rightArrow:
            // ...
        default:
            return .ignored
        }
    }
}
```

17:51 If Shift is held and the left arrow is pressed, we decrement the selection's length by one position:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .leftArrow:
            if press.modifiers.contains(.shift) {
                selection.length -= 1
            } else if press.modifiers.contains(.command) {
                selection.location = 0
                selection.length = 0
            } else if selection.location > 0 {
                if selection.length == 0 {
                    selection.location -= 1
                } else {
                    selection.location = selection.normalized.location
                }
                selection.length = 0
            }
            return .handled
        case .rightArrow:
            // ...
        default:
            return .ignored
        }
    }
}
```

18:29 We can now select tokens to the left of the cursor by holding down Shift and pressing the left arrow key. If we press the right arrow key with Shift, we deselect the tokens again one by one.

## Checking Bounds

18:43 Now let's check that our selection stays within bounds of the tokens array. Because there are so many cases to consider, it makes sense to do this check in a central location — we can use the `didSet` property observer for this. First, we check that the selection's position is greater than or equal to zero, and that it's less than or equal to the number of tokens. The position may be equal to the number of tokens, because the token field allows the cursor to be placed after the last token:

```swift
struct TokenFieldState<Token: Identifiable> {
    var tokens: [Token]
    var selection = TokenSelection() {
        didSet {
            selection.location = max(0, min(tokens.count, selection.location))
        }
    }

    // ...
}
```

20:17 We also have to check that the length of the selection stays within bounds. If the sum of the location and the length is less than zero — which is the case when the selection extends too far to the left — we update the length so that the selection's lower bound is equal to zero:

```swift
struct TokenFieldState<Token: Identifiable> {
    var tokens: [Token]
    var selection = TokenSelection() {
        didSet {
            selection.location = max(0, min(tokens.count, selection.location))
            if selection.location + selection.length < 0 {
                selection.length = -selection.location
            }
        }
    }

    // ...
}
```

21:17 And if the sum of the location and the length is larger than the number of tokens, we set the length to the difference between the location and the number of tokens:

```swift
struct TokenFieldState<Token: Identifiable> {
    var tokens: [Token]
    var selection = TokenSelection() {
        didSet {
            selection.location = max(0, min(tokens.count, selection.location))
            if selection.location + selection.length < 0 {
                selection.length = -selection.location
            } else if selection.location + selection.length > tokens.count {
                selection.length = tokens.count - selection.location
            }
        }
    }

    // ...
}
```

22:00 We've now made it impossible for the selection to go out of bounds, and we can't get the app to crash by moving the cursor or changing the selection's length. But we do encounter a small bug: if the cursor is to the left of the first token and we select the first two tokens, we can't seem to clear the selection by pressing the left arrow key.

22:37 Indeed, we only clear the selection if its location is larger than zero. We wrote this condition to make sure we didn't move out of bounds. We're now doing this check elsewhere, so we can get rid of the condition — and the same goes for the `.rightArrow` branch:

```swift
struct TokenFieldState<Token: Identifiable> {
    // ...
    mutating func handleKeypress(press: KeyPress) -> KeyPress.Result {
        switch press.key {
        case .leftArrow:
            if press.modifiers.contains(.shift) {
                selection.length -= 1
            } else if press.modifiers.contains(.command) {
                selection.location = 0
                selection.length = 0
            } else {
                if selection.length == 0 {
                    selection.location -= 1
                } else {
                    selection.location = selection.normalized.location
                }
                selection.length = 0
            }
            return .handled
        case .rightArrow:
            if press.modifiers.contains(.shift) {
                selection.length += 1
            } else if press.modifiers.contains(.command) {
                selection.location = tokens.count
                selection.length = 0
            } else {
                if selection.length == 0 {
                    selection.location += 1
                } else {
                    selection.location = selection.upperBound
                }
                selection.length = 0
            }
            return .handled
        default:
            return .ignored
        }
    }
}
```

## Next Time

24:29 All these tricky details make us appreciate everything we normally get for free by using built-in components like text fields. And there's much more to do — we also want to be able to select everything to the left or to the right when we hold down the Command key. We should also update the selection by clicking tokens while holding down Shift and Command. And without modifier keys, clicking or dragging should place the cursor in between tokens. Let's look at these things next time.
