00:06 Today we'll continue working on our attributed string builder, and we'll start with a simplification. 

## Array Conformance

00:12 We wrote the `Build` struct before we started working with arrays of components. But we no longer need it, because we can just make `Array` conditionally conform to `AttributedStringConvertible`:

```swift
extension Array: AttributedStringConvertible where Element == AttributedStringConvertible {
    func attributedString(environment: Environment) -> [NSAttributedString] {
        flatMap { $0.attributedString(environment: environment) }
    }
}
```

00:42 Note that the `where` clause uses the `==` operator. If we instead wrote `where Element: AttributedStringConvertible`, we'd get a boxed-up version of `AttributedStringConvertible`, which itself doesn't conform to the protocol. Writing `where Element == AttributedStringConvertible`, we define an existential type that refers to the actual conforming type, rather than a box around the protocol.

02:00 We can delete `Build` after we update the builder methods to return arrays directly:

```swift
@resultBuilder
struct AttributedStringBuilder {
    static func buildBlock(_ components: AttributedStringConvertible...) -> some AttributedStringConvertible {
        [components]
    }

    static func buildOptional<C: AttributedStringConvertible>(_ component: C?) -> some AttributedStringConvertible {
        component.map { [$0] } ?? []
    }
}
```

## Attributes

02:31 Next, we want to make working with string attributes easier. In `Environment`, we defined the type of the attributes collection as a dictionary: `[NSAttributedString.Key: Any]`, which is exactly the type needed to initialize an `NSAttributedString`. However, by writing our own `Attributes` struct, we can make working with attributes more ergonomic and type-safe.

03:33 The `Attributes` struct defines properties and default values for some basic attributes, like `family`, `size`, and `weight`. Other attributes are bundled up in an `NSFontTraitMask`, which is a simple set of traits that make a font bold or italic, for example:

```swift
struct Attributes {
    var family: String = "Helvetica"
    var size: CGFloat = 14
    var traits: NSFontTraitMask = []
    var weight = 5
}
```

04:28 Then, we write a computed property that uses the above properties to construct and return a dictionary of attributes like the one we had before:

```swift
struct Attributes {
    var family: String = "Helvetica"
    var size: CGFloat = 14
    var traits: NSFontTraitMask = []
    var weight = 5

    var dict: [NSAttributedString.Key: Any] {
        let fm = NSFontManager.shared
        let font = fm.font(withFamily: family, traits: traits, weight: weight, size: size)
        return [
            .font: font
        ]
    }
}
```

05:24 The struct ensures that the necessary attributes are set. If we were still using a simple dictionary and we wanted to, say, increase the font size, then we'd have to get the font out, make sure it isn't `nil`, modify it, and stick it back in the dictionary. With the `Attributes` struct, we only have to update the `size` property.

05:38 We can also create a `bold` computed property to make it easier to access this trait:

```swift
struct Attributes {
    var family: String = "Helvetica"
    var size: CGFloat = 14
    var traits: NSFontTraitMask = []
    var weight = 5
    
    var bold: Bool {
        get {
            traits.contains(.boldFontMask)
        }
        set {
            if newValue {
                traits.insert(.boldFontMask)
            } else {
                traits.remove(.boldFontMask)
            }
        }
    }

    var dict: [NSAttributedString.Key: Any] {
        let fm = NSFontManager.shared
        let font = fm.font(withFamily: family, traits: traits, weight: weight, size: size)
        return [
            .font: font
        ]
    }
}
```

06:18 We considered just storing an attributes dictionary in `Attributes` and accessing all entries through computed properties, but we decided against it because getting all the setters right seemed to be trickier. Computed properties work well for the traits, however, because those are stored in a simple set.

## Using the Attributes Struct

06:39 Then, we change `Environment` to work with the new struct:

```swift
struct Environment {
    var attributes = Attributes()
}
```

06:51 That means `String` needs to use the attributes' `dict` when constructing an `NSAttributedString`:

```swift
extension String: AttributedStringConvertible {
    func attributedString(environment: Environment) -> [NSAttributedString] {
        [.init(string: self, attributes: environment.attributes.dict)]
    }
}
```

07:03 We convert `sampleAttributes` to be a value of `Attributes`:

```swift
let sampleAttributes = Attributes(family: "Tiempos Text", size: 20)
```

07:23 The code builds and the preview works again. This should be a good basis for writing a `bold` modifier.

## Modifiers

07:46 When we call `.bold()` on a string, we basically want to take the current environment, set the attributes' `bold` property to `true`, and use the modified environment in the entire subtree:

```swift
@AttributedStringBuilder
var example: some AttributedStringConvertible {
    "Hello, World!"
        .bold()
    if 2 > 1 {
        "Test"
    }
    try! AttributedString(markdown: "Hello *world*")
}
```

08:09 We first create a `Bold` modifier, i.e. a struct that wraps another `AttributedStringConvertible` and that updates the environment before passing it to the wrapped value:

```swift
struct Bold: AttributedStringConvertible {
    var contents: AttributedStringConvertible

    func attributedString(environment: Environment) -> [NSAttributedString] {
        var copy = environment
        copy.attributes.bold = true
        return contents.attributedString(environment: copy)
    }
}
```

08:43 We add a helper to easily wrap any `AttributedStringConvertible` in a `Bold`:

```swift
extension AttributedStringConvertible {
    func bold() -> some AttributedStringConvertible {
        Bold(contents: self)
    }
}
```

09:39 Next, we'll add the `foregroundColor` attribute:

```swift
struct Attributes {
    var family: String = "Helvetica"
    var size: CGFloat = 14
    var traits: NSFontTraitMask = []
    var weight = 5
    var foregroundColor: NSColor = .textColor

    var bold: Bool {
        // ...
    }

    var dict: [NSAttributedString.Key: Any] {
        let fm = NSFontManager.shared
        let font = fm.font(withFamily: family, traits: traits, weight: weight, size: size)
        return [
            .font: font,
            .foregroundColor: foregroundColor
        ]
    }
}
```

10:04 We need a modifier for this attribute too, but rather than duplicating the entire wrapper, we can convert `Bold` into a reusable modifier by storing a `modify` function that mutates the attributes:

```swift
struct Modify: AttributedStringConvertible {
    var modify: (inout Attributes) -> ()
    var contents: AttributedStringConvertible

    func attributedString(environment: Environment) -> [NSAttributedString] {
        var copy = environment
        modify(&copy.attributes)
        return contents.attributedString(environment: copy)
    }
}
```

10:46 The `bold` helper then needs to provide a `modify` closure:

```swift
extension AttributedStringConvertible {
    func bold() -> some AttributedStringConvertible {
        Modify(modify: { $0.bold = true }, contents: self)
    }
}
```

11:01 The same goes for a `foregroundColor` helper:

```swift
extension AttributedStringConvertible {
    func bold() -> some AttributedStringConvertible {
        Modify(modify: { $0.bold = true }, contents: self)
    }

    func foregroundColor(_ color: NSColor) -> some AttributedStringConvertible {
        Modify(modify: { $0.foregroundColor = color }, contents: self)
    }
}
```

11:16 Now we can change the color of (parts of) our attributed string:

```swift
@AttributedStringBuilder
var example: some AttributedStringConvertible {
    "Hello, World!"
        .bold()
    if 2 > 1 {
        "Test"
            .foregroundColor(.green)
    }
    try! AttributedString(markdown: "Hello *world*")
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/339-1.png)

The modifier pattern makes it easy to add support for the many other attributes as well.

## Swift Highlighting

11:32 A related feature we can quickly add is syntax highlighting for Swift code. We first add our `SwiftHighlighting` package as a dependency of the target:

```swift
// swift-tools-version: 5.7
// The swift-tools-version declares the minimum version of Swift required to build this package.

import PackageDescription

let package = Package(
    name: "AttributedStringBuilder",
    platforms: [.macOS(.v13)],
    products: [
        .library(
            name: "AttributedStringBuilder",
            targets: ["AttributedStringBuilder"]),
    ],
    dependencies: [
        .package(url: "https://github.com/chriseidhof/SwiftHighlighting", branch: "main")
    ],
    targets: [
        .target(
            name: "AttributedStringBuilder",
            dependencies: [
                .product(name: "SwiftHighlighting", package: "SwiftHighlighting")
            ]),
    ]
)
```

12:49 We insert some code as a string in our example, and we call a method, `highlightSwift`, which we still need to write:

```swift
@AttributedStringBuilder
var example: some AttributedStringConvertible {
    "Hello, World!"
        .bold()
    #"""
    static var previews: some View {
        let attStr = example
            .joined()
            .run(environment: .init(attributes: sampleAttributes))
        Text(AttributedString(attStr))
    }
    """#
        .highlightSwift()
    try! AttributedString(markdown: "Hello *world*")
}
```

13:37 We write the method in an extension on `String`. This method returns an `NSAttributedString`:

```swift
extension String {
    func highlightSwift() -> NSAttributedString {
        .highlightSwift(self, stylesheet: .xcodeDefaultDark)
    }
}
```

14:57 To make the example compile, we have to conform `NSAttributedString` to `AttributedStringConvertible`, which we do by returning an array containing `self`:

```swift
extension NSAttributedString: AttributedStringConvertible {
    func attributedString(environment: Environment) -> [NSAttributedString] {
        [self]
    }
}
```

15:30 The code shows up with syntax highlighting in the preview:

![](https://d2sazdeahkz1yk.cloudfront.net/images/339-2.png)

15:47 We already have a pretty rich example — it combines simple text blocks, modifiers, code blocks, and simple Markdown. 

15:59 The Markdown part isn't perfect yet, because we're relying on the built-in rendering, which doesn't use the custom attributes defined in our environment. We also want to add more types of components, like images and SwiftUI views. Let's look at these things in a future episode.
