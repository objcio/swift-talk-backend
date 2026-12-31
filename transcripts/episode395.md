00:06 Today, we want to finally use our pretty printer to produce a proper typesetting for a Swift function. We've already used some basic building blocks, such as the choice operator, indentation, and newlines, but our current sample doesn't look quite right yet. 

00:24 In Swift, if a function's signature doesn't fit on one line, then the parameters after the first one should each wrap to a new line, and they should hang under the first character of the first parameter. If that still doesn't fit, the first parameter should also move to a separate line and be indented — we can find an example of this most narrow representation in the documentation:

![](https://d2sazdeahkz1yk.cloudfront.net/images/395-1.png)

## Joining Parameters

01:22 Maybe we can start by writing a few helpers before we tackle that hanging layout. First, we want to write a helper method that joins an array of parameters together. We can reduce a documents array — if it's non-empty — into a single document by inserting a separator between the documents:

```swift
extension Array where Element == Doc {
    func joined(separator: Doc) -> Doc {
        guard let f = first else { return .empty }
        return dropFirst().reduce(f) { $0 + separator + $1 }
    }
}
```

02:43 Copying the example from the documentation, we can now build a document of parameters by calling `joined` on an array. This makes our code a lot more readable:

```swift
let arguments = [
    .text("proposal: ProposedViewSize"),
    .text("subviews: Subviews"),
    .text("cache: inout ()")
].joined(separator: "," + .newline)
```

## String Literals

04:30 By conforming `Doc` to the `ExpressibleByStringLiteral` protocol, it becomes possible to write a string where a `Doc` is expected and automatically convert it into a `.text` document:

```swift
extension Doc: ExpressibleByStringLiteral {
    init(stringLiteral value: String) {
        self = .text(value)
    }
}
```

05:09 However, we should think about how to handle possible newlines in the string literal. We don't want to accidentally include newlines in a `.text` value, because that messes with our indentation, so we add an `assert` to the initializer for now:

```swift
extension Doc: ExpressibleByStringLiteral {
    init(stringLiteral value: String) {
        assert(!value.contains("\n"))
        self = .text(value)
    }
}
```

## Parameters Helper

05:58 The parameters are now printed on one line, if that fits. Otherwise, they wrap after the first parameter. But there's no indentation yet.

06:35 Rather than simply indenting the parameters, we want to construct a hanging layout, where the second and third parameter hang underneath the first parameter, such that their first characters are aligned.

07:01 We write a helper to build a parameter list document from an array of parameters. As a start, we can join the parameters with commas and newlines:

```swift
func parameters(_ params: [Doc]) -> Doc {
    params.joined(separator: "," + .newline)
}

let arguments = parameters([
    .text("proposal: ProposedViewSize"),
    .text("subviews: Subviews"),
    .text("cache: inout ()")
])
```

08:02 Then we want to create a special kind of indentation that places the parameters in a hanging layout. Currently, the `.indent` case modifies the behavior of `.newline` values by incrementing the number of tabs they render:

```swift
func parameters(_ params: [Doc]) -> Doc {
    .indent(params.joined(separator: "," + .newline))
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/395-2.png)

As we can see, the `proposal` parameter doesn't get indented; only the lines that follow a `.newline` do. But what we want is an operator that indents a line so that it hangs under the current column position.

09:21 We add a `.hang` case to `Doc`. In the `render` method, we have to handle this new case in a way similar to how we handle `.indent`, but instead of incrementing the current indentation, we want to use the current column as the indentation:

```swift
indirect enum Doc {
    case empty
    case text(String)
    case sequence(Doc, Doc)
    case newline
    case indent(Doc)
    case hang(Doc)
    case choice(Doc, Doc) // left is widest doc
}

struct PrettyState {
    var columnWidth: Int
    var stack: [(indentation: Int, Doc)]
    var tabWidth = 4
    var currentColumn = 0

    // ...

    mutating func render() -> String {
        guard let (indentation, el) = stack.popLast() else { return "" }
        switch el {
        // ...
        case .hang(let doc):
            stack.append((currentColumn, doc))
            return render()
        // ...
        }
    }
}
```

10:06 Up to now, we've defined the level of indentation as a number of tabs, instead of a number of spaces. We need to change this to make the `.hang` case work — when we render an `.indent` case, we should increment the indentation by `tabWidth`:

```swift
struct PrettyState {
    // ...
    mutating func render() -> String {
        guard let (indentation, el) = stack.popLast() else { return "" }
        switch el {
        // ...
        case .indent(let doc):
            stack.append((indentation + tabWidth, doc))
            return render()
        // ...
        }
    }
}
```

10:32 And in the `.newline` case, we no longer multiply `indentation` with `tabWidth` to calculate a number of spaces, rather we set the current column to the space-based `indentation` value directly:

```swift
struct PrettyState {
    // ...
    mutating func render() -> String {
        guard let (indentation, el) = stack.popLast() else { return "" }
        switch el {
        // ...
        case .newline:
            currentColumn = indentation
            return "\n" + String(repeating: " ", count: indentation) + render()
        // ...
        }
    }
}
```

10:43 In the `Doc.flatten` method, we have to handle the new `.hang` case:

```swift
extension Doc {
    func flatten() -> Doc {
        switch self {
        case .empty:
            .empty
        case .text(_):
            self
        case .sequence(let doc, let doc2):
            .sequence(doc.flatten(), doc2.flatten())
        case .newline:
            .text(" ")
        case .indent(let doc):
            .indent(doc.flatten())
        case .hang(let doc):
            .hang(doc.flatten())
        case .choice(let doc, _):
            doc
        }
    }

    func group() -> Doc {
        .choice(flatten(), self)
    }
}
```

11:21 Finally, we use the `.hang` layout in the parameters helper:

```swift
func parameters(_ params: [Doc]) -> Doc {
    .hang(params.joined(separator: "," + .newline))
}
```

11:32 Now, if the first line of the function doesn't fit on one line, the parameters will hang underneath each other:

![](https://d2sazdeahkz1yk.cloudfront.net/images/395-3.png)

11:47 If the available space shrinks even more, we want to move the first parameter to a separate line as well and give it a default indentation.

## Adding a Choice

12:00 It should be pretty easy to make that work. We pull the joined parameters out to a local variable, and then we create a `.choice` between a hanging layout and a new, indented layout. For the latter, we start with a `.newline`, followed by the first parameter, both indented, and we end with a `.newline` after the last parameter:

```swift
func parameters(_ params: [Doc]) -> Doc {
    let joined = params.joined(separator: "," + .newline)
    return .choice(.hang(joined), .indent(.newline + joined) + .newline)
}
```

13:15 This looks perfect — if we increase the available width enough, the printer switches to the hanging layout. But we never get to the single-line layout anymore. Somehow, we now only have a choice between the indented version with the newlines and the hanging version, and we lost the version that has all the parameters on a single line. However, we can bring that back by moving the `group` helper call to the joined parameters list:

```swift
func parameters(_ params: [Doc]) -> Doc {
    let joined = params.joined(separator: "," + .newline).group()
    return .choice(.hang(joined), .indent(.newline + joined) + .newline)
}

let arguments = parameters([
    .text("proposal: ProposedViewSize"),
    .text("subviews: Subviews"),
    .text("cache: inout ()")
])

let doc: Doc = .text("func hello(") + arguments + .text(") {") + .indent(.newline + .text("print(\"Hello\")")) + .newline + .text("}")
```

14:32 Now, if there's enough space, the parameters are all printed on the first line. In this case, it looks wide, but we can control the maximum width by changing the `columnWidth` of the pretty printer, e.g. we can set this to a conventional 80 columns. Which layout gets used depends entirely on the length of the parameters. With just two parameters, the signature can more easily fit on a single line:

```swift
let arguments = parameters([
    .text("proposal: ProposedViewSize"),
    .text("subviews: Subviews"),
    //.text("cache: inout ()")
])
```

## Possible Improvements

15:22 There are a number of ways in which we can still improve our library. It'd be nice to add syntax highlighting, if we think this functionality belongs in the same library. If we wanted to support non-monospaced fonts, we could change the available width property to a `CGFloat` and measure the size of an attributed string instead of counting characters. And it might be too complicated, but perhaps we could even integrate this into the layout system somehow and build a text view that automatically prints in different layouts depending on the proposed size.

16:06 Besides pretty-printing other things like attributed strings, we can also think about how we construct `Doc`s in our library, because it can be tedious to write code this way, even with lots of helper functions. Ideally, we'd parse code and automatically generate a pretty-printable document from it.

17:23 Having to remember how the pretty printer works is another pitfall. It's fine to construct a document initially, but if we look at the same code after a while, it's kind of tricky to make sense of the newlines, the indentation, and nested documents. For example, we tend to forget that the `.indent` case doesn't do anything unless it contains a `.newline`.

Let's leave it at this for now and see if we'll come back and do something about these issues.
