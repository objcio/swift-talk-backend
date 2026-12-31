00:06 Today we'll finish the transitions we've been working on. We'll add the ability to open and close cards by tapping on them. And if a card is in fullscreen mode, we also want to be able to close it by pinching on it.

## Tap to Close

00:37 First, we add a button to the toolbar to quickly toggle between normal and slow animations so that we can see the transitions very clearly:

```swift
struct ContentView: View {
    // ...

    @State var slowAnimations = false
    var animation: Animation {
        Animation.default.speed(slowAnimations ? 0.2 : 1)
    }

    // ...

    var body: some View {
        ZStack {
            // ...
        }
        .padding(50)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .toolbar {
            Button("Slow Animations") {
                slowAnimations.toggle()
            }
        }
    }
}
```

01:54 Then, we want to animate the closing transition that happens after tapping the fullscreen view, but this doesn't seem to have any effect — the view still closes instantly:

```swift
if let item = currentItem, fullScreen {
    CardView(item: item)
        .matchedGeometryEffect(id: item.id, in: ns)
        .onTapGesture {
            withAnimation(animation) {
                fullScreen = false
            }
        }
        .transition(.identity)
}
```

02:21 We defined an `.identity` transition for the fullscreen view to make it appear without fading in when we're transitioning from a card view to the fullscreen view. For the transition in the other direction — where the fullscreen view goes away and the card view shows up — the card view shouldn't fade in either, so that view should also use an `.identity` transition:

```swift
HStack {
    ForEach(items) { item in
        let s = size(for: item.id)
        let shouldHide = fullScreen && currentID == item.id
        VStack {
            if !shouldHide {
                CardView(item: item)
                    .matchedGeometryEffect(id: item.id, in: ns)
                    .frame(width: s.width, height: s.height)
                    .transition(.identity)
            }
        }
        .frame(width: cardSize.width, height: cardSize.height)
        .zIndex(item.id == currentID ? 2 : 1)
        .gesture(/* ... */)
    }
}
```

03:51 But that still doesn't make the transition animated. Even worse: the opening transition is no longer animated. Somehow, the `.identity` transition not only removes the fading, but it also seems to block the frame animation of the matched geometry effect.

It's unclear to us why the `.identity` transition breaks the animation. Either our understanding of the API is wrong, or it's a bug.

04:44 Luckily, there's a trick that seems to make the transition work again — we replace `.identity` with an `.asymmetric` transition that uses `.identity` for both its insertion and removal components:

```swift
.transition(.asymmetric(insertion: .identity, removal: .identity))
```

## Tap to Open

06:08 The next step is adding a tap gesture for opening a card. To keep our code readable, we first pull the card view's magnification gesture out to a method:

```swift
struct ContentView: View {
    // ...

    func openGesture(for id: Item.ID) -> some Gesture {
        MagnificationGesture()
            .onChanged {
                currentID = id
                magnification = $0
            }
            .onEnded { _ in
                withAnimation(animation) {
                    fullScreen = true
                }
                magnification = 1
            }
    }

    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    let s = size(for: item.id)
                    let shouldHide = fullScreen && currentID == item.id
                    VStack {
                        if !shouldHide {
                            CardView(item: item)
                                .matchedGeometryEffect(id: item.id, in: ns)
                                .frame(width: s.width, height: s.height)
                                .transition(.asymmetric(insertion: .identity, removal: .identity))
                        }
                    }
                    .frame(width: cardSize.width, height: cardSize.height)
                    .zIndex(item.id == currentID ? 2 : 1)
                    .gesture(openGesture(for: item.id))
                }
            }
            // ...
        }
        // ...
    }
}
```

07:28 Then we can define the tap gesture inside this method. In the tap gesture's `onEnded` block, we have to store the tapped item's ID as the current one and set `fullScreen` to `true`. Finally, we return the result of combining the two gestures:

```swift
struct ContentView: View {
    // ...

    func openGesture(for id: Item.ID) -> some Gesture {
        let pinch = MagnificationGesture()
            .onChanged {
                currentID = id
                magnification = $0
            }
            .onEnded { _ in
                withAnimation(animation) {
                    fullScreen = true
                }
                magnification = 1
            }
        let tap = TapGesture()
            .onEnded {
                withAnimation(animation) {
                    currentID = id
                    fullScreen = true
                }
            }
        return pinch.exclusively(before: tap)
    }

    // ...
}
```

## Pinch to Close

09:03 Let's also add a pinch gesture for closing the fullscreen view. For this, we'll have to interpolate between `endSize` and `cardSize` again, but in the opposite direction as we do in the opening transition. We pull the interpolation code we wrote in `size(for:)` out to a method so that it can be used for both transitions:

```swift
func size(for id: Item.ID) -> CGSize {
    guard id == currentID else { return cardSize }
    return interpolatedSize(factor: (magnification-1)/2)
}

func interpolatedSize(factor: CGFloat) -> CGSize {
    let size = cardSize + (endSize - cardSize) * factor
    return CGSize(width: max(0, size.width), height: max(0, size.height))
}
```

10:23 To close a fullscreen view by pinching, we need to add a magnification gesture to it. Again, we pull the view's current gesture out to a method where we can composite the tap and magnification gestures:

```swift
struct ContentView: View {
    // ...

    var closingGesture: some Gesture {
        let tap = TapGesture().onEnded {
            withAnimation(animation) {
                fullScreen = false
            }
        }

        return tap
    }

    // ...

    var body: some View {
        ZStack {
            // ...
            if let item = currentItem, fullScreen {
                let size = fullScreenSize()
                CardView(item: item)
                    .matchedGeometryEffect(id: item.id, in: ns)
                    .gesture(closingGesture)
                    .transition(.asymmetric(insertion: .identity, removal: .identity))
            }
        }
        // ...
    }
}
```

11:31 We define the `pinch` gesture that sets the fullscreen state back to `false`. From this gesture, we get another magnification value that drives the interpolated size. To be safe, we don't store this value in the `magnification` state variable, which is also used for the card view. Instead, we create a separate state variable:

```swift
struct ContentView: View {
    // ...
    @State var fullScreenMagnification: CGFloat = 1
    // ...

    var closingGesture: some Gesture {
        let tap = TapGesture().onEnded {
            withAnimation(animation) {
                fullScreen = false
            }
        }
        let pinch = MagnificationGesture()
            .onChanged {
                fullScreenMagnification = $0
            }
            .onEnded { _ in
                withAnimation(animation) {
                    fullScreen = false
                }
                fullScreenMagnification = 1
            }
        return pinch.exclusively(before: tap)
    }

    // ...
}
```

12:36 Now we can use the `fullscreenMagnification` value to calculate the interpolated size for the fullscreen view. The value starts out as `1`, and it goes down as we pinch. Since we want to halve this value to slow down the transition, we need to add `1` to the magnification value so that the initial interpolation value is equal to `1`:

```swift
func fullScreenSize() -> CGSize {
    return interpolatedSize(factor: (fullScreenMagnification+1)/2)
}
```

14:33 We apply the interpolated size to the fullscreen view by wrapping the view in a fixed frame:

```swift
if let item = currentItem, fullScreen {
    let size = fullScreenSize()
    CardView(item: item)
        .matchedGeometryEffect(id: item.id, in: ns)
        .gesture(closingGesture)
        .frame(width: size.width, height: size.height)
        .transition(.asymmetric(insertion: .identity, removal: .identity))
}
```

15:15 Pinching now makes the view smaller. But when we pinch out, the view and the window quickly grow too large to fit on the screen, and the app starts to crash because of invalid dimensions.

15:33 The problem is caused by the `ZStack` automatically becoming as large as its largest item, and we're increasing the size of the fullscreen view by multiplying the stack's size with a magnification value.

16:23 We can prevent the `ZStack` from growing with the fullscreen view by wrapping the latter in a fixed frame with the same size as the stack, i.e. `endSize`:

```swift
if let item = currentItem, fullScreen {
    let size = fullScreenSize()
    CardView(item: item)
        .matchedGeometryEffect(id: item.id, in: ns)
        .gesture(closingGesture)
        .frame(width: size.width, height: size.height)
        .frame(width: endSize.width, height: endSize.height)
        .transition(.asymmetric(insertion: .identity, removal: .identity))
}
```

16:47 In this case, we've already measured `endSize` for the card view transitions, so we can easily reuse it to constrain the stack view. But in cases where we don't know the available space, we can try using a flexible frame with a maximum width and height of `.infinity`:

```swift
if let item = currentItem, fullScreen {
    let size = fullScreenSize()
    CardView(item: item)
        .matchedGeometryEffect(id: item.id, in: ns)
        .gesture(closingGesture)
        .frame(width: size.width, height: size.height)
        //.frame(width: endSize.width, height: endSize.height)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .transition(.asymmetric(insertion: .identity, removal: .identity))
}
```

17:05 Using the current values, the flexible frame will adopt any proposed size between its content's size and infinity, so it still presents the problem from before.

17:40 But by also setting a minimum width and height of zero, the frame always becomes the proposed size without considering its content's size. This prevents the `ZStack` from growing larger than the window, and this solution doesn't depend on us measuring the available space:

```swift
if let item = currentItem, fullScreen {
    let size = fullScreenSize()
    CardView(item: item)
        .matchedGeometryEffect(id: item.id, in: ns)
        .gesture(closingGesture)
        .frame(width: size.width, height: size.height)
        .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity)
        .transition(.asymmetric(insertion: .identity, removal: .identity))
}
```

18:08 We discovered this behavior of flexible frames in the [episode where we reimplement them](https://talk.objc.io/episodes/S01E229-flexible-frames).

## Adding a Threshold

19:18 We can now open and close the card by pinching or tapping, and these transitions are all animated. But we still want to add a threshold so that the transition only proceeds if we pinch farther than, say, 20 percent of the way.

19:55 In the `onEnded` block of the closing magnification gesture, we check that the magnification value is below `0.8`. Otherwise, we reset the transition within the same animation block:

```swift
var closingGesture: some Gesture {
    let tap = TapGesture().onEnded {
        withAnimation(animation) {
            fullScreen = false
        }
    }
    let pinch = MagnificationGesture()
        .onChanged {
            fullScreenMagnification = $0
        }
        .onEnded { _ in
            withAnimation(animation) {
                if fullScreenMagnification < 0.8 {
                    fullScreen = false
                } else {
                    fullScreenMagnification = 1
                }
            }
            fullScreenMagnification = 1
        }
    return pinch.exclusively(before: tap)
}
```

20:59 While trying this out, we run into an issue with the magnification gesture: if we pause a pinch and then move both fingers over the trackpad, the gesture is sometimes aborted without the `onEnded` callback being executed. This issue doesn't occur on iOS; it's specific to the Mac.

21:40 For the opening gesture, we can also check if the magnification value is large enough to transition to fullscreen, and if not, we reset the magnification to `1`:

```swift
func openGesture(for id: Item.ID) -> some Gesture {
    let pinch = MagnificationGesture()
        .onChanged {
            currentID = id
            magnification = $0
        }
        .onEnded { _ in
            withAnimation(animation) {
                if magnification > 1.5 {
                    fullScreen = true
                } else {
                    magnification = 1
                }
            }
            magnification = 1
        }
    let tap = TapGesture()
        .onEnded {
            withAnimation(animation) {
                currentID = id
                fullScreen = true
            }
        }
    return pinch.exclusively(before: tap)
}
```

## Future Refinements

22:35 Ideally, we'd use the ending velocity of the pinch gesture as the initial velocity for the animation. But the gesture's API doesn't expose this information, and we could calculate it ourselves, but we'll wait a few weeks to see if updates presented at WWDC will help us out.

23:16 Another missing piece is the ability to drag around during a pinch gesture. But we'll also wait to see if the issue with these gestures mentioned above will be solved soon before we think of ways to further refine our transitions.
