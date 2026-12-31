00:06 In today's episode we'll add flexible spaces to the layout library we're building. Our sample app currently has one label for an episode's number and one for a date, and it would be nice if we could make the date label align to the right of the container view by adding a flexible space between the two labels.

00:45 Last week's refactoring comes in handy, because we now know the width of a line of layout elements, so it's easy to calculate how much extra space there is to be distributed over the flexible spaces in that line.

## Modeling Width as an Enum

01:12 We begin by creating a `Width` enum to express either an `absolute` space or a `flexible` space. We also add the possibility to define a minimum amount of space in the `flexible` case. Then we change the associated value of `Layout.space` to be a `Width` instead of a fixed `CGFloat`:

```swift
enum Width {
    case absolute(CGFloat)
    case flexible(min: CGFloat)
}

indirect enum Layout {
    case view(UIView, Layout)
    case space(Width, Layout)
    case newline(space: CGFloat, Layout)
    case choice(Layout, Layout)
    case empty
}
```

01:43 In the `computeLines` method, we're computing the minimum width of each line. So in the `space` case, we have to get the minimum amount of space from the `Width` value:

```swift
extension Layout {
    func computeLines(containerWidth: CGFloat, onOverflow: () throws -> () = { }, currentX: CGFloat) rethrows -> [Line] {
        // ...
        while true {
            switch current {
            // ...
            case let .space(width, rest):
                x += width.min
                if x >= containerWidth { try onOverflow() }
                line.elements.append(.space(width))
                current = rest
            // ...
            }
        }

    }
}
```

```swift
enum Width {
    case absolute(CGFloat)
    case flexible(min: CGFloat)

    
    var min: CGFloat {
        switch self {
        case let .absolute(x): return x
        case let .flexible(min: x): return x
        }
    }
}
```

02:18 Instead of storing a `CGFloat` in the line element, we want to preserve all width information, so we change the associated value of `Line.Element.space` to be a `Width` as well:

```swift
struct Line {
    enum Element {
        case view(UIView, CGSize)
        case space(Width)
    }
    
    // ...
}
```

02:56 We can only compute a line's minimum width because we don't yet know how much space is available, so we rename the `width` properties of `Line` and `Line.Element` to `minWidth`:

```swift
struct Line {
    enum Element {
        case view(UIView, CGSize)
        case space(Width)
    }
    
    var elements: [Element]
    var space: CGFloat
    
    var minWidth: CGFloat {
        return elements.reduce(0) { $0 + $1.minWidth }
    }
}

extension Line.Element {
    var minWidth: CGFloat {
        switch self {
        case let .view(_, size): return size.width
        case let .space(width): return width.min
        }
    }
}
```

04:18 The horizontal helper method, which creates a horizontal line from layout elements, takes a space to be inserted between the elements. We replace the space parameter's type, `CGFloat`, with an optional `Width?` and we let it default to `nil`:

```swift
extension Array where Element == Layout {
    func horizontal(space: Width? = nil) -> Layout {
        guard var result = last else { return .empty }
        for l in dropLast().reversed() {
            if let width = space {
                result = .space(width, result)
            }
            result = l + result
        }
        return result
    }
}
```

05:02 Now we can define a flexible space in the view controller:

```swift
class ViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        
        // ...
        
        let horizontal: Layout = [episodeNumber.layout, episodeDate.layout, episodeViews.layout].horizontal(space: .flexible(min: 20))
        // ...
       
    }
}
```

05:13 The `apply` method is where we apply a layout. Here, we'll calculate the actual widths of the flexible spaces based on the space available in the container. For now, we just take the minimum space so that the code compiles again:

```swift
extension Layout {
    func apply(containerWidth: CGFloat) -> [UIView] {
        let lines = computeLines(containerWidth: containerWidth, onOverflow: { }, currentX: 0)
        var origin = CGPoint.zero
        var result: [UIView] = []
        for line in lines {
            origin.x = 0
            origin.y += line.space
            var lineHeight: CGFloat = 0
            for element in line.elements {
                switch element {
                case .space(let width):
                    origin.x += width.min
                case let .view(v, size):
                    // ...
                }
            }
            origin.y += lineHeight
        }
        return result
    }
}
```

## Computing Flexible Spaces

05:33 When we run the app, we get the same results as before, because we're always taking up the minimum amount of space, and we're basically ignoring any flexible spaces. In order to calculate the actual width each flexible space should get, we subtract the line's width from the container width, and we divide this extra space by the number of flexible spaces in the line:

```swift
extension Layout {
    func apply(containerWidth: CGFloat) -> [UIView] {
        // ...
        for line in lines {
            // ...
            let availableSpace = containerWidth - line.minWidth
            let flexibleSpace = availableSpace / CGFloat(line.numberOfFlexibleSpaces)
            // ...
        }
        // ...
    }
}
```

07:28 We add a property to `Line` to get the number of flexible spaces by counting the line's elements filtered by whether or not they are flexible. For this, we add an `isFlexible` property to the element itself. In this property, we defer to the `Width` value to ask if it's flexible:

```swift
struct Line {
    // ...
    
    var numberOfFlexibleSpaces: Int {
        return elements.filter { $0.isFlexible }.count
    }
}

extension Line.Element {
    var isFlexible: Bool {
        switch self {
        case .view(_, _): return false
        case let .space(width): return width.isFlexible
        }
    }
}

enum Width {
    // ...
    var isFlexible: Bool {
        switch self {
        case .absolute: return false
        case .flexible: return true
        }
    }
}
```

09:37 Now that we know how many flexible spaces there are, we can apply the actual flexible space instead of the minimum space. We pull the calculation of an absolute value out to a method on `Width`:

```swift
extension Layout {
    func apply(containerWidth: CGFloat) -> [UIView] {
        // ...
        for line in lines {
            // ...
            let availableSpace = containerWidth - line.minWidth
            let flexibleSpace = availableSpace / CGFloat(line.numberOfFlexibleSpaces)
            // ...
            for element in line.elements {
                switch element {
                case .space(let width):
                    origin.x += width.absolute(flexibleSpace: flexibleSpace)
                case let .view(v, size):
                    // ...
                }
            }
            // ...
        }
        // ...
    }
}
```

```swift
enum Width {
    // ...
    func absolute(flexibleSpace: CGFloat) -> CGFloat {
        switch self {
        case let .absolute(w): return w
        case let .flexible(min): return min + flexibleSpace
        }
    }
}
```

11:50 We run the app and see that the episode number label is left aligned and the date label is right aligned. When we rotate the device or change the font size, the date label still sticks to the right edge, as expected.

12:42 If we now add another label on the same line, we'll see that the available space is evenly divided over the two flexible spaces:

```swift
class ViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()        
        // ...

        let episodeNumber = UILabel(text: "Episode 123", size: .body)
        let episodeDate = UILabel(text: "September 23", size: .body)
        let episodeViews = UILabel(text: "1000", size: .body)
        
        let horizontal: Layout = [episodeNumber.layout, episodeDate.layout, episodeViews.layout].horizontal(space: .flexible(min: 20))
        // ...
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/121-landscape.png)

## To Be Continued

14:22 It would be very useful if views — like images, decorative elements, or labels — could have a flexible width as well. If that were the case, we could, for example, construct a row of labels of equal widths.

15:09 Another interesting feature for the layout library is that of wrapper views, which we can use to create inline boxes with rounded corners. 

So there's still a lot to be done! We'll continue next week.