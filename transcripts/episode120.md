00:06 Today we'll start refactoring our layout library in order to remove some inefficiency and code duplication. We currently do size calculation twice: first in our algorithm that checks whether a layout variation fits within a container, and then again in the code that applies a layout.

00:34 In the `apply` method, we iterate over the layout's elements, setting the views' frames. The `fits` method does basically the same thing, except it returns a Boolean without the "side effect" of setting a frame:

```swift
extension Layout {
    func apply(containerWidth: CGFloat) -> [UIView] {
        var result: [UIView] = []
        var origin: CGPoint = .zero
        var current: Layout = self
        var lineHeight: CGFloat = 0
        while true {
            switch current {
            case let .view(v, rest):
                result.append(v)
                let availableWidth = containerWidth - origin.x
                let size = v.sizeThatFits(CGSize(width: availableWidth, height: .greatestFiniteMagnitude))
                v.frame = CGRect(origin: origin, size: size)
                lineHeight = max(lineHeight, size.height)
                origin.x += size.width
                current = rest
            case let .space(width, rest):
                origin.x += width
                current = rest
            case let .newline(space, rest):
                origin.x = 0
                origin.y += lineHeight + space
                lineHeight = 0
                current = rest
            case let .choice(first, second):
                if first.fits(currentX: origin.x, containerWidth: containerWidth) {
                    current = first
                } else {
                    current = second
                }
            case .empty:
                return result
            }
        }
    }
    
    func fits(currentX: CGFloat, containerWidth: CGFloat) -> Bool {
        var x = currentX
        var current: Layout = self
        while true {
            switch current {
            case let .view(v, rest):
                let availableWidth = containerWidth - x
                let size = v.sizeThatFits(CGSize(width: availableWidth, height: .greatestFiniteMagnitude))
                x += size.width
                if x >= containerWidth { return false }
                current = rest
            case let .space(width, rest):
                x += width
                if x >= containerWidth { return false }
                current = rest
            case let .newline(_, rest):
                x = 0
                current = rest
            case let .choice(first, second):
                if first.fits(currentX: x, containerWidth: containerWidth) {
                    return true
                } else {
                    current = second
                }
            case .empty:
                return true
            }
        }
    }
}
```

01:06 We can remove this duplication by converting a `Layout` into an intermediate type with size information about the lines of views in the layout. In this step, we get rid of the nested structure of the `Layout` enum and we immediately select the best option from the `choice` cases. We'll end up with an array of lines, each holding an array of elements. After that, it's going to be very straightforward to set the frames of the views in each line.

## Computing Lines

02:00 We create a new struct, `Line`, that holds an array of elements. These elements can be either a view or a horizontal space. Vertical space is defined as a property on the `Line` itself:

```swift
struct Line {
    enum Element {
        case view(UIView, CGSize)
        case space(CGFloat)
    }
    
    var elements: [Element]
    var space: CGFloat
}
```

03:49 Now we need a function that takes a `Layout` and returns an array of `Line`. To compute lines from a `Layout`, we need to know both the container width the layout should fit in and an x-coordinate to start from.

To begin our implementation of the function, we can copy the `fits` method, because it does something very similar to what we need to do here, which is iterate over a current `Layout` until we find a `Layout.empty`, while calculating view sizes and keeping track of the available space. We also need a current `Line` to collect elements, along with an array of lines that we'll eventually return:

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
            }
        }
    }
}
```

06:32 In the `Layout.view` and `Layout.space` case, we add a new `Line.Element.view` and `Line.Element.space`, respectively, to the current line. We comment out the two lines of code, in which we check whether the new element fits within the given width (we'll come back to this later on):

```swift
extension Layout {
    func computeLines(containerWidth: CGFloat, currentX: CGFloat) -> [Line] {
        var x = currentX
        var current: Layout = self
        var lines: [Line] = []
        var line: Line = Line(elements: [], space: 0)
        while true {
            switch current {
            case let .view(v, rest):
                let availableWidth = containerWidth - x
                let size = v.sizeThatFits(CGSize(width: availableWidth, height: .greatestFiniteMagnitude))
                x += size.width
                line.elements.append(.view(v, size))
                //if x >= containerWidth { return false }
                current = rest
            case let .space(width, rest):
                x += width
                //if x >= containerWidth { return false }
                line.elements.append(.space(width))
                current = rest
            // ...
            }
        }
    }
}
```

08:00 In case of a `Layout.newline`, we have to append the current line to `lines` and then start a new line:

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
            case let .newline(space, rest):
                x = 0
                lines.append(line)
                line = Line(elements: [], space: space)
                current = rest
            // ...
            }
        }
    }
}
```

08:42 In the `choice` case, we want to take the first layout option, compute its lines, and determine if they all fit. If they don't, we continue with the second layout option.

09:21 A `Line` contains size information about its elements, but no absolute positions. So in order to know whether the first line of the first layout option fits, we have to take the current `x` into account:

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
            case let .choice(first, second):
                let firstLines = first.computeLines(containerWidth: containerWidth, currentX: x)
                let firstLine = firstLines[0]
                let firstLineTooWide = x + firstLine.width >= containerWidth
                let remainder = firstLines.dropFirst()
                let remainderTooWide = remainder.contains { $0.width >= containerWidth }
                if firstLineTooWide || remainderTooWide {
                    current = second
                } else {
                    current = first
                }
            // ...
            }
        }
    }
}
```

13:12 To calculate the `width` of a line, we add up the widths of the line's elements:

```swift
struct Line {
    // ...
    
    var width: CGFloat {
        return elements.reduce(0) { $0 + $1.width }
    }
}

extension Line.Element {
    var width: CGFloat {
        switch self {
        case let .view(_, size): return size.width
        case let .space(width): return width
        }
    }
}
```

14:35 If we encounter the `empty` case, it means we've reached the end of the layout, so we can return the `lines` array — and we have to remember to include the current line we were working on:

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
            case .empty:
                lines.append(line)
                return lines
            }
        }
    }
}
```

## Applying Lines

15:08 We no longer need the `fits` method now, and in `apply`, we compute the layout's lines and apply them by calculating frames for all views. The structure of `apply` is somewhat different now — we don't switch over a `Layout` anymore, but instead we iterate over an array of lines:

```swift
extension Layout {
    func apply(containerWidth: CGFloat) -> [UIView] {
        let lines = computeLines(containerWidth: containerWidth, currentX: 0)
        var origin = CGPoint.zero
        var result: [UIView] = []
        for line in lines {
            origin.x = 0
            origin.y += line.space
            var lineHeight: CGFloat = 0
            for element in line.elements {
                switch element {
                case .space(let width):
                    origin.x += width
                case let .view(v, size):
                    result.append(v)
                    v.frame = CGRect(origin: origin, size: size)
                    origin.x += size.width
                    lineHeight = max(lineHeight, size.height)
                }
            }
            origin.y += lineHeight
        }
        return result
    }
}
```

19:43 We run the app and, using the accessibility inspector, check that the layout is being applied correctly with various font sizes.

## Cleaning Up Code

20:00 The `choice` case in `computeLines` can still be cleaned up a lot. After computing the first option's lines, we're separately calculating the width of the first line and then checking the widths of the other lines. We do so because the first line of the first layout option is a continuation of the line we're currently building up, which means the first element doesn't start at `x` zero. If we prepend the current line's elements to that first line, we can check the widths of all lines in one operation.

22:37 Also, if the first layout option's computed lines, together with the current line, fit in the container width, then we're done and we can immediately return the result array, `lines`, plus the computed lines:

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
            case let .choice(first, second):
                var firstLines = first.computeLines(containerWidth: containerWidth, currentX: x)
                firstLines[0].elements.insert(contentsOf: line.elements, at: 0)
                firstLines[0].space += line.space
                let tooWide = firstLines.contains { $0.width >= containerWidth }
                if tooWide {
                    current = second
                } else {
                    return lines + firstLines
                }
            // ...
            }
        }
    }
}
```

23:15 We run the app and check that everything still works the way we expect.

## To Dos

23:30 There's another optimization we can still make: we should have the option to stop computing lines once we encounter a line that doesn't fit in the given width. We only have to continue if there are no more layout alternatives left.

24:04 In general, the model of computing lines as an intermediate step is very useful. For example, it enables us to add flexible spacing: in the `apply` method, we can check a line's actual width and increase the spaces between the elements so that the views are aligned with both the leading and trailing edges of the container. Flexible spacing comes up in many designs, so it'll be a useful feature for our layout library. Let's add it in another episode.
