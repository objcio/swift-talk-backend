0:02 Let's continue building on our Markdown-to-`NSAttributedString` implementation, which we started in a [previous episode](/episodes/S01E02-rendering-commonmark).
0:23 One way we can improve the code is by removing the hardcoding of the visual styles in the render methods.
0:32 This is useful if we want to display Markdown with different kinds of formatting. But even if we don't want to do that, it's nice to have a central place for the styles.
0:49 In doing so, we separate the two concerns of rendering and styling.

## An Attributes Abstraction

0:56 As a first step, we can build a better representation of the `NSAttributedString` attributes.
1:15 Instead of using an attributes dictionary directly, we create our own abstraction: the `Attributes` struct.
1:23 This struct contains properties for the font family and the font size, as well as a bold flag:

```swift
struct Attributes {
    var family: String
    var size: CGFloat
    var bold: Bool
}
```

1:50 Using these attributes, we can compute the attributes dictionary that we pass to `NSAttributedString`.
1:59 To compute the dictionary, we write an `attributes` computed property in an extension on our `Attributes` struct.
2:03 The keys are `String`s and the values are `AnyObject`s:

```swift
extension Attributes {
    var attributes: [String: AnyObject] {
        // ...
    }
}
```

2:14 First we compute a font descriptor using the family name and the font size.
2:41 Then we use this descriptor to create the final font descriptor by applying the traits we need.
2:50 We start with empty traits, and only if the `bold` flag is `true` do we use `unionInPlace` to add the bold trait.
3:11 To make `unionInPlace` work, we have to declare the traits as `var`.

3:20 Now we compute the final font descriptor out of the previous font descriptor and the traits.
3:36 We create the `UIFont` font object with the new font descriptor and a size of zero. By using a size of zero, the font will have the size that's encoded in the descriptor.
4:05 Finally, we return a dictionary with one key, `NSFontAttributeName`:

```swift
extension Attributes {
    var attributes: [String: AnyObject] {
        let fontDescriptor = UIFontDescriptor(name: family, size: size)
        var traits = UIFontDescriptorSymbolicTraits()
        if bold {
            traits.unionInPlace(.TraitBold)
        }
        let newFontDescriptor = fontDescriptor.fontDescriptorWithSymbolicTraits(traits)
        let font = UIFont(descriptor: newFontDescriptor, size: 0)
        return [NSFontAttributeName: font]
    }
}
```

4:21 It's nice having all the code that creates the attributes dictionary in one place, rather than smearing it out over the render methods.

## Using `Attributes` in the Render Methods

4:33 Instead of a font, we now pass an `Attributes` value to our render methods. In the place where we've constructed the attributes dictionary manually, we simply use `attributes.attributes`:

```swift
extension InlineElement {
    func render(attributes: Attributes) -> NSAttributedString {
        switch self {
        case .Text(let text):
            return NSAttributedString(string: text, attributes: attributes.attributes)
        // ...
    }
}
```

4:51 At the call site, the naming is awkward. Additionally, the type of `attributes` doesn't give much of a hint as to what it contains.
5:04 To fix this, first we could improve the name. As a suggestion, we can call it `dictionary`.
5:14 However, that still doesn't say much about the contents of the dictionary.
5:20 Let's try another option: a convenience initializer on `NSAttributedString`.

5:31 This initializer takes two parameters: a `String`, and an `Attributes` struct.
6:07 We move the code that computes the `attributes` property into the initializer.
6:53 Then we call `self.init` with the string and the attributes dictionary:

```swift
extension NSAttributedString {
    convenience init(string: String, attributes: Attributes) {
        let fontDescriptor = UIFontDescriptor(name: attributes.family, size: attributes.size)
        var traits = UIFontDescriptorSymbolicTraits()
        if attributes.bold {
            traits.unionInPlace(.TraitBold)
        }
        let newFontDescriptor = fontDescriptor.fontDescriptorWithSymbolicTraits(traits)
        let font = UIFont(descriptor: newFontDescriptor, size: 0)
        self.init(string: string, attributes: [NSFontAttributeName: font, NSForegroundColorAttributeName: attributes.color])
    }
}
```

7:13 To use this new API, we can remove the `.dictionary` and use the new initializer instead:

```swift
extension InlineElement {
    func render(attributes: Attributes) -> NSAttributedString {
        switch self {
        case .Text(let text):
            return NSAttributedString(string: text, attributes: attributes)
        // ...
    }
}
```

7:40 Let's continue refactoring the `render` methods. 
7:47 Instead of the font, we have to pass on the attributes wherever we call `render`.
8:00 In the `.Strong` case, we have to set the `bold` flag on the attributes.
8:07 For this, we create a mutable copy of `attributes` by assigning it to a `var`.
8:34 This `var` is an independent copy of the struct.
8:46 Since it's a struct, we can be sure that nobody else will change it:

```swift
extension InlineElement {
    func render(attributes: Attributes) -> NSAttributedString {
        switch self {
        case .Text(let text):
            return NSAttributedString(string: text, attributes: attributes.attributes)
        case .Strong(let children):
            var newAttributes = attributes
            newAttributes.bold = true
            return children.map { $0.render(newAttributes) }.join()
        default:
            fatalError()
        }
    }
}
```

8:55 We have to fix up the `Block`'s render method in the same way, so we pass on the attributes to calls of `render`. In the `.Heading` case, we create a mutable copy of the attributes and set the size to 48:

```swift
extension Block {
    func render(attributes: Attributes) -> NSAttributedString {
        switch self {
        case .Paragraph(let children):
            return children.map { $0.render(attributes) }.join()
        case .Heading(let children, _):
            var newAttributes = attributes
            newAttributes.size = 48
            return children.map { $0.render(newAttributes) }.join()
        default:
            fatalError()
        }
    }
}
```

9:29 Finally, we create a base attributes value and pass it in to the top-level `render` call instead of the base font:

```swift
let baseAttributes = Attributes(family: "Helvetica", size: 24, bold: false)
let output = tree.map { $0.render(baseAttributes) }.join(separator: "\n")
```

10:00 This feels like a good abstraction that's easy to extend. But we still haven't achieved our goal: pulling out the hardcoded styles.

## Creating a Stylesheet

10:29 We create a stylesheet class, which has one method per CommonMark node type.
10:41 For example, we have a method for `.Strong`, which both takes a parameter of type `Attributes` and returns `Attributes`.
10:45 It makes a mutable copy of the attributes, sets the `bold` flag to true, and returns this copy:

```swift
class Stylesheet {
    func strong(attributes: Attributes) -> Attributes {
        var newAttributes = attributes
        newAttributes.bold = true
        return newAttributes
    }
    
    // ...
}
```

11:01 We create a similar method for `.Heading`, which sets the font size to 48:

```swift
func heading(attributes: Attributes) -> Attributes {
    var newAttributes = attributes
    newAttributes.size = 48
    return newAttributes
}
```

11:16 Why use a class and not a struct?
11:20 Often, structs are easier to work with, but in this case, a class allows us to create a subclass and override specific styles.
11:43 An alternative approach could be to use a protocol with default implementations, but this doesn't offer a real advantage.

11:59 We pass in an instance of `Stylesheet` to our `render` methods. In the `.Strong` case, instead of setting the `bold` flag manually, we call `stylesheet.strong` and use the result.
12:35 Now we just have to pass the stylesheet on to all calls of `render`:

```swift
extension InlineElement {
    func render(stylesheet: Stylesheet, attributes: Attributes) -> NSAttributedString {
        switch self {
        case .Text(let text):
            return NSAttributedString(string: text, attributes: attributes)
        case .Strong(let children):
            let newAttributes = stylesheet.strong(attributes)
            return children.map { $0.render(stylesheet, attributes: newAttributes) }.join()
        default:
            fatalError()
        }
    }
}
```

12:49 We'll make similar changes to `Block`'s `render` method:

```swift
extension Block {
    func render(stylesheet: Stylesheet, attributes: Attributes) -> NSAttributedString {
        switch self {
        case .Paragraph(let children):
            return children.map { $0.render(stylesheet, attributes: attributes) }.join()
        case .Heading(let children, _):
            let newAttributes = stylesheet.heading(attributes)
            return children.map { $0.render(stylesheet, attributes: newAttributes) }.join()
        default:
            fatalError()
        }
    }
}
```

13:23 Finally, we create the stylesheet and pass it to the top-level `render` call.

## Refactoring the `Stylesheet` Class

13:47 It's nice that we got rid of the hardcoded styles, but the stylesheets are a bit of a hassle to write. In each stylesheet method, we have to make a mutable copy of the attributes, perform the change, and return the new attributes.
14:14 This is a lot of repetitive code. We can do better by using an `inout` attribute.

14:28 The `inout` parameter allows us to remove the return type. We can also get rid of the mutable copy and the return statement:

```swift
class Stylesheet {
    func strong(inout attributes: Attributes) {
        attributes.bold = true
    }
    
    func heading(inout attributes: Attributes) {
        attributes.size = 48
    }
}
```

14:46 Under the hood, the `inout` parameter reproduces the behavior we had before: it creates a mutable copy of the argument and copies it back once the method returns.
15:03 This makes stylesheets much easier to write.
15:08 As a tradeoff, we have to make adjustments to the call site.
15:21 We now have to pass a mutable copy of the attributes to the stylesheet methods:

```swift
case .Strong(let children):
    var newAttributes = attributes
    stylesheet.strong(&newAttributes)
    return children.map { $0.render(stylesheet, attributes: newAttributes) }.join()
```

15:57 We can also pull out this mutable copy to the top level of the `render` method. That way, we don't have to do it in each branch of the switch statement:

```swift
extension InlineElement {
    func render(stylesheet: Stylesheet, attributes: Attributes) -> NSAttributedString {
        var newAttributes = attributes
        switch self {
        case .Text(let text):
            return NSAttributedString(string: text, attributes: attributes)
        case .Strong(let children):
            stylesheet.strong(&newAttributes)
            return children.map { $0.render(stylesheet, attributes: newAttributes) }.join()
        default:
            fatalError()
        }
    }
}
```

16:20 We change the `Block`'s render method in the same way:

```swift
extension Block {
    func render(stylesheet: Stylesheet, attributes: Attributes) -> NSAttributedString {
        var newAttributes = attributes
        switch self {
        case .Paragraph(let children):
            return children.map { $0.render(stylesheet, attributes: attributes) }.join()
        case .Heading(let children, _):
            stylesheet.heading(&newAttributes)
            return children.map { $0.render(stylesheet, attributes: newAttributes) }.join()
        default:
            fatalError()
        }
    }
}
```

17:06 Let's add an attribute for the text color to show how easy it is to extend this code.
17:14 First, we add the property to the `Attributes` struct:

```swift
struct Attributes {
    var family: String
    var size: CGFloat
    var bold: Bool
    var color: UIColor
}
```

17:31 In the `NSAttributedString` initializer, we use the text color as value for the  `NSForegroundColorAttributeName` key:

```swift
self.init(string: string, attributes: [NSFontAttributeName: font, NSForegroundColorAttributeName: attributes.color])
```

17:35 This is all we have to do.
17:38 To test the text color, we make the `.Strong` text red by changing our stylesheet:

```swift
class Stylesheet {
    func strong(inout attributes: Attributes) {
        attributes.bold = true
        attributes.color = .redColor()
    }
    // ...
}
```

17:51 Now we just need to pass a default color in to the `baseAttributes`:

```swift
let baseAttributes = Attributes(family: "Helvetica", size: 24, bold: false, color: .blackColor())
let stylesheet = Stylesheet()
let output = tree.map { $0.render(stylesheet, attributes: baseAttributes) }.join(separator: "\n")
```


18:00 The strong nodes are now red. It's easy to keep adding more attributes like this.

18:09 We ended up with extensible code, and the individual parts are relatively isolated.
18:14 Now we can go on implementing all the other CommonMark node types without the code becoming unreadable.
