00:06 We're still in the process of improving our Markdown playgrounds app. After adding the ability to execute Swift code snippets, we now want to highlight the Swift syntax in these snippets.

00:25 Apple has extracted a tool called [SwiftSyntax](https://github.com/apple/swift-syntax) from the Swift compiler and made it available as a package, and we can use it in our project for highlighting Swift code. We'll first focus on making that work without yet worrying too much about performance.

## Parsing Swift

00:51 We've added SwiftSyntax as a dependency to our project:

```swift
let package = Package(
    // ...
    dependencies: [
        .package(url: "https://github.com/objcio/commonmark-swift", .branch("swift-5")),
        .package(url: "https://github.com/apple/swift-syntax.git", .exact("0.40200.0")),
    ],
    // ...
)
```

01:03 The moment we parse and highlight the Markdown document and come across a code block is when we'll use SwiftSyntax to add highlighting to the Swift code as well.

01:40 We pull out the code string so that we can call a new method on it that will return the tokens for highlighting:

```swift
extension NSMutableAttributedString {
    // ...
    func highlightMarkdown() -> [CodeBlock] {
        // ...
        node.visitAll(defaultAttributes) { c, attributes in
            // ...
            switch c.type {
            // ...
            case CMARK_NODE_CODE_BLOCK:
                addAttribute(.backgroundColor, value: NSColor.windowBackgroundColor, range: nsRange)
                addAttribute(.font, value: NSFont(name: "Monaco", size: attributes.size)!, range: nsRange)
                let code = c.literal!
                codeBlocks.append(CodeBlock(text: code, range: nsRange))
                let tokens = code.highlightSwift()
            default:
                break
            }
        }
        return codeBlocks
    }
}
```

02:31 We write that new method in an extension of `String`. Each token it returns contains a range of `String.Index` and specifies which kind of token it is. We start out with keywords, strings, and numbers as the different kinds of tokens:

```swift
struct Token {
    var range: Range<String.Index>
    var kind: Kind
    
    enum Kind {
        case keyword
        case string
        case number
    }
}

extension String {
    func highlightSwift() -> [Token] {
    
        return []
    }
}
```

03:34 In order to find tokens in the code string, `self`, we have to let SwiftSyntax parse it. The only interface that SwiftSyntax offers for parsing code takes a file, so the string needs to be stored in a file.

04:13 We create a temporary directory, and in it, we define a random file name using a UUID:

```swift
extension String {
    func highlightSwift() -> [Token] {
        let tempDir = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
        let fileName = "\(UUID().uuidString).swift"
        let file = tempDir.appendingPathComponent(fileName)
        
        return []
    }
}
```

04:59 It should already be obvious that this technique isn't very efficient, because we have to create a file for each code block, and SwiftSyntax has to read those files. But we'll come up with a faster solution later on.

05:16 Now that we have a file path, we can write the code string to it and then ask SwiftSyntax to parse it:

```swift
import SwiftSyntax

extension String {
    func highlightSwift() -> [Token] {
        let tempDir = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
        let fileName = "\(UUID().uuidString).swift"
        let file = tempDir.appendingPathComponent(fileName)
        try! write(to: file, atomically: true, encoding: .utf8)
        let parsed = try! SyntaxTreeParser.parse(file)
        return []
    }
}
```

06:09 SwiftSyntax returns a parsed syntax tree, and this tree can be walked with a so-called rewriter. We create a custom rewriter that doesn't change any of the nodes but instead collects the tokens we're interested in:

```swift
final class SwiftHighlighterRewriter: SyntaxRewriter {
}
```

07:03 We instantiate a rewriter and tell it to visit the parsed tree. This starts the recursive process of visiting each node in the tree, and finally a rewritten tree is returned. We're not interested in this new tree (because we won't actually rewrite anything); we only care about the tokens that will be collected by the rewriter:

```swift
extension String {
    func highlightSwift() -> [Token] {
        let tempDir = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
        let fileName = "\(UUID().uuidString).swift"
        let file = tempDir.appendingPathComponent(fileName)
        try! write(to: file, atomically: true, encoding: .utf8)
        let parsed = try! SyntaxTreeParser.parse(file)
        let highlighter = SwiftHighlighterRewriter(code: self)
        _ = highlighter.visit(parsed)
        return []
    }
}
```

## Collecting String Tokens

07:49 By overriding the `visit` method of our rewriter and just printing the tokens we receive, we can figure out what to do next:

```swift
final class SwiftHighlighterRewriter: SyntaxRewriter {
    override func visit(_ token: TokenSyntax) -> Syntax {
        print(token)
    }
}
```

08:21 We run the app and type in a code block, and we crash because of an unknown token kind error. Apparently, we were a bit too eager to use `try!`. So we make the `highlightSwift` method throwing so that we can do a single check at the call site to ensure that no errors are thrown:

```swift
extension String {
    func highlightSwift() throws -> [Token] {
        // ...
        try! write(to: file, atomically: true, encoding: .utf8)
        let parsed = try! SyntaxTreeParser.parse(file)
        // ...
    }
}
```

```swift
if let tokens = try? code.highlightSwift() {
    print(tokens)
}
```

09:24 Now we get some tokens printed to the console. To extract useful information from these tokens, we switch on their kind and we pick out three types of string tokens. We also add an array property in which we can collect tokens:

```swift
final class SwiftHighlighterRewriter: SyntaxRewriter {
    var tokens: [Token] = []
    
    override func visit(_ token: TokenSyntax) -> Syntax {
        switch token.tokenKind {
        case .stringSegment, .stringQuote, .stringLiteral:
            Token(range: /*...*/, kind: .string)
        default:
            ()
        }
        return token
    }
}
```

11:32 Next we have to determine the index range of each token. We first get the token's start position after its leading trivia (i.e. whitespace and other non-syntactical characters). This position is returned as an `AbsolutePosition`. From this value we can get the `utf8Offset`, which is an integer that can be used to calculate an index into the UTF-8 view of the string:

```swift
let start = token.positionAfterSkippingLeadingTrivia.utf8Offset
```

12:53 We need access to the code string in order to calculate indices, so we pass the code into an initializer of our rewriter:

```swift
final class SwiftHighlighterRewriter: SyntaxRewriter {
    var tokens: [Token] = []
    let code: String
    
    init(code: String) {
        self.code = code
    }
    
    override func visit(_ token: TokenSyntax) -> Syntax {
        // ...
    }
}

extension String {
    func highlightSwift() throws -> [Token] {
        // ...
        let highlighter = SwiftHighlighterRewriter(code: self)
        // ...
    }
}
```

13:47 Then we can get the start index of the string's UTF-8 view and offset it by the token's start position:

```swift
let start = code.utf8.index(code.utf8.startIndex, offsetBy: token.positionAfterSkippingLeadingTrivia.utf8Offset)
```

14:32 To calculate the end index, we offset the UTF-8 start index by the token's end position (note that we read the property `endPosition`, not `endPositionAfterTrailingTrivia`, in order to ignore the trivia following the token). With this end index, we can create the token's range, and then we append the token to the array of collected tokens:

```swift
final class SwiftHighlighterRewriter: SyntaxRewriter {
    // ...
    override func visit(_ token: TokenSyntax) -> Syntax {
        switch token.tokenKind {
        case .stringSegment, .stringQuote, .stringLiteral:
            let start = code.utf8.index(code.utf8.startIndex, offsetBy: token.positionAfterSkippingLeadingTrivia.utf8Offset)
            let end = code.utf8.index(code.utf8.startIndex, offsetBy: token.endPosition.utf8Offset)
            tokens.append(Token(range: start..<end, kind: .string))
        default:
            ()
        }
        return token
    }
}
```

15:29 Finally, we return the collected tokens:

```swift
 extension String {
    func highlightSwift() throws -> [Token] {
        let tempDir = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
        let fileName = "\(UUID().uuidString).swift"
        let file = tempDir.appendingPathComponent(fileName)
        try write(to: file, atomically: true, encoding: .utf8)
        let parsed = try SyntaxTreeParser.parse(file)
        let highlighter = SwiftHighlighterRewriter(code: self)
        _ = highlighter.visit(parsed)
        return highlighter.tokens
    }
}
```

15:54 When we run the app and add a code block that includes a string, we see a `Token` value of the string kind gets printed to the console. It should now be easy to highlight the string in the code snippet.

## Highlighting Tokens

16:48 In order to highlight a token, we have to convert its `String.Index` range to an `NSRange` for the attributed string. 

By using the `NSRange(_:in:)` initializer, we get the position of the token within the scope of the code block. In order to find the position within the entire document, we still have to offset the range by the position of the code block:

```swift
extension NSMutableAttributedString {
    // ...
    func highlightMarkdown() -> [CodeBlock] {
        // ...
        node.visitAll(defaultAttributes) { c, attributes in
            // ...
            let nsRange = NSRange(start...end, in: string)
            switch c.type {
            // ...
            case CMARK_NODE_CODE_BLOCK:
                // ...
                let code = c.literal!
                codeBlocks.append(CodeBlock(text: code, range: nsRange))
                if let tokens = try? code.highlightSwift() {
                    let offset = nsRange.location
                    for token in tokens {
                        var range = NSRange(token.range, in: code)
                        range.location += offset
                        addAttribute(.foregroundColor, value: NSColor.red, range: range)
                    }
                }
            default:
                break
            }
        }
        return codeBlocks
    }
}
```

18:42 Our calculations aren't quite right, because now the starting fence of the code block — the backticks and language name — isn't taken into account. This results in the wrong characters getting highlighted in red. We have to include the length of the fence in the token range's offset. 

Unfortunately, CommonMark doesn't tell us how long the fence is, so we have to look for the position of the code string within the code block. After we add this position to the offset of the token range, the string token gets highlighted correctly:

```swift
let offset = nsRange.location + (string[start...end] as NSString).range(of: code).location
```

22:03 Again, we're ignoring the inefficiency of searching the entire code string within the code block just to find the length of the code block's fence. Alternatively, we could try parsing the start of the code block ourselves, but let's save this improvement for another time.

## Numbers and Keywords

22:49 Now that the string tokens have been found and highlighted, we can easily add a few other token kinds. In the rewriter's `visit` method, we pull the range calculation out of the string case so that we can reuse it for number tokens as well:

```swift
final class SwiftHighlighterRewriter: SyntaxRewriter {
    // ...
    override func visit(_ token: TokenSyntax) -> Syntax {
        let start = code.utf8.index(code.utf8.startIndex, offsetBy: token.positionAfterSkippingLeadingTrivia.utf8Offset)
        let end = code.utf8.index(code.utf8.startIndex, offsetBy: token.endPosition.utf8Offset)
        let range = start..<end
        switch token.tokenKind {
        case .stringSegment, .stringQuote, .stringLiteral:
            tokens.append(Token(range: range, kind: .string))
        case .integerLiteral, .floatingLiteral:
            tokens.append(Token(range: range, kind: .number))
        default:
            ()
        }
        return token
    }
}
```

24:04 We find keyword tokens in a way that's slightly different from how we collected number and string tokens, because there's a very long list of `tokenKind`s for keywords. Instead of checking for this entire list, we can let-bind the `tokenKind` value and ask it if it is a keyword:

```swift
final class SwiftHighlighterRewriter: SyntaxRewriter {
    // ...
    override func visit(_ token: TokenSyntax) -> Syntax {
        // ...
        switch token.tokenKind {
        case .stringSegment, .stringQuote, .stringLiteral:
            tokens.append(Token(range: range, kind: .string))
        case .integerLiteral, .floatingLiteral:
            tokens.append(Token(range: range, kind: .number))
        case let kind where kind.isKeyword:
            tokens.append(Token(range: range, kind: .keyword))
        default:
            ()
        }
        return token
    }
}
```

25:02 All the tokens are currently being highlighted with a hardcoded red color. We change this by defining the colors for the different kinds of tokens, and we do so in an extension of `Token.Kind`. We've already defined an array of accent colors, so we simply pick out the ones we want for each token kind:

```swift
extension Token.Kind {
    var color: NSColor {
        switch self {
        case .keyword: return accentColors[4]
        case .string: return accentColors[2]
        case .number: return accentColors[3]
        }
    }
}
```

26:02 Then we assign the token kind's color to the foreground color attribute of the highlighted token:

```swift
if let tokens = try? code.highlightSwift() {
    let offset = nsRange.location
    for token in tokens {
        var range = NSRange(token.range, in: code)
        range.location += offset
        addAttribute(.foregroundColor, value: token.kind.color, range: range)
    }
}
```

26:13 When we test the app, we see the different colors for keywords and numbers, but then we run into a crash because of an invalid index being used to calculate a token range. 

The rewriter's `visit` method is called with a token whose end position is the end of file. We can fix our code by making our calculations safe for all token kinds, but for now it's faster to only calculate ranges for the tokens we are interested in — which we know all have valid positions. We do this by wrapping the range in a computed property, making sure the code is only executed when it's actually needed:

```swift
final class SwiftHighlighterRewriter: SyntaxRewriter {
    // ...
    override func visit(_ token: TokenSyntax) -> Syntax {
        var range: Range<String.Index> {
            let start = code.utf8.index(code.utf8.startIndex, offsetBy: token.positionAfterSkippingLeadingTrivia.utf8Offset)
            let end = code.utf8.index(code.utf8.startIndex, offsetBy: token.endPosition.utf8Offset)
            return start..<end
        }
        switch token.tokenKind {
        case .stringSegment, .stringQuote, .stringLiteral:
            tokens.append(Token(range: range, kind: .string))
        case .integerLiteral, .floatingLiteral:
            tokens.append(Token(range: range, kind: .number))
        case let kind where kind.isKeyword:
            tokens.append(Token(range: range, kind: .keyword))
        default:
            ()
        }
        return token
    }
}

```

27:35 We run the app once again, and now we see that keywords, numbers, strings, and even string interpolations all get highlighted.

28:05 We do notice that the highlighting flickers a bit when we type. It takes a lot of time to highlight a document, because we parse the Markdown with every keystroke, and for each code block, we write code to a file and SwiftSyntax starts up a process. We don't store any highlighting information, so every time we change the document, everything is computed from scratch.

29:10 But still, this naive approach gets us a long way, and we can see that it works. Next up, it'll be interesting to look into how we can make the parsing and highlighting more efficient by more specifically reacting to what actually changes when we edit the document.
