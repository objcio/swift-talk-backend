00:06 [Last week](https://talk.objc.io/episodes/S01E122-nested-layouts), we added inline boxes to our layout library. Today, we'll add the option to include a wrapper view with a box. This allows us to give the box a background color and rounded corners, as seen in the [flight status example](https://talk.objc.io/episodes/S01E118-introduction-prototype?t=253).

## Adding an Optional Wrapper View

00:42 The first step is to add an optional wrapper to the associated values of the `box` case:

```swift
indirect enum Layout {
    case view(UIView, Layout)
    case space(Width, Layout)
    case box(contents: Layout, wrapper: UIView?, Layout)
    case newline(space: CGFloat, Layout)
    case choice(Layout, Layout)
    case empty
}
```

01:05 Now we have to fix a few parts we just broke when adding the wrapper value — the first of which is the `+` function, where we simply pass the wrapper to the result as it is:

```swift
func +(lhs: Layout, rhs: Layout) -> Layout {
    switch lhs {
    // ...
    case let .box(contents, wrapper, remainder):
        return .box(contents: contents, wrapper: wrapper, remainder + rhs)
    // ...
    }
}
```

01:28 We also have to supply a wrapper value in the `Layout.box` helper method. We add an optional wrapper parameter with the default value `nil`:

```swift
extension Layout {
    func box(wrapper: UIView? = nil) -> Layout {
        return .box(contents: self, wrapper: wrapper, .empty)
    }
}
```

01:45 In the `computeLines` method, which converts a `Layout` into an array of `Line`, we ignore the layout margins of wrapper views at first. In other words, a wrapper doesn't add any width or height to the layout, so all we have to do is pass the wrapper on to `Line.Element.box`:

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
            case let .box(contents, wrapper, rest):
                let availableWidth = containerWidth - x
                let lines = contents.computeLines(containerWidth: availableWidth, currentX: x)
                let result = Line.Element.box(lines, wrapper: wrapper)
                x += result.minWidth
                line.elements.append(result)
                current = rest
            // ...
            }
        }

    }
}
```

02:36 We need to pass the wrapper view on to the `Line.Element.box` case so that its frame gets set in the `apply` method and the wrapper view itself gets added to the view hierarchy:

```swift
struct Line {
    enum Element {
        case view(UIView, CGSize)
        case space(Width)
        case box([Line], wrapper: UIView?)
    }
    
    var elements: [Element]
    // ...
}
```

03:06 The next piece we need to fix is the `minWidth` property of `Line.Element`. For now, we ignore wrappers (and their margins), but we add a to-do for later:

```swift
extension Line.Element {
    var minWidth: CGFloat {
        switch self {
        case let .view(_, size): return size.width
        case let .box(lines, _):
            // todo layoutMargins
            return lines.map { $0.minWidth }.max() ?? 0
        case let .space(width): return width.min
        }
    }
}
```

## Applying Wrappers

03:40 The `box` case in the `apply` method works well as it is for boxes without wrappers. So we change the pattern to match for boxes that have their wrappers set to `nil`, and we add an additional case for boxes that do have a wrapper.

04:41 In case we have a wrapper, we call `apply` on the box's contents just like in the non-wrapper case, but we need a different starting point. Instead of using the running origin, we have to start at zero, since we're adding the box's contents as subviews of the wrapper view. And instead of adding the box's subviews to the result array, we just add the wrapper view:

```swift
extension Array where Element == Line {
    func apply(containerWidth: CGFloat, startAt: CGPoint) -> [UIView] {
        var origin = startAt
        var result: [UIView] = []
        for line in self {
            origin.x = startAt.x
            origin.y += line.space
            let availableSpace = containerWidth - line.minWidth
            let flexibleSpace = availableSpace / CGFloat(line.numberOfFlexibleSpaces)
            var lineHeight: CGFloat = 0
            for element in line.elements {
                switch element {
                case let .box(contents, nil):
                    // ...
                case let .box(contents, wrapper?):
                    let width = element.minWidth
                    let subviews = contents.apply(containerWidth: width, startAt: .zero)
                    wrapper.setSubviews(subviews)
                    

                    result.append(wrapper)
                // ...
                }
            }
            origin.y += lineHeight
        }
        return result
    }
}
```

05:42 We still have to advance `origin` with the width of the box, update `lineHeight` by finding the maximum y-position of all frames of the wrapper's subviews, and set the frame of the wrapper itself:

```swift
extension Array where Element == Line {
    func apply(containerWidth: CGFloat, startAt: CGPoint) -> [UIView] {
        var origin = startAt
        var result: [UIView] = []
        for line in self {
            origin.x = startAt.x
            origin.y += line.space
            let availableSpace = containerWidth - line.minWidth
            let flexibleSpace = availableSpace / CGFloat(line.numberOfFlexibleSpaces)
            var lineHeight: CGFloat = 0
            for element in line.elements {
                switch element {
                case let .box(contents, wrapper?):
                    let width = element.minWidth
                    let subviews = contents.apply(containerWidth: width, startAt: .zero)
                    wrapper.setSubviews(subviews)
                    origin.x += width
                    let height = subviews.map { $0.frame.maxY }.max() ?? 0
                    let size = CGSize(width: width, height: height)
                    wrapper.frame = CGRect(origin: origin, size: size)
                    lineHeight = Swift.max(lineHeight, size.height)
                    result.append(wrapper)
                // ...
                }
            }
            origin.y += lineHeight
        }
        return result
    }
}
```

08:33 Now we can try using a wrapper view in our layout. We add a red view to the box containing the episode number labels, and a green one to the date labels box:

```swift
class ViewController: UIViewController {
    override func viewDidLoad() {
        // ...
        
        let episodeNumberTitle = UILabel(text: "Episode", size: .headline).layout
        let episodeNumber = UILabel(text: "123", size: .body).layout
        let numberWrapper = UIView()
        numberWrapper.backgroundColor = .red
        
        let episodeDateTitle = UILabel(text: "Date", size: .headline).layout
        let episodeDate = UILabel(text: "September 23", size: .body).layout
        let dateWrapper = UIView()
        dateWrapper.backgroundColor = .green
        
        let number = [episodeNumberTitle, episodeNumber].vertical().box(wrapper: numberWrapper)
        let date = [episodeDateTitle, episodeDate].vertical().box(wrapper: dateWrapper)
        
        let horizontal: Layout = [number, date].horizontal(space: .flexible(min: 20))
        let vertical = [number, date].vertical(space: 10)
        let layout = [
            titleLabel, horizontal.or(vertical).box(wrapper: blueBox)
        ].vertical(space: 20)
        
        let container = LayoutContainer(layout)
        container.translatesAutoresizingMaskIntoConstraints = false

        view.addSubview(container)
        view.addConstraints(/*...*/)
    }
}
```

09:29 When we run the app, we notice a layout problem, which is caused by updating the running `origin` too early; this should be done after we use `origin` to set the wrapper's frame. 

We also decide to use `size.width` and `size.height` for updating the origin and the line height, so that these calculation will still be correct later on when we change the size to include layout margins:

```swift
extension Array where Element == Line {
    func apply(containerWidth: CGFloat, startAt: CGPoint) -> [UIView] {
        var origin = startAt
        var result: [UIView] = []
        for line in self {
            origin.x = startAt.x
            origin.y += line.space
            let availableSpace = containerWidth - line.minWidth
            let flexibleSpace = availableSpace / CGFloat(line.numberOfFlexibleSpaces)
            var lineHeight: CGFloat = 0
            for element in line.elements {
                switch element {
                case let .box(contents, wrapper?):
                    let width = element.minWidth
                    let subviews = contents.apply(containerWidth: width, startAt: .zero)
                    wrapper.setSubviews(subviews)
                    let height = subviews.map { $0.frame.maxY }.max() ?? 0
                    let size = CGSize(width: width, height: height)
                    wrapper.frame = CGRect(origin: origin, size: size)

                    origin.x += size.width
                    lineHeight = Swift.max(lineHeight, size.height)
                    result.append(wrapper)
                // ...
                }
            }
            origin.y += lineHeight
        }
        return result
    }
}
```

10:17 The layout now gets applied correctly. If we remove the flexible space, the two boxes are positioned next to each other without any space between them. And when we rotate, the layout correctly switches to the vertical variation.

## Using Layout Margins

10:48 The next step is to take the layout margins of the wrapper view into account. We set the margins to 20 pixels on each side:

```swift
let numberWrapper = UIView()
numberWrapper.backgroundColor = .red
numberWrapper.layoutMargins = UIEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
// ...
let number = [episodeNumberTitle, episodeNumber].vertical().box(wrapper: numberWrapper)
```

11:23 We go back to the to-do note from earlier, where we compute the minimum width of a box. If we have a wrapper, we have to add its left and right margins:

```swift
extension Line.Element {
    var minWidth: CGFloat {
        switch self {
        // ...
        case let .box(lines, wrapper):
            let margins = (wrapper?.layoutMargins).map { $0.left + $0.right } ?? 0
            return (lines.map { $0.minWidth }.max() ?? 0) + margins
        // ...
        }
    }
}
```

12:25 In `computeLines`, we need to subtract the margins from the width that's available for the nested layout:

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
            case let .box(contents, wrapper, rest):
                let margins = (wrapper?.layoutMargins).map { $0.left + $0.right } ?? 0
                let availableWidth = containerWidth - x - margins
                let lines = contents.computeLines(containerWidth: availableWidth, currentX: x)
                let result = Line.Element.box(lines, wrapper: wrapper)
                x += result.minWidth
                line.elements.append(result)
                current = rest
            // ...
            }
        }

    }
}
```

13:39 In the `apply` method, in case of a box with a wrapper, we also need to subtract the margins from the `minWidth` of the box, because the contents of the box need to fit within these margins.

14:23 We have to add up the left and right margins again, just like in the above two pieces of code, so this is definitely something to refactor later.

Additionally, we set the start point to take the top and left margins into account:

```swift
// ...
case let .box(contents, wrapper?):
    let width = element.minWidth
    let margins = wrapper.layoutMargins.left + wrapper.layoutMargins.right
    let start = CGPoint(x: wrapper.layoutMargins.left, y: wrapper.layoutMargins.top)
    let subviews = contents.apply(containerWidth: width - margins, startAt: start)
    wrapper.setSubviews(subviews)
    // ...
```

15:43 For the height calculation, we're using the maximum y-coordinate of the content. To get the actual height of the box, we have to add the wrappers' bottom layout margin:

```swift
// ...
case let .box(contents, wrapper?):
    // ...
    let contentMaxY = subviews.map { $0.frame.maxY }.max() ?? wrapper.layoutMargins.top
    let size = CGSize(width: width, height: contentMaxY + wrapper.layoutMargins.bottom)
    // ...
```

17:02 When we run the app now, we see the 20-pixel margins we defined on the red box:

![](https://d2sazdeahkz1yk.cloudfront.net/images/123-1a.png)

17:25 The green box has some padding now too, which comes from the default layout margins on `UIView`. If we set the wrapper's margins to zero, we get the same tight background like before:

```swift
dateWrapper.layoutMargins = .zero
```

## Fun Stuff with Boxes

17:50 Adding rounded corners is very easy now:

```swift
numberWrapper.layer.cornerRadius = 10
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/123-2a.png)

18:16 It's also possible to wrap a box around the other two boxes:

```swift
class ViewController: UIViewController {
    override func viewDidLoad() {
        // ...
        
        let blueBox = UIView()
        blueBox.backgroundColor = .blue
        blueBox.layoutMargins = UIEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
        blueBox.layer.cornerRadius = 10
        
        let horizontal: Layout = [number, date].horizontal(space: .flexible(min: 20))
        let vertical = [number, date].vertical(space: 10)
        let layout = [
            titleLabel, horizontal.or(vertical).box(wrapper: blueBox)
        ].vertical(space: 20)
        
        // ...
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/123-3a.png)

19:03 Note that the choice between the horizontal and vertical layout variation still works inside the blue box. We can combine nested layouts and wrappers in interesting ways.

19:24 One effect of adding the blue box is that we lost the flexible space between the red and green box, because we always use the minimum width for layout elements like boxes and views. In a future episode, we'll add the feature to define a width for these kinds of elements as well.
