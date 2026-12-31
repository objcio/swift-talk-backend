00:06 In our SwiftUI workshops, we work with a Mac app that contains documentation, interactive code samples, and exercises. We usually focus on iOS apps in those workshops, and we often want to show live examples of iOS views inside the Mac app. Rather than displaying the view in a simple rectangle, it'd be cool to frame it in a phone bezel, just like Simulator does.

![](https://d2sazdeahkz1yk.cloudfront.net/images/325-1.png)

00:54 The device frame should respect safe area insets so that the content view doesn't overlap with the top bar or the home indicator, and so that the content scrolls correctly underneath the non-safe areas. It'll be interesting to see how to achieve this, as well as how to get other details — like drawing the notch — right. Ideally, we'd also implement a `NavigationView`, but that might be part of a future expansion.

## Phone Frame

02:28 When we create a preview for a macOS target, Xcode shows the view in a simple rectangular frame. But if we choose an iOS device as the target, the preview is laid out inside an iPhone bezel. This is what we want to replicate in our macOS app:

![](https://d2sazdeahkz1yk.cloudfront.net/images/325-2.png)

03:00 As the first step, we can create a frame with the viewport size of an iPhone 13:

```swift
struct ContentView: View {
    var body: some View {
        VStack {
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundColor(.accentColor)
            Text("Hello, world!")
        }
        .frame(width: 390, height: 844)
    }
}
```

03:25 Rather than building everything into `ContentView`, we pull the fixed frame out to a new view modifier that can wrap any view in a phone frame. This modifier takes a `Device` as a parameter, and we define an iPhone 13 specification that can be used for that parameter:

```swift
struct Device {
    var size: CGSize

    static let iPhone13 = Device(size: .init(width: 390, height: 844))
}

struct PhoneModifier: ViewModifier {
    var device: Device

    func body(content: Content) -> some View {
        content
            .frame(width: device.size.width, height: device.size.height)
    }
}

struct ContentView: View {
    var body: some View {
        VStack {
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundColor(.accentColor)
            Text("Hello, world!")
        }
        .modifier(PhoneModifier(device: .iPhone13))
    }
}
```

04:52 We want the phone to be in light mode by default, rather than inheriting the color scheme from the Mac running the app. So we add a color scheme property to the view modifier, and we apply both the dynamic `background` color and the color scheme to the content view. By exposing the color scheme as a property with a default value, we don't need to specify the appearance each time, but we can if we want to deviate from the default:

```swift
struct PhoneModifier: ViewModifier {
    var device: Device
    var colorScheme: ColorScheme = .light

    func body(content: Content) -> some View {
        content
            .frame(width: device.size.width, height: device.size.height)
            .background(.background)
            .colorScheme(colorScheme)
    }
}
```

## Bezel

06:21 Next, we want to start drawing the phone's shape. We define the device's shape —  a rounded rectangle with the continuous style, a [squircle](https://en.wikipedia.org/wiki/Squircle) — in a property, and we clip the view to this shape:

```swift
struct PhoneModifier: ViewModifier {
    var device: Device
    var colorScheme: ColorScheme = .light

    var deviceShape: RoundedRectangle {
        RoundedRectangle(cornerRadius: 40, style: .continuous)
    }

    func body(content: Content) -> some View {
        content
            .frame(width: device.size.width, height: device.size.height)
            .background(.background)
            .clipShape(deviceShape)
            .colorScheme(colorScheme)
    }
}
```

07:23 We're now already clipping the corners of the view, but we also want to draw a device bezel. Since the bezel width differs from device to device, we define it as a property of `Device`:

```swift
struct Device {
    var size: CGSize
    var bezelWidth: CGFloat = 10

    static let iPhone13 = Device(size: .init(width: 390, height: 844))
}
```

07:55 We want to draw the bezel in an overlay, but without covering any of the white content view. So we add padding around the clip shape, and in the overlay, we stroke the border of the device shape:

```swift
struct PhoneModifier: ViewModifier {
    var device: Device
    var colorScheme: ColorScheme = .light

    var deviceShape: RoundedRectangle {
        RoundedRectangle(cornerRadius: 40, style: .continuous)
    }

    func body(content: Content) -> some View {
        content
            .frame(width: device.size.width, height: device.size.height)
            .background(.background)
            .clipShape(deviceShape)
            .padding(device.bezelWidth)
            .overlay {
                deviceShape.strokeBorder(.black, lineWidth: device.bezelWidth)
            }
            .colorScheme(colorScheme)
    }
}
```

To better see what's going on, we also add some padding around the phone frame, and we set a blue background on `ContentView`:

```swift
struct ContentView: View {
    var body: some View {
        VStack {
            Image(systemName: "globe")
                .imageScale(.large)
                .foregroundColor(.accentColor)
            Text("Hello, world!")
        }
        .modifier(PhoneModifier(device: .iPhone13))
        .padding()
        .background(.blue)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/325-3.png)

10:18 The padding creates a mismatch between the corners of the bezel and those of the clip shape: there are gaps inside the bezel because the corners use an equal radius while not being aligned. When we put the padding outside the overlay, the bezel moves into the content area of the phone screen:

![](https://d2sazdeahkz1yk.cloudfront.net/images/325-4.png)

10:47 If we replace `strokeBorder` with `stroke`, the bezel is centered on the edge of the frame, meaning half the stroke is inside the screen, and half is outside:

![](https://d2sazdeahkz1yk.cloudfront.net/images/325-5.png)

11:00 But we don't want the stroke to cover any part of the content. We can get this right by negatively insetting the device shape path by half the bezel width. Now, the bezel is drawn outside the content area, and the corners of the bezel and the clip shape finally line up. And thanks to the outer padding, the view doesn't draw out of bounds, so we're able to align the phone to other views in our app:

```swift
struct PhoneModifier: ViewModifier {
    var device: Device
    var colorScheme: ColorScheme = .light

    var deviceShape: RoundedRectangle {
        RoundedRectangle(cornerRadius: 40, style: .continuous)
    }

    func body(content: Content) -> some View {
        content
            .frame(width: device.size.width, height: device.size.height)
            .background(.background)
            .clipShape(deviceShape)
            .overlay {
                deviceShape
                    .inset(by: -device.bezelWidth/2)
                    .stroke(.black, lineWidth: device.bezelWidth)
            }
            .padding(device.bezelWidth)
            .colorScheme(colorScheme)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/325-6.png)

## Safe Areas

11:31 Next, we'll inset the safe area at the top and bottom of the phone's screen. We find the exact measurements used on iPhone 12 and 13 from an article on [useyourloaf.com](https://useyourloaf.com/blog/iphone-12-screen-sizes):

![](https://d2sazdeahkz1yk.cloudfront.net/images/325-7.png)

We define the default insets on `Device`:

```swift
struct Device {
    var size: CGSize
    var bezelWidth: CGFloat = 10
    var topSafeAreaHeight: CGFloat = 47
    var bottomSafeAreaHeight: CGFloat = 34

    static let iPhone13 = Device(size: .init(width: 390, height: 844))
}
```

12:19 To clearly see the insets, we first fill the content area with a yellow rectangle:

```swift
struct ContentView: View {
    var body: some View {
        Color.yellow
            .modifier(PhoneModifier(device: .iPhone13))
            .padding()
            .background(.blue)
    }
}
```

12:44 The goal is to make the yellow shape fill only the safe area by default, unless we explicitly tell the view to ignore the safe area, in which case, the yellow shape will extend to the edges of the screen. 

13:24 We can inset each edge of the safe area by calling the `safeAreaInset` modifier and passing it a view with a fixed size. For now, we can use `Color.clear` to create empty insets above and below the content:

```swift
struct PhoneModifier: ViewModifier {
    var device: Device
    var colorScheme: ColorScheme = .light

    var deviceShape: RoundedRectangle {
        RoundedRectangle(cornerRadius: 40, style: .continuous)
    }

    func body(content: Content) -> some View {
        content
            .safeAreaInset(edge: .top) {
                Color.clear
                    .frame(height: device.topSafeAreaHeight)
            }
            .safeAreaInset(edge: .bottom) {
                Color.clear
                    .frame(height: device.bottomSafeAreaHeight)
            }
            .frame(width: device.size.width, height: device.size.height)
            .background(.background)
            .clipShape(deviceShape)
            .overlay {
                deviceShape
                    .inset(by: -device.bezelWidth/2)
                    .stroke(.black, lineWidth: device.bezelWidth)
            }
            .padding(device.bezelWidth)
            .colorScheme(colorScheme)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/325-8.png)

14:37 If we choose to ignore the safe area, we see that the yellow shape extends all the way to the edge of the screen:

```swift
struct ContentView: View {
    var body: some View {
        Color.yellow
            .edgesIgnoringSafeArea(.all)
            .modifier(PhoneModifier(device: .iPhone13))
            .padding()
            .background(.blue)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/325-9.png)

The `safeAreaInset` modifier adds some extra spacing to the view we pass in, but since our inset views already have the correct height, we should remove the spacing:

```swift
content
    .safeAreaInset(edge: .top, spacing: 0) {
        Color.clear
            .frame(height: device.topSafeAreaHeight)
    }
    .safeAreaInset(edge: .bottom, spacing: 0) {
        Color.clear
            .frame(height: device.bottomSafeAreaHeight)
    }
```

## Safe Area Contents

15:25 We should also add some iOS elements — such as the clock, the notch, and the home indicator — to the safe area insets. Let's start with the top inset.

17:01 We replace the `Color.clear` view with an `HStack` that'll contain the clock, the notch, and some control center icons. We start with a text view for the clock:

```swift
struct PhoneModifier: ViewModifier {
    // ...
    var topBar: some View {
        HStack {
            Text(Date(), format: Date.FormatStyle(date: .none, time: .shortened))
                .fontWeight(.medium)
        }
    }

    func body(content: Content) -> some View {
        content
            .safeAreaInset(edge: .top, spacing: 0) {
                topBar
                    .frame(height: device.topSafeAreaHeight)
            }
            // ...
    }
}
```

The font won't be exactly the same as the iOS clock, since we're running this on a Mac, but we won't worry too much about getting it pixel-perfect.

18:18 Next to the clock, we add a placeholder for the notch and a stack containing Wi-Fi and battery symbols:

```swift
struct PhoneModifier: ViewModifier {
    // ...
    var topBar: some View {
        HStack {
            Text(Date(), format: Date.FormatStyle(date: .none, time: .shortened))
                .fontWeight(.medium)

            Rectangle()
                .frame(width: 160)

            HStack {
                Image(systemName: "wifi")
                Image(systemName: "battery.75")
            }
        }
    }
    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/325-10.png)

19:14 The positioning isn't correct yet, because the `HStack` is only as wide as its contents. We need to make sure it fills the available width, and the views to the left and the right of the notch should have equal widths so that the notch gets centered in the screen.

19:42 There are different ways to build this layout. We could use a `ZStack`; make all three child views full-width; and align their contents to the leading edge, center, and trailing edge, respectively. But it's easier to apply a flexible frame to the left and right views by setting the maximum width to `infinity`. This lets the `HStack` first lay out the center view because it's the least flexible view, and the remaining space is divided evenly over the other two views:

```swift
struct PhoneModifier: ViewModifier {
    // ...
    var topBar: some View {
        HStack {
            Text(Date(), format: Date.FormatStyle(date: .none, time: .shortened))
                .fontWeight(.medium)
                .frame(maxWidth: .infinity)

            Rectangle()
                .frame(width: 160)

            HStack {
                Image(systemName: "wifi")
                Image(systemName: "battery.75")
            }
            .frame(maxWidth: .infinity)
        }
    }
    // ...
}

```

20:30 Finally, we align the clock label to the leading edge and the icons to the trailing edge, and we give both views some padding on the outer edges of the screen:

```swift
struct PhoneModifier: ViewModifier {
    // ...
    var topBar: some View {
        HStack {
            Text(Date(), format: Date.FormatStyle(date: .none, time: .shortened))
                .fontWeight(.medium)
                .padding(.leading, 24)
                .frame(maxWidth: .infinity, alignment: .leading)

            Rectangle()
                .frame(width: 160)

            HStack {
                Image(systemName: "wifi")
                Image(systemName: "battery.75")
            }
            .padding(.trailing, 24)
            .frame(maxWidth: .infinity, alignment: .trailing)
        }
    }
    // ...
}
```

21:11 This is the general structure for the top bar. All that's left is drawing the shape of the notch. This turns out to be not so straightforward, so let's look at it in the next episode.
