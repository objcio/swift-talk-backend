00:06 This is the second episode in a series in which we look at simple layouts that are difficult to build in SwiftUI. Taking on a challenge suggested by [@danfishgold](https://twitter.com/danfishgold/status/1347312839669800963), we want to create a layout with a horizontal bar, a label aligned to the leading edge of the bar, and another label aligned to the trailing edge of the bar.

00:57 Let's start by creating some basic bars in a `ForEach`:

```swift
struct ContentView: View {
    var body: some View {
        VStack(alignment: .leading) {
            ForEach(0..<10) { ix in
                Color.red.frame(width: CGFloat(ix)/10 * 300, height: 20)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}


struct ContentView_Previews: PreviewProvider {
    static var previews: some View {
        ContentView().frame(width: 300)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/242-1.png)

01:55 We put each bar, along with an `HStack` containing two text views and a spacer, in a `VStack`. And we give the `VStack` a leading alignment:

```swift
struct ContentView: View {
    var body: some View {
        VStack(alignment: .leading) {
            ForEach(0..<10) { ix in
                VStack(alignment: .leading) {
                    HStack {
                        Text("Start")
                        Spacer()
                        Text("End")
                    }
                    Color.red.frame(width: CGFloat(ix)/10 * 300, height: 20)
                }
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/242-2.png)

## Aligning the Labels

02:50 The second label is aligned with the trailing edge of the view, but we want it to be aligned to the bar instead. So we move the frame from the red shape to the enclosing `VStack`:

```swift
struct ContentView: View {
    var body: some View {
        VStack(alignment: .leading) {
            ForEach(0..<10) { ix in
                VStack(alignment: .leading) {
                    HStack {
                        Text("Start")
                        Spacer()
                        Text("End")
                    }
                    Color.red.frame(height: 10)
                }
                .frame(width: CGFloat(ix)/10 * 300)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/242-3.png)

03:27 This almost works. The labels are now aligned to the bar, but this is done too strictly; if there's enough room, the labels may be wider than the bar if it prevents the text from being truncated.

04:02 We try making the labels fixed sized, but this causes an alignment issue:

```swift
struct ContentView: View {
    var body: some View {
        VStack(alignment: .leading) {
            ForEach(0..<10) { ix in
                VStack(alignment: .leading) {
                    HStack {
                        Text("Start")
                            .fixedSize()
                        Spacer()
                        Text("End")
                            .fixedSize()
                    }
                    Color.red.frame(height: 10)
                }
                .frame(width: CGFloat(ix)/10 * 300)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/242-4.png)

04:16 In some cases, the fixed-sized labels cause their surrounding `VStack` to become wider than its frame. The frame's content is centered by default, so the labels and the bars get drawn in the wrong place. We fix this issue by giving the frame a leading alignment:

```swift
struct ContentView: View {
    var body: some View {
        VStack(alignment: .leading) {
            ForEach(0..<10) { ix in
                VStack(alignment: .leading) {
                    HStack {
                        Text("Start")
                            .fixedSize()
                        Spacer()
                        Text("End")
                            .fixedSize()
                    }
                    Color.red.frame(height: 10)
                }
                .frame(width: CGFloat(ix)/10 * 300, alignment: .leading)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/242-5.png)

04:45 This works, but it also feels like a hack, since we're using the fact that the `VStack`'s content overflows its frame if the bar is shorter than the text labels.

## Relative Size

05:00 Another thing we have to take care of is that the bars should be scaled relative to the available space instead of the hardcoded width of 300 points.

05:21 To prepare for measuring the proposed width, we pull the bar out to a new `Row` view that takes a fractional value between `0` and `1`:

```swift
struct Row: View {
    var value: CGFloat
    var body: some View {
        VStack(alignment: .leading) {
            HStack {
                Text("Start")
                    .fixedSize()
                Spacer()
                Text("End")
                    .fixedSize()
            }
            Color.red.frame(height: 10)
        }
        .frame(width: value * 300, alignment: .leading)
    }
}

struct ContentView: View {
    var body: some View {
        VStack(alignment: .leading) {
            ForEach(0..<10) { ix in
                Row(value: CGFloat(ix)/10)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

06:36 We copy and paste the measuring helper from the previous episode:

```swift
struct WidthKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = nextValue()
    }
}

extension View {
    func measureWidth(_ f: @escaping (CGFloat) -> ()) -> some View {
        overlay(
            GeometryReader { proxy in
                Color.clear.preference(key: WidthKey.self, value: proxy.size.width)
            }
            .onPreferenceChange(WidthKey.self, perform: f)
        )
    }
}
```

07:12 And then we use the helper to measure the proposed width of the row to determine how wide the bar should be. For this, we have to wrap the row's frame in another, flexible frame that takes on the proposed width:

```swift
struct Row: View {
    var value: CGFloat
    @State var width: CGFloat = 0
    var body: some View {
        VStack(alignment: .leading) {
            HStack {
                Text("Start")
                    .fixedSize()
                Spacer()
                Text("End")
                    .fixedSize()
            }
            Color.red.frame(height: 10)
        }
        .frame(width: value * width, alignment: .leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .measureWidth { width = $0 }
    }
}
```

09:33 When we run the app and resize the window, we notice that the red bar becomes at least as wide as the text labels. From a SwiftUI perspective, this makes sense: we apply a fixed frame to the `VStack`, but the `VStack` still becomes wider than the frame if its contents don't fit inside the frame. And the red bar shape becomes as wide as the `VStack` because it doesn't have any implicit size constraints.

10:52 By applying a frame with the computed width to the bar as well, the bars take on the correct width:

```swift
struct Row: View {
    var value: CGFloat
    @State var width: CGFloat = 0
    var body: some View {
        VStack(alignment: .leading) {
            HStack {
                Text("Start")
                    .fixedSize()
                Spacer()
                Text("End")
                    .fixedSize()
            }
            Color.red
                .frame(width: value * width, height: 10)
        }
        .frame(width: value * width, alignment: .leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .measureWidth { width = $0 }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/242-6.png)

## Truncating Texts

11:29 Another question we have to ask ourselves is what should happen if the text doesn't fit in the view? If we don't have control over the size of the text, we have to consider that it can be too wide for the view:

![](https://d2sazdeahkz1yk.cloudfront.net/images/242-7.png)

12:52 If we want the text to be truncated, then we can't use `fixedSize`. When we remove this modifier from the second label and we limit the labels to a single line, we can see that the text no longer overflows the `VStack`:

```swift
struct Row: View {
    var value: CGFloat
    @State var width: CGFloat = 0
    var body: some View {
        VStack(alignment: .leading) {
            HStack {
                Text("Start").fixedSize()
                Spacer()
                Text("End label with a bit more text in it")
            }
            .lineLimit(1)
            Color.red
                .frame(width: value * width, height: 10)
        }
        .frame(width: value * width, alignment: .leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .measureWidth { self.width = $0 }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/242-8.png)

13:31 So, we can think of two versions for this layout. In one version, we don't truncate the labels, so that they overflow the bar. But this only works if the text fits inside the view. If the view becomes too narrow and the text can no longer fit, we should use the other version in which the labels don't overflow the bar but they do truncate.

If we want to dynamically switch between these two versions of the layout depending on the available space, we'll need to measure the size of the text labels like we did in the previous episode.

## Resizing

14:18 There's another interesting detail to consider with the current setup. If we include a bar that uses the entire width (with the value `1`), the row becomes as wide as the view, and we lose the ability to make the window smaller:

```swift
struct ContentView: View {
    var body: some View {
        VStack(alignment: .leading) {
            ForEach(0...10, id: \.self) { ix in
                Row(value: CGFloat(ix)/10)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

15:08 This is caused by how the two outer frames of `Row` work together. The outermost, flexible frame has a maximum width of `.infinity`, which means it can always become wider. The fixed frame inside the flexible frame defines the content width as a fraction of the proposed width. If the bar displays at 100 percent, then it takes up the entire proposed width, and the flexible frame reports this width as its minimum. So, we can make the window smaller as long as the fixed frame's content is smaller than the proposed width, i.e. if the bar is less than complete.

17:26 Perhaps we'll come up with a better solution that properly handles all edge cases sometime. In the meantime, we're open to hearing about other challenging layouts.
