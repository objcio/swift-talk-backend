00:05 Today we'll add support for boxes to our layout library. In our sample app, we have a label for an episode number and a label for the date. It would be nice if we could add a header label above both of them and group both combinations of header and label together in inline nested layouts.

00:37 We begin by creating the new header labels and adding them to the layout so that they are grouped in a vertical layout with the label they describe:

```swift
class ViewController: UIViewController {
    override func viewDidLoad() {
        // ...
        
        let episodeNumberTitle = UILabel(text: "Episode", size: .headline).layout
        let episodeNumber = UILabel(text: "123", size: .body).layout
        
        let episodeDateTitle = UILabel(text: "Date", size: .headline).layout
        let episodeDate = UILabel(text: "September 23", size: .body).layout
        
        let number = [episodeNumberTitle, episodeNumber].vertical()
        let date = [episodeDateTitle, episodeDate].vertical()
        
        let horizontal: Layout = [number, date].horizontal(space: .flexible(min: 20))
        let vertical = [number, date].vertical(space: 10)
        let layout = [
            titleLabel, horizontal.or(vertical)
        ].vertical(space: 20)
        
        // ...
       
    }
}
```

03:28 Running this, we get a result that can be unexpected to someone who doesn't know how the library works: the episode header label and the number label are stacked vertically, the date header label is on the same line as the number label, and the date label is placed on the next line below everything:

![](https://d2sazdeahkz1yk.cloudfront.net/images/122-weird-layout.png)

03:50 The way the layout library works is that all elements are treated as a continuously flowing layout, and using the horizontal and vertical helpers, we just insert spaces and newlines between the elements. What we really need is a kind of sublayout, so that we can have multiple lines inside a single element.

## Nesting Layouts

04:34 We add `box` to the `Layout` enum, with another `Layout` as its contents:

```swift
indirect enum Layout {
    case view(UIView, Layout)
    case space(Width, Layout)
    case box(contents: Layout, Layout)
    case newline(space: CGFloat, Layout)
    case choice(Layout, Layout)
    case empty
}
```

05:06 The compiler now points us to the switch statements that are no longer exhaustive. The first one is in the appending function, where we simply defer the appending to the box's remainder layout:

```swift
func +(lhs: Layout, rhs: Layout) -> Layout {
    switch lhs {
    // ...
    case let .box(contents, remainder):
        return .box(contents: contents, remainder + rhs)
    // ...
    }
}
```

## Computing Lines

05:33 In `Layout.computeLines`, we need to compute lines from a box. We do so by asking the nested layout to compute its lines. We then store these lines in a new `Line.Element.box` case:

```swift
extension Layout {
    func computeLines(containerWidth: CGFloat, currentX: CGFloat) -> [Line] {
        var x = currentX
        var current: Layout = self
        var lines: [Line] = []
        var line: Line = Line(elements: [], space: 0)
        while true {
            switch current {
            // ...
            case let .box(contents, rest):
                let lines = contents.computeLines(containerWidth: TODO, currentX: x)
                x += TODO
                line.elements.append(.box(lines))
                current = rest
            // ...
            }
        }
    }
}
```

07:46 The reason to have a separate enum, `Line.Element`, is that we use it to represent the layout elements after all choices and empty cases have been eliminated. We ultimately use this enum to set the views' frames. Here, we add the `box` case, which holds the lines computed from a `Layout.box`:

```swift
struct Line {
    enum Element {
        case view(UIView, CGSize)
        case space(Width)
        case box([Line])
    }
    // ...
}
```

08:27 Back in `computeLines`, we fill in the missing blanks. First, we need to calculate the space available for the box's lines. Second, we have to advance `x` with the width of the box, which is equal to the width of the box's widest line:

```swift
extension Layout {
    func computeLines(containerWidth: CGFloat, currentX: CGFloat) -> [Line] {
        var x = currentX
        var current: Layout = self
        var lines: [Line] = []
        var line: Line = Line(elements: [], space: 0)
        while true {
            switch current {
            // ...
            case let .box(contents, rest):
                let availableWidth = containerWidth - x
                let lines = contents.computeLines(containerWidth: availableWidth, currentX: x)
                let width = lines.map { $0.minWidth }.max() ?? 0
                x += width
                line.elements.append(.box(lines))
                current = rest
            // ...
            }
        }
    }
}
```

10:26 In the computed property `minWidth` of `Line.Element`, we also have to find a box's width by finding its widest line, just like in `computeLines`. So we move that line of code over and call on the `minWidth` property from `computeLines`:

```swift
extension Line.Element {
    var isFlexible: Bool {
        switch self {
        case .view: return false
        case .box: return false
        case let .space(width): return width.isFlexible
        }
    }
    
    var minWidth: CGFloat {
        switch self {
        case let .view(_, size): return size.width
        case let .box(lines): return lines.map { $0.minWidth }.max() ?? 0
        case let .space(width): return width.min
        }
    }
}
```

```swift
extension Layout {
    func computeLines(containerWidth: CGFloat, currentX: CGFloat) -> [Line] {
            // ...
            case let .box(contents, rest):
                // ...
                let result = Line.Element.box(lines)
                x += result.minWidth
                line.elements.append(result)
                current = rest
            // ...
    }
}
```

## Applying the Layout

12:25 Next, we have to add the `box` case to the switch statement in the `apply` method. We implement the case by collecting the box's views and setting their frames. This is exactly what the `apply` method does, so it would make sense if we could call it recursively. In order to make this possible, we have to pull most of the `apply` method out from `Layout` and make it work on `Line` arrays:

```swift
extension Layout {
    func apply(containerWidth: CGFloat) -> [UIView] {
        let lines = computeLines(containerWidth: containerWidth, currentX: 0)
        return lines.apply(containerWidth: containerWidth, startAt: .zero)
    }
}

extension Array where Element == Line {
    func apply(containerWidth: CGFloat, startAt: CGPoint) -> [UIView] {
        // ...
    }
}
```

15:03 To call `apply` on the box's lines, we need to pass in the nested width that the lines can use. The only value we can currently use is the minimum width the box needs:

```swift
extension Array where Element == Line {
    func apply(containerWidth: CGFloat, startAt: CGPoint) -> [UIView] {
        var origin = startAt
        var result: [UIView] = []
        for line in self {
            // ...
            for element in line.elements {
                switch element {
                case let .box(contents):
                    let views = contents.apply(containerWidth: element.minWidth, startAt: origin)
                    result.append(contentsOf: views)
                    // ...
                }
            }
            // ...
        }
        return result
    }
}
```

16:43 Next, we have to update `origin.x` and `lineHeight`. The first one is simple, because we already know the width of the box from the previous step.

And in order to update `lineHeight`, we need to calculate the height of the box. We've already set the frames of the box's views at this point, so the height can be found by looking up the maximum y-coordinate of all frames and subtracting the origin's y-coordinate from it:

```swift
extension Array where Element == Line {
    func apply(containerWidth: CGFloat, startAt: CGPoint) -> [UIView] {
        var origin = startAt
        var result: [UIView] = []
        for line in self {
            // ...
            for element in line.elements {
                switch element {
                case let .box(contents):
                    let width = element.minWidth
                    let views = contents.apply(containerWidth: width, startAt: origin)
                    origin.x += width
                    let height = (views.map { $0.frame.maxY }.max() ?? origin.y) - origin.y
                    lineHeight = max(lineHeight, height)
                    result.append(contentsOf: views)
                // ...
                }
            }
            // ...
        }
        return result
    }
}
```

19:15 Since the `apply` method is now in an extension on `Array`, we have to specify which `max` function we mean to use — in the case of the `lineHeight` calculation, we need the Swift function and not the method on `Array`:

```swift
lineHeight = Swift.max(lineHeight, height)
```

19:48 The code now compiles, so we can try using a box in our layout. We first add a helper on a `Layout` that wraps the receiver in a box:

```swift
extension Layout {
    func box() -> Layout {
        return .box(contents: self, .empty)
    }
}
```

20:32 In the sample layout, we wrap both of the label combinations in boxes:

```swift
class ViewController: UIViewController {
    override func viewDidLoad() {
        // ...
        let number = [episodeNumberTitle, episodeNumber].vertical().box()
        let date = [episodeDateTitle, episodeDate].vertical().box()
        
        let horizontal: Layout = [number, date].horizontal(space: .flexible(min: 20))
        // ...
    }
}
```

20:52 We run the app and see that we're almost there, but the two boxes are overlapping, and both are aligned to the left of the container view. This looks like a bug in the `apply` method where we set the frames.

21:15 In the for-loop, we reset `origin.x` to zero on each line, but we should actually set it to the passed-in `startAt.x`. It makes sense that we only notice this problem now that we have a nested layout, because it's the first time that a new line doesn't necessarily start at zero:

```swift
extension Array where Element == Line {
    func apply(containerWidth: CGFloat, startAt: CGPoint) -> [UIView] {
        var origin = startAt
        var result: [UIView] = []
        for line in self {
            origin.x = startAt.x
            // ...
        }
        return result
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/122-finished.png)

21:48 That fixes the problem, and now the two boxes are beside each other on the same line. When we increase the font size using the Accessibility Inspector, or when we rotate the device, we see that the layout correctly switches between the horizontal and vertical variations.

22:59 Having nested layouts brings a powerful new feature to our layout library! As a next step, it would be interesting to see how we can wrap a view around a box, like the white box with rounded corners in the flight example from the beginning of this series. We'll have to make quite a few changes to the library to make this happen.

23:30 We'll continue with this and other additions next week!
