00:06 Creating smooth animations and transitions can be tricky. Today we'll have a look at how we can transition a smaller card view from one place in a view to a fullscreen view in another place. 

00:26 The matched geometry effect API allows us to transition a view from one place to another, but it's not always easy to use. In today's example, we want to combine the effect with an interactive transition using a gesture.

00:57 In the finished version of our app, we see a row of card views, and we can tap a card to open it and make it fill the entire screen. When we tap again, the view closes and returns to its smaller card size.

![](https://d2sazdeahkz1yk.cloudfront.net/images/255-1.gif)

We can also open and close the card by pinching. This is a more interactive transition: as we pinch out, the card starts to grow. If we pinch far enough and release, the card opens up completely. Otherwise, it shrinks back down.

## Building the View

01:36 Let's set up the view with a few cards and then add a pinch gesture. We create an array of `Item`s, and for each item, we add a `CardView` to the `HStack`. Then we put the `HStack` in a `ZStack` that fills the view:

```swift
struct Item: Identifiable {
    var id = UUID()
    var color = Color(hue: .random(in: 0...1), saturation: 0.9, brightness: 0.9)
}

struct ContentView: View {
    let items = (0...3).map { _ in Item() }
    
    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    CardView(item: item)
                }
            }
            Color.clear
        }
        .padding(50)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

03:23 `CardView` consists of a `Text` view with a background of a rounded rectangle that's filled with the card item's color:

```swift
struct CardView: View {
    var item: Item
    
    var body: some View {
        Text("Hello, World!")
            .padding()
            .frame(width: 80, height: 100)
            .background(
                RoundedRectangle(cornerRadius: 10)
                    .fill(item.color)
            )
    }
}
```

04:45 For the card view to become larger than the size needed by the text view, we remove the internally fixed frame and instead allow its size to be controlled from the outside:

```swift
struct CardView: View {
    var item: Item
    
    var body: some View {
        Text("Hello, World!")
            .padding()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(
                RoundedRectangle(cornerRadius: 10)
                    .fill(item.color)
            )
    }
}

struct ContentView: View {
    let items = (0...3).map { _ in Item() }
    
    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    CardView(item: item)
                        .frame(width: 80, height: 100)
                }
            }
            Color.clear
        }
        .padding(50)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

## Magnification Gesture

05:36 Next, we add a magnification gesture to the card view, and from the gesture's callback, we print out the magnification value:

```swift
struct ContentView: View {
    let items = (0...3).map { _ in Item() }
    
    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    CardView(item: item)
                        .frame(width: 80, height: 100)
                        .gesture(
                            MagnificationGesture()
                                .onChanged {
                                    print($0)
                                }
                        )
                }
            }
            Color.clear
        }
        .padding(50)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

06:29 When we pinch on a card, we see that the magnification value starts at `1`, and from there, it goes up and down with the pinch gesture.

06:41 We store the magnification value in a state variable, and we use it in a scale effect applied to the card view:

```swift
struct ContentView: View {
    let items = (0...3).map { _ in Item() }
    @State var magnification: CGFloat = 1
    
    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    CardView(item: item)
                        .frame(width: 80, height: 100)
                        .scaleEffect(magnification)
                        .gesture(
                            MagnificationGesture()
                                .onChanged {
                                    magnification = $0
                                }
                        )
                }
            }
            Color.clear
        }
        .padding(50)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

07:18 But now all cards scale together. We could pull the pinch gesture and the scale effect out to a separate view to give each card its own magnification state. But it's quicker to store the ID of the card we're currently pinching and scale only that card:

```swift
struct ContentView: View {
    let items = (0...3).map { _ in Item() }
    @State var magnification: CGFloat = 1
    @State var currentID: Item.ID? = nil

    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    CardView(item: item)
                        .frame(width: 80, height: 100)
                        .scaleEffect(currentID == item.id ? magnification : 1)
                        .gesture(
                            MagnificationGesture()
                                .onChanged {
                                    currentID = item.id
                                    magnification = $0
                                }
                        )
                }
            }
            Color.clear
        }
        .padding(50)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

## Animating to Fullscreen

08:46 We're starting to open a card and transition it into a fullscreen view. But rather than using a scale effect, we should modify the card's frame so that we can adopt the aspect ratio of the app's root view. For that, we need to know the current size of the view, and we measure this — like we've done many times before — using a geometry reader and a preference key:

```swift
struct SizeKey: PreferenceKey {
    static var defaultValue: CGSize?
    static func reduce(value: inout CGSize?, nextValue: () -> CGSize?) {
        value = value ?? nextValue()
    }
}

extension View {
    func measure() -> some View {
        background(GeometryReader { proxy in
            Color.clear.preference(key: SizeKey.self, value: proxy.size)
        })
    }
}

struct ContentView: View {
    let items = (0...3).map { _ in Item() }
    @State var magnification: CGFloat = 1
    @State var currentID: Item.ID? = nil
    @State var endSize: CGSize = .zero

    var body: some View {
        ZStack {
            HStack {
                // ...
            }
            Color.clear.measure().onPreferenceChange(SizeKey.self, perform: { value in
                endSize = value ?? .zero
            })
        }
        .padding(50)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

11:03 Now we need a way to interpolate between the card's default size of 80 by 100 points and its size when it's opened to fullscreen. We write a function that returns the size for a given card. If this is a different card than the one being pinched, we return the normal `cardSize`. Otherwise, we use the `magnification` value to interpolate between `cardSize` and `endSize`:

```swift
struct ContentView: View {
    let items = (0...3).map { _ in Item() }
    @State var magnification: CGFloat = 1
    @State var currentID: Item.ID? = nil
    @State var endSize: CGSize = .zero
    let cardSize = CGSize(width: 80, height: 100)
    
    var factor: CGFloat {
        (magnification-1)/2
    }
    
    func size(for id: Item.ID) -> CGSize {
        guard id == currentID else { return cardSize }
        let size = cardSize + (endSize - cardSize) * factor
        return size
    }

    // ...
}
```

13:57 To make the addition, subtraction, and multiplication operators work for `CGSize`, we copy the required overloads into our project.

14:39 And we apply the calculated size to the card view's frame:

```swift
struct ContentView: View {
    // ...

    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    let s = size(for: item.id)
                    CardView(item: item)
                        .frame(width: s.width, height: s.height)
                        .gesture(
                            MagnificationGesture()
                                .onChanged {
                                    currentID = item.id
                                    magnification = $0
                                }
                        )
                }
            }
            // ...
        }
        // ...
    }
}
```

15:17 Since we don't want the surrounding `HStack` to grow and shrink along with the pinched card, we wrap the card in a fixed frame with the default card size. This fixed frame makes sure that the card's spot in the `HStack` stays there while we change the inner frame's size:

```swift
struct ContentView: View {
    // ...

    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    let s = size(for: item.id)
                    CardView(item: item)
                        .frame(width: s.width, height: s.height)
                        .frame(width: cardSize.width, height: cardSize.height)
                        .gesture(
                            MagnificationGesture()
                                .onChanged {
                                    currentID = item.id
                                    magnification = $0
                                }
                        )
                }
            }
            // ...
        }
        // ...
    }
}
```

16:13 When we try this out, we get some warnings about setting invalid frames:

```
[SwiftUI] Invalid frame dimension (negative or non-finite).
```

16:51 That's easily fixed by making sure we never return a `CGSize` with negative values:

```swift
func size(for id: Item.ID) -> CGSize {
    guard id == currentID else { return cardSize }
    let size = cardSize + (endSize - cardSize) * factor
    return CGSize(width: max(0, size.width), height: max(0, size.height))
}
```

17:43 And we also have to take care of the way the cards are layered over each other. The card that's being pinched should appear over the other cards, so we give that card a higher z-index than the others:

```swift
struct ContentView: View {
    // ...

    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    let s = size(for: item.id)
                    CardView(item: item)
                        .frame(width: s.width, height: s.height)
                        .frame(width: cardSize.width, height: cardSize.height)
                        .zIndex(item.id == currentID ? 2 : 1)
                        .gesture(
                            MagnificationGesture()
                                .onChanged {
                                    currentID = item.id
                                    magnification = $0
                                }
                        )
                }
            }
            // ...
        }
        // ...
    }
}
```

## Transition to Fullscreen

18:55 Next, we want to add a transition between the pinched card view and its fullscreen version. We could try to update the card view's frame to the fullscreen size, but it's easier to have a separate view in the `ZStack` as the large, opened version of the card, and to use a matched geometry effect to animate between the two.

19:20 In the `onEnded` callback of the magnification gesture, we flip a `fullScreen` property to `true`. Later, we can add a check to only do this if the magnification value is above a certain threshold:

```swift
struct ContentView: View {
    let items = (0...3).map { _ in Item() }
    @State var magnification: CGFloat = 1
    @State var currentID: Item.ID? = nil
    @State var endSize: CGSize = .zero
    @State var fullScreen = false
    // ...
    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    let s = size(for: item.id)
                    CardView(item: item)
                        .frame(width: s.width, height: s.height)
                        .frame(width: cardSize.width, height: cardSize.height)
                        .zIndex(item.id == currentID ? 2 : 1)
                        .gesture(
                            MagnificationGesture()
                                .onChanged {
                                    currentID = item.id
                                    magnification = $0
                                }
                                .onEnded { _ in
                                    fullScreen = true
                                }
                        )
                }
            }
            // ...
        }
        // ...
    }
}
```

20:03 If `fullScreen` is `true` and we have a current item, we add another card view to the `ZStack`, which automatically fills up the available space. We also add a tap gesture to get out of the fullscreen state again:

```swift
struct ContentView: View {
    let items = (0...3).map { _ in Item() }
    @State var magnification: CGFloat = 1
    @State var currentID: Item.ID? = nil
    @State var endSize: CGSize = .zero
    @State var fullScreen = false
    let cardSize = CGSize(width: 80, height: 100)
    
    var currentItem: Item? {
        items.first { $0.id == currentID }
    }
    
    var factor: CGFloat {
        (magnification-1)/2
    }
    
    func size(for id: Item.ID) -> CGSize {
        guard id == currentID else { return cardSize }
        let size = cardSize + (endSize - cardSize) * factor
        return CGSize(width: max(0, size.width), height: max(0, size.height))
    }
    
    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    let s = size(for: item.id)
                    CardView(item: item)
                        .frame(width: s.width, height: s.height)
                        .frame(width: cardSize.width, height: cardSize.height)
                        .zIndex(item.id == currentID ? 2 : 1)
                        .gesture(
                            MagnificationGesture()
                                .onChanged {
                                    currentID = item.id
                                    magnification = $0
                                }
                                .onEnded { _ in
                                    fullScreen = true
                                }
                        )
                }
            }
            Color.clear.measure().onPreferenceChange(SizeKey.self, perform: { value in
                endSize = value ?? .zero
            })
            if let item = currentItem, fullScreen {
                CardView(item: item)
                    .onTapGesture {
                        fullScreen = false
                    }
            }
        }
        .padding(50)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

21:28 When the fullscreen view disappears after tapping, the card view underneath becomes visible again, and we see that it still uses the stored magnification factor. We should reset this factor to `1` when we switch to fullscreen:

```swift
MagnificationGesture()
    .onChanged {
        currentID = item.id
        magnification = $0
    }
    .onEnded { _ in
        fullScreen = true
        magnification = 1
    }
```

## Matched Geometry Effect

21:43 The next step is applying a matched geometry effect to animate between the pinched card view and the fullscreen card view. For the API to work well, we should apply it as close to the view as possible:

```swift
struct ContentView: View {
    // ...
    
    @Namespace var ns
    
    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    let s = size(for: item.id)
                    CardView(item: item)
                        .matchedGeometryEffect(id: item.id, in: ns)
                        .frame(width: s.width, height: s.height)
                        .frame(width: cardSize.width, height: cardSize.height)
                        .zIndex(item.id == currentID ? 2 : 1)
                        .gesture(
                            MagnificationGesture()
                                .onChanged {
                                    currentID = item.id
                                    magnification = $0
                                }
                                .onEnded { _ in
                                    fullScreen = true
                                    magnification = 1
                                }
                        )
                }
            }
            // ...
        }
        // ...
    }
}
```

22:33 The counterpart of the matched geometry effect goes on the fullscreen view:

```swift
struct ContentView: View {
    // ...
    
    var body: some View {
        ZStack {
            // ...
            if let item = currentItem, fullScreen {
                CardView(item: item)
                    .matchedGeometryEffect(id: item.id, in: ns)
                    .onTapGesture {
                        fullScreen = false
                    }
            }
        }
        .padding(50)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

22:41 Running this, we get an error stating that multiple views in a matched geometry group have `isSource: true` and that results are undefined. Every matched geometry effect instance has this parameter, and by default, it's set to `true`. 

23:00 We can see what happens if we set the `isSource` parameter of the fullscreen view's effect to `false`:

```swift
CardView(item: item)
    .matchedGeometryEffect(id: item.id, in: ns, isSource: false)
```

Now the fullscreen view takes on the geometry of the smaller card view, since that's marked as the source for the matched geometry effect. So let's turn it around and set `isSource` to `false` on the smaller card view's effect.

23:44 By wrapping the mutation of `fullScreen` in a `withAnimation` block, the matched geometry effect is executed over time. And to better see what's going on, we define an extra slow animation:

```swift
struct ContentView: View {
    // ...
    
    var animation: Animation = .easeInOut(duration: 10)
    
    var body: some View {
        ZStack {
            HStack {
                ForEach(items) { item in
                    let s = size(for: item.id)
                    CardView(item: item)
                        // ...
                        .gesture(
                            MagnificationGesture()
                                .onChanged {
                                    currentID = item.id
                                    magnification = $0
                                }
                                .onEnded { _ in
                                    withAnimation(animation) {
                                        fullScreen = true
                                    }
                                    magnification = 1
                                }
                        )
                }
            }
            // ...
        }
        // ...
    }
}
```

24:04 This almost works, but not quite. During the animation, we see that the pinched view moves toward the fullscreen view as it fades out, which is what we expect. But the fullscreen view is already at its final location and size as soon as it appears, instead of moving there from the pinched view's location and size.

24:36 Because we've set `isSource` to `false`, the fullscreen view doesn't have a source to start its transition from. Another way of making sure there's only one source is to remove the pinched card view when we transition to fullscreen, and to reinsert it when we switch back:

```swift
struct ContentView: View {
    // ...
    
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
                        }
                    }
                    .frame(width: cardSize.width, height: cardSize.height)
                    .zIndex(item.id == currentID ? 2 : 1)
                    .gesture(
                        MagnificationGesture()
                            .onChanged {
                                currentID = item.id
                                magnification = $0
                            }
                            .onEnded { _ in
                                withAnimation(animation) {
                                    fullScreen = true
                                }
                                magnification = 1
                            }
                    )
                }
            }
            // ...
        }
        // ...
    }
}
```

26:50 That makes the matched geometry effect work, but we're not happy with the way the two views crossfade. As the old view fades out and the new one fades in, the opacity values of the two views don't always add up to `1`, which results in a semi-transparent card view during the transition.

27:42 By giving the fullscreen view an `.identity` transition, we opt out of the default fade and the view becomes visible instantly:

```swift
if let item = currentItem, fullScreen {
    CardView(item: item)
        .matchedGeometryEffect(id: item.id, in: ns)
        .onTapGesture {
            fullScreen = false
        }
        .transition(.identity)
}
```

## Missing Pieces

28:57 It'd be nice if we could soften the transition from the magnification gesture to the matched geometry effect. But that would be a lot of work because the gesture doesn't provide us with any information about the velocity of the pinch gesture.

29:21 In another episode, we want to make it possible to close the fullscreen view by pinching, and to add a threshold so the transition only happens if we pinch out far enough. We also want to open and close a card view by tapping on it.
