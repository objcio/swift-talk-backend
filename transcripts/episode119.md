00:06 Today we'll add some small features to our layout library, and we'll also write some helpers that make working with the library nicer.

00:24 More specifically, the helpers we'll write make it easier for us to write our code. Currently, we need to type out a complicated expression to build our layout:

```swift
let horizontal = Layout.view(episodeNumber, Layout.view(episodeDate, .empty))
let vertical = Layout.view(episodeNumber, .newline(Layout.view(episodeDate, .empty)))
let layout = Layout.view(titleLabel, .newline(
    .choice(horizontal, vertical)
    ))
```

00:44 Since we're building up a layout with associated enum values, each element adds a nested layer of parentheses. This results in code that looks messy.

## Adding Horizontal Space

01:02 To get started, first we'll add a way to set spacing between layout elements. We could already use a workaround and insert empty views as spaces, but the library should really offer a more lightweight solution.

01:25 We add a case to the `Layout` enum to express a horizontal fixed space:

```swift
indirect enum Layout {
    case view(UIView, Layout)
    case space(CGFloat, Layout)
    case newline(Layout)
    case choice(Layout, Layout)
    case empty
}
```

02:02 When we add the case to the enum, the compiler points us to the two switch statements that are no longer exhaustive. The first one is in the `Layout.apply` method. Here, we have to advance the running origin by the amount of space and assign the `rest` layout to the current variable:

```swift
extension Layout {
    func apply(containerWidth: CGFloat) -> [UIView] {
        // ...
        var origin: CGPoint = .zero
        var current: Layout = self
        // ...
        switch self {
        // ...
        case let .space(width, rest):
            origin.x += width
            current = rest
        // ...
        }
    }
}
```

02:57 We have to do the same thing in the `fits` method, which demonstrates the duplicated logic in our code; we'll definitely have to refactor this later.

After advancing the running `x`, we can return `false` if `x` is greater than the available width:

```swift
extension Layout {
    func fits(currentX: CGFloat, containerWidth: CGFloat) -> Bool {
        var x = currentX
        var current: Layout = self
        while true {
            switch current {
            // ...
            case let .space(width, rest):
                x += width
                if x >= containerWidth { return false }
                current = rest
            // ...
            }
        }
    }
}
```
 
04:05 Now we can use the new `space` case to insert horizontal spacing between the episode number and date labels:

```swift
let horizontal = Layout.view(episodeNumber, Layout.space(20, Layout.view(episodeDate, .empty)))
```

## Adding Vertical Space

04:39 We can encode vertical space directly in the `newline` case:

```swift
indirect enum Layout {
    case view(UIView, Layout)
    case space(CGFloat, Layout)
    case newline(space: CGFloat, Layout)
    case choice(Layout, Layout)
    case empty
}
```

05:34 Now, when we update the running origin in the `apply` method, we also have to add the spacing:

```swift
extension Layout {
    func apply(containerWidth: CGFloat) -> [UIView] {
        // ...
        switch self {
        // ...
        case let .newline(space, rest):
            origin.x = 0
            origin.y += lineHeight + space
            lineHeight = 0
            current = rest
        // ...
        }
    }
}
```

05:48 In the `fits` method, we can completely ignore the space value of a `newline` because we're only interested in whether or not a layout fits horizontally.

06:05 Where we define our layout, we also have to update every `newline` case with an amount of space (it would've been handy to have a default zero value):

```swift
let vertical = Layout.view(episodeNumber, .newline(space: 0, Layout.view(episodeDate, .empty)))
let layout = Layout.view(titleLabel, .newline(space: 20,
    .choice(horizontal, vertical)
    ))
```

## Writing Helpers

07:02 Next, we want to improve how we write down a layout. The code is hard to type and the nested enums make it look messy. We can start by writing a helper that creates a horizontal row from an array of layout elements:

```swift
extension Array where Element == Layout {
    func horizontal() -> Layout {
        // ...
    }
}
```

08:57 That means we have to convert an array into a single, nested enum value. We can do so by starting at the end of the array, and — if the array isn't empty — wrapping each element in the one that comes before it in the array. If we put it in terms of a linked list, we're prepending each previous array element to the resulting list.

Let's say we have a `+` operator that adds a `Layout` to the end of another `Layout`. Then we can write the prepending like so:

```swift
extension Array where Element == Layout {
    func horizontal() -> Layout {
        guard var result = last else { return .empty }
        for l in dropLast().reversed() {
            result = l + result
        }
        return result
    }
}
```

11:47 Let's write that `+` function. We switch over to the left-hand side `Layout` so we can determine what to do in each case. In most cases, we recursively add the right-hand side to the wrapped `Layout`. The only case that's different is `empty`, which we replace with the right-hand side `Layout` (analogous to `0 + x = x`):

```swift
func +(lhs: Layout, rhs: Layout) -> Layout {
    switch lhs {
    case let .view(v, remainder): 
        return .view(v, remainder + rhs)
    case let .space(w, r):
        return .space(w, r + rhs)
    case let .newline(space, r):
        return .newline(space: space, r + rhs)
    case let .choice(l, r):
        return .choice(l + rhs, r + rhs)
    case .empty:
        return rhs
    }
}
```

14:29 The `+` operation is like a concatenation: the layout to the right of the operator is appended to the layout on the left-hand side.

14:52 With this in place, the horizontal helper compiles so we can use it in our sample layout definition:

```swift
let horizontal: Layout = [.view(episodeNumber, .empty), .space(20, .empty), .view(episodeDate, .empty)].horizontal()
```

## Single View Layout Helper

16:07 It actually takes more code to write the same layout, but we've eliminated the nesting. We can now make the code shorter by adding a helper to `UIView`. This helper wraps the view in a `Layout.view`:

```swift
extension UIView {
    var layout: Layout {
        return .view(self, .empty)
    }
}
```

The compiler gives an error because this computed property conflicts with the `LayoutContainer`'s layout property. We can fix this by making the latter a private implementation detail and changing its name to `_layout`:

```swift
final class LayoutContainer: UIView {
    private let _layout: Layout
    init(_ layout: Layout) {
        self._layout = layout
        // ...
    }

    // ...

    override func layoutSubviews() {
        let views = _layout.apply(containerWidth: bounds.width)
        setSubviews(views)
    }
}
```

17:04 By using the computed `layout` property, our sample code gets shorter and more readable:

```swift
let horizontal = [episodeNumber.layout, .space(20, .empty), episodeDate.layout].horizontal()
```

## Inserting Horizontal Spaces

17:33 Next, we can get rid of the `space` element by adding a space parameter to the horizontal helper and giving it a default value of zero. If the space parameter is set to a value greater than zero, the helper inserts a `Layout.space` between each of the layout elements:

```swift
extension Array where Element == Layout {
    func horizontal(space: CGFloat = 0) -> Layout {
        guard var result = last else { return .empty }
        for l in dropLast().reversed() {
            if space > 0 {
                result = .space(space, result)
            }
            result = l + result
        }
        return result
    }
}
```

18:41 The call site now looks very concise:

```swift
let horizontal = [episodeNumber.layout, episodeDate.layout].horizontal(space: 20)
```

## Vertical Helper

19:30 A vertical helper, which converts an array of layout elements to a nested enum of `Layout.newline`s, is very similar to the horizontal helper:

```swift
extension Array where Element == Layout {
    // ...

    func vertical(space: CGFloat = 0) -> Layout {
        guard var result = last else { return .empty }
        for l in dropLast().reversed() {
            result = l + .newline(space: space, result)
        }
        return result
    }
}
```

21:12 Let's use this helper to create the vertical layouts:

```swift
let vertical = [episodeNumber.layout, episodeDate.layout].vertical()
let layout = [titleLabel.layout, .choice(horizontal, vertical)].vertical(space: 20)
```

22:12 It's good that we decided to write the helpers on an array of `Layout`, and not on an array of `UIView`, because now they also work with the `choice` element we use in our sample layout.

22:29 We test and make sure the layout switches to vertical when we increase the font size using the accessibility inspector.

## Choice Helper

22:38 As a last bit of syntactic sugar, we add a simple helper to create a `Layout.choice`:

```swift
extension Layout {
    func or(_ other: Layout) -> Layout {
        return .choice(self, other)
    }
}
```

23:30 This makes the sample code even more readable, and it conveys our intentions better:

```swift
let layout = [titleLabel.layout, horizontal.or(vertical)].vertical(space: 20)
```

## Next Steps

23:41 We're making good progress in building our layout library, but there are a few things missing. For example, we still have to deal with some duplicate code. We also have to do something about the repeated calculations done in the `apply` and `fits` methods. Additionally, we can't yet implement features like flexible space with the code as it is now. 

So the next step is to do a big refactoring, and after that's done, we can move on to more advanced features.
