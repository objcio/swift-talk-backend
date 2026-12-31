00:06 Today we'll discuss one more SwiftUI layout challenge. This challenge is a simplified version of what [Jānis proposed](https://twitter.com/janiskirsteins/status/1361340752098447369) to us: a horizontal stack view with three buttons that divide the available width equally. These buttons each have an icon and a label, and they should all hide their labels if there isn't enough space for at least one of the labels.

We could resort to a familiar strategy and measure the texts and the available space to decide if the labels should be hidden or not, but we'll do things slightly differently this time.

01:48 We've set the view up with three `HStack`s for the buttons:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            HStack {
                Image(systemName: "play.fill")
                Text("Play")
            }
            .padding()
            .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
            HStack {
                Image(systemName: "pause.fill")
                Text("Pause")
            }
            .padding()
            .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
            HStack {
                Image(systemName: "stop.fill")
                Text("Stop")
            }
            .padding()
            .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
        }
        .padding()
        .frame(maxWidth: .infinity)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/243-1.png)

01:37 Before we start working on giving the buttons equal widths, we pull out a new button view so we won't have to repeat the adjustments three times:

```swift
struct IconButton: View {
    var iconName: String
    var text: String
    var body: some View {
        HStack {
            Image(systemName: iconName)
            Text(text)
        }
        .padding()
        .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
    }
}
```

03:03 And we use this view three times to create the buttons, passing in an icon name and a label text for each one:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            IconButton(iconName: "play.fill", text: "Play")
            IconButton(iconName: "pause.fill", text: "Pause")
            IconButton(iconName: "stop.fill", text: "Stop")
        }
        .padding()
        .frame(maxWidth: .infinity)
    }
}
```

## Equal Widths

03:57 `HStack` doesn't have an API with which we can tell it to distribute the width over its children equally, so we need to use our knowledge of the layout system to get the result we want. 

04:15 To compute its layout, `HStack` divides the available width by the number of subviews it has, and it proposes this portion to the first subview. Then it subtracts the width the child reports back from the available space, and it continues with the next child, repeating this until all children have calculated their size. We talked about this in more detail in [SwiftUI Layout Explained](https://talk.objc.io/collections/swiftui-layout-explained), a series in which we reimplemented parts of the layout system.

04:49 If we can make sure that each element in the `HStack` accepts the proposed size, then they all end up having equal widths. Let's see what happens if we wrap each button in a flexible frame that can get infinitely wide:

```swift
struct IconButton: View {
    var iconName: String
    var text: String
    var body: some View {
        HStack {
            Image(systemName: iconName)
            Text(text)
        }
        .padding()
        .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
        .frame(maxWidth: .infinity)
    }
}
```

05:31 This doesn't make the button completely flexible yet; its size also depends on the content of the button. But the flexible frame will adopt the proposed width as long as the content is narrower than the proposed width.

05:44 Looking at our preview, we notice that we just made a small mistake. We applied the frame after the background modifier, causing the gray rectangle to take the size of the `HStack` and to be centered within the frame. We should reverse this and wrap the frame in the background modifier so that the gray rectangle takes the size of the frame:

```swift
struct IconButton: View {
    var iconName: String
    var text: String
    var body: some View {
        HStack {
            Image(systemName: iconName)
            Text(text)
        }
        .padding()
        .frame(maxWidth: .infinity)
        .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
    }
}
```

06:23 When we run the app and resize the window, we see that the buttons have equal widths. And if we make the window small enough, the text views truncate to fit within the proposed size. We can prevent this truncation with the `fixedSize` modifier:

```swift
struct IconButton: View {
    var iconName: String
    var text: String
    var body: some View {
        HStack {
            Image(systemName: iconName)
            Text(text)
                .fixedSize()
        }
        .padding()
        .frame(maxWidth: .infinity)
        .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
    }
}
```

06:57 Now we can only make the window as small as the size in which all three labels still fit without truncating. And in this state, we can see that the buttons no longer have equal widths: the play button is smaller than the pause button. The fixed size modifier effectively sets the button's minimum width to be its content's width, forcing the flexible frame to take on a width larger than the proposed size:

![](https://d2sazdeahkz1yk.cloudfront.net/images/243-2.png)

07:54 We want to keep the fixed size behavior so that the button labels don't get truncated. But since we want to dynamically hide the labels if needed, we also don't want the text size to dictate how small the button can get. 

We can ignore the text's minimum size by wrapping the button's content in a zero-width frame. This way, the button always accepts the proposed width, and the content is drawn out of bounds if it's actually wider than proposed:

```swift
struct IconButton: View {
    var iconName: String
    var text: String
    var body: some View {
        HStack {
            Image(systemName: iconName)
            Text(text)
                .fixedSize()
        }
        .padding()
        .frame(width: 0)
        .frame(maxWidth: .infinity)
        .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/243-3.png)

## Hiding the Label

09:28 Next, we can try to detect whether or not we're drawing out of bounds. We use a geometry reader to look at the frame of the content (including the padding) in the local coordinate space. If this frame's `minX` is less than zero, it means the view is drawn out of bounds:

```swift
struct IconButton: View {
    var iconName: String
    var text: String
    var body: some View {
        HStack {
            Image(systemName: iconName)
            Text(text)
                .fixedSize()
        }
        .padding()
        .background(GeometryReader { proxy in
            let outOfBounds = proxy.frame(in: .named("Space")).minX < 0
            outOfBounds ? Color.red : Color.clear
        })
        .frame(width: 0)
        .frame(maxWidth: .infinity)
        .coordinateSpace(name: "Space")
        .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
    }
}
```

11:50 Now the button's background turns red if it doesn't fit the proposed size:

![](https://d2sazdeahkz1yk.cloudfront.net/images/243-4.png)

12:25 We'll use this information to show or hide the button's label. If the button is being drawn out of bounds, we want to hide the label to make the contents smaller. Otherwise, the label can be included. 

13:07 Usually, we pass the measurement from a geometry reader up to the parent view as a preference. This time, we'll see if we can do this in a different way. We first pull the stack containing the icon and label out to a computed property:

```swift
struct IconButton: View {
    var iconName: String
    var text: String

    var textAndLabel: some View {
        HStack {
            Image(systemName: iconName)
            Text(text)
                .fixedSize()
        }
        .padding()
    }

    var body: some View {
        // ...
    }
}
```

13:55 Then we can add a hidden copy of this stack to the view. Inside an overlay, we measure this stack and we display a stack that contains the icon and, conditionally, the label. By putting the if statement inside the stack, we make sure that changes to the label's visibility could be animated:

```swift
struct IconButton: View {
    // ...

    var body: some View {
        textAndLabel
            .hidden()
            .overlay(GeometryReader { proxy in
                let outOfBounds = proxy.frame(in: .named("Space")).minX < 0
                HStack {
                    Image(systemName: iconName)
                    if !outOfBounds {
                        Text(text)
                            .fixedSize()
                    }
                }
                .padding()

            })
            .frame(width: 0)
            .frame(maxWidth: .infinity)
            .coordinateSpace(name: "Space")
            .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
    }
}
```

15:37 Now the label disappears if the view is too small for it, but the icon on its own isn't centered yet, so we give the `HStack` a frame that's as wide as the geometry reader, and we add a center alignment to the frame:

```swift
struct IconButton: View {
    // ...

    var body: some View {
        textAndLabel
            .hidden()
            .overlay(GeometryReader { proxy in
                let outOfBounds = proxy.frame(in: .named("Space")).minX < 0
                HStack {
                    Image(systemName: iconName)
                    if ! outOfBounds {
                        Text(text)
                            .fixedSize()
                    }
                }
                .padding()
                .frame(width: proxy.size.width, alignment: .center)

            })
            .frame(width: 0)
            .frame(maxWidth: .infinity)
            .coordinateSpace(name: "Space")
            .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/243-5.png)

## Sharing State between Buttons

17:02 Our final task is to show or hide the three labels simultaneously. As always, when we need to combine the state of multiple views, we use a preference to propagate information from the views up to a common ancestor.

17:14 The first thing we need for this is a preference key that refers to a Boolean value. The key's `reduce` method combines values using a logical OR operator, because we want to hide the labels if any of the views produces a `true` value:

```swift
struct HideLabels: PreferenceKey {
    static let defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) {
        value = value || nextValue()
    }
}
```

18:03 In the `IconButton` view, we set the local `outOfBounds` variable as a preference:

```swift
struct IconButton: View {
    var iconName: String
    var text: String
    
    var textAndLabel: some View {
        // ...
    }
    
    var body: some View {
        textAndLabel
            .hidden()
            .overlay(GeometryReader { proxy in
                let outOfBounds = proxy.frame(in: .named("Space")).minX < 0
                HStack {
                    Image(systemName: iconName)
                    if !outOfBounds {
                        Text(text)
                            .fixedSize()
                    }
                }
                .padding()
                .frame(width: proxy.size.width, alignment: .center)
                .preference(key: HideLabels.self, value: outOfBounds)
                
            })
            .frame(width: 0)
            .frame(maxWidth: .infinity)
            .coordinateSpace(name: "Space")
            .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
    }
}
```

18:29 And instead of using the same local variable in the if statement, we use a property that can be set from the outside:

```swift
struct IconButton: View {
    var iconName: String
    var text: String
    var hideLabel: Bool
    
    var textAndLabel: some View {
        // ...
    }
    
    var body: some View {
        textAndLabel
            .hidden()
            .overlay(GeometryReader { proxy in
                let outOfBounds = proxy.frame(in: .named("Space")).minX < 0
                HStack {
                    Image(systemName: iconName)
                    if !hideLabel {
                        Text(text)
                            .fixedSize()
                    }
                }
                .padding()
                .frame(width: proxy.size.width, alignment: .center)
                .preference(key: HideLabels.self, value: outOfBounds)
                
            })
            .frame(width: 0)
            .frame(maxWidth: .infinity)
            .coordinateSpace(name: "Space")
            .background(RoundedRectangle(cornerRadius: 5).fill(Color.gray))
    }
}
```

18:56 Then, in the stack of the three buttons, we get the `HideLabels` preference and store it in a state variable, and we pass it to each of the buttons:

```swift
struct ContentView: View {
    @State var hideLabels = false
    var body: some View {
        HStack {
            IconButton(iconName: "play.fill", text: "Play", hideLabel: hideLabels)
            IconButton(iconName: "pause.fill", text: "Pause", hideLabel: hideLabels)
            IconButton(iconName: "stop.fill", text: "Stop", hideLabel: hideLabels)
        }
        .padding()
        .frame(maxWidth: .infinity)
        .onPreferenceChange(HideLabels.self) { self.hideLabels = $0 }
    }
}
```

20:23 Now all three labels disappear if one of them doesn't fit:

![](https://d2sazdeahkz1yk.cloudfront.net/images/243-6.png)

## Using the Environment

20:55 Let's also take a look at how we can benefit from using the environment to pass the `hideLabels` state down the view tree. We can reuse the `HideLabels` preference key as an environment key, as it already implements the `defaultValue` property needed to conform to `EnvironmentKey`:

```swift
struct HideLabels: PreferenceKey, EnvironmentKey {
    static let defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) {
        value = value || nextValue()
    }
}
```

21:17 We add a computed property to `EnvironmentValues` that uses the environment key to get and set the value:

```swift
extension EnvironmentValues {
    var hideLabels: Bool {
        get { self[HideLabels.self] }
        set { self[HideLabels.self] = newValue }
    }
}
```

With the above property in place, `IconButton` can use a key path to get the environment value it's interested in:

```swift
struct IconButton: View {
    var iconName: String
    var text: String
    @Environment(\.hideLabels) var hideLabel
    
    // ...
}
```

21:58 Now, instead of passing the Boolean as a parameter to each view individually, we pass it to the environment once:

```swift
struct ContentView: View {
    @State var hideLabels = false
    var body: some View {
        HStack {
            IconButton(iconName: "play.fill", text: "Play")
            IconButton(iconName: "pause.fill", text: "Pause")
            IconButton(iconName: "stop.fill", text: "Stop")
        }
        .padding()
        .frame(maxWidth: .infinity)
        .environment(\.hideLabels, hideLabels)
        .onPreferenceChange(HideLabels.self) { self.hideLabels = $0 }
    }
}
```

22:23 In a project that makes heavy use of the above pattern — receiving a value via `onPreferenceChange`, storing it in a state variable, and sending it to the environment — it could be useful to pull this out to a view modifier. But in our case, that would be a lot of work for abstracting away three lines of code.
