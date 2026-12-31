00:06 Today we want to create a "Preview" badge that we can display over the thumbnails of subscriber-only episodes to tell the user, if they aren't logged in as a subscriber, that they only get to watch a preview of those episodes.

00:23 The badge is designed as an orange triangle in the top-left corner of the video's poster image. Let's figure out how we can create it with SwiftUI. We'll do this work in a separate project using a sample image instead of an episode thumbnail:

```swift
struct ContentView: View {
    var body: some View {
        Image(uiImage: UIImage(named: "test.jpg")!)
            .resizable()
            .aspectRatio(contentMode: .fit)
    }
}
```

01:10 We wrap the image view in a `ZStack` and we immediately set the stack's alignment to the top and leading edges:

```swift
struct ContentView: View {
    var body: some View {
        ZStack(alignment: .topLeading) {
            Image(uiImage: UIImage(named: "test.jpg")!)
                .resizable()
                .aspectRatio(contentMode: .fit)
            PreviewBadge()
        }
    }
}
```

## Rectangles

01:33 We create a new view for the badge itself. In order to draw the badge, we add an orange rectangle with a (for now) fixed size to the badge view. In the next step, we'll rotate this rectangle, but let's first see what this looks like:

```swift
struct PreviewBadge: View {
    var body: some View {
        Rectangle()
            .size(width: 150, height: 150)
            .foregroundColor(.orange)
    }
}
```

02:25 The orange rectangle shows up in the top-left corner as expected. Let's rotate it by 45 degrees:

```swift
struct PreviewBadge: View {
    var body: some View {
        Rectangle()
            .size(width: 150, height: 150)
            .foregroundColor(.orange)
            .rotationEffect(Angle(degrees: 45))
    }
}
```

02:41 This does rotate the rectangle, but not in the way we expect, because the rectangle also moves down and to the right. It seems like we aren't rotating the rectangle around its own center point.

![](https://d2sazdeahkz1yk.cloudfront.net/images/164-1@2x.png)

02:54 We can pass in an anchor point as the second parameter of the `rotationEffect` modifier. This parameter takes a `UnitPoint` — a point with coordinates between `0.0` and `1.0`. Then we pass in `.center`, which is a static property that returns `UnitPoint(x: 0.5, y: 0.5)`:

```swift
struct PreviewBadge: View {
    var body: some View {
        Rectangle()
            .size(width: 150, height: 150)
            .foregroundColor(.orange)
            .rotationEffect(Angle(degrees: 45), anchor: .center)
    }
}
```

03:05 That still doesn't place the rectangle at the correct position. In order to more clearly see around which point the rectangle rotates, we make the angle configurable and we add a slider to play with it:

```swift
struct PreviewBadge: View {
    let angle: Double
    var body: some View {
        Rectangle()
            .size(width: 150, height: 150)
            .foregroundColor(.orange)
            .rotationEffect(Angle(degrees: angle), anchor: .center)
    }
}

struct ContentView: View {
    @State var angle: Double = 0
    var body: some View {
        VStack {
            ZStack(alignment: .topLeading) {
                Image(uiImage: UIImage(named: "test.jpg")!)
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                PreviewBadge(angle: angle)
            }
            Slider(value: $angle, from: 0, through: 360)
        }
    }
}
```

04:13 In Xcode 11 beta 5 and onward, the initializer of `Slider` takes a range of values, but we are still on beta 4 for this episode because beta 5 doesn't yet work well with paths and rectangles.

04:35 Running the app, we can play with the slider and see that the rectangle is rotating around what looks like the center of the screen instead of the shape's own center point. This tells us that the rectangle's view fills the entire screen, and by using the `size` modifier, we don't change the size of the view's frame, but rather the size of the rectangle shape inside its surrounding view.

05:43 When we set the frame size of the view around the rectangle, the view and the shape match in size and position, which results in the shape correctly rotating around its center:

```swift
struct PreviewBadge: View {
    let angle: Double
    var body: some View {
        Rectangle()
            .frame(width: 150, height: 150)
            .foregroundColor(.orange)
            .rotationEffect(Angle(degrees: angle), anchor: .center)
    }
}
```

06:22 Now we can directly specify the rotation angle we want — 45 degrees — and we can remove our debugging slider.

06:40 Next, we move the rectangle up and to the left so that its center point is placed in the top-left corner:

```swift
struct PreviewBadge: View {
    var body: some View {
        Rectangle()
            .frame(width: 150, height: 150)
            .foregroundColor(.orange)
            .rotationEffect(Angle(degrees: 45), anchor: .center)
            .offset(x: -75, y: -75)
    }
}
```

And we set the containing view to be clipping so that only the lower-right quadrant of the shape remains visible:

```swift
struct ContentView: View {
    var body: some View {
        VStack {
            ZStack(alignment: .topLeading) {
                Image(uiImage: UIImage(named: "test.jpg")!)
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                PreviewBadge()
            }.clipped()
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/164-2@2x.png)

## Filling the Frame

07:26 This is close to what we need, but it would be nice if, instead of having the size hardcoded in `PreviewBadge`, we could control the size of the badge from the outside, like so:

```swift
struct ContentView: View {
    var body: some View {
        VStack {
            ZStack(alignment: .topLeading) {
                Image(uiImage: UIImage(named: "test.jpg")!)
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                PreviewBadge()
                    .frame(width: 150, height: 150)
            }.clipped()
        }
    }
}
```

07:55 The `PreviewBadge` view should now simply fill the space that we allocate to it. Inside the view, we can obtain information about the available space by using a `GeometryReader`, which is a wrapper view that constructs itself in a closure that gets the size information in a `GeometryProxy` value:

```swift
struct PreviewBadge: View {
    var body: some View {
        GeometryReader { proxy in
            Rectangle()
                .size(width: proxy.size.width, height: proxy.size.height)
                .foregroundColor(.orange)
                .rotationEffect(Angle(degrees: 45), anchor: .center)
                .offset(x: -proxy.size.width/2, y: -proxy.size.height/2)
        }
    }
}
```

09:03 We add a slider that adjusts the badge's size so that we can test its flexibility:

```swift
struct ContentView: View {
    @State var size: CGFloat = 100
    var body: some View {
        VStack {
            ZStack(alignment: .topLeading) {
                Image(uiImage: UIImage(named: "test.jpg")!)
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                PreviewBadge()
                    .frame(width: size, height: size)
            }.clipped()
            Slider(value: $size, from: 0, through: 200)
        }
    }
}
```

09:46 The badge correctly shrinks and grows along with the slider's value, but there's still something odd about our API: the badge's size is not exactly equal to what we define as the size of the frame. Because we rotate the rectangle by 45 degrees, the frame's width actually corresponds with the length of the badge's diagonal edge. This isn't a big problem, but it's certainly not what you would expect.

10:21 We could calculate the dimensions the rectangle should have in order to end up with a triangle of the proper size after rotating, but it's probably easier to simply draw a triangle ourselves.

## Paths, Shapes, and GeometryReader

10:49 So, instead of the `Rectangle` shape, we now create a `Path`. The initializer of `Path` takes a closure that receives a mutable path, which we can turn into the shape we want:

```swift
struct PreviewBadge: View {
    var body: some View {
        GeometryReader { proxy in
            Path { p in
                p.move(to: .zero)
                p.addLine(to: CGPoint(x: proxy.size.width, y: 0))
                p.addLine(to: CGPoint(x: 0, y: proxy.size.height))
                p.closeSubpath()
            }
            .foregroundColor(.orange)
        }
    }
}
```

12:23 Now the badge fits exactly in the frame we specify, but our code can be simplified: instead of using the `GeometryReader` to draw a path, we can move the path-drawing code into a custom `Shape`. In order to conform to the `Shape` protocol, we have to implement a function that returns a `Path` in a given frame:

```swift
struct BadgeShape: Shape {
    func path(in rect: CGRect) -> Path {
        Path { p in
            p.move(to: rect.origin)
            p.addLine(to: CGPoint(x: rect.maxX, y: rect.origin.y))
            p.addLine(to: CGPoint(x: rect.origin.x, y: rect.maxY))
            p.closeSubpath()
        }
    }
}
```

14:09 This allows us to get rid of the `GeometryReader`:

```swift
struct PreviewBadge: View {
    var body: some View {
        ZStack {
            BadgeShape()
                .foregroundColor(.orange)
        }
    }
}
```

## Adding a Text Label

14:25 The last thing we can do is add a text label with the word "Preview." We do this in a more low-tech fashion: we won't make the text label dynamic in size, but instead, we'll set a fixed font size that works for the layouts in which we'll show the badge.

14:49 We wrap the badge shape in a `ZStack`, and we add a `Text` that's rotated 45 degrees:

```swift
struct PreviewBadge: View {
    var body: some View {
        ZStack {
            BadgeShape()
                .foregroundColor(.orange)
            Text("Preview")
                .font(.headline)
                .foregroundColor(.white)
                .rotationEffect(Angle(degrees: -45))
        }
    }
}
```

15:35 The text label now sits on the diagonal edge of the badge. By offsetting the label upward before the rotation, we move the label just inside of the badge shape:

```swift
struct PreviewBadge: View {
    var body: some View {
        ZStack {
            BadgeShape()
                .foregroundColor(.orange)
            Text("Preview")
                .font(.headline)
                .foregroundColor(.white)
                .padding(.bottom, 30)
                .rotationEffect(Angle(degrees: -45))
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/164-3@2x.png)

15:55 Playing with the slider, we can see how the text label behaves at different badge sizes. Because we gave the label a fixed font size, it stays near the edge of the badge and the text gets truncated when the badge becomes too small. However, it looks great with the sizes at which we'll use the badge in our app's UI.

16:06 We've taken quite a few steps to get here, but our code ended up very simple: we create a shape, we set its foreground color, and we add a text label. We're now ready to take the result and integrate it into the app's project, which we'll do offscreen.
