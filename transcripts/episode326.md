00:06 Today, we'll continue working on our view modifier that makes a view look like it's running in an iPhone simulator. Last time, we ended up with a status bar with a missing notch. We also still need to add the Home indicator at the bottom of the screen, and we want the clock to automatically update with the current time.

## Notch

00:27 Let's start with the center part of the notch, with the rounded corners at the bottom of the shape. After that, we can work on the small rounded corners connecting to the top of the frame. We create a separate view for the notch so that it's easy to preview our work.

02:19 We could try drawing the notch as a single path. But we'd like to use the continuous style provided by the `RoundedRectangle` shape, so we choose to compose multiple shapes in an `HStack`, starting with the center part:

```swift
struct Notch: View {
    var body: some View {
        HStack(spacing: 0) {
            RoundedRectangle(cornerRadius: 26, style: .continuous)
        }
        .frame(width: 162, height: 34)
    }
}

struct Notch_Preview: PreviewProvider {
    static var previews: some View {
        Notch()
    }
}
```

03:37 But we don't want to see the top corners, so we could make the shape twice as high as the frame and align the shape to the bottom of the frame, which results in the top half being drawn out of bounds:

```swift
struct Notch: View {
    var height: CGFloat = 34

    var body: some View {
        HStack(spacing: 0) {
            RoundedRectangle(cornerRadius: 26, style: .continuous)
                .frame(height: height*2)
                .frame(width: 162, height: height, alignment: .bottom)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/326-1.png)

05:26 For each of the sides of the notch, we also require rounded corners. But here we need the inverse: we want to draw the part outside the corner of the rounded rectangle.

06:32 We first define a radius for the small top corners, and we subtract it from the radius of the larger, bottom corners:

```swift
struct Notch: View {
    var height: CGFloat = 34
    var topRadius: CGFloat = 8

    var body: some View {
        HStack(spacing: 0) {

            RoundedRectangle(cornerRadius: height-topRadius, style: .continuous)
                .frame(height: height*2)
                .frame(width: 162, height: height, alignment: .bottom)
        }
    }
}
```

07:07 Then we add a rectangle clipped by a rounded rectangle:

```swift
struct Notch: View {
    var height: CGFloat = 34
    var topRadius: CGFloat = 8

    var body: some View {
        HStack(spacing: 0) {
            Rectangle()
                .clipShape(RoundedRectangle(cornerRadius: topRadius, style: .continuous))
                .frame(width: topRadius * 2, height: height)
            RoundedRectangle(cornerRadius: height-topRadius, style: .continuous)
                .frame(height: height*2)
                .frame(width: 162, height: height, alignment: .bottom)
        }
    }
}
```

07:59 If we zoom in on this, we can already see how the top-right corner of the smaller rectangle is what we're looking for:

![](https://d2sazdeahkz1yk.cloudfront.net/images/326-2.png)

08:09 To draw the inverse of a clipped shape, we can add multiple subpaths to a shape and then fill the shape with the [even-odd rule](https://en.wikipedia.org/wiki/Even%E2%80%93odd_rule). According to this algorithm, a pixel is inside the path — i.e. it should be filled — if an infinite ray from that pixel to the outside of the shape passes through an odd number of paths.

09:30 So, basically, the goal is to construct a shape with which we can use the even-odd rule to fill the rounded corners. We create a `CornerShape`, in which we create a path by combining a rounded rectangle and a regular rectangle:

```swift
struct CornerShape: Shape {
    var cornerRadius: CGFloat

    func path(in rect: CGRect) -> Path {
        Path { p in
            p.addRect(rect)
            p.addRoundedRect(in: rect, cornerSize: .init(width: cornerRadius, height: cornerRadius), style: .continuous)
        }
    }
}
```

11:05 If we fill a `CornerShape` with the regular fill mode, which combines all paths, we get a red rectangle:

```swift
struct Notch: View {
    var height: CGFloat = 34
    var topRadius: CGFloat = 8

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            CornerShape(cornerRadius: topRadius)
                .fill(.red)
                .frame(width: topRadius * 2, height: topRadius * 2)
            RoundedRectangle(cornerRadius: height-topRadius, style: .continuous)
                .frame(height: height*2)
                .frame(width: 162, height: height, alignment: .bottom)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/326-3.png)

12:07 But there's another overload of `fill` that takes a style parameter. For this parameter, we can pass in a `FillStyle` configured to use the even-odd rule:

```swift
struct Notch: View {
    var height: CGFloat = 34
    var topRadius: CGFloat = 8

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            CornerShape(cornerRadius: topRadius)
                .fill(.red, style: FillStyle(eoFill: true))
                .frame(width: topRadius * 2, height: topRadius * 2)
            RoundedRectangle(cornerRadius: height-topRadius, style: .continuous)
                .frame(height: height*2)
                .frame(width: 162, height: height, alignment: .bottom)
        }
    }
}
```

12:33 This doesn't quite do what we want yet, because we're still getting a filled rectangle. But the behavior of the even-odd rule is a bit subtle, and if we change the order of the subpaths, we get the result we want:

```swift
struct CornerShape: Shape {
    var cornerRadius: CGFloat

    func path(in rect: CGRect) -> Path {
        Path { p in
            p.addRoundedRect(in: rect, cornerSize: .init(width: cornerRadius, height: cornerRadius), style: .continuous)
            p.addRect(rect)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/326-4.png)

13:02 We remove the red fill color so that the shape gets filled with the current foreground color:

```swift
struct Notch: View {
    var height: CGFloat = 34
    var topRadius: CGFloat = 8

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            CornerShape(cornerRadius: topRadius)
                .fill(style: FillStyle(eoFill: true))
                .frame(width: topRadius * 2, height: topRadius * 2)
            RoundedRectangle(cornerRadius: height-topRadius, style: .continuous)
                .frame(height: height*2)
                .frame(width: 162, height: height, alignment: .bottom)
        }
    }
}
```

13:17 After we add a frame of the same size as the corner radius and we align its contents to the top-right corner, we end up with just the quarter of the shape we need:

```swift
struct Notch: View {
    var height: CGFloat = 34
    var topRadius: CGFloat = 8

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            CornerShape(cornerRadius: topRadius)
                .fill(style: FillStyle(eoFill: true))
                .frame(width: topRadius * 2, height: topRadius * 2)
                .frame(width: topRadius, height: topRadius, alignment: .topTrailing)
                .clipped()
            RoundedRectangle(cornerRadius: height-topRadius, style: .continuous)
                .frame(height: height*2)
                .frame(width: 162, height: height, alignment: .bottom)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/326-5.png)

14:14 There's still a hairline visible between the two shapes because of the size of the curve of the larger shape. We close this gap by making the radius of the large corner slightly smaller:

```swift
struct Notch: View {
    var height: CGFloat = 34
    var topRadius: CGFloat = 8

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            CornerShape(cornerRadius: topRadius)
                .fill(style: FillStyle(eoFill: true))
                .frame(width: topRadius * 2, height: topRadius * 2)
                .frame(width: topRadius, height: topRadius, alignment: .topTrailing)
                .clipped()
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .frame(height: height*2)
                .frame(width: 162, height: height, alignment: .bottom)
        }
    }
}
```

15:57 We store the shape in a variable so that we can reuse it for the right part of the notch. We insert the shape on both sides of the center part, and we mirror the right copy by applying a scale effect:

```swift
struct Notch: View {
    var height: CGFloat = 34
    var topRadius: CGFloat = 8

    var body: some View {
        let topCorner = CornerShape(cornerRadius: topRadius)
            .fill(style: .init(eoFill: true))
            .frame(width: topRadius*2, height: topRadius*2)
            .frame(width: topRadius, height: topRadius, alignment: .topTrailing)
            .clipped()

        HStack(alignment: .top, spacing: 0) {
            topCorner
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .frame(height: height*2)
                .frame(width: 162, height: height, alignment: .bottom)
            topCorner
                .scaleEffect(x: -1)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/326-6.png)

17:12 We integrate the view by replacing the `Rectangle` placeholder with `Notch`. We also align the notch to the top of the bar by giving it a flexible frame with an infinite height:

```swift
struct PhoneModifier: ViewModifier {
    // ...
    var topBar: some View {
        HStack {
            Text(Date(), format: Date.FormatStyle(date: .none, time: .shortened))
                .fontWeight(.medium)
                .padding(.leading, 24)
                .frame(maxWidth: .infinity, alignment: .leading)

            Notch()
                .frame(maxHeight: .infinity, alignment: .top)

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

![](https://d2sazdeahkz1yk.cloudfront.net/images/326-7.png)

## Auto-Updating Clock

18:13 A simple way to make the clock update is by wrapping the text view in a `TimelineView`. We make the view update every second, and we use the `date` value of the received context as the current time:

```swift
struct PhoneModifier: ViewModifier {
    // ...
    var topBar: some View {
        HStack {
            TimelineView(.periodic(from: .now, by: 1)) { context in
                Text(context.date, format: Date.FormatStyle(date: .none, time: .shortened))
                    .fontWeight(.medium)
                    .padding(.leading, 24)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }

            Notch()
                .frame(maxHeight: .infinity, alignment: .top)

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

19:13 If we temporarily change the time formatting to `.standard` to include the seconds, we can see that the clock does indeed update:

```swift
Text(context.date, format: Date.FormatStyle(date: .none, time: .standard))
```

## Home Indicator

19:31 Finally, we want to add the Home indicator to the bottom safe area inset. In reality, it shows complicated behavior to dodge the colors underneath it. There are [some](https://medium.com/@nathangitter/reverse-engineering-the-iphone-x-home-indicator-color-a4c112f84d34) [articles](http://blog.zats.io/2017/12/27/iPhone-X-home-button/) about this. We won't try to replicate that behavior though. Instead, we just make a black pill shape:


```swift
struct PhoneModifier: ViewModifier {
    // ...

    var homeIndicator: some View {
        Capsule(style: .continuous)
            .frame(width: 160, height: 5)
    }

    func body(content: Content) -> some View {
        content
            .safeAreaInset(edge: .top, spacing: 0) {
                topBar
                    .frame(height: device.topSafeAreaHeight)
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                homeIndicator
                    .frame(height: device.bottomSafeAreaHeight)
            }
            // ...
    }
}
```

20:35 To achieve the off-center alignment, we wrap the shape in a frame that's 13 points high with a top alignment. Then, we align the whole thing to the bottom of the inset:

```swift
struct PhoneModifier: ViewModifier {
    // ...

    var homeIndicator: some View {
        Capsule(style: .continuous)
            .frame(width: 160, height: 5)
            .frame(height: 13, alignment: .top)
    }

    func body(content: Content) -> some View {
        content
            .safeAreaInset(edge: .top, spacing: 0) {
                topBar
                    .frame(height: device.topSafeAreaHeight)
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                homeIndicator
                    .frame(height: device.bottomSafeAreaHeight, alignment: .bottom)
            }
            // ...
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/326-8.png)

## Flexible Frame

21:54 When we replace the yellow shape with a text view, the contents of the phone frame become smaller, and the safe area inset views are pulled toward the center of the phone screen:

```swift
struct ContentView: View {
    var body: some View {
        Text("Hello, world")
            .modifier(PhoneModifier(device: .iPhone13))
            .padding()
            .background(.blue)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/326-9.png)

22:18 We expand the view by giving it a flexible frame so that the top and bottom bars stay where they need to be:

```swift
struct PhoneModifier: ViewModifier {
    // ...

    func body(content: Content) -> some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            // ...
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/326-10.png)

22:52 That looks better. One thing that would still be nice is to have a navigation view. We often miss this when we want to show an iOS view inside a Mac app. But that's a project for a different time.
