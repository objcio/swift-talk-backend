00:06 Today, we want to improve the Markdown support of our attributed string builder. We're currently using the `Text.init(markdown:)` initializer to incorporate Markdown strings, but `Text` views don't use our custom attributes, nor do they render paragraphs as separate blocks.

00:43 To get more control over this, we'll build up the attributed string ourselves using Apple's [Swift Markdown](https://github.com/apple/swift-markdown) package to parse the Markdown.

## Writing a Markup Walker

01:28 We import the library, and we create a `MarkupWalker`. A walker can implement a method for each of the node types found in a parsed Markdown tree. When the walker visits the document and it encounters, say, a `Strong` node, it'll call its `visitStrong` method with that node. The visit methods of `MarkupWalker` have a `Void` return type, which means the walker doesn't rewrite the Markdown document; it only reads from it.

02:39 As we walk through the Markdown document, we'll create attributed strings from the nodes we visit, and we'll append those strings to an `NSMutableAttributedString`. When the walker is finished, this string will contain the entire Markdown document, attributed with values from the `Attributes` we pass into the walker:

```swift
import Foundation
import Markdown

struct AttributedStringWalker: MarkupWalker {
    let result = NSMutableAttributedString()
    var attributes: Attributes
    

}
```

03:01 A good first method to implement is `visitText`, which is called with the leaf text nodes of the document:

```swift
struct AttributedStringWalker: MarkupWalker {
    let result = NSMutableAttributedString()
    var attributes: Attributes

    func visitText(_ text: Text) -> () {
        result.append(.init(string: text.string, attributes: attributes.dict))
    }
}
```

03:37 We can also implement `visitStrong`, in which we set the `bold` attribute to `true`. After appending the bold string to the result, we want to reset the attributes to their states at the start of the method, so we save a local copy of `attributes`, and we assign it back in a `defer` block, which gets executed just before we leave the scope of the method:

```swift
struct AttributedStringWalker: MarkupWalker {
    let result = NSMutableAttributedString()
    var attributes: Attributes

    func visitText(_ text: Text) -> () {
        result.append(.init(string: text.string, attributes: attributes.dict))
    }

    mutating func visitStrong(_ strong: Strong) -> () {
        let copy = attributes
        defer { attributes = copy }
        attributes.bold = true
        descendInto(strong)
    }
}
```

04:28 We visit the children by calling `descendInto`, which is a method with a default implementation provided by the `MarkupWalker` protocol — it loops over all the children of the node passed in, visiting each of them.

## Using the Walker

04:46 Next, we write a `Markdown` wrapper that conforms to `AttributedStringConvertible`. We also extend `String` with a helper method to create one of these wrappers:

```swift
fileprivate struct Markdown: AttributedStringConvertible {
    var content: String

    func attributedString(environment: Environment) -> [NSAttributedString] {
        

    }
}

extension String {
    func markdown() -> some AttributedStringConvertible {
        Markdown(content: self)
    }
}
```

06:06 In the `attributedString` method, we parse a `Document` from the Markdown string, we create an `AttributedStringWalker`, we let the walker visit the document, and finally, we return the walker's `result` string:

```swift
fileprivate struct Markdown: AttributedStringConvertible {
    var content: String

    func attributedString(environment: Environment) -> [NSAttributedString] {
        let doc = Document(parsing: content)
        var walker = AttributedStringWalker(attributes: environment.attributes)
        walker.visit(doc)
        return [walker.result]
    }
}
```

07:58 When we add a multiline Markdown string to the preview and call `markdown` on it, we see that it gets rendered with the font and size we defined in the environment attributes:

![](https://d2sazdeahkz1yk.cloudfront.net/images/341-1.png)

08:44 The Markdown styling works nicely with the other modifiers we wrote, so we could — for example — change the text color by calling `foregroundColor`:

```swift
@AttributedStringBuilder
var example: some AttributedStringConvertible {
    "Hello, World!"
        .bold()

    """
    This is some markdown with **strong** text.
    """
        .markdown()
        .foregroundColor(.green)

    NSImage(systemSymbolName: "hand.wave", accessibilityDescription: nil)!

    Embed(proposal: .init(width: 200, height: nil)) {
        HStack {
            Image(systemName: "hand.wave")
            Text("Hello from SwiftUI")
            Color.red.frame(width: 100, height: 50)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/341-2.png)

## Emphasis

09:01 When we try adding another paragraph to the Markdown string, we see it gets appended as an inline string. Adding emphasis to a part of the string also has no effect yet, because the walker doesn't yet modify any attributes to emphasize text.

09:38 The latter is easily fixed. Adding emphasis by making the font italic is similar to making strong text bold:

```swift
struct AttributedStringWalker: MarkupWalker {
    let result = NSMutableAttributedString()
    var attributes: Attributes

    func visitText(_ text: Text) -> () {
        result.append(.init(string: text.string, attributes: attributes.dict))
    }

    mutating func visitStrong(_ strong: Strong) -> () {
        let copy = attributes
        defer { attributes = copy }
        attributes.bold = true
        descendInto(strong)
    }

    mutating func visitEmphasis(_ emphasis: Emphasis) -> () {
        let copy = attributes
        defer { attributes = copy }
        attributes.italic = true
        descendInto(emphasis)
    }
}
```

10:03 For this to work, we have to add an `italic` property to `Attributes`:

```swift
struct Attributes {
    var family: String = "Helvetica"
    var size: CGFloat = 14
    var traits: NSFontTraitMask = []
    var weight = 5
    var foregroundColor: NSColor = .black

    var bold: Bool {
        get { traits.contains(.boldFontMask) }
        set {
            if newValue {
                traits.insert(.boldFontMask)
            } else {
                traits.remove(.boldFontMask)
            }
        }
    }

    var italic: Bool {
        get { traits.contains(.italicFontMask) }
        set {
            if newValue {
                traits.insert(.italicFontMask)
            } else {
                traits.remove(.italicFontMask)
            }
        }
    }

    var dict: [NSAttributedString.Key: Any] {
        let fm = NSFontManager.shared
        let font = fm.font(withFamily: family, traits: traits, weight: weight, size: size)!
        return [
            .font: font,
            .foregroundColor: foregroundColor
        ]
    }
}
```

## Paragraphs

10:43 To properly render paragraphs, we can visit the document node and insert newlines between its children — i.e. the top-level block elements. More specifically, we loop over the children, and we append a newline to `result` before visiting each child. To skip inserting a newline before the first child, we check if `result` is non-empty:

```swift
struct AttributedStringWalker: MarkupWalker {
    let result = NSMutableAttributedString()
    var attributes: Attributes

    func visitText(_ text: Text) -> () {
        result.append(.init(string: text.string, attributes: attributes.dict))
    }

    mutating func visitDocument(_ document: Document) -> () {
        for child in document.children {
            if !result.string.isEmpty {
                result.append(.init(string: "\n", attributes: attributes.dict))
            }
            visit(child)
        }
    }

    // ...
}
```

12:28 In the preview, we see that the second paragraph is now rendered below the first one. To create more spacing between paragraphs, we could insert multiple newlines, but it'd be neater and more flexible to use the paragraph style attribute, which allows us to specify a paragraph spacing in points.

12:50 In `Attributes`, we create an `NSParagraphStyle`, and we add it to the dictionary of attributes. We also add properties for `lineHeightMultiple` and `paragraphSpacing`, we give them sensible default values, and we pass them on to the corresponding properties of the paragraph style:

```swift
struct Attributes {
    var family: String = "Helvetica"
    var size: CGFloat = 14
    var traits: NSFontTraitMask = []
    var weight = 5
    var foregroundColor: NSColor = .black
    var lineHeightMultiple: CGFloat = 1.2
    var paragraphSpacing: CGFloat = 10

    var bold: Bool {
        // ...
    }

    var italic: Bool {
        // ...
    }

    var dict: [NSAttributedString.Key: Any] {
        let fm = NSFontManager.shared
        let font = fm.font(withFamily: family, traits: traits, weight: weight, size: size)!
        let ps = NSMutableParagraphStyle()
        ps.lineHeightMultiple = lineHeightMultiple
        ps.paragraphSpacing = paragraphSpacing
        return [
            .font: font,
            .foregroundColor: foregroundColor,
            .paragraphStyle: ps
        ]
    }
}
```

14:29 We immediately see the result in the preview because we've defined default values for the new properties. The paragraph spacing even shows up between the "Hello, World!" line and the Markdown string, because those two are also joined together with a newline character.

14:45 When we add enough words to make the sentence wrap over multiple lines, we can see how the `lineHeightMultiple` attribute multiplies the natural line height of the text:

![](https://d2sazdeahkz1yk.cloudfront.net/images/341-3.png)

## Stylesheet

16:02 To make our Markdown walker more flexible, we could pull the styling out into a stylesheet. If we wanted to render Markdown strings differently, we could then create a custom stylesheet, and we wouldn't have to worry about the details of the walker, e.g. copying and resetting attributes.

17:04 We define a protocol `Stylesheet` with methods that can mutate an `Attributes` value for different node types. We can provide default implementations for these methods:

```swift
protocol Stylesheet {
    func strong(attributes: inout Attributes)
    func emphasis(attributes: inout Attributes)
}

extension Stylesheet {
    func strong(attributes: inout Attributes) {
        attributes.bold = true
    }

    func emphasis(attributes: inout Attributes) {
        attributes.italic = true
    }
}
```

17:53 We also define a `DefaultStylesheet` that uses all the default implementations of the protocol's methods:

```swift
struct DefaultStylesheet: Stylesheet { }
```

17:53 Then, we add a stylesheet property to `AttributedStringWalker`, and we use it to modify the attributes in the visit methods:

```swift
struct AttributedStringWalker: MarkupWalker {
    let result = NSMutableAttributedString()
    var attributes: Attributes
    var stylesheet: any Stylesheet = DefaultStylesheet()

    func visitText(_ text: Text) -> () {
        result.append(.init(string: text.string, attributes: attributes.dict))
    }

    mutating func visitDocument(_ document: Document) -> () {
        for child in document.children {
            if !result.string.isEmpty {
                result.append(.init(string: "\n", attributes: attributes.dict))
            }
            visit(child)
        }
    }

    mutating func visitStrong(_ strong: Strong) -> () {
        let copy = attributes
        defer { attributes = copy }
        stylesheet.strong(attributes: &attributes)
        descendInto(strong)
    }

    mutating func visitEmphasis(_ emphasis: Emphasis) -> () {
        let copy = attributes
        defer { attributes = copy }
        stylesheet.emphasis(attributes: &attributes)
        descendInto(emphasis)
    }
}
```

18:55 Custom stylesheets may be passed into the walker via the `markdown` method on `String`:

```swift
fileprivate struct Markdown: AttributedStringConvertible {
    var content: String
    var stylesheet: any Stylesheet

    func attributedString(environment: Environment) -> [NSAttributedString] {
        let doc = Document(parsing: content)
        var walker = AttributedStringWalker(attributes: environment.attributes, stylesheet: stylesheet)
        walker.visit(doc)
        return [walker.result]
    }
}

extension String {
    func markdown(stylesheet: any Stylesheet = DefaultStylesheet()) -> some AttributedStringConvertible {
        Markdown(content: self, stylesheet: stylesheet)
    }
}
```

19:44 We test it out by creating a custom stylesheet that doesn't use the `bold` attribute, but instead changes the foreground color for strong nodes:

```swift
struct CustomStylesheet: Stylesheet {
    func strong(attributes: inout Attributes) {
        attributes.foregroundColor = .red
    }
}


@AttributedStringBuilder
var example: some AttributedStringConvertible {
    "Hello, World!"
        .bold()
    """
    This is some markdown with **strong** text. Lorem ipsum dolor sit amet, consectetur adipiscing elit. Maecenas tempus, tortor eu maximus gravida, ante diam fermentum magna, in gravida ex tellus ac purus.

    Another *paragraph*.
    """
        .markdown(stylesheet: CustomStylesheet())
    NSImage(systemSymbolName: "hand.wave", accessibilityDescription: nil)!
    Embed(proposal: .init(width: 200, height: nil)) {
        HStack {
            Image(systemName: "hand.wave")
            Text("Hello from SwiftUI")
            Color.red.frame(width: 100, height: 50)
        }
    }    
}
```

20:25 From here on, it should be straightforward to add more attributes and methods to the walker and to the stylesheet.