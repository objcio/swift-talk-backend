00:06 In the previous two episodes, we built lines connecting the steps of our directions list, and we cleaned up our code. Today, we'll replicate the look used in the Apple Maps app, showing small dots instead of a solid line. We'll try a few different ways to achieve this look, starting by looking at a stroke style.

## Stroke Style

00:34 We currently draw the line using a `Line` shape and a `stroke` modifier. This modifier optionally takes a stroke style, which specifies the various properties of a line, such as the line width, the shape of the caps and joins, and a dash size:

```swift
let s = StrokeStyle(lineWidth: 6, lineCap: .round, lineJoin: .round, dash: [6, 6])

// ...

Line(from: proxy[from][.bottom], to: proxy[to][.top])
    .stroke(style: s)
    .foregroundColor(.primary)
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/356-1.png)

02:03 That doesn't look quite right yet, as the dashes are following each other directly, without any gaps in between them. We can fix this by adjusting the numbers in the `dash` parameter. The first number is the length of the dash itself, and the second number represents the spacing between the dashes. The round caps are added to the outside of each dash, so by setting the dash length to zero, the two caps touch and thus form a circle:

```swift
let s = StrokeStyle(lineWidth: 6, lineCap: .round, lineJoin: .round, dash: [0, 12])
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/356-2.png)

02:53 Next, we want to add some spacing between the start of the line and the first dot. Let's first add some padding to the list rows, just to make the lines a bit longer:

![](https://d2sazdeahkz1yk.cloudfront.net/images/356-3.png)

03:52 Now we can see that the first dot in a line is centered to the bottom of an icon. We want the dots to be in between the icons, without touching them. Therefore, we first need to calculate how long each line should be to get the correct number of dots and then center the lines vertically between the icons. Using a stroke style makes this difficult, because we need to figure out how the style works exactly — i.e. at which length a new dot shows up, where the dots are drawn, etc. — and then we need to copy this logic to get the result we want. It's doable, but it's also a bit messy.

## A Custom Shape

04:58 We'll have more control if we create our own shape that draws circles along a line. So, instead of having a shape that covers the entire list and draws a line between two specific points, we can create one that fills itself with circles and give it the correct frame and position. That way, we can make sure to only draw the circles that fit in the bounds of the shape.

05:56 `Line` is a shape that draws a line between the `from` and `to` points we pass in. We now need something that does much more than that: the new shape will draw circles along its vertical axis. So we include a shape called `DottedLine`, and we fill the shape instead of stroking it:

```swift
DottedLine(from: proxy[from][.bottom], to: proxy[to][.top])
    .fill(.secondary)
```

06:44 Rather than passing start and end coordinates into a larger shape, we constrain the shape with a frame, and we let it fill itself with circles. The frame's width determines the line width, and the frame's height is the length of the dotted line. We also need an offset to move the dotted line to the correct spot:

```swift
extension View {
    // ...
    
    func drawConnections() -> some View {
        overlayPreferenceValue(ConnectionsKey.self) { connInfo in
            GeometryReader { proxy in
                let pairs = connInfo.connections
                ForEach(pairs, id: \.from) { (item, next) in
                    if let from = connInfo.frames[item], let to = connInfo.frames[next] {
                        let fromP = proxy[from][.bottom]
                        let toP = proxy[to][.top]
                        DottedLine()
                            .fill(.secondary)
                            .frame(width: 6, height: toP.y - fromP.y)
                            .offset(x: fromP.x - 3, y: fromP.y)
                    }
                }
            }
        }
    }
}
```

08:42 Now we can start to write `DottedLine` itself. Let's begin by drawing a rectangle. This just fills the shape up, resulting in a line that's 6 points wide:

```swift
struct DottedLine: Shape {
    func path(in rect: CGRect) -> Path {
        Path { p in
            p.addRect(rect)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/356-4.png)

09:13 The line starts and stops at the correct points, so now let's draw circles in the path. The first thing we need to know is how many circles are needed to fill the shape. For this, we divide the available height by the sum of the diameter of the circles and the spacing between the circles:

```swift
struct DottedLine: Shape {
    var diameter: CGFloat = 6
    var spacing: CGFloat = 6

    func path(in rect: CGRect) -> Path {
        Path { p in
            let numberOfCircles = rect.height / (diameter + spacing)

        }
    }
}
```

10:23 This isn't entirely correct yet, because if there's an available height of six points, we can draw exactly one circle and we don't need the trailing spacing. This means we should add the spacing to the available height and discard the remainder using `floor`:

```swift
truct DottedLine: Shape {
    var diameter: CGFloat = 6
    var spacing: CGFloat = 6

    func path(in rect: CGRect) -> Path {
        Path { p in
            let numberOfCircles = floor((rect.height + spacing) / (diameter + spacing))

        }
    }
}
```

10:55 To draw the circles, we add ellipses to the path. We define a rect for the first ellipse and, after each iteration, we modify the rect, moving it down by the circle diameter plus the spacing:

```swift
struct DottedLine: Shape {
    var diameter: CGFloat = 6
    var spacing: CGFloat = 6
    
    func path(in rect: CGRect) -> Path {
        Path { p in
            let numberOfCircles = floor((rect.height + spacing) / (diameter + spacing))
            var circleRect = CGRect(origin: rect.origin, size: CGSize(width: diameter, height: diameter))
            for _ in 0..<Int(numberOfCircles) {
                p.addEllipse(in: circleRect)
                circleRect.origin.y += diameter + spacing
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/356-5.png)

12:54 The correct number of circles are drawn, but the first circle starts right at the top of the shape, and there's some space left at the bottom. We should move the circles down so that they're centered within the shape's frame. To calculate the height the circles will occupy, we multiply the circle diameter with the number of circles, and we add the total space in between the circles. Then, to center the circles, we move the initial `circleRect` origin down by half the difference between the shape's total height and the height of the circles:

```swift
struct DottedLine: Shape {
    var diameter: CGFloat = 6
    var spacing: CGFloat = 6
    
    func path(in rect: CGRect) -> Path {
        Path { p in
            let numberOfCircles = floor((rect.height + spacing) / (diameter + spacing))
            let boundingHeight = numberOfCircles * diameter + (numberOfCircles - 1) * spacing
            var circleRect = CGRect(origin: rect.origin, size: CGSize(width: diameter, height: diameter))
            circleRect.origin.y += (rect.height - boundingHeight) / 2
            for _ in 0..<Int(numberOfCircles) {
                p.addEllipse(in: circleRect)
                circleRect.origin.y += diameter + spacing
            }
        }
    }
}
```

14:26 The circles are now centered between the icons, but if we decrease the list row height, we can see that the circles can touch against the icons:

![](https://d2sazdeahkz1yk.cloudfront.net/images/356-6.png)

15:08 Fortunately, now that the dotted line is drawn inside a fixed frame, it's easy to add some padding to the frame. This way, there's a minimum space of 2 points between the icons and the dots:

```swift
extension View {
    // ...
    
    func drawConnections() -> some View {
        overlayPreferenceValue(ConnectionsKey.self) { connInfo in
            GeometryReader { proxy in
                let pairs = connInfo.connections
                ForEach(pairs, id: \.from) { (item, next) in
                    if let from = connInfo.frames[item], let to = connInfo.frames[next] {
                        let fromP = proxy[from][.bottom]
                        let toP = proxy[to][.top]
                        DottedLine()
                            .fill(.secondary)
                            .padding(.vertical, 2)
                            .frame(width: 6, height: toP.y - fromP.y)
                            .offset(x: fromP.x - 3, y: fromP.y)
                    }
                }
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/356-7.png)

## Image Shape Style

16:06 There are other ways to draw a dotted line besides applying a stroke style or writing a custom shape. For instance, we could use a `VStack`, set its spacing, calculate the number of dots, and insert the dots with a `ForEach`.

16:27 Another possibility is to use an image. SwiftUI lets us fill a shape with a custom shape style, and we can create a shape style from an image. By using an image of a dot with some spacing below it, we can fill a rectangle to create a dotted line. Let's give this a try.

16:54 In our asset catalog, we have a small PDF image containing a circle with a diameter of six points and six points spacing below. We replace the `DottedLine` with a `Rectangle` inside the padded frame, and we fill the rectangle with an `.image` shape style:

```swift
Rectangle()
    .fill(.image(Image("dot")))
    .foregroundColor(.primary)
    .padding(.vertical, 2)
    .frame(width: 6, height: availableHeight)
    .offset(x: fromP.x - 3, y: fromP.y)
```

18:18 On a side note, we've configured the image as a template, which means we could easily set a different foreground color:

```swift
Rectangle()
    .fill(.image(Image("dot")))
    .foregroundColor(.red)
    .padding(.vertical, 2)
    .frame(width: 6, height: availableHeight)
    .offset(x: fromP.x - 3, y: fromP.y)
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/356-8.png)

18:33 When we change the height of the shape, we'll see that the bottom circle might be cut off, and we don't want that:

![](https://d2sazdeahkz1yk.cloudfront.net/images/356-9.png)

19:07 We can prevent this from happening by letting the shape's height depend on the number of dots we want to draw. In other words, the shape's frame should have a discrete height of 6 points or 18 points or 30 points, etc.

20:01 To find this height, we need more or less the same logic as we wrote in `DottedLine`. So, we refactor the shape by creating a rectangle of the correct height for the number of circles and filling it with the image:

```swift
struct DottedLine: View {
    var availableHeight: CGFloat
    var diameter: CGFloat = 6
    var spacing: CGFloat = 6

    var body: some View {
        let numberOfCircles = floor((availableHeight + spacing) / (diameter+spacing))
        let boundingHeight = numberOfCircles * diameter + (numberOfCircles-1) * spacing
        Rectangle()
            .fill(.image(Image("dot")))
            .frame(height: boundingHeight)
    }
}
```

22:13 To use the new `DottedLine`, we need to provide it with the available height so it can figure out how many dots to draw. The frame around the shape also uses the available height, and it centers its contents by default:

```swift
extension View {
    func drawConnections() -> some View {
        overlayPreferenceValue(ConnectionsKey.self) { connInfo in
            GeometryReader { proxy in
                let pairs = connInfo.connections
                ForEach(pairs, id: \.from) { (item, next) in
                    if let from = connInfo.frames[item], let to = connInfo.frames[next] {
                        let fromP = proxy[from][.bottom]
                        let toP = proxy[to][.top]
                        let availableHeight = toP.y-fromP.y
                        DottedLine(availableHeight: availableHeight)
                            .foregroundColor(.primary)
                            .padding(.vertical, 2)
                            .frame(width: 6, height: availableHeight)
                            .offset(x: fromP.x - 3, y: fromP.y)
                    }
                }
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/356-10.png)

23:24 The `padding` modifier on the shape doesn't work anymore, because we pass in the available height we calculate. However, we could subtract from the available height we pass to the shape if we want more spacing between the dots and the icons:

```swift
extension View {
    func drawConnections() -> some View {
        overlayPreferenceValue(ConnectionsKey.self) { connInfo in
            GeometryReader { proxy in
                let pairs = connInfo.connections
                ForEach(pairs, id: \.from) { (item, next) in
                    if let from = connInfo.frames[item], let to = connInfo.frames[next] {
                        let fromP = proxy[from][.bottom]
                        let toP = proxy[to][.top]
                        let availableHeight = toP.y-fromP.y
                        DottedLine(availableHeight: availableHeight-4)
                            .foregroundColor(.primary)
                            .frame(width: 6, height: availableHeight)
                            .offset(x: fromP.x - 3, y: fromP.y)
                    }
                }
            }
        }
    }
}
```

23:57 With the previous approach, it was nice that we could just use padding to achieve this. It feels more natural to defer this layout logic to SwiftUI. But it's also nice to see this image paint technique in action, because we hardly ever use it. We could even create the image using the [`ImageRenderer`](https://developer.apple.com/documentation/swiftui/imagerenderer) if we wanted to generate the image in code.
