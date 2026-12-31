00:06 Today we'll address some string handling issues in our Markdown playground app that result from interacting with other libraries and processes. It can be tricky to handle strings we receive from a third-party API, because we have to be aware of various aspects like the string encoding, character types, and index types.

00:49 To illustrate the first issue, we put a string with three lines separated by a "carriage return plus line feed" character (CR-LF) into the editor text view, and then we trigger the parsing:

```swift
final class ViewController: NSViewController {
    // ...
    override func viewDidLoad() {
        // ...

        editor.string = "Hello\r\n\r\n*world*"
        self.parse()        
    }
    // ...
}
```

01:39 The app crashes on an out-of-range index, because CommonMark recognizes the CR-LF newlines and reports back about a node on the third line, while our algorithm only knows about a single line because it just looks for line feeds (`\n`) to separate lines.

02:45 This is easy to fix immediately, but it would be wise to have some tests in place that guard against a mismatch in handling newline characters. Before we can test our code, we have to slightly change the setup of our project.

## Project Configuration

03:00 Our package currently defines a single target: the app. And this target is a command-line executable, which means we can't import it as `@testable`. In order to test our code, we'll move almost all of it into a framework, and then we'll import the framework into the app.

03:32 In the `Package.swift` file, we add a second target, named `MarkdownPlaygroundRunner`, which only depends on the `MarkdownPlayground` framework:

```swift
let package = Package(
    // ...
    targets: [
        .target(
            name: "MarkdownPlayground",
            dependencies: ["CommonMark", "Ccmark", "SwiftSyntax"]
        ),
        .target(
            name: "MarkdownPlaygroundRunner",
            dependencies: ["MarkdownPlayground"]
        ),
        .testTarget(
            name: "MarkdownPlaygroundTests",
            dependencies: ["MarkdownPlayground"]
        ),
    ]
)
```

04:00 We rename the executable product to "playground" and use "MarkdownPlaygroundRunner" as its target:

```swift
let package = Package(
    // ...
    products: [
        .executable(name: "playground", targets: ["MarkdownPlaygroundRunner"]),
    ],
    // ...
)
```

04:19 Now we have to move a few files around and regenerate the Xcode project, so we quit Xcode. We create a new sources directory for the `MarkdownPlaygroundRunner` target, and we add a `main.swift` file in it. We rename the old `main.swift`, which is in the folder that's now used for our framework, to `App.swift`.

05:13 We generate a new Xcode project and open it:

```
$ swift package generate-xcodeproj
$ xed .
```

05:24 In the bottom of `App.swift`, we wrap up the code that starts our application and put it in a function marked as public so that we can call it from the app target:

```swift
public func runApplication() {
    let delegate = AppDelegate()
    let app = application(delegate: delegate)
    app.run()
}
```

05:58 In the app's `main.swift` file, we import the library and call the above function:

```swift
import MarkdownPlayground

runApplication()
```

06:18 At this point, we clean the build folder and we build the framework and the app to verify that everything is set up correctly.

## Writing a Test

06:35 We remove the test string from the view controller and switch over to the test target. We write a new test that recreates the line breaks problem:

```swift
import XCTest
@testable import MarkdownPlayground

final class MarkdownPlaygroundTexts: XCTextCase {
    func testLineBreaks() throws {
        let str = "1\r\n2"
        XCTAssertEqual(str.lineOffsets.count, 2)
    }
}
```

08:11 This test currently fails, of course, because `lineOffsets` doesn't yet recognize CR-LF newlines. Before we make the test pass, we update it by immediately checking all three newline variations that CommonMark uses:

```swift
let str = "1\n2\r3\r\n4"
XCTAssertEqual(str.lineOffsets.count, 4)
```

08:50 Now we update the computed property, `lineOffsets`, to look for all three newline characters:

```swift
extension String {
    var lineOffsets: [String.Index] {
        var result = [startIndex]
        for i in indices {
            let c = self[i]
            if c == "\n" || c == "\r" || c == "\r\n" {
                result.append(index(after: i))
            }
        }
        return result
    }
}
```

09:21 The combination `\r\n` may look like two characters, but these are in fact two Unicode scalars that get combined into a single character in a Swift string, and this character is not the same as a sequence of the carriage return character, `\r`, and the line feed character, `\n`. That's why we need to check for all three characters separately.

09:56 There are even more characters that represent a newline, and we could check if a character is one of them by simply calling the character's `isNewLine` property that's available in Swift 5. Doing so returns true for all of these:

- "\n" (U+000A): LINE FEED (LF)
- U+000B: LINE TABULATION (VT)
- U+000C: FORM FEED (FF)
- "\r" (U+000D): CARRIAGE RETURN (CR)
- "\r\n" (U+000D U+000A): CR-LF
- U+0085: NEXT LINE (NEL)
- U+2028: LINE SEPARATOR
- U+2029: PARAGRAPH SEPARATOR

But we don't want to check for all these characters. Instead, we copy CommonMark to avoid having a difference in the number of lines in a string.

10:47 The test now succeeds, so we can run our app and see how it works.

## Soft Breaks

11:04 We get another crash when we type into the editor, and again the error message reports an index out of range. When we inspect the position we received from CommonMark, we see that it's line zero, column zero.

11:31 It turns out that this is caused by a soft break. CommonMark either doesn't return a position for soft breaks, or they just aren't implemented yet. Either way, we have to watch out for this. When we visit a node, we check that the line the node starts on is not equal to zero, because lines should always be greater than or equal to one:

```swift
extension NSMutableAttributedString {
    // ...
    
    func highlightMarkdown() -> [CodeBlock] {
        // ...
        
        node.visitAll(defaultAttributes) { c, attributes in
            guard c.start.line != 0 else { return }
            // ...
        }
    }
}
```

12:26 Now we can type into the editor without crashing. We also try inserting a carriage return (by pressing Option + Return), and the app keeps running fine.

## Emoji

12:49 But another problem occurs when we insert a family emoji, 👨‍👩‍👧‍👦, into the editor. We add a test that reproduces the crash:

```swift
func testEmoji() throws {
    let str = "👨‍👩‍👧‍👦"
    let att = NSMutableAttributedString(string: str)
    _ = att.highlightMarkdown()
}
```

14:01 The issue again comes from the fact that we're working with CommonMark, which uses a different definition of characters than Swift does. CommonMark, or rather its underlying framework, cmark, works with Unicode data. The family emoji is built up from 25 Unicode scalars, so CommonMark says the emoji ends at position 25. But in Swift, we have a single character.

15:03 The helper that converts a CommonMark position into a string index currently calls the string's `index(_:offsetBy:)` method with a number that doesn't make sense. By working with the `utf8` view of the string, we're dealing with the same data as CommonMark:

```swift
extension NSMutableAttributedString {
    // ...

    func highlightMarkdown() {
        // ...

        func index(of pos: Position) -> String.Index {
            let lineStart = lineOffsets[Int(pos.line-1)]
            return string.utf8.index(lineStart, offsetBy: Int(pos.column-1), limitedBy: string.endIndex) ?? string.endIndex
        }

        // ...
    }
}
```

## Out of Bounds

16:25 There are some cases where CommonMark reports a position that lies outside the document. We add a test that reproduces this problem:

```swift
func testOutOfBounds() throws {
    let str = "a`"
    let att = NSMutableAttributedString(string: str)
    _ = att.highlightMarkdown()
}
```

17:00 If we run this, the app crashes on a position reported by CommonMark that points to line one, column three, even though the string only has two characters. This causes the `index(of:)` helper to return the string's end index, which we then try to use to create a closed range, which can't work. Our helper should never return an index out of bounds.

18:44 Outside the helper function, we define the last valid index of the string. Then we make sure the helper doesn't advance beyond that index:

```swift
extension NSMutableAttributedString {
    // ...
    
    func highlightMarkdown() -> [CodeBlock] {
        guard !string.isEmpty else { return [] }
        // ...

        let lastValidIndex = string.index(before: string.endIndex)
        func index(of pos: Position) -> String.Index {
            let lineStart = lineOffsets[Int(pos.line-1)]
            return string.utf8.index(lineStart, offsetBy: Int(pos.column-1), limitedBy: lastValidIndex) ?? lastValidIndex
        }

        // ...
    }
}
```

19:12 Now that we look up the index that comes before the end index, we also add a guard that checks that the string is non-empty, because if a string is empty, its start and end indices are equal, and looking up the index that comes before the start index would result in an invalid index.

## REPL Output

19:54 There's one more issue we can solve, and it has to do with how we process output from the REPL. To illustrate the problem, we run the app and we write a code block that prints the family emoji 500 times:

    ```swift
    print(String(repeating: "👨‍👩‍👧‍👦", count: 500)
    ```

20:30 We execute the block, and we get a crash when we try decoding the data we read from the REPL's standard output:

```swift
let string = String(data: data, encoding: .utf8)!
```

In order to see the problem a little bit more clearly, we can decode the data in a different way:

```swift
let string = String(decoding: data, as: UTF8.self)
```

20:51 This way of decoding puts placeholders for invalid UTF-8 data in the string instead of returning `nil` for the entire string:

![](https://d2sazdeahkz1yk.cloudfront.net/images/148-1@2x.png)

21:08 In the middle of the output string, we see that one family emoji is broken. This happens because we read the output from the REPL in chunks, and a single character can be split into different chunks.

22:06 We can't assume that each piece of data we read from the REPL is a valid UTF-8 string. But we do know that the REPL always ends its output with `\r\n`, so we could buffer the data and wait until we receive a newline character before we process the output:

```swift
final class REPL {
    // ...

    init(onStdOut: @escaping (String) -> (), onStdErr: @escaping (String) -> ()) {
        // ...
        
        var bufferedStdOutData = Data()
        stdOutToken = NotificationCenter.default.addObserver(forName: .NSFileHandleDataAvailable, object: stdOut.fileHandleForReading, queue: nil, using: { [unowned self] note in
            bufferedStdOutData.append(self.stdOut.fileHandleForReading.availableData)
            if let string = String(data: bufferedStdOutData, using: .utf8), string.last?.isNewline == true {
                onStdOut(string)
                bufferedStdOutData.removeAll()
            }
            self.stdOut.fileHandleForReading.waitForDataInBackgroundAndNotify()
        })

        // ...
    }
    // ...
}
```

24:32 Ideally, we'd also have a test in place for this issue, but we won't in this episode because it's a bit tedious to write the test, use the asynchronous testing APIs, wait for the REPL to start up, etc. But the project is configured in such a way that this test can be written!

## Extracting REPLBuffer

25:13 We also have to fix the way we handle data from the REPL's standard error, which is exactly the same as how we handle the standard output. Let's not copy and paste the buffering solution, but instead extract it out into something we can use for both streams.

25:35 We write a new struct, `REPLBuffer`, that lets us append data and that returns a string if it can successfully decode its internal buffer:

```swift
struct REPLBuffer {
    private var buffer = Data()
    
    mutating func append(_ data: Data) -> String? {
        buffer.append(data)
        if let string = String(data: buffer, encoding: .utf8), string.last?.isNewline == true {
            buffer.removeAll()
            return string
        }
        return nil
    }
}
```

27:32 Then for both the stdout and the stderr, we create a `REPLBuffer`, and we call the callback if the buffer returns a decoded string:

```swift
final class REPL {
    // ...

    init(onStdOut: @escaping (String) -> (), onStdErr: @escaping (String) -> ()) {
        // ...
        
        var stdOutBuffer = REPLBuffer()
        stdOutToken = NotificationCenter.default.addObserver(forName: .NSFileHandleDataAvailable, object: stdOut.fileHandleForReading, queue: nil, using: { [unowned self] note in
            if let string = stdOutBuffer.append(self.stdOut.fileHandleForReading.availableData) {
                onStdOut(string)
            }
            // ...
        })

        var stdErrBuffer = REPLBuffer()
        stdErrToken = NotificationCenter.default.addObserver(forName: .NSFileHandleDataAvailable, object: stdErr.fileHandleForReading, queue: nil, using: { [unowned self] note in
            if let string = stdErrBuffer.append(self.stdErr.fileHandleForReading.availableData) {
                onStdErr(string)
            }
            // ...
        })

        // ...
    }
    
    // ...
}
```

## Conclusion

29:00 Interoperating with C libraries, buffering data containing pieces of strings, and also translating between `String` and `NSAttributedString` — for all these operations, we have to be very careful to correctly deal with strings. But now all string-handling issues that occurred in our app should've been fixed, as long as we don't find any new ones in the future!
