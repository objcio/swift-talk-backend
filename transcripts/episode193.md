00:06 In [the previous episode](https://talk.objc.io/episodes/S01E192-analog-clock), we started building an analog clock for the stopwatch app. This week we want to add some missing parts, such as labels and complications.

## Labels

00:21 At each major tick mark (5, 10, 15...), we want to show a number. Following the example of iOS, we don't show 0 at the top tick, but rather 60.

00:45 We've positioned the tick marks by embedding rectangles and spacers in `ZStack`s and then rotating each `ZStack`. Since we don't want the text to be rotated in the end, we need a different way to position the labels.

01:08 We immediately start working in a separate struct, `Labels`, which we add to the clock below the hands:

```swift
struct Clock: View {
    // ...
    var body: some View {
        ZStack {
            ForEach(0..<60*4) { tick in
                self.tick(at: tick)
            }
            Labels()
            if lapTime != nil {
                Pointer()
                    .stroke(Color.blue, lineWidth: 2)
                    .rotationEffect(Angle.degrees(Double(lapTime!) * 360/60))
            }
            Pointer()
                .stroke(Color.orange, lineWidth: 2)
                .rotationEffect(Angle.degrees(Double(time) * 360/60))
            Color.clear
        }
    }
}
```

01:57 In the `Labels` view, we again use a `ZStack` and a `ForEach` to create twelve text labels:

```swift
struct Labels: View {
    var body: some View {
            ZStack {
                ForEach(0..<12) { idx in
                    Text("\(idx * 5)")
                }
            }
    }
}
```

02:45 The labels are placed on top of each other in the center of the screen. Because the clock view is already properly laid out by the tick marks, we can use offsets to push the labels to the correct positions.

03:44 To make the calculation of the offsets easier, we create an initializer on `CGPoint` that takes polar coordinates — i.e. an angle and a distance from a reference point:

```swift
extension CGPoint {
    init(angle: Angle, distance: CGFloat) {
        // ...
    }
}
```

04:58 Once we have a `CGPoint`, we use another helper to convert it into a `CGSize`, which can be passed to the `offset` modifier:

```swift
extension CGPoint {
    var size: CGSize {
        CGSize(width: x, height: y)
    }
}
```

05:31 Before we convert the polar coordinates to a `CGPoint`, let's think about how this API should work. Conventionally, zero degrees refers to the direction from the reference point to the right on the horizontal axis. This means we use the cosine of the angle for the x-coordinate and sine for the y-coordinate:

```swift
extension CGPoint {
    init(angle: Angle, distance: CGFloat) {
        self = CGPoint(x: CGFloat(cos(angle.radians)) * distance, y: CGFloat(sin(angle.radians)) * distance)
    }
}
```

07:10 In the `Labels` view, we can now specify an angle and distance for each text label. We have to use a geometry reader to get the distance, because we want to place the labels at the edge of the view's frame:

```swift
struct Labels: View {
    var body: some View {
        GeometryReader { proxy in
            ZStack {
                ForEach(0..<12) { idx in
                    Text("\(idx * 5)")
                        .offset(CGPoint(angle: .degrees(360 * Double(idx)/12), distance: proxy.size.width/2).size)
                }
            }
        }
    }
}
```

08:22 We notice that the labels are too far from the center when we use the view's width as the radius. Using the view's height instead places the labels at the edge of the clock face, which means the clock view isn't square.

08:59 However, it makes sense for the clock to be square, so we give the view an explicit aspect ratio. The `aspectRatio` modifier gives the view a frame based on the proposed space — in this case, a square fitting in the proposed space:

```swift
struct Clock: View {
    // ...

    var body: some View {
        ZStack {
            // ...
        }.aspectRatio(1, contentMode: .fit)
    }
}
```

09:19 In order to move the labels more inside the clock face, we add some padding to the `Labels` view. And while we're here, we also set a font, which is propagated down to each text label:

```swift
struct Clock: View {
    // ...
    var body: some View {
        ZStack {
            // ...
            Labels()
                .padding(40)
                .font(.title)
            // ...
        }.aspectRatio(1, contentMode: .fit)
    }
}
```

10:16 The labels almost look good already, except the numbering starts at the right instead of at the top of the clock. So we subtract 90 degrees from each label's angle:

```swift
struct Labels: View {
    var body: some View {
        GeometryReader { proxy in
            ZStack {
                ForEach(0..<12) { idx in
                    Text("\(idx * 5)")
                        .offset(CGPoint(angle: .degrees(360 * Double(idx)/12 - 90), distance: proxy.size.width/2).size)
                }
            }
        }
    }
}
```

10:43 Finally, we want to show 60 instead of 0 at the top position:

```swift
struct Labels: View {
    var body: some View {
        GeometryReader { proxy in
            ZStack {
                ForEach(0..<12) { idx in
                    Text("\(idx == 0 ? 60 : idx * 5)")
                        .offset(CGPoint(angle: .degrees(360 * Double(idx)/12 - 90), distance: proxy.size.width/2).size)
                }
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/193-1@2x.png)

## Digital Time

11:15 Just like in the iOS stopwatch, we want to show a digital clock inside the lower half of the analog one. So we take the text label we were using earlier as the digital clock and we add it to the clock's `ZStack`:

```swift
struct Clock: View {
    // ...
    var body: some View {
        ZStack {
            ForEach(0..<60*4) { tick in
                self.tick(at: tick)
            }
            Labels(labels: [60] + stride(from: 5, through: 55, by: 5))
                .padding(40)
                .font(.title)
            Text(time.formatted)
                .font(Font.system(size: 24, weight: .regular).monospacedDigit())
                .offset(y: 70)
            if lapTime != nil {
                Pointer()
                    .stroke(Color.blue, lineWidth: 2)
                    .rotationEffect(Angle.degrees(Double(lapTime!) * 360/60))
            }
            Pointer()
                .stroke(Color.orange, lineWidth: 2)
                .rotationEffect(Angle.degrees(Double(time) * 360/60))
            Color.clear
        }.aspectRatio(1, contentMode: .fit)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/193-2@2x.png)

## Minutes Clock

12:51 The iOS stopwatch also has a mini clock that shows the minutes. It goes up to 30 minutes, with a major tick at every 5 minutes and subdivisions for every half minute.

13:27 In order to construct this mini clock, we have to make our views customizable. We start by pulling `Ticks` out into a separate struct:

```swift
struct Ticks: View {
    func tick(at tick: Int) -> some View {
            VStack {
                Rectangle()
                    .fill(Color.primary)
                    .opacity(tick % 20 == 0 ? 1 : 0.4)
                    .frame(width: 2, height: tick % 4 == 0 ? 15 : 7)
                Spacer()
        }.rotationEffect(Angle.degrees(Double(tick)/240 * 360))
    }
    
    var body: some View {
        ForEach(0..<60*4) { tick in
            self.tick(at: tick)
        }
    }
}
```

14:14 We add a `ZStack` that will contain the mini clock, and we give it a frame and an offset to place it above the center of the large clock:

```swift
struct Clock: View {
    var time: TimeInterval = 10
    var lapTime: TimeInterval?

    var body: some View {
        ZStack {
            Ticks()
            Labels()
                .padding(40)
                .font(.title)
            ZStack {
                Ticks()
            }
            .frame(width: 90, height: 90)
            .offset(y: -70)
            // ...
        }.aspectRatio(1, contentMode: .fit)
    }
}
```

15:09 It would be better to specify frames and offsets with values that are relative to the view's size, but we're cutting corners to save time.

15:19 For the configuration of the `Ticks` view, we want to pass in the number of major ticks and the number of subdivisions:

```swift
struct Clock: View {
    var time: TimeInterval = 10
    var lapTime: TimeInterval?

    var body: some View {
        ZStack {
            Ticks(majorTicks: 60, subdivisions: 4)
            Labels()
                .padding(40)
                .font(.title)
            ZStack {
                Ticks(majorTicks: 30, subdivisions: 2)
            }
            .frame(width: 90, height: 90)
            .offset(y: -70)
            // ...
        }.aspectRatio(1, contentMode: .fit)
    }
}
```

15:52 We add the two properties to `Ticks` and update our calculations to use them. We also add a property for the height of a major tick:

```swift
struct Ticks: View {
    var majorTicks: Int
    var subdivisions: Int
    var majorHeight: CGFloat = 15
    var totalTicks: Int { majorTicks * subdivisions }
    
    func tick(at tick: Int) -> some View {
            VStack {
                Rectangle()
                    .fill(Color.primary)
                    .opacity(tick % (5 * subdivisions) == 0 ? 1 : 0.4)
                    .frame(width: 2, height: tick % subdivisions == 0 ? majorHeight : majorHeight/2)
                Spacer()
        }.rotationEffect(Angle.degrees(Double(tick)/Double(totalTicks) * 360))
    }
    
    var body: some View {
        ForEach(0..<totalTicks) { tick in
            self.tick(at: tick)
        }
    }
}
```

17:53 We decrease the tick size of the mini clock, and we make the whole thing slightly smaller:

```swift
struct Clock: View {
    var time: TimeInterval = 10
    var lapTime: TimeInterval?

    var body: some View {
        ZStack {
            Ticks(majorTicks: 60, subdivisions: 4)
            Labels()
                .padding(40)
                .font(.title)
            ZStack {
                Ticks(majorTicks: 30, subdivisions: 2, majorHeight: 10)
            }
            .frame(width: 90, height: 90)
            .offset(y: -70)
            // ...
        }.aspectRatio(1, contentMode: .fit)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/193-3@2x.png)

## Configurable Labels

18:13 Next, we want to add labels to the mini clock. This means that the `Labels` view has to become configurable as well, because we need to show different numbers in this clock. 

The simplest input is an array of numbers — or strings, even — to display. This way, the `Labels` view has nothing to do with the specific logic of showing the last number in the first label:

```swift
struct Clock: View {
    var time: TimeInterval = 10
    var lapTime: TimeInterval?

    var body: some View {
        ZStack {
            Ticks(majorTicks: 60, subdivisions: 4)
            Labels(labels: [60] + stride(from: 5, through: 55, by: 5))
                .padding(40)
                .font(.title)
            ZStack {
                Ticks(majorTicks: 30, subdivisions: 2, majorHeight: 10)
                Labels(labels: [30] + stride(from: 5, through: 25, by: 5))
                    .padding(20)
            }
            .frame(width: 90, height: 90)
            .offset(y: -70)
            // ...
        }.aspectRatio(1, contentMode: .fit)
    }
}
```

19:35 All the `Labels` view does is put the given numbers in labels and evenly spread them out over 360 degrees:

```swift
struct Labels: View {
    var labels: [Int]
    
    var body: some View {
        GeometryReader { proxy in
            ZStack {
                ForEach(self.labels.indices) { idx in
                    Text("\(self.labels[idx])")
                        .offset(CGPoint(angle: .degrees(360 * Double(idx)/Double(self.labels.count) - 90), distance: proxy.size.width/2).size)
                }
            }
        }
    }
}
```

20:47 Finally, we add some padding to the labels of the mini clock:

```swift
struct Clock: View {
    var time: TimeInterval = 10
    var lapTime: TimeInterval?

    var body: some View {
        ZStack {
            // ...
            ZStack {
                Ticks(majorTicks: 30, subdivisions: 2, majorHeight: 10)
                Labels(labels: [30] + stride(from: 5, through: 25, by: 5))
                    .padding(20)
            }
            .frame(width: 90, height: 90)
            .offset(y: -70)
            // ...
        }.aspectRatio(1, contentMode: .fit)
    }
}
```

## Minute Hand

21:14 The mini clock now only needs a hand, so we add a `Pointer` view. We won't pay attention to the subtle visual differences that the iOS stopwatch uses for this mini clock, but instead we'll use the same shape as the large clock's hand.

22:17 The rotation of the `Pointer` needs to be calculated so that it goes around once every 30 minutes:

```swift
struct Clock: View {
    var time: TimeInterval = 10
    var lapTime: TimeInterval?

    var body: some View {
        ZStack {
            // ...
            ZStack {
                Ticks(majorTicks: 30, subdivisions: 2, majorHeight: 10)
                Labels(labels: [30] + stride(from: 5, through: 25, by: 5))
                    .padding(20)
                Pointer()
                    .stroke(Color.orange, lineWidth: 1.5)
                    .rotationEffect(Angle.degrees(Double(time) * 360/(60*30)))
            }
            .frame(width: 90, height: 90)
            .offset(y: -70)
            // ...
        }.aspectRatio(1, contentMode: .fit)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/193-4@2x.png)

23:21 With the exception of some visual details, the analog clock is done. Ideally, we'd also add the possibility of switching between the digital and analog clock views, so perhaps we can come back to this in a future episode.
