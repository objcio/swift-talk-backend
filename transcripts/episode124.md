00:06 Today we'll continue working on our boxes. Last time, we ended by wrapping two boxes inside a blue box. This caused the flexible space between the two boxes to disappear because boxes are always laid out using the minimum width:

![](https://d2sazdeahkz1yk.cloudfront.net/images/123-3a.png)

00:52 We now want to be able to give the blue box a flexible width so that it spans the width of its container.

## Adding Width to a Box

01:11 We add `Width` as an associated value to the `.box` case of the `Layout` enum:

```swift
indirect enum Layout {
    case view(UIView, Layout)
    case space(Width, Layout)
    case box(contents: Layout, Width, wrapper: UIView?, Layout)
    case newline(space: CGFloat, Layout)
    case choice(Layout, Layout)
    case empty
}
```

01:25 Before, a box's width was always based on its contents, and we want to preserve this option as the default behavior. To prepare for this, we add a `basedOnContents` case to the `Width` enum:

```swift
enum Width: Equatable {
    case absolute(CGFloat)
    case flexible(min: CGFloat)
    case basedOnContents
}
```

02:20 `Width.isFlexible` returns `false` in case the width is based on contents:

```swift
enum Width {
    // ...

    var isFlexible: Bool {
        switch self {
        case .absolute: return false
        case .flexible: return true
        case .basedOnContents: return false
        }
    }
}
```

02:46 The `Line.Element` enum is used to represent computed layout elements after all choices are eliminated. We'll also need to store the `Width` value in the `.box` case of this enum:

```swift
struct Line {
    enum Element {
        case view(UIView, CGSize)
        case space(Width)
        case box([Line], Width, wrapper: UIView?)
    }
}
```

03:10 The `isFlexible` property of the box element currently always returns `false`, but that's wrong now that the box can have a flexible width:

```swift
extension Line.Element {
    var isFlexible: Bool {
        switch self {
        case .view: return false
        case let .box(_, w, _): return w.isFlexible
        case let .space(width): return width.isFlexible
        }
    }
    
    // ...
}
```

## Fixing minWidth

03:36 The `minWidth` property is currently written to return a value based on the box's contents. We can leave this calculation as it is in the `.basedOnContents` case.

But for the `.absolute` and `.flexible` cases, we have to return the minimum width based on the `Width` value itself, which is exactly what the `min` helper we wrote does:

```swift
extension Line.Element {
    // ...
    
    var minWidth: CGFloat {
        switch self {
        case let .view(_, size): return size.width
        case let .box(lines, w, wrapper):
            guard w == .basedOnContents else { return w.min }
            let margins = (wrapper?.layoutMargins).map { $0.left + $0.right } ?? 0
            return (lines.map { $0.minWidth }.max() ?? 0) + margins
        case let .space(width): return width.min
        }
    }
}
```

04:55 To make the expression `w == .basedOnContents` work, we have to make `Width` conform to `Equatable`. We only need to declare the conformance, because the implementation can be auto-synthesized by Swift in this case:

```swift
enum Width: Equatable {
    case absolute(CGFloat)
    case flexible(min: CGFloat)
    case basedOnContents
}
```

## Fixing absoluteWidth

05:14 The `absolute` helper on `Width` calculates a width value based on an amount of flexible space. However, we're missing some information in the `.basedOnContents` case: the width of the contents.

We either need to pass the contents into the helper method, or we need to move the helper to `Line.Element`, where we do know about the contents. We opt for the latter, and we rename the helper to `absoluteWidth`:

```swift
extension Line.Element {
    func absoluteWidth(flexibleSpace: CGFloat) -> CGFloat {
        switch width {
        case let .absolute(w): return w
        case let .flexible(min): return min + flexibleSpace
        case .basedOnContents: return minWidth
        }
    }
}
```

08:16 To keep the above switch statement compact, we add a computed property, `width`, that returns a `Width` for the line element:

```swift
extension Line.Element {
    var width: Width {
        switch self {
        case let .view(_, size): return .absolute(size.width)
        case let .space(w): return w
        case let .box(_, w, _): return w
        }
    }

    // ...
}
```

11:48 In the `apply` method, we now have to get the absolute width from the current line element, and not from the `Width` that's stored as the associated value of the `.space` case — which means we can ignore the associated value altogether:

```swift
extension Array where Element == Line {
    func apply(containerWidth: CGFloat, startAt: CGPoint) -> [UIView] {
        // ...
        for line in self {
            // ...
            for element in line.elements {
                switch element {
                // ...
                case .space(_):
                    origin.x += element.absoluteWidth(flexibleSpace: flexibleSpace)
                // ...
                }
            }
            // ...
        }
        return result
    }
}
```

12:18 We make the same call for the width calculation in the `.box` cases, thereby no longer using just the minimum width:

```swift
extension Array where Element == Line {
    func apply(containerWidth: CGFloat, startAt: CGPoint) -> [UIView] {
        // ...
        for line in self {
            // ...
            for element in line.elements {
                switch element {
                case let .box(contents, _, nil):
                    let width = element.absoluteWidth(flexibleSpace: flexibleSpace)
                    // ...
                case let .box(contents, _, wrapper?):
                    let width = element.absoluteWidth(flexibleSpace: flexibleSpace)
                    // ...
                }
            }
            // ...
        }
        return result
    }
}
```

12:52 The amount of flexible space of the current line is calculated by dividing the extra space over the number of flexible elements. This number includes flexible boxes, because we added the `.box` case to the `Line.Element.isFlexible` property earlier:

```swift
let flexibleSpace = availableSpace / CGFloat(line.numberOfFlexibleSpaces)
```

```swift
struct Line {
    // ...
    var numberOfFlexibleSpaces: Int {
        return elements.filter { $0.isFlexible }.count
    }
}
```

## More Fixes

13:34 In `computeLines`, we have to add the associated value for the `Width` to the pattern of the switch statement. In this method, we compute the minimum width based on the box's contents, for which we rely on the `minWidth` property, which we just worked on. If the box is flexible, it'll be stretched out later in `apply`. But here we only need to pass the `Width` value on to the resulting line element:

```swift
extension Layout {
    func computeLines(containerWidth: CGFloat, currentX: CGFloat) -> [Line] {
        // ...
        while true {
            switch current {
            // ...
            case let .box(contents, width, wrapper, rest):
                // ...
                let result = Line.Element.box(lines, width, wrapper: wrapper)
                x += result.minWidth
                line.elements.append(result)
                current = rest
            // ...
            }
        }
    }
}
```

14:33 In the `+` helper function, we also need to pass on the `Width` value:

```swift
func +(lhs: Layout, rhs: Layout) -> Layout {
    switch lhs {
    // ...
    case let .box(contents, width, wrapper, remainder):
        return .box(contents: contents, width, wrapper: wrapper, remainder + rhs)
    // ...
    }
}
```

14:43 We provide a `Width` in the convenience method that wraps a layout in a box, defaulting to `.basedOnContents`:

```swift
extension Layout {
    func box(wrapper: UIView? = nil, width: Width = .basedOnContents) -> Layout {
        return .box(contents: self, width, wrapper: wrapper, .empty)
    }
}
```

## An Internal Dilemma

15:00 The last question is what we return as the `min` value of `Width.basedOnContents`:

```swift
enum Width: Equatable {
    // ...
    
    var min: CGFloat {
        switch self {
        case let .absolute(x): return x
        case let .flexible(min: x): return x
        case .basedOnContents: // ?
        }
    }
}
```

This is an internal property and we never actually call it if we're dealing with `Width.basedOnContents`:

```swift
extension Line.Element {
    var minWidth: CGFloat {
        switch self {
        // ...
        case let .box(lines, w, wrapper):
            guard w == .basedOnContents else { return w.min }
            // ...
        case let .space(width): return width.min
        }
    }
}
```

So, we could return zero without causing any problems, but theoretically that would be incorrect. Alternatively, we could throw a fatal error and describe that it's not allowed, but one could argue we should've structured our types in a way that would make it impossible to create an invalid layout like `Line.Element.space(.basedOnContents)`. 

To save time, we just return zero and we add a reminder to refactor in the future:

```swift
enum Width: Equatable {
    // ...
    
    var min: CGFloat {
        switch self {
        case let .absolute(x): return x
        case let .flexible(min: x): return x
        case .basedOnContents: return 0 // todo: refactor enum
        }
    }
}
```

## Creating a Flexible Box

16:58 We run the app and get the same layout as before, which means everything still works correctly, and the blue box's width is based on its contents by default. But now we're able to make the blue box flexible:

```swift
let layout = [
    titleLabel, horizontal.or(vertical).box(wrapper: blueBox, width: .flexible(min: 0))
].vertical(space: 20)
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/124-1.png)

18:17 We could keep working on this layout library for months; we could improve the definition of the enums, we could add a `Width` to views, and we would like to use the content size as the minimum value for flexible widths. But the library's already in a state where we can do a lot with it.

18:51 Next week, we'll return to our original example, the flight status app, and see what's it like to build a more complex layout using this library.
