00:06 We decided to revisit our pretty printer once more to talk about annotations. Sometimes, we want to do more than print plain text. For example, we'd like to add information to our `Doc` that can be used for syntax highlighting. So rather than storing just a string, we want to include some metadata about the string being a Swift keyword or a type name.

00:40 In addition to syntax highlighting, we can also think of a `Doc` that allows us to generate tooltips like in Xcode, so that we can hover over a symbol and see some documentation about the symbol. Rather than limiting ourselves to a specific kind of annotation, we want to at least make `Doc` generic over an annotation type and then see how we can make use of this enhancement.

## Annotation Type Parameter

01:08 We add an associated value to the `.text` case so that we can store an optional annotation. Using an optional doesn't feel quite right to us, but this way, we don't have to define an empty annotation separately, so let's go with it for now:

```swift
indirect enum Doc<Ann> {
    case empty
    case text(String, Ann?)
    case sequence(Doc, Doc)
    case newline
    case indent(Doc)
    case hang(Doc)
    case choice(Doc, Doc) // left is widest doc
}
```

01:43 And `.text` is really the only case that contains content. The other cases are purely structural, and their associated `Doc` values inherit the same generic parameter by default, so we don't need to make any other changes.

01:48 `PrettyState` needs to become generic as well:

```swift
struct PrettyState<Ann> {
    var columnWidth: Int
    var stack: [(indentation: Int, Doc<Ann>)]
    var tabWidth = 4
    var currentColumn = 0

    init(columnWidth: Int, doc: Doc<Ann>) {
        self.columnWidth = columnWidth
        self.stack = [(0, doc)]
    }

    // ...
}
```

01:59 The `render` method can no longer return only a string, because we want to somehow preserve the annotations from the `Doc` elements. We could return a single string, but then we'd also have to build up an array of string indices and annotations, and that seems pretty complicated. Instead, we can return an array of tuples, each tuple containing a string an an optional annotation — basically copying the associated values of the `.text` cases into an array:

```swift
struct PrettyState<Ann> {
    // ...
    mutating func render() -> [(String, Ann?)] {
        guard let (indentation, el) = stack.popLast() else { return [] }
        switch el {
        // ...
        case .text(let string, let ann):
            currentColumn += string.count
            return [(string, ann)] + render()
        // ...
        }
    }
}
```

03:27 For the `.empty` case, we can remove the empty string and just return the result of the next `render` call:

```swift
struct PrettyState<Ann> {
    // ...
    mutating func render() -> [(String, Ann?)] {
        guard let (indentation, el) = stack.popLast() else { return [] }
        switch el {
        case .empty:
            return render()
        // ...
        }
    }
}
```

04:15 For `.newline`, we wrap the appended string in a tuple, with `nil` for the annotation:

```swift
struct PrettyState<Ann> {
    // ...
    mutating func render() -> [(String, Ann?)] {
        guard let (indentation, el) = stack.popLast() else { return [] }
        switch el {
        // ...
        case .newline:
            currentColumn = indentation
            return [("\n" + String(repeating: " ", count: indentation), nil)] + render()
        // ...
        }
    }
}
```

04:51 For `.choice`, we need to change the way we check if the widest document fits in the available space. Since `attempt` now holds an array of tuples instead of a string, we need to combine the strings from the tuples array into one:

```swift
struct PrettyState<Ann> {
    // ...
    mutating func render() -> [(String, Ann?)] {
        guard let (indentation, el) = stack.popLast() else { return [] }
        switch el {
        // ...
        case .choice(let doc, let doc2):
            let copy = self
            stack.append((indentation, doc))
            let attempt = render()
            let plain = attempt.map { $0.0 }.joined()
            if plain.fits(width: columnWidth-copy.currentColumn) {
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

06:22 In the original [paper](https://homepages.inf.ed.ac.uk/wadler/papers/prettier/prettier.pdf) about this pretty printer, the document gets rendered lazily, and this is aborted when a newline is encountered. That's a more optimal algorithm than rendering the entire remainder of the document, like we're doing. We could improve this by keeping track of whether the current column index crosses a certain threshold or whether we've encountered a newline while combining strings.

06:38 Moving on to the `Doc.flatten` method, we simplify the pattern check on the `.text` case, so that we don't have to add another underscore for the second associated value. We also add a default `nil` value for the annotation, so that the implementation of how we handle the `.newline` case automatically compiles:

```swift
indirect enum Doc<Ann> {
    // ...
    case text(String, Ann? = nil)
    // ...
}

// ...

extension Doc {
    func flatten() -> Doc {
        switch self {
        case .empty:
            .empty
        case .text:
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

07:15 The `Doc.pretty` method should return the same result type as the `render` method:

```swift
extension Doc {
    func pretty(columns: Int) -> [(String, Ann?)] {
        var state = PrettyState(columnWidth: columns, doc: self)
        return state.render()
    }
}
```

07:36 The helper for joining the `Doc` elements from an array can no longer be written in an extension, because we need to specify a generic parameter. So we get rid of the extension, and we write the helper as a free function that takes an array of `Doc`s:

```swift
func joined<A>(_ elements: [Doc<A>], separator: Doc<A>) -> Doc<A> {
    guard let f = elements.first else { return .empty }
    return elements.dropFirst().reduce(f) { $0 + separator + $1 }
}
```

08:32 In the `parameters` helper, we now need to use the free `joined` function. And in this helper, we can specify an annotation type for our use case, i.e. an enum representing various kinds of syntax elements:

```swift
enum SyntaxKind {
    case keyword
    case type
}

func parameters(_ params: [Doc<SyntaxKind>]) -> Doc<SyntaxKind> {
    let j = joined(params, separator: "," + .newline).group()
    return .choice(.hang(j), .indent(.newline + j) + .newline)
}
```

## Rendering Docs and Annotations

10:44 In `ContentView`, we want to render a `Doc` into a combination of text views with different colors for different syntax elements. But first, we write a function that renders a document into a plain string, basically getting rid of the annotations:

```swift
func renderPlainText<A>(_ doc: [(String, A?)]) -> String {
    doc.map { $0.0 }.joined()
}
```

11:31 Next, we write a function that renders our syntax-annotated document by reducing it into a `Text` view. We add a `color` property to `SyntaxKind`, and for the pieces with a non-`nil` annotation, we use the annotation's color for the text's foreground style:

```swift
func renderText(_ doc: [(String, SyntaxKind?)]) -> Text {
    doc.reduce(Text("")) { t, piece in
        t + Text(piece.0).foregroundStyle(piece.1?.color ?? .primary)
    }
}

// ...

enum SyntaxKind {
    case keyword
    case type

    var color: Color {
        switch self {
        case .keyword:
            return .purple
        case .type:
            return .teal
        }
    }
}
```

13:16 We can now render the text in `ContentView`:

```swift
struct ContentView: View {
    @State var width = 20.0
    var body: some View {
        VStack {
            VStack(alignment: .leading) {
                Text(String(repeating: ".", count: Int(width)))
                renderText(doc.pretty(columns: Int(width)))
                    .fixedSize()
            }
            Spacer()
            Slider(value: $width, in: 0...120)
        }
        .monospaced()
        .padding()
    }
}
```

## Updating the Sample Doc

13:40 Nothing has changed, because our document doesn't have any annotations yet. We can start by annotating the `"func"` keyword:

```swift
func keyword(_ string: String) -> Doc<SyntaxKind> {
    .text(string, .keyword)
}

let doc: Doc = keyword("func") + .text(" hello(") + arguments + .text(") {") + .indent(.newline + .text("print(\"Hello\")")) + .newline + .text("}")
```

14:21 Let's also annotate the type names of our parameters:

```swift
func type(_ string: String) -> Doc<SyntaxKind> {
    .text(string, .type)
}

let arguments = parameters([
    .text("proposal: ") + type("ProposedViewSize"),
    .text("subviews: ") + type("Subviews"),
    .text("cache: ") + keyword("inout") + type(" ()")
])
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/396-1.png)

## Conclusion

15:28 Instead of annotating the `Doc` values, we could also render a string in plain text and parse it for syntax highlighting afterward. But in cases where we already have the syntax information upfront, the annotations come in handy.

15:52 And by not having to parse the code as a single string, we're free to construct more complicated views. We're now constructing a `Text` view, but we could also build up an `HStack` for each line of code and a `VStack` to combine the lines. With those actual SwiftUI views in place, we could make use of gestures, and effects, and whatever else we want.

16:10 Going forward, the implementation of our library will get more nitty-gritty and complicated, but we can always see if we'll do another follow-up.
