00:06 Today we'll implement the choice function of our pretty printing library. To make this work, we need to look at the left side of a `.choice` document, render it, and see if the result fits a certain width. If it doesn't, we pick the other one.

## Flattening a Tree

00:54 We can take an example from the [Haskell paper](https://homepages.inf.ed.ac.uk/wadler/papers/prettier/prettier.pdf) our library is based on. Let's say we want to display three parameters of a Swift function — e.g. `foo, bar, whatever`. In the paper, the author creates a choice between a version of this notation with newlines — i.e. `foo,\nbar,\nwhatever` — and a wider, flattened version in which the newlines are replaced by spaces.

01:39 They call this choice between a flattened document and a non-flattened document a group. We'll first create a grouping function, which enables us to build a sample document, and then we can implement how the choice function works.

02:05 In an extension of `Doc`, we write a function, `flatten`, which returns a new document. We switch over `self`, and we go over each of the possible cases. For simple cases, such as `.empty` and `.text`, we return the document as it is. In the `.sequence` and `.indent` cases, we flatten each of the nested documents. In the `.newline` case, we return a `.text` document containing a space. And finally, for `.choice`, we choose the widest document, which is the left one:

```swift
extension Doc {
    func flatten() -> Doc {
        switch self {
        case .empty:
            .empty
        case .text(let string):
            self
        case .sequence(let doc, let doc2):
            .sequence(doc.flatten(), doc2.flatten())
        case .newline:
            .text(" ")
        case .indent(let doc):
            .indent(doc.flatten())
        case .choice(let doc, _):
            doc
        }
    }
}
```

03:27 Converting newlines to spaces might not always be what we want to do when flattening a document. It depends on the type of document or programming language we're representing. We could make this configurable by adding a replacement string to the `flatten` function.

03:52 The `group` function creates a choice between a flattened document and its original, unflattened version. This means we'll first try to render the document with spaces, but if that doesn't fit, we'll render the document with newlines:

```swift
extension Doc {
    func flatten() -> Doc {
        // ...
    }

    func group() -> Doc {
        .choice(flatten(), self)
    }
}
```

04:12 We can now create an example document from a list of arguments that are separated over multiple lines:

```swift
let arguments: Doc = .text("aLongerArgument: 1,") + .newline + .text("bar: true")
```

05:06 Then we create a group from the `arguments` document, and we insert it in between the parentheses of our sample function. When the `.choice` document of this group is rendered, we'll first try to fit the arguments on one line, but if that doesn't fit the available width, the arguments will wrap to two lines:

```swift
let doc: Doc = .text("func hello(") + arguments.group() + .text(") {") + .indent(.newline + .text("print(\"Hello\")")) + .newline + .text("}")
```

## Choice

06:08 Next, we need to implement the `.choice` case in the `render` function by pushing the left document onto the stack, rendering it, and checking if it fits. If it does, we return the rendered document. Otherwise, we revert it and we render the choice's right document:

```swift
struct PrettyState {
    var columnWidth: Int
    var stack: [(indentation: Int, Doc)]
    var tabWidth = 4

    init(columnwidth: Int, doc: Doc) {
        self.columnWidth = columnwidth
        self.stack = [(0, doc)]
    }

    mutating func render() -> String {
        guard let (indentation, el) = stack.popLast() else { return "" }
        switch el {
        // ...
        case .choice(let doc, let doc2):
            let copy = self
            stack.append((indentation, doc))
            let attempt = render()
            if attempt.fits(width: columnWidth) {
                return attempt
            } else {
                self = copy
                stack.append((indentation, doc2))
                return render()
            }
        }
    }
}
```

08:26 We implement the `fits` method in an extension of `String` by taking a prefix up to the first newline character and checking if its character count is less than or equal to the given width:

```swift
extension String {
    func fits(width: Int) -> Bool {
        prefix { !$0.isNewline }.count <= width
    }
}
```

09:38 When we run this, we do see the document switching between the two versions as we move the slider, but the arguments don't wrap at the point we expect them to. This happens because we aren't considering the current character position when rendering a `.choice`. In other words, at the point where we render the function's arguments, we check if the rest of the line fits in the available width, but we ignore the column position at the start of the choice. 

10:34 To keep track of the current column, we add a property to `PrettyState`. Then we go over all the cases. For an `.empty` document, we don't need to do anything. In the `.text` case, we advance the current column by the length of the string before we continue rendering. In the case of `.newline`, we reset the current column to zero, or rather, to the current indentation level:

```swift
struct PrettyState {
    var columnWidth: Int
    var stack: [(indentation: Int, Doc)]
    var tabWidth = 4
    var currentColumn = 0

    // ...

    mutating func render() -> String {
        guard let (indentation, el) = stack.popLast() else { return "" }
        switch el {
        case .empty:
            return "" + render()
        case .text(let string):
            currentColumn += string.count
            return string + render()
        case .sequence(let doc, let doc2):
            stack.append((indentation, doc2))
            stack.append((indentation, doc))
            return render()
        case .newline:
            let spaces = indentation * tabWidth
            currentColumn = spaces
            return "\n" + String(repeating: " ", count: spaces) + render()
        case .indent(let doc):
            stack.append((indentation + 1, doc))
            return render()
        // ...
        }
    }
}
```

12:13 In the `.choice` case, we need to subtract the current column from the column width to check if the rendered string fits in the remaining space:

```swift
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
        case .choice(let doc, let doc2):
            let copy = self
            stack.append((indentation, doc))
            let attempt = render()
            if attempt.fits(width: columnWidth-currentColumn) {
                return attempt
            } else {
                self = copy
                stack.append((indentation, doc2))
                return render()
            }
        }
    }
}
```

12:38 This still doesn't make the line wrap where we expect it to. On the line where we check if the rendered string fits the remaining space, the `currentColumn` variable holds the value after the render call, but we want to use the value it had before we render the `attempt` string, so we use the property from the stored `copy` state:

```swift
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
        case .choice(let doc, let doc2):
            let copy = self
            stack.append((indentation, doc))
            let attempt = render()
            if attempt.fits(width: columnWidth-copy.currentColumn) {
                return attempt
            } else {
                self = copy
                stack.append((indentation, doc2))
                return render()
            }
        }
    }
}
```

13:25 To improve the wrapped version of the arguments, we indent the second argument:

```swift
let arguments: Doc = .text("aLongerArgument: 1,") + .indent(.newline + .text("bar: true"))
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/394-1.png)


14:05 We could now very easily flatten the entire document onto a single line if we want to:

```swift
struct ContentView: View {
    @State var width = 20.0
    var body: some View {
        VStack {
            VStack(alignment: .leading) {
                Text(String(repeating: ".", count: Int(width)))
                Text(doc.group().pretty(columns: Int(width)))
                    .fixedSize()
            }
            Spacer()
            Slider(value: $width, in: 0...80)
        }
        .monospaced()
        .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/394-2.png)

14:37 If we remove the `group` call again, the document no longer renders on one line, because newlines aren't automatically replaced by spaces. Doing so is a deliberate choice, which allows us to specify a more syntax-aware wrapping. That way, we retain control over how our document is presented, because rendering everything on one line might not make the document more readable, nor will blindly wrapping to very narrow widths.

## Next Steps

15:30 So far so good, but there are a few more things we could do to improve our pretty printer, e.g. make it easier to construct these documents, or look into the issue that not every newline should become a space. Let’s look at some of these things next time.
