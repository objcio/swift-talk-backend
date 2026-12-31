00:06 Let's look at a more practical application of folds. In particular, we want to see how they can help us out in our Markdown project.

## Folding a Markdown Tree

00:21 The CommonMark library provides an enum that models the Markdown syntax tree. If we let CommonMark parse a Markdown sample, it returns a syntax tree that describes a document:

```swift
import CommonMark

let sample =
  """
  Hello
  
  This is a [link](https://www.objc.io)
  
  # Heading 1
  
  Test
  
  ## Another heading
  """

let node = Node(markdown: sample)!
print(node.block)

/*
document(children: [
    CommonMark.Block.paragraph(children: [CommonMark.Inline.text(text: "Hello")]),
    CommonMark.Block.paragraph(children: [CommonMark.Inline.text(text: "This is a "), CommonMark.Inline.link(children: [CommonMark.Inline.text(text: "link")], title: Optional(""), url: Optional("https://www.objc.io"))]),
    ...
])
*/
```

00:47 Since the syntax tree is defined as an enum, we can implement `fold` on it. And one reason for doing so is that we want to write a link checker, which needs to extract all the links from a Markdown document.

01:08 A naive way of collecting links is to recursively visit each node in the tree and look for URLs in the link nodes. This operation is simple to write — perhaps even boring — but it requires a lot of lines of code. And at some later point, we might also need to collect strings from all text nodes. Then we'd have to copy the same logic we wrote for collecting URLs but change the enum case we're interested in.

01:58 The plan is to come up with a more flexible way of extracting information from a Markdown tree, which would prevent us from writing nearly duplicate code. By implementing and leveraging `fold`, we can avoid having to write multiple recursive operations.

## Folding Block and Inline Nodes

02:17 We begin by writing `fold` on `Block`, which is the top-level enum of a Markdown document. First we switch on `self`, and we let the compiler stub in the cases:

```swift
extension Block {
    func fold<R>() -> R {
        switch self {
        case .paragraph(let children):
            // ...
        case .heading(let children, let level):
            // ...
        case .document(let children):
            // ...
        }
    }
}
```

02:46 During this demo, we're using a simplified version of the CommonMark syntax tree. It has just three block-level elements: paragraphs, headings, and the document node. For each case, we need to provide a function that transforms the case's associated values into a result. If one of those associated values is an array of child nodes, the transforming function should combine the results from those child nodes into a single result:

```swift
extension Block {
    func fold<R>(_ paragraphCase: ([R]) -> R, _ headingCase: ([R], Int) -> R, _ documentCase: ([R]) -> R) -> R {
        switch self {
        case .paragraph(let children):
            return paragraphCase(children.map { $0.fold() })
        case .heading(let children, let level):
            // ...
        case .document(let children):
            // ...
        }
    }
}
```

04:23 The children of the `.paragraph` case are of type `Inline`, so in order to propagate the folding operation to these children, we need to implement `fold` on that type as well:

```swift
extension Inline {
    func fold<R>(_ textCase: (String) -> R, _ linkCase: ([R], String?, String?) -> R) -> R {
        switch self {
        case .text(let text):
            // ...
        case .link(let children, let title, let url):
            // ...
        }
    }
}
```

04:56 We can already see that we're going to need many arguments to cover all the cases, and we're only dealing with a simplified version of the syntax tree — in reality, this approach has to scale to ten or twenty cases. It may be smart to factor out a struct that holds the functions for all cases:

```swift
struct BlockCases<R> {
    var paragraphCase: ([R]) -> R
    var headingCase: ([R], Int) -> R
    var documentCase: ([R]) -> R
}
```

06:13 We also need a struct that holds the functions for the `Inline` cases:

```swift
struct InlineCases<R> {
    var textCase: (String) -> R
    var linkCase: ([R], _ title: String?, _ url: String?) -> R
}
```

06:54 Now we can pass a struct to `fold` as a single argument, and for each case, we call the corresponding function on that struct:

```swift
extension Inline {
    func fold<R>(_ cases: InlineCases<R>) -> R {
        switch self {
        case .text(let text):
            return cases.textCase(text)
        case .link(let children, let title, let url):
            return cases.linkCase(children.map { $0.fold(cases) }, title, url)
        }
    }
}
```

07:45 In the `.link` case, we recursively fold over its children, passing on the same `InlineCases` struct.

08:03 We give `Block.fold` the same treatment: we pass in a `BlockCases` struct and call its functions for the various enum cases. In order to map over the children of block-level elements, we need a value of `InlineCases` as well, which we add as a property to the `BlockCases` struct:

```swift
struct BlockCases<R> {
    var inlineCases: InlineCases<R>
    var paragraphCase: ([R]) -> R
    var headingCase: ([R], Int) -> R
    var documentCase: ([R]) -> R
}

extension Block {
    func fold<R>(_ cases: BlockCases<R>) -> R {
        switch self {
        case .paragraph(let children):
            return cases.paragraphCase(children.map { $0.fold(cases.inlineCases) })
        case .heading(let children, let level):
            return cases.headingCase(children.map { $0.fold(cases.inlineCases) }, level)
        case .document(let children):
            return cases.documentCase(children.map { $0.fold(cases) })
        }
    }
}
```

10:19 So far, this has all been pretty abstract, so now let's look at an example of how to use `fold`. We first define a `BlockCases` value that collects the URLs from a Markdown document.

11:18 The `linkCase` function inside the `InlineCases` struct processes `.link` nodes, so this is the most important function for this example. The other functions return either empty arrays, like `textCase` does, or arrays of combined results from child nodes. To make flattening arrays easier, we write the `flatten` helper:

```swift
func flatten<El>(_ array: [[El]]) -> [El] {
    return array.flatMap { $0 }
}

let urlCollector: BlockCases<[String]> = BlockCases(
    inlineCases: InlineCases(
        textCase: { _ in [] },
        linkCase: { children, title, url in url.map { [$0] } ?? [] }
    ),
    paragraphCase: { urls in flatten(urls) },
    headingCase: { urls, _ in flatten(urls) },
    documentCase: { urls in flatten(urls) }
)
```

13:37 Now that we've defined a URL collector, we can use it to fold over the Markdown tree:

```swift
print(node.block.fold(urlCollector)) // ["https://www.objc.io"]
```

## Monoid

14:06 What if we now want to collect all the text from the document instead of the URLs? We could create another `BlockCases` struct and another `InlineCases` struct, but we'd be repeating a whole lot of code from the link collection operation, and the only difference is that we're interested in another node.

14:46 The main difference between a function that collects URLs in an array and one that collects text in a string is the return type. This return type can give us a clue about both the behavior of the combining operation and a default value. For an array of strings, the default value is an empty array. If we're building up a string, then the default value is an empty string. And both types have a way of combining: arrays can be concatenated and strings can be joined together.

15:39 If we can define a protocol that provides a default value for a given type and an operation that combines values of that type, then all we have to do is conform a result type to this protocol and we can get a lot of functionality for free.

15:53 That protocol is called `Monoid`:

```swift
protocol Monoid {
    static var zero: Self { get }
    static func +(lhs: Self, rhs: Self) -> Self
}
```

16:44 The monoidal structure of a combining operation together with a default value — or: identity value — is a very useful abstraction, because it shows up everywhere. A few examples of monoids are:

- zero and addition
- one and multiplication
- the empty array and array concatenation
- the empty string and string concatenation
- the identity function and function composition

17:06 `Array` can conform to `Monoid` just by defining the empty array as its `zero` value, because the `+` function is already defined:

```swift
extension Array: Monoid {
    static var zero: [Element] { return [] }
}
```

17:58 Now we can use `reduce` to implement the `flatten` function for any array whose element type is monoidal:

```swift
func flatten<El: Monoid>(_ array: [El]) -> El {
    return array.reduce(.zero, +)
}
```

18:50 This is a very universal function. If we have an array of monoidal elements, we can flatten it into a single element by starting with the element's `zero` value and then `+`-ing all array elements into it. 

If the `Monoid` in the array provides the integer `0` and `+`, then we add up all elements from the array. Or, if the `Monoid` provides `1` and a multiplication operation as its `+` function, then we calculate the product of all elements.

19:21 Or, in our case, where the `Monoid` itself is an array of `String`, meaning the array contains arrays of strings, then `flatten` collects all strings in a flat array.

19:33 Now we're able to generalize our URL collector. We define a generic function called `crush` that returns a `BlockCases` value that's generic over any type conforming to `Monoid`:

```swift
func crush<M: Monoid>() -> BlockCases<M> {
    // ...
}
```

20:01 We move most of the code from `urlCollector` into this function, but we replace the explicit zero array returned from the `textCase` with the generic result type's `zero` value. We also update the `linkCase` function using the generic `flatten` helper to just return the combination of results from its children:

```swift
func crush<M: Monoid>() -> BlockCases<M> {
    return BlockCases<M>(
        inlineCases: InlineCases(
            textCase: { _ in .zero },
            linkCase: { children, title, url in flatten(children) }
        ),
        paragraphCase: { urls in flatten(urls) },
        headingCase: { urls, _ in flatten(urls) },
        documentCase: { urls in flatten(urls) }
    )
}
```

20:49 This `crush` function is a little weird, because it doesn't really return anything more than `zero` values. We can try it out to construct a `BlockCases<[String]>` and then use that to fold over the Markdown tree:

```swift
let collectLinks: BlockCases<[String]> = crush()
node.block.fold(collectLinks) // []
```

21:33 This fold now produces an empty array, as we expected. But we haven't done all this work for nothing, because in order to collect links, we can modify a single property of the `collectLinks` struct to produce the links from the `Inline.link` cases:

```swift
var collectLinks: BlockCases<[String]> = crush()
collectLinks.inlineCases.linkCase = { _, _, url in url.map { [$0] } ?? [] }
node.block.fold(collectLinks) // ["https://www.objc.io"]
```

We're ignoring the `.link`'s children because we know that link nodes don't contain other links.

22:38 The properties of `BlockCases` that we want to mutate have to be declared as `var`, not `let`. After we make this change, the code compiles, and we see that the document's link is successfully extracted by the fold.

23:03 Let's test the flexibility of our code by now trying to extract a string containing all user-facing text from the Markdown document:

```swift
var collectText: BlockCases<String> = crush()
```

23:32 Before `crush` can produce the requested type, we have to make `String` conform to `Monoid`. The `zero` value is the empty string, and the `+` function already exists (it concatenates strings):

```swift
extension String: Monoid {
    static let zero = ""
}
```

24:02 Now to make `collectText` work, we modify the `textCase` function to return the text contained in `Inline.text` cases:

```swift
var collectText: BlockCases<String> = crush()
collectText.inlineCases.textCase = { $0 }
node.block.fold(collectText) // "HelloThis is a linkHeading 1TestAnother heading"
```

24:23 Sure enough, the document's text is now collected in a string. There are some spaces missing, but that's beside the point of this exercise.

## Actual Implementation

24:30 For our current approach of folding the Markdown tree, we only have to write the `crush` function once, and we can tweak its result so that it behaves how we want it to. This still works for the full version of enum, 20 cases large, that CommonMark uses to represent the Markdown tree. The `crush` function for the full-version enum is longer, but its usage doesn't change. It would still just take two lines of code to call `crush` and modify its result to return the information we need.

24:45 Let's take a look at how this works in our actual implementation. The `InlineCases` and `BlockCases` structs are now called `InlineAlgebra` and `BlockAlgebra`, and they cover many more cases than our demo version does:

```swift
/// An algebra for a block-level element.
public struct InlineAlgebra<A> {
    public var text: (_ text: String) -> A
    public var softBreak: A
    public var lineBreak: A
    public var code: (_ text: String) -> A
    public var html: (_ text: String) -> A
    public var emphasis: (_ children: [A]) -> A
    public var strong: (_ children: [A]) -> A
    public var custom: (_ literal: String) -> A
    public var link: (_ children: [A], _ title: String?,  _ url: String?) -> A
    public var image: (_ children: [A], _ title: String?, _ url: String?) -> A
}

/// An algebra for a block-level element.
public struct BlockAlgebra<A> {
    public var inline: InlineAlgebra<A>
    public var list: (_ items: [A], _ type: ListType) -> A
    public var listItem: (_ children: [A]) -> A
    public var blockQuote: (_ items: [A]) -> A
    public var codeBlock: (_ text: String, _ language: String?) -> A
    public var html: (_ text: String) -> A
    public var paragraph: (_ text: [A]) -> A
    public var heading: (_ text: [A], _ level: Int) -> A
    public var custom: (_ literal: String) -> A
    public var thematicBreak: A
    public var document: (_ children: [A]) -> A
    public var defaultValue: A
}
```

25:20 The `crush` function has to cover all these cases by returning default values for every node, but we only have to write this once. Our library provides the function as `collect`, and we use an initializer on `Monoid` instead of a static `zero` property. But as we can see in the documentation, the collecting of links works exactly the same as in our demo version:

```swift
/// For example, to collect all links in a document:
///
///     var links: BlockAlgebra<[String]> = collect()
///     links.inline.link = { _, _, url in url.map { [$0] } ?? [] }
///     let allLinks = Node(markdown: string)!.reduce(links)
public func collect<M: Monoid>() -> BlockAlgebra<M> {
    let inline: InlineAlgebra<M> = InlineAlgebra<M>(text: { _ in .init() }, softBreak: .init(), lineBreak: .init(), code: { _ in .init()}, html: { _ in .init() }, emphasis: { $0.flatten() }, strong: { $0.flatten() }, custom: { _ in .init() }, link: { x,_,_ in x.flatten() }, image: { x,_, _ in x.flatten() })
    
    return BlockAlgebra<M>(inline: inline, list: { x, _ in x.flatten() }, listItem: { $0.flatten() }, blockQuote: { $0.flatten() }, codeBlock: { _,_ in .init() }, html: { _ in .init() }, paragraph: { $0.flatten() }, heading: { x,_ in x.flatten() }, custom: { _ in .init() }, thematicBreak: .init(), document: { $0.flatten() }, defaultValue: .init())
}
```

## Conclusion

25:53 We went through quite a bit of conceptual overhead to get here. We had to introduce the monoid abstraction into our code, and we had to create a struct, also known as an algebra, that knew how to process all types of nodes in the Markdown syntax tree (instead of having to separately pass all these functions as arguments into `fold`). But once we've done the work of defining the monoidal algebra that can be passed into `fold`, we can reuse it over and over again.

And not just for collecting links or text. Perhaps we need to count the number of links or find the length of the text. Today's technique can be useful whenever we work with complex tree structures and we have to extract information from them.

26:32 We've also applied the same technique in our Markdown playgrounds app, and we used it to write a link checker. We were able to move all the algebra logic into our Markdown library, and the app itself can collect links by implementing just a couple of lines of code.
