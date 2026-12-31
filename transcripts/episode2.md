0:02 In the Swift talk app, we get Markdown from our server and we want to display it in a text view.
0:08 To show styled text in a `UITextView`, we need an `NSAttributedString`, so we'll take a look at the code that converts a Markdown string into an `NSAttributedString`.

0:20 As an example, we create a Markdown string with a strong piece of text. In order to parse this Markdown, we pass it into the initializer of the CommonMark `Node`, and then we can pull the top-level elements out:

```swift
let markdown = "Hello **Markdown**!"
let tree = Node(markdown: markdown)!.elements
```

0:56 CommonMark is a C library to parse Markdown (or to be precise: CommonMark). We wrap this in a simple Swift wrapper, and the module is available as a CocoaPod.
1:14 Dumping the CommonMark's output to the console, we see that it's a tree structure of CommonMark nodes:

```
▿ 2 elements
  ▿ [0]: CommonMark.Block.Heading
    ▿ Heading: (2 elements)
      ▿ .0: 2 elements
        ▿ [0]: CommonMark.InlineElement.Text
          - Text: Heading 
        ▿ [1]: CommonMark.InlineElement.Strong
          ▿ Strong: 1 element
            ▿ [0]: CommonMark.InlineElement.Text
              - Text: strong
      - .1: 1
  ▿ [1]: CommonMark.Block.Paragraph
    ▿ Paragraph: 3 elements
      ▿ [0]: CommonMark.InlineElement.Text
        - Text: Hello 
      ▿ [1]: CommonMark.InlineElement.Strong
        ▿ Strong: 1 element
          ▿ [0]: CommonMark.InlineElement.Text
            - Text: Markdown
      ▿ [2]: CommonMark.InlineElement.Text
        - Text: !
```

1:34 We have a top-level element, which is a paragraph. This paragraph contains three other nodes: a text node, a strong node with another text node inside, and a text node with the exclamation point.
1:47 We want to take a tree structure like this and turn it into a flat attributed string.
1:57 First, we'll write functions that take any of the CommonMark nodes and turn them into an attributed string.

2:09 Looking into the CommonMark header, we see it not only defines block-level elements like paragraphs or headings, but also inline elements like emphasis or strong:

```swift
/// A block-level element in a Markdown abstract syntax tree.
public enum Block {
    case List(items: [[CommonMark.Block]], type: CommonMark.ListType)
    case BlockQuote(items: [CommonMark.Block])
    case CodeBlock(text: String, language: String?)
    case Html(text: String)
    case Paragraph(text: [CommonMark.InlineElement])
    case Heading(text: [CommonMark.InlineElement], level: Int)
    case Custom(literal: String)
    case ThematicBreak
}

/// An inline element in a Markdown abstract syntax tree.
public enum InlineElement {
    case Text(text: String)
    case SoftBreak
    case LineBreak
    case Code(text: String)
    case Html(text: String)
    case Emphasis(children: [CommonMark.InlineElement])
    case Strong(children: [CommonMark.InlineElement])
    case Custom(literal: String)
    case Link(children: [CommonMark.InlineElement], title: String?, url: String?)
    case Image(children: [CommonMark.InlineElement], title: String?, url: String?)
}
```

## Rendering Inline Elements

2:27 We won't handle all of the different nodes; for this example, we'll start out with just a few of them.
2:36 The main focus of our project is to make it work, but we'll also continually clean up our code, because we have to cover a lot of different types of nodes.

3:00 We start by creating an extension on `InlineElement` with a method, `render`, which produces an attributed string.
3:14 In this method, we switch on the type of the node.
3:21 The first case we implement is the case for `.Text` nodes.
3:27 This case is easy to implement. We return an attributed string, initialized with the text:

```swift
extension InlineElement {
    func render() -> NSAttributedString {
        switch self {
        case .Text(let text):
            return NSAttributedString(string: text)
        // ...
        }
    }
}
```

3:40 We also implement the `.Strong` case, which has some child nodes.
3:56 These child nodes are `InlineElement`s. To render them, we map over the children and call the render method for each child. Finally, we join these attributed strings: 

```swift
case .Strong(let children):
    return children.map { $0.render() }.join()
```

4:19 Unfortunately, the standard library's `joinWithSeparator` method is only defined for arrays that contain strings. Instead, we need a method on arrays that contain attributed strings.

4:33 Before we write that method, let's make this switch statement exhaustive by adding a crashing default case.
4:44 We choose to crash instead of returning an empty value so that we know immediately if we forgot to implement a node.
5:02 In debugging, we'll crash early, and once we've implemented all the other cases in our switch statement, we can remove the default case:

```swift
default:
    fatalError()
```

5:17 To write `join`, we create an extension on `Array`. This extension is constrained: it only works when the elements are `NSAttributedString`s.
5:49 In the implementation of `join`, we start with an empty mutable attributed string. Then we loop over each element in `self` and append it to the result. Finally, we return the result:

```swift
extension Array where Element: NSAttributedString {
    func join() -> NSAttributedString {
        let result = NSMutableAttributedString()
        for element in self {
            result.appendAttributedString(element)
        }
        return result
    }
}
```

6:12 Even though the `result` variable is a mutable attributed string, we can define it as `let` because it's a class.
6:24 Using `let`, we can still mutate the object that the variable is pointing to; we just can't change the pointer itself.
6:33 We can use the "Fix all in Scope" shortcut to immediately change the `var` to a `let`.

6:52 Next, we apply some styles for the strong case.
6:55 First, we assign the resulting string to a variable. Ultimately, we want to make this string bold.
7:13 To add attributes, we have to make a mutable copy and force cast the copy to an `NSMutableAttributedString`, because `mutableCopy` returns an `AnyObject`.
7:31 Then we call `addAttribute` on our mutable string, with `NSFontAttributeName` as the attribute name and some bold font as the value.
7:45 We pass in the complete range for the `range` parameter:

```swift
case .Strong(let children):
    let result = children.map { $0.render() }.join() as! NSMutableAttributedString
    // ...
    result.addAttribute(NSFontAttributeName, value: boldFont, range: NSRange(location: 0, length: result.length))
    return result
```

7:58 We still need to define the bold font. To start, we add a global variable, `baseFont`, and initialize it as 24-point Helvetica. Because we know these parameters are correct, we'll force unwrap it:

```swift
let baseFont = UIFont(name: "Helvetica", size: 24)!
```

8:23 Now we can work off of this `baseFont` and make it bold.
8:30 We start by creating a font descriptor of the base font.
8:36 Then we call `fontDescriptorWithSymbolicTraits` and pass in the bold trait.
8:48 Finally, we initialize a new font with the bold font descriptor and a zero size. That way, the font will have the size that's encoded in the descriptor:

```swift
case .Strong(let children):
    let result = children.map { $0.render() }.join() as! NSMutableAttributedString
    let boldFontDescriptor = baseFont.fontDescriptor().fontDescriptorWithSymbolicTraits(.TraitBold)
    let boldFont = UIFont(descriptor: boldFontDescriptor, size: 0)
    result.addAttribute(NSFontAttributeName, value: boldFont, range: NSRange(location: 0, length: result.length))
    return result
```

## Rendering Block Elements

9:12 To finally render our example string, we still have to implement a similar render method for block-level elements.
9:31 So let's create another extension on `Block` and add this `render` method.
9:39 We switch on the type of the node and then implement the paragraph case. The paragraph also contains child nodes that are inline elements.
9:54 Just like the strong case, we simply map over the child nodes, call the `render` method on each of them, and finally `join` everything together:

```swift
extension Block {
    func render() -> NSAttributedString {
        switch self {
        case .Paragraph(let children):
            return children.map { $0.render() }.join()
        default:
            fatalError()
        }
    }
}
```

10:09 Again, to make the switch statement exhaustive, we add our crashing default case.

10:17 To test our `render` methods, we take the first top-level element of our Markdown tree and call `render` on it:

```swift
tree[0].render()
```

10:27 We can see that it didn't apply the correct font to the regular text.
10:45 To fix that, we set the font attribute to `baseFont` in the regular `.Text` case.

## Factoring Out Code

11:04 Our code works, but I don't like how complex the `.Strong` case is.
11:12 First, we can pull out the code that makes the font bold.
11:21 We move that code into an extension on `UIFont` and create a computed property, `bold` (which is also of type `UIFont`). Instead of computing it off of `baseFont`, we use `self`:

```swift
extension UIFont {
    var bold: UIFont {
        let boldFontDescriptor = fontDescriptor().fontDescriptorWithSymbolicTraits(.TraitBold)
        return UIFont(descriptor: boldFontDescriptor, size: 0)
    }
}
```

11:44 This way, we can replace our font code in the `.Strong` case with `baseFont.bold`.

11:55 At first, `bold` might seem like a strange name, because it's so short. If you come from Cocoa programming, you might call this `boldFont`.
12:03 Calling it `bold` seems like an unorthodox choice, but it's very much in line with the Swift 3 naming guidelines. Firstly, it's implicit in the result type that it's a `UIFont`. Also, it's an extension on `UIFont`. Finally, at the call site, it's easy to read:

```swift
result.addAttribute(NSFontAttributeName, value: baseFont.bold, range: NSRange(location: 0, length: result.length))
```

12:26 We can also factor out the call to `mutableCopy`. It's always hard to see if the code around `mutableCopy` is correct, because we have to force cast it to the correct type, and we don't like spreading unsafe operations like force casting throughout our code.
12:44 We write an extension on `NSAttributedString` with a method, `addingAttribute`. The `addingAttribute` takes an attribute name and a value and returns a new attributed string with attribute added. This method is an immutable variant of `addAttribute`:

```swift
extension NSAttributedString {
    func addingAttribute(attribute: String, value: AnyObject) -> NSAttributedString {
        let result = mutableCopy() as! NSMutableAttributedString
        result.addAttribute(attribute, value: value, range: NSRange(location: 0, length: result.length))
        return result
    }
}
```

14:03 At the call site, our code becomes a lot cleaner. We can remove the `mutableCopy` and call `addingAttribute` instead.
14:23 Now we only have two lines left in our `.strong` case. The code is clearer and more to the point:

```swift
case .Strong(let children):
    let result = children.map { $0.render() }.join() as! NSMutableAttributedString
    return result.addingAttribute(NSFontAttributeName, value: baseFont.bold)
```

14:30 Before, it was really hard to decipher what was going on in the `.Strong` case. We know we'll have to implement a lot of other cases, so it's important to keep the individual cases short. Otherwise, it becomes difficult to understand the `render` method.

## Headings

14:51 Let's add some more cases. How about headings?
15:01 To start with, we'll add a heading to our example string: 

```swift
let markdown = "# Heading **strong**\nHello **Markdown**!"
```

Once we add that, the playground immediately crashes. That's exactly what we intended before with these `fatalError` default cases: so we know we forgot to implement something.

15:22 Heading nodes have two associated values: some child nodes, and a `level`, which is the level of the heading. We'll ignore the `level` for now and just make headings bigger by a fixed amount.
15:41 Just like in the case of the paragraph, we map over the children and join everything together:

```swift
case .Heading(let children, _):
    return children.map { $0.render() }.join()
```

16:02 Currently, we're only rendering the first top-level element of our example string. To render the complete string, we `map` over all the top-level elements, render each of them, and join everything:

```swift
let output = tree.map { $0.render() }.join()
```

16:21 We can now see both the heading and the paragraph, but they don't have a newline in between them.
16:40 To fix that, we need a version of `join` that's able to insert newlines in between the elements. We'll add a `separator` parameter to the `join` method we wrote before, and we'll use a default value of `""` for the separator:

```swift
func join(separator separator: String = "") -> NSAttributedString
```

17:27 In a naive implementation, we could try appending the separator after each element. 
17:36 However, this would produce an excess separator at the end.
17:49 So to make this work, we'll prepend the separator. And instead of starting with an empty string, we start with the first element in the array and then just loop over the elements starting from index 1:

```swift
func join(separator separator: String = "") -> NSAttributedString {
    let result = self[0].mutableCopy() as! NSMutableAttributedString
    for element in suffixFrom(1) {
        result.appendAttributedString(NSAttributedString(string: separator))
        result.appendAttributedString(element)
    }
    return result
}
```

18:26 We now have to guard against an empty array because we're using subscripting to access the first element. Without the `guard`, our code would crash on an empty array:

```swift
extension Array where Element: NSAttributedString {
    func join(separator separator: String = "") -> NSAttributedString {
        guard !isEmpty else { return NSAttributedString() }
        let result = self[0].mutableCopy() as! NSMutableAttributedString
        for element in suffixFrom(1) {
            result.appendAttributedString(NSAttributedString(string: separator))
            result.appendAttributedString(element)
        }
        return result
    }
}
```

18:49 The final step we'll take is to add a style to headings.
19:02 We can use our new `addingAttribute` API on `NSAttributedString` to set a larger font:

```swift
case .Heading(let children, _):
    let result = children.map { $0.render() }.join()
    return result.addingAttribute(NSFontAttributeName, value: baseFont.fontWithSize(48))
```

## Fixing a Bug

19:37 But what happens if you put a `.Strong` text inside this heading?
19:44 We can see that the word appears, but it doesn't appear as strong.

19:57 The problem is that we're overriding the font attribute in the heading. First we render the word "Heading " and the word "strong." The word "strong" is actually bold at this point, but in order to make the heading bigger, we override the font attribute. 
20:19 Both the font weight and the font size are encoded in the font attribute, so all the styling we did before is lost. If we set a new font after we've rendered the children, we break the styles we've applied before.

20:38 To solve this, we can pass the font to the `render` methods instead of setting it after the fact:

```swift
case .Heading(let children, _):
    let headerFont = baseFont.fontWithSize(48)
    return children.map { $0.render(headerFont) }.join()
```

21:19 In the `render` method on `InlineElement`, we now use the new `font` parameter instead of the global `baseFont`: 

```swift
extension InlineElement {
    func render(font: UIFont) -> NSAttributedString {
        switch self {
        case .Text(let text):
            return NSAttributedString(string: text, attributes: [NSFontAttributeName: font])
        case .Strong(let children):
            let result = children.map { $0.render(font) }.join() as! NSMutableAttributedString
            return result.addingAttribute(NSFontAttributeName, value: baseFont.bold)
        default:
            fatalError()
        }
    }
}
```

21:28 It's nice that we also got rid of the global variable `baseFont` within `render`.
21:34 We just need to make the same change in the `render` method for block-level elements:

```swift
extension Block {
    func render(font: UIFont) -> NSAttributedString {
        switch self {
        case .Paragraph(let children):
            return children.map { $0.render(font) }.join()
        case .Heading(let children, _):
            let headerFont = baseFont.fontWithSize(48)
            return children.map { $0.render(headerFont) }.join()
        default:
            fatalError()
        }
    }
}
```

21:48 Since we removed the dependency on `baseFont` in both `render` methods, we can now move the `baseFont` declaration down to where we create the output:

```swift
let baseFont = UIFont(name: "Helvetica", size: 24)!
let output = tree.map { $0.render(baseFont) }.join()
```

22:02 Finally, we have the word "strong" in bold letters.

22:12 It's nice how the render methods are simple, so we think we're on the right path.
22:22 We like that we pulled many parts out into independent extensions.
22:27 The `render` methods are as short as we can make them. Once we add more cases, hopefully we can keep them short and easy to understand.

22:42 One possible improvement would be to have a stylesheet. For example, we hardcoded the header font, and the strong nodes have a bold weight. Maybe we want to do that differently: for example, we might want to set a color instead.
23:00 Let's take a look at that in a future episode.
