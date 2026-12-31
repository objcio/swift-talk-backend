00:06 Let's continue with our Markdown rendering. Today we'll apply [the tagless-final approach](http://okmij.org/ftp/tagless-final/index.html) we discussed with Brandon in episodes [#88](https://talk.objc.io/episodes/S01E88-extensible-libraries-1-enums-vs-classes) and [#89](https://talk.objc.io/episodes/S01E89-extensible-libraries-2-protocol-composition): using protocols instead of enums to make libraries more extensible.

00:43 We always write our books in Markdown files, which we then render to various formats. From our book rendering project, we took a protocol representing Markdown trees, `Block`, and simplified it so that it only describes paragraphs and code blocks. We now want to render these blocks into attributed strings. Later, we'll also want to render the blocks to HTML, which we need to do to export to EPUB files, for example.

01:18 The plan for today is to render a Markdown sample to an `NSAttributedString` and add syntax highlighting to the code blocks.

## Setup

01:40 The `Block` protocol and the sample Markdown tree are already in place:

```swift
protocol Block {
    static func paragraph(text: String) -> Self
    static func codeBlock(text: String, language: String?) -> Self
}

func markdown<B: Block>() -> [B] {
    return [
        B.paragraph(text: "Some paragraph text..."),
        B.codeBlock(text:
            """
            let result = 3 + 5
            print("Hello World!")
            """
        , language: "swift")
    ]
}
```

01:53 There's also a view controller, and all it currently does is set an empty attributed string as a text view's content:

```swift
final class ViewController: NSViewController {
    @IBOutlet var textView: NSTextView!
    
    override func viewDidLoad() {
        super.viewDidLoad()
        textView.textStorage!.setAttributedString(NSAttributedString(string: ""))
    }
}
```

## Rendering to NSAttributedString

01:59 As a first step, we conform `NSAttributedString` to the `Block` protocol. When we let the compiler add the protocol stubs, we notice that the static methods should return a `Self`, and not an `NSAttributedString`. That's because all possible subclasses also have to conform to `Block`. For example, if we call one of the static methods on `NSMutableAttributedString`, the return value also has to be an `NSMutableAttributedString`. So we can support all subclasses by calling `.init` without an explicit type:

```swift
extension NSAttributedString: Block {
    static func paragraph(text: String) -> Self {
        return .init(string: text)
    }
    
    static func codeBlock(text: String, language: String?) -> Self {
        return .init(string: text)
    }
}
```

03:46 The `markdown` function from before can return anything that conforms to `Block`, so we can now use it to get an array of `NSAttributedString`:

```swift
override func viewDidLoad() {
    super.viewDidLoad()
    let strings: [NSAttributedString] = markdown()
    let result = strings.join(separator: "\n\n")
    textView.textStorage!.setAttributedString(result)
}
```

04:39 This works, and the sample Markdown shows up in the text view.

## Highlighting

05:23 The next step is to highlight code blocks. We only focus on highlighting Swift, as we don't know how to highlight other languages:

```swift
extension NSAttributedString: Block {
   // ...
    
    static func codeBlock(text: String, language: String?) -> Self {
        if language == "swift" {
            // Add syntax highlighting

        } else {
            return .init(string: text)
        }
    }
}
```

05:49 We use SourceKit to extract information about the code we need for highlighting. We can do a quick walkthrough of our (also) simplified version of a small SourceKit wrapper.

06:06 The first part is the `Kind` enum, describing the only token kinds we support: keywords and strings. SourceKit returns long type names to us, each of which we turn into a `Kind` using an initializer:

```swift
enum Kind: Int {
    case keyword
    case string
    case other
    
    init?(sourceKitType type: String) {
        switch type {
        case "source.lang.swift.syntaxtype.keyword": self = .keyword
        case "source.lang.swift.syntaxtype.string": self = .string
        default: self = .other
        }
    }
}
```

06:27 [SourceKitten](https://github.com/jpsim/SourceKitten) is a command line tool that uses SourceKit to analyze a Swift file, and it spits out JSON with highlighting info. To highlight a code string, we write it to a Swift file in a temporary directory, we run SourceKitten on it, and we parse the returned JSON, converting each token to a `Range<String.Index>` and a `Kind`:

```swift
func highlightSyntax(code: String) throws -> [(Range<String.Index>, Kind)] {
    let tempDir = NSURL(fileURLWithPath: NSTemporaryDirectory())
    let tmpFile = tempDir.appendingPathComponent(UUID().uuidString + ".swift")!
    try! code.write(to: tmpFile, atomically: true, encoding: .utf8)
    let data = Process.execute(path: "/usr/local/bin/sourcekitten", arguments: ["syntax", "--file", tmpFile.path])
    let objs = try! JSONSerialization.jsonObject(with: data, options: [])
    return (objs as! [[String:Any]]).map { dict in
        let offset = dict["offset"] as! Int
        let length = dict["length"] as! Int
        let offsetStart = code.utf8.index(code.startIndex, offsetBy: offset)
        let offsetEnd = code.utf8.index(offsetStart, offsetBy: length)
        let range = Range(offsetStart..<offsetEnd)
        return (range, Kind(sourceKitType: dict["type"] as! String)!)
    }
}
```

07:23 Back in our rendering code, we process the found ranges by adding attributes to an `NSMutableAttributedString`. We then need to calculate each range to the corresponding `NSRange` to set the foreground color attribute. Finally, we convert the resulting mutable string back to an `NSAttributedString` and return it:

```swift
extension NSAttributedString: Block {
    // ...
    
    static func codeBlock(text: String, language: String?) -> Self {
        if language == "swift" {
            let result = NSMutableAttributedString(string: text)
            let highlights: [(Range<String.Index>, Kind)] = try! highlightSyntax(code: text)
            for highlight in highlights {
                let range = NSRange(highlight.0, in: text)
                let color = NSColor.red
                result.addAttribute(.foregroundColor, value: color, range: range)
            }
            return .init(attributedString: result)
        } else {
            return .init(string: text)
        }
    }
}
```

11:59 Running this, we see that every highlighted word is now red. We extend `Kind` with a computed property, `color`, to make a distinction between different kinds of elements:

```swift
extension Kind {
    var color: NSColor {
        switch self {
            case .keyword: 
                return .red
            case .string:
                return .blue
            case .other:
                return .black
        }
    }
}
```

13:02 This makes it easy to set the color of each highlight based on its kind:

```swift
for highlight in highlights {
    let range = NSRange(highlight.0, in: text)
    let color = highlight.1.color
    result.addAttribute(.foregroundColor, value: color, range: range)
}
```

## Intermediate Syntax Tree

13:23 What we did works beautifully, but there's some room for improvement. If we want to add highlighting to the HTML renderer, we'd have to repeat a lot of the above steps. Instead, we want to introduce an intermediate syntax tree that incorporates the Markdown blocks as well as the code highlighting. This tree can then easily be rendered into various formats. We also did this when we developed [Deckset](https://www.decksetapp.com/): we transformed the Markdown to add special cases, like a background image, that aren't available in Markdown.

14:25 Just as we did in the episode about extending libraries, we write an additional protocol to express a new capability:

```swift
protocol HighlightedCode {
    static func highlight(text: String, tokens: [(Range<String.Index>, Kind)]) -> Self
}
```

15:10 Ideally, we'd want to write a function that takes any type of `Block` and returns something that conforms to both `Block` and `HighlightedCode` — but we can't express it like this:

```swift
func transformMarkdown<B: Block, C>(b: B) -> C where C: Block & HighlightedCode {}
```

15:55 After some experimentation, we found a relatively easy way to encode something like the above transformation. First, we write a generic struct that wraps a `Result` type, and the wrapped `Result` type conforms to both protocols:

```swift
struct Highlight<Result> where Result: Block & HighlightedCode {
    let rendered: Result
}
```

16:39 Then, we make `Highlight` conform to `Block`:

```swift
extension Highlight: Block {
    static func paragraph(text: String) -> Highlight<Result> {
        return Highlight(rendered: .paragraph(text: text))
    }
    
    static func codeBlock(text: String, language: String?) -> Highlight<Result> {
        if language == "swift" {
            let tokens: [(Range<String.Index>, Kind)] = try! highlightSyntax(code: text)
            return Highlight(rendered: .highlight(text: text, tokens: tokens))
        } else {
            return Highlight(rendered: .codeBlock(text: text, language: language))
        }
    }
}
```

17:10 We don't need to do anything in the paragraph case — since we know that `Result` conforms to `Block`, we just return a `.paragraph` block.

17:50 In the code block case, we make the distinction between languages. For Swift code, we get the highlight tokens and we return a `Result.highlight` with said tokens. For other languages, we return a plain code block.

18:50 This way, we've written the highlighting logic once, and it can be used to render to both attributed strings and HTML.

19:14 As a next step, we make `NSAttributedString` conform to `HighlightedCode` using a lot of the code we had before:

```swift
extension NSAttributedString: HighlightedCode {
    static func highlight(text: String, tokens: [(Range<String.Index>, Kind)]) -> Self {
        let result = NSMutableAttributedString(string: text)
        for highlight in tokens {
            let range = NSRange(highlight.0, in: text)
            let color = highlight.1.color
            result.addAttribute(.foregroundColor, value: color, range: range)
        }
        return .init(attributedString: result)
    }
}
```

20:51 The extension above does all the syntax highlighting. This makes the conformance to `Block` very clean again:

```swift
extension NSAttributedString: Block {
    static func paragraph(text: String) -> Self {
        return .init(string: text)
    }
    
    static func codeBlock(text: String, language: String?) -> Self {
        return .init(string: text)
    }
}
```

21:12 The code compiles, but the displayed text is no longer highlighted. In the view controller, we still have to specify which type we want the Markdown tree to be rendered to: `Highlight`. After doing so, we have to map over the `Highlight` array to get the wrapped strings out:

```swift
final class ViewController: NSViewController {
    @IBOutlet var textView: NSTextView!
    
    override func viewDidLoad() {
        super.viewDidLoad()
        let strings: [Highlight<NSAttributedString>] = markdown()
        let result = strings.map { $0.rendered }.join(separator: "\n\n")
        textView.textStorage!.setAttributedString(result)
    }
}
```

## Discussion

22:14 We can conform an HTML backend to the `Block` and `HighlightedCode` protocols in order to render the Markdown tree to HTML instead of to attributed strings. Using these separate protocols makes a lot of sense; we don't want to build Swift syntax highlighting directly into a generic Markdown library. The `Block` protocol can exist inside the library, whereas the domain-specific `HighlightedCode` protocol belongs inside our project as an extension of the library.

22:46 The cool thing is that everything is checked at compile time. This is helpful if we decide to extend the Markdown library with other cases and only support these cases with a specific renderer. For example, if we try to pass a document featuring special LaTeX commands into an HTML renderer, the compiler will complain.

23:10 It's somewhat awkward to write wrappers like the `Highlight` struct and to rely on the explicit type specification to drive what kind of results you get, but you get used to it once you've done it a couple of times. It's weirder than the code we usually write, but it's the price we pay for having both type safety and extensibility.
