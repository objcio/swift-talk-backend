00:06 Today we'll look at the editing performance of the Markdown Playgrounds app. Everything works fine when we start out with an empty or small document. Opening a large file, such as the Strings chapter from [*Advanced Swift*](https://www.objc.io/books/advanced-swift/), and doing its initial highlighting also still works. But when we press a key to start editing, the app comes to a grinding halt: the highlighting is reset and it takes a very long time before it comes back.

00:37 We started by building the app in the simplest way possible, and this naive approach resulted in bad performance. Currently, any time the document changes, we parse the entire Markdown document using cmark, and then we go over all the code blocks and highlight them individually by spinning up a child process for each one.

01:26 There are a few things we can do to improve the performance. We could collect all the code blocks and put them together so that we only have to highlight once, after which point we could cut them up into the original blocks again. However, that would improve the editing but not the initial highlighting that happens when we open a document. 

01:46 Instead, our first step is to highlight only the parts that have actually changed. By no longer removing and reapplying the attributes of the entire document, the text view's work load will decrease dramatically, because it'll only have to lay out the changed ranges.

02:36 Later on, we'll look into what we can do about having to parse the entire document as Markdown with each edit.

## Using the Changed Range

02:52 We need to find out which piece of the document has changed when an update is triggered. Currently, we're using an observer of `NSTextView.didChangeNotification` to kick off the highlighting process. We've tried doing the highlighting directly in a delegate method, but this unfortunately confused the `NSTextView` — we're no experts on this, so if anyone knows a better way to implement the following, we'd love to hear about it.

03:24 In order to know the range of the text that's being changed, we need to use a delegate method. Specifically, we use the delegate method of the text view's storage, which gives us the changes' range inside the text, and we store this range in a property. Then, in the notification observer, we take the stored range and pass it on to the highlighter.

03:49 We add a property to store an invalid range, assigning an empty range as its initial value:

```swift
final class ViewController: NSViewController {
    // ...
    var invalidRange: NSRange = NSRange()
    // ...
}
```

04:07 In the observer, we pass the invalid range to the `parse` method. If this method doesn't receive a range, it falls back to the range of the entire string (which we get from a helper property):

```swift
final class ViewController: NSViewController, NSTextStorageDelegate {
    // ...
    override func viewDidLoad() {
        // ...
        observerToken = NotificationCenter.default.addObserver(forName: NSTextView.didChangeNotification, object: editor, queue: nil) { [unowned self] _ in
            self.parse(range: self.invalidRange)
        }
        self.parse()
    }
    
    func parse(range: NSRange? = nil) {
        guard let attributedString = editor.textStorage else { return }
        let invalidRange = range ?? attributedString.range
        codeBlocks = attributedString.highlightMarkdown(invalid: invalidRange)
    }
    // ...
}
```

04:50 The highlight function now takes an invalid range:

```swift
extension NSMutableAttributedString {
    var range: NSRange { return NSMakeRange(0, length) }
    
    func highlightMarkdown(invalid: NSRange) -> [CodeBlock] {
        // ...
    }
}
```

05:00 Before we update the highlight function further, we set the view controller as the text storage's delegate, and we update the invalid range in the delegate method:

```swift
final class ViewController: NSViewController, NSTextStorageDelegate {
    // ...
    var invalidRange: NSRange = NSRange()
    
    // ...
    
    override func viewDidLoad() {
        super.viewDidLoad()
        editor.textStorage?.delegate = self
        // ...
    }
    
    func textStorage(_ textStorage: NSTextStorage, willProcessEditing editedMask: NSTextStorageEditActions, range editedRange: NSRange, changeInLength delta: Int) {
        invalidRange = editedRange
    }
    // ...
}
```

## Getting the Invalidated Blocks

06:03 In the `highlightMarkdown` function, we have to find the top-level Markdown blocks that overlap with the given invalid range and highlight only those blocks. Or, in other words, we want to filter out the top-level blocks that don't overlap with the invalid range:

```swift
extension NSMutableAttributedString {
    var range: NSRange { return NSMakeRange(0, length) }
    
    func highlightMarkdown(invalid: NSRange) -> [CodeBlock] {
        guard let node = Node(markdown: string) else { return [] }
        
        let lineOffsets = string.lineOffsets
        var codeBlocks: [CodeBlock] = []
        
        let invalidBlocks = node.children.filter { child in
            // todo
        }
        
        // ...
    }
}
```

07:16 Now we want to add an inline helper function that returns the range of a block. The reason to do this in an inline function, and not, for example, in an extension of `Node`, is that we'll use the `index(of:)` helper, which relies on the pre-calculated line offsets of the attributed string.

08:39 We already wrote the code that constructs a range for a block further down in the function where we visit all nodes. We copy this code, including the guard statements that check for some peculiarities of the cmark library, into a new helper:

```swift
extension NSMutableAttributedString {
    var range: NSRange { return NSMakeRange(0, length) }
    
    func highlightMarkdown(invalid: NSRange) -> [CodeBlock] {
        guard let node = Node(markdown: string) else { return [] }
        
        let lineOffsets = string.lineOffsets
        var codeBlocks: [CodeBlock] = []
        
        func index(of pos: Position) -> String.Index {
            // ...
        }
        
        func range(of node: Node) -> NSRange? {
            guard node.start.line != 0 else { return nil } // CommonMark returns (0, 0) position for soft breaks
            let start = index(of: node.start)
            let end = index(of: node.end)
            guard start < end else { return nil }
            return NSRange(start...end, in: string)
        }
        
        let invalidBlocks = node.children.filter { child in
            // todo
        }
        
        // ...
    }
}
```

10:08 We then update the closure used to visit all nodes so that it uses the `range(of:)` helper:

```swift
extension NSMutableAttributedString {
    var range: NSRange { return NSMakeRange(0, length) }
    
    func highlightMarkdown(invalid: NSRange) -> [CodeBlock] {
        // ...
        node.visitAll(defaultAttributes) { c, attributes in
            guard let nsRange = range(of: c) else { return }
            // ...
	      }
        return codeBlocks
    }
}
```

10:30 On another line, the compiler needs some help distinguishing the `range(of:)` helper and the `range` property, so we write `self.range` to specify that we mean to use the computed property and not the local helper:

```swift
setAttributes(defaultAttributes.atts, range: self.range)
```

10:57 Now we can finally get back to filtering out the Markdown blocks that aren't invalid. We do so by checking the block's intersection with the invalid range:

```swift
let invalidBlocks = node.children.filter { child in
    guard let r = range(of: child) else { return false }
    return invalid.intersection(r) != nil
}
```

11:42 The `invalidBlocks` array now contains all blocks that intersect with the invalidated range. We're going to ignore all other blocks.

## Highlighting the Invalid Blocks

11:59 Moving forward, we only have to reset the attributes of the invalid blocks. So we need the range that describes all invalid blocks:

```swift
setAttributes(defaultAttributes.atts, range: invalidRange)
```

12:38 To compute this `invalidRange`, we have to consider two cases: we either have some invalid block, or we have none. If there are no invalid blocks, we don't have to invalidate anything, so we use an empty range. If there are blocks, the invalid range goes from the start of the first block's range until the end of the last block's range. After checking that `invalidBlocks` is not empty, we can safely unwrap the first and last element. We also know that the range for each of these blocks is not `nil`:

```swift
let invalidRange: NSRange
if invalidBlocks.isEmpty {
    invalidRange = NSRange()
} else {
    let start = range(of: invalidBlocks[0])!.location
    let end = range(of: invalidBlocks.last!)!.upperBound
    invalidRange = NSRange(location: start, length: end-start)
}
```

14:42 Next, we have to visit just the invalid blocks instead of visiting all children of the Markdown document:

```swift
for block in invalidBlocks {
    block.visitAll(defaultAttributes) { c, attributes in
        guard let nsRange = range(of: c) else { return }
        switch c.type {
        // ...
        }
    }
}
```

16:06 When we try to compile, we find there's a problem in the code block case of the highlighting function. We were using the `start` and `end` variables in order to construct an `NSString` from the code block's text, but we've moved these variables into the `range(of:)` helper. So instead, we can use the `nsRange` variable to construct a substring containing the code block's text:

```swift
for block in invalidBlocks {
    block.visitAll(defaultAttributes) { c, attributes in
        guard let nsRange = range(of: c) else { return }
        switch c.type {
        // ...
        case CMARK_NODE_CODE_BLOCK:
            // ...
            if let tokens = try? code.highlightSwift() {
                let codeString = (string as NSString).substring(with: nsRange) as NSString
                let offset = nsRange.location + codeString.range(of: code).location
                // ...
            }
        // ...
        }
    }
}
```

17:26 Now the app builds and runs, but the highlighting of the top-level elements is gone.

Before, we called `visitAll` on the root node of the Markdown tree. This function then calls the callback for each child node: 

```swift
extension CommonMark.Node {
    /// When visiting a node, you can modify the state, and the modified state gets passed on to all children.
    func visitAll<State>(_ initial: State, _ callback: (Node, inout State) -> ()) {
        for c in children {
            var copy = initial
            callback(c, &copy)
            c.visitAll(copy, callback)
        }
    }
}
```

This worked fine up until now because the root node doesn't contain any content of its own; it only contains the top-level blocks. But now that we're calling `visitAll` on a block, we also need the callback to be called for the block itself:

```swift
extension CommonMark.Node {
    /// When visiting a node, you can modify the state, and the modified state gets passed on to all children.
    func visitAll<State>(_ initial: State, _ callback: (Node, inout State) -> ()) {
        var initialState = initial
        callback(self, &initialState)
        for c in children {
            var copy = initialState
            callback(c, &copy)
            c.visitAll(copy, callback)
        }
    }
}
```

The callback that visits a node receives a mutable copy of the state (in our case, the attributes that need to be applied to the node). This state then gets passed on to the children of that node. In order to call the callback with `self`, we first create a local copy of the initial state, and then we copy that copy for each of the children. This way, changes to the state are propagated to children, but not to sibling nodes.

## Result

20:00 We run the app again, and we see that the root-level blocks are highlighted again. And editing is also much faster. It's still lagging slightly, but it's a big improvement from the beginning of the episode, when we could barely type at all.

20:36 Typing inside a code block works too, albeit with some lag and with flickering highlights. Let's look at improving the Swift highlighting of code blocks in a future episode.
