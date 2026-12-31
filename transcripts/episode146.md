00:06 We're resuming with [last week](https://talk.objc.io/episodes/S01E145-setting-up-a-document-based-app)'s work on our playground-like Markdown editor. We've already added the ability to load and save documents, and we've laid out an editor text view and an output text view inside a split view.

00:27 Today we want to add Markdown highlighting: we'll set font and color attributes on block elements like headers and code blocks. We'll also use [CommonMark](https://github.com/objcio/commonmark-swift/tree/swift-5) to parse the Markdown and give us the information we need for highlighting.

00:48 We'll apply the highlighting whenever the string in the editor text view changes. This is accomplished by adding attributes to the text view's attributed string property and without changing the original input string, because we want to avoid making any changes to the document on behalf of the user. In other words, we take the input Markdown string as is, and we only modify our presentation of the string.

01:34 We'll have to see if parsing the entire document each time the editor updates is performant enough — we might need a smarter, more fine-grained approach to highlighting when we work with larger files.

## Parsing Markdown

02:00 The first thing we do is observe the editor's changes. We add an observer in the view controller's `viewDidLoad`, and we remove it again when the view controller goes away:

```swift
final class ViewController: NSViewController {
    // ...
    var observerToken: Any?
    // ...
    
    override func viewDidLoad() {
        super.viewDidLoad()
        observerToken = NotificationCenter.default.addObserver(forName: NSTextView.didChangeNotification, object: editor, queue: nil) { [unowned self] _ in
            self.parse()
        }
    }
    
    func parse() {
        
    }
    
    deinit {
        if let t = observerToken { NotificationCenter.default.removeObserver(t) }
    }
}
```

03:38 We can check if the observation works by printing a line to the console:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        print("change")
    }
    // ...
}
```

04:16 We run the app and type into the editor, and we see that the observation works, so we can remove the print command and start working on actually parsing the editor string. We've already added CommonMark to our package, so now we can try parsing the string — this should always work, but we still do the guard let check to be safe:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        guard let node = Node(markdown: editor.string) else { return }
        
    }
    // ...
}
```

04:55 If we're able to parse a document node, we can loop over its children, which will be block-level elements such as headings, paragraphs, and code blocks. These elements can have children of their own, but we'll look at those later. First, we print each block's type and start position:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        guard let node = Node(markdown: editor.string) else { return }
        for c in node.children {
            print(c.type, c.start)
        }
    }
    // ...
}
```

05:33 We type a header and a paragraph into the editor:

```text
# Heading

Paragraph
```

05:42 Descriptions of two different node types are printed in the console, and they correspond to the two elements we wrote: a heading and a paragraph. Both nodes have a starting position that's given to us in the form of a line number and a column number:

```text
cmark_node_type(rawValue: 9) Position(line: 1, column: 1)
cmark_node_type(rawValue: 8) Position(line: 3, column: 1)
```

05:55 In order for us to add attributes to the string, we need to convert each node's start and end position into string indices. Looking up the index of a line's first character is quite expensive, because we have to walk through the string, counting line breaks, until we find the given line. So instead of doing this for each position that needs to be converted, we first go through the string once and collect the indices for all lines.

07:23 We know that the first line starts at the string's `startIndex`, so we already have the first index to store. Then we loop over the string's characters to find all occurrences of `\n`, the newline character. Later, we'll figure out if we also need to look for carriage returns, `\r`, and the combination of the two, `\r\n`:

```swift
extension String {
    var lineOffsets: [String.Index] {
        var result = [startIndex]
        for i in indices {
            if self[i] == "\n" { // todo check if we also need \r and \r\n
                result.append(index(after: i))
            }
        }
        return result
    }
}
```

09:15 Because we want to store the start index of each line — i.e. the index of the line's first character — we have to advance the index of the found newline characters by one position.

09:58 We store the line indices before we start converting individual positions:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        guard let node = Node(markdown: editor.string) else { return }
        let lineOffsets = editor.string.lineOffsets
        for c in node.children {
            
        }
    }
    // ...
}
```

10:20 Now we're ready to loop over the block nodes to highlight them, starting with nodes of the type heading. For each heading node, we first look up the index of the beginning of the line. The reported positions are 1-based, so we have to subtract one from both the line number and the column number to get the index:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        guard let node = Node(markdown: editor.string) else { return }
        let lineOffsets = editor.string.lineOffsets
        for c in node.children {
            switch c.type {
            case CMARK_NODE_HEADING:
                let lineStart = lineOffsets[Int(c.start.line-1)]
                let startIndex = editor.string.index(lineStart, offsetBy: Int(c.start.column-1))
                // ...
            default:
                ()
            }
        }
    }
    // ...
}
```

We do the same to calculate the index of the end position, and then we create a closed range from both indices:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        guard let node = Node(markdown: editor.string) else { return }
        let lineOffsets = editor.string.lineOffsets
        for c in node.children {
            switch c.type {
            case CMARK_NODE_HEADING:
                let lineStart = lineOffsets[Int(c.start.line-1)]
                let startIndex = editor.string.index(lineStart, offsetBy: Int(c.start.column-1))
                let lineEnd = lineOffsets[Int(c.end.line-1)]
                let endIndex = editor.string.index(lineEnd, offsetBy: Int(c.end.column-1))
                let range = startIndex...endIndex
                print(editor.string[range])
            default:
                ()
            }
        }
    }
    // ...
}
```

15:11 We check that our calculations are correct by typing into the editor and seeing if the printed substrings are in fact headings.

15:27 Then we have to convert the range into an `NSRange`, because we're working with an `NSAttributedString`. And finally, we can use this `NSRange` to set the text color of the heading:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        guard let node = Node(markdown: editor.string) else { return }
        let lineOffsets = editor.string.lineOffsets
        for c in node.children {
            switch c.type {
            case CMARK_NODE_HEADING:
                // ...
                let range = startIndex...endIndex
                let nsRange = NSRange(range, in: editor.string)
                editor.textStorage?.addAttribute(.foregroundColor, value: NSColor.red, range: nsRange)
            default:
                ()
            }
        }
    }
    // ...
}
```

## Refactoring

17:14 It's time to pull out some of the logic so that we can reuse it in other places. To do this, we create a local function to encapsulate the conversion of a position to a string index. Now we can call this function for both the start and end position:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        guard let node = Node(markdown: editor.string) else { return }
        let lineOffsets = editor.string.lineOffsets
        func index(of pos: Position) -> String.Index {
            let lineStart = lineOffsets[Int(pos.line-1)]
            return editor.string.index(lineStart, offsetBy: Int(pos.column-1))
        }
        for c in node.children {
            switch c.type {
            case CMARK_NODE_HEADING:
                let start = index(of: c.start)
                let end = index(of: c.end)
                // ...
            default:
                ()
            }
        }
    }
    // ...
}
```

18:26 Then we move the whole calculation of the range out one level, because we'll need it in most cases of the switch statement. We also put the creation of the range inline in the `NSRange` initialization, which eliminates one line of code:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        guard let node = Node(markdown: editor.string) else { return }
        let lineOffsets = editor.string.lineOffsets
        func index(of pos: Position) -> String.Index {
            let lineStart = lineOffsets[Int(pos.line-1)]
            return editor.string.index(lineStart, offsetBy: Int(pos.column-1))
        }
        for c in node.children {
            let start = index(of: c.start)
            let end = index(of: c.end)
            let nsRange = NSRange(start...end, in: editor.string)
            switch c.type {
            case CMARK_NODE_HEADING:
                editor.textStorage?.addAttribute(.foregroundColor, value: NSColor.red, range: nsRange)
            default:
                ()
            }
        }
    }
    // ...
}
```

18:52 We'll need to access `editor.textStorage` quite a few times, so we can store it in a local variable. To deal with the optional value, we use guard let at the top of the function, because there's nothing we can do if we don't have any text:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        guard let node = Node(markdown: editor.string) else { return }
        guard let attributedString = editor.textStorage else { return }
        // ...
        for c in node.children {
            // ...
            switch c.type {
            case CMARK_NODE_HEADING:
                attributedString.addAttribute(.foregroundColor, value: NSColor.red, range: nsRange)
            default:
                ()
            }
        }
    }
    // ...
}
```

19:14 The code inside the headings case is now very short, and it's easy to add another case, e.g. for blockquotes:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        // ...
        for c in node.children {
            // ...
            switch c.type {
            case CMARK_NODE_HEADING:
                attributedString.addAttribute(.foregroundColor, value: NSColor.red, range: nsRange)
            case CMARK_NODE_BLOCK_QUOTE:
                attributedString.addAttribute(.foregroundColor, value: NSColor.green, range: nsRange)
            default:
                ()
            }
        }
    }
    // ...
}
```

## Base Attributes

19:50 Another improvement is to use some base attributes for the entire document. In [episode #4](https://talk.objc.io/episodes/S01E4-rendering-commonmark-part-2), we created an abstraction around string attributes — a struct called `Attributes`. This struct has a mutable property for each attribute and a helper to create the dictionary needed for the API of `NSMutableString`:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        // ...

        let defaultAttributes = Attributes(family: "Helvetica", size: 16)
        attributedString.setAttributes(defaultAttributes.atts, range: NSRange(location: 0, length: attributedString.length)

        for c in node.children {
            // ...
        }
    }
    // ...
}
```

21:16 Now the entire string has default attributes, and down in the switch statement, we only add to these attributes in order to highlight some blocks.

21:45 Let's add one more case: one to highlight code blocks with a different font. By making a copy of the base attributes and updating the font family, the new font returned from the `font` property also takes the previously defined properties, like font size and emphasis, into account:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        // ...

        let defaultAttributes = Attributes(family: "Helvetica", size: 16)
        attributedString.setAttributes(defaultAttributes.atts, range: NSRange(location: 0, length: attributedString.length)

        for c in node.children {
            // ...
            switch c.type {
            // ...
            case CMARK_NODE_CODE_BLOCK:
                var copy = defaultAttributes
                copy.family = "Monaco"
                attributedString.addAttribute(.font, value: copy.font, range: nsRange)
            // ...
            }
        }
    }
    // ...
}
```

23:08 When we write a code block, it now gets displayed as monospaced text.

## Pulling Out the Highlighting

23:20 As a last step for today, we'll pull all of this highlighting out of the view controller. It makes more sense to add this logic to `NSMutableAttributedString`, since that's what we're operating on. We move all code from the `parse` method into an extension, replacing some variables to work on `self`:

```swift
extension NSMutableAttributedString {
    func highlightMarkdown() {
        guard let node = Node(markdown: string) else { return }
        
        let lineOffsets = string.lineOffsets
        func index(of pos: Position) -> String.Index {
            let lineStart = lineOffsets[Int(pos.line-1)]
            return string.index(lineStart, offsetBy: Int(pos.column-1))
        }
        
        let defaultAttributes = Attributes(family: "Helvetica", size: 16)
        setAttributes(defaultAttributes.atts, range: NSRange(location: 0, length: length))
        
        for c in node.children {
            let start = index(of: c.start)
            let end = index(of: c.end)
            let nsRange = NSRange(start...end, in: string)
            switch c.type {
            case CMARK_NODE_HEADING:
                addAttribute(.foregroundColor, value: NSColor.red, range: nsRange)
            case CMARK_NODE_BLOCK_QUOTE:
                addAttribute(.foregroundColor, value: NSColor.green, range: nsRange)
            case CMARK_NODE_CODE_BLOCK:
                var copy = defaultAttributes
                copy.family = "Monaco"
                addAttribute(.font, value: copy.font, range: nsRange)
            default:
                ()
            }
        }
    }
}
```

25:33 All that's left in the view controller's parsing method is a call to the above `highlightMarkdown` method on the editor's attributed string:

```swift
final class ViewController: NSViewController {
    // ...
    func parse() {
        guard let attributedString = editor.textStorage else { return }
        attributedString.highlightMarkdown()
    }
    // ...
}
```

26:02 Making everything look nice is fun, but it's also a bit boring to type out, so we'll do this off camera before the next episode.
