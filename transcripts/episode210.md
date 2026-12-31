00:06 This is the final episode of the template language series, at least for now. In the very first episode of this series, we wrote a sample input string that we ultimately wanted to parse and evaluate. And we're now very close to making that work — we only need a few more features.

00:28 After the previous episode, and in preparation of this one, we added support for `if` statements, which work almost the same as `for` statements do. We also extended the parser to support multiple top-level tags. Both these changes should be straightforward for those who've been following along.

01:06 At the end of this episode, we'll be able to parse our sample input string, but our template language will be far from done. We'll still need to add support for literals — which would make it easy to work with strings, integers, arrays, and dictionaries — as well as support for CDATA blocks, operators, and subscripts.

## Fixing a Whitespace Issue

02:03 Let's see where the following parsing test still fails:

    final class ParserTests: XCTestCase {
        // ...
        func testSyntax() {
            input = """
            <head><title>{ title }</title></head>
            <body>
                <ul>
                    { for post in posts }
                        { if post.published }
                            <li><a href={post.url}>{ post.title }</a></li>
                        { end }
                    { end }
                </ul>
            </body>
            """
            print(parsed)
        }
    }

02:26 We get the following error about an unexpected remainder after the opening body tag:

    <body>
    
          ^
    unexpectedRemainder

02:43 The body tag is followed by a line break and some indentation, which the parser doesn't yet allow. We fix the error by skipping whitespace after the opening tag and after each body element:

    extension Substring {
        // ...
        mutating func parse() throws -> AnnotatedExpression {
            let expressionStart = startIndex
            if remove(prefix: "{") {
                skipWS()
                return try parseStatementOrExpression()
            } else if remove(prefix: "<") {
                let name = try parseTagName()
                var attributes: [String: AnnotatedExpression] = [:]
                while !isEmpty {
                    // parse opening tag
                }
                skipWS()
                let closingTag = "</\(name)>"
                var body: [AnnotatedExpression] = []
                while !remove(prefix: closingTag) {
                    guard !isEmpty else {
                        throw err(.expectedClosingTag(name))
                    }
                    body.append(try parse())
                    skipWS()
                }
                // ...
            }
        }
        // ...
    }

04:13 The error now shifts to after the first part of the `for` statement, and it looks like the same issue as above:

    { for post in posts }
    
                         ^
    unexpectedRemainder

04:37 We need to skip whitespace after removing the closing curly brace and after each body element of the `for` statement:

```swift
extension Substring {
    // ...
    mutating func parseStatementOrExpression() throws -> AnnotatedExpression {
        let startIdx = startIndex
        let result = try parseExpression()
        if case .variable("for") = result.expression {
            // ...
            try remove(expecting: "}")
            skipWS()
            var body: [AnnotatedExpression] = []
            while !isEmpty {
                let part = try parse()
                if case .variable("end") = part.expression {
                    break
                }
                body.append(part)
                skipWS()
            }
            // ...
        }
    }
    // ...
}
```

05:05 Now the parser stops on the member expression, which we don't yet support:

```text
    { if post.published }
             ^
    expected("}")
```

## Parsing Member Expressions

05:18 Let's add member expressions to the parser. We first write a new test case, in which we state how a member expression is expected to be parsed:

```swift
func testMemberExpression() throws {
    input = "{ posts.title }"
    XCTAssertEqual(parsed, [
        .member(.variable(name: "posts"), "title")
    ])
}
```

06:12 But that's not quite enough. For member expressions with multiple levels, it's important we parse them using the correct precedence. So we immediately factor this detail into our test — an expression like `posts.first.title` should be parsed as two nested member expressions:

```swift
func testMemberExpression() throws {
    input = "{ posts.first.title }"
    XCTAssertEqual(parsed, [
        .member(.member(.variable(name: "posts"), "first"), "title")
    ])
}
```

07:17 The next step is extending our `Expression` type with a `.member` case. The associated values of this case are an expression and a member name:

```swift
public indirect enum Expression<R>: Hashable where R: Hashable {
    case variable(name: String)
    case tag(name: String, attributes: [String: R] = [:], body: [R] = [])
    case `for`(variableName: String, collection: R, body: [R])
    case `if`(condition: R, body: [R])
    case member(lhs: R, rhs: String)
}
```

07:53 We also add a static function to `SimpleExpression`, which we use for quickly creating member expressions in our tests:

```swift
extension SimpleExpression {
    // ...
    
    public static func member(_ lhs: Self, _ rhs: String) -> Self {
        return SimpleExpression(expression: .member(lhs: lhs, rhs: rhs))
    }
}
```

08:25 We need to handle the `.member` case in the `map` operation:

```swift
extension Expression {
    func map<B>(_ transform: (R) -> B) -> Expression<B> {
        switch self {
        case .variable(name: let name): return .variable(name: name)
        case let .tag(name: name, attributes: attributes, body: body):
            return .tag(name: name, attributes: attributes.mapValues(transform), body: body.map(transform))
        case let .for(variableName: variableName, collection: collection, body: body):
            return .for(variableName: variableName, collection: transform(collection), body: body.map(transform))
        case let .if(condition, body):
            return .if(condition: transform(condition), body: body.map(transform))
        case let .member(lhs: lhs, rhs: rhs):
            return .member(lhs: transform(lhs), rhs: rhs)
        }
    }
}
```

09:04 And in the `evaluate` method, we add a fatal error placeholder, because we'll get back to that after we're done with the parser:

```swift
extension EvaluationContext {
    // ...

    public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
        switch expr.expression {
        // ...
        case .member(lhs: let lhs, rhs: let rhs):
            fatalError()
        }
    }
}
```

09:37 Now it's time to actually parse member expressions. For this, we modify the `parseExpression` method to parse multiple identifiers separated by periods.

10:58 We still start out by parsing the first identifier as a variable. If this identifier isn't followed by a period, we return the variable as is. Otherwise, we parse another identifier, and we overwrite the result with a member expression — and we perform this last step in a loop so that we parse all subsequent members:

```swift
extension Substring {
    // ...
    mutating func parseExpression() throws -> AnnotatedExpression {
        let start = startIndex
        var result = try parseVariable()
        while remove(prefix: ".") {
            let name = try parseIdentifier()
            result = AnnotatedExpression(expression: .member(lhs: result, rhs: name), range: start..<startIndex)
        }
        return result
    }
    // ...
}
```

12:37 That makes the member expression test succeed.

12:45 We try parsing our larger example again, and we see that we need to skip more whitespace inside `if` blocks:

    { if post.published }
    
                         ^
    unexpectedRemainder

```swift
extension Substring {
    // ...
    mutating func parseStatementOrExpression() throws -> AnnotatedExpression {
        let startIdx = startIndex
        let result = try parseExpression()
        if case .variable("for") = result.expression {
            // ...
        } else if case .variable("if") = result.expression {
            // ...
            try remove(expecting: "}")
            skipWS()
            var body: [AnnotatedExpression] = []
            while !isEmpty {
                let part = try parse()
                if case .variable("end") = part.expression {
                    break
                }
                body.append(part)
                skipWS()
            }
            // ...
        } else {
            // ...
        }
    }
    // ...
}
```

## Evaluating Member Expressions

13:36 We're ready to evaluate member expressions. We write a test with one of these expressions, and we define a context with a dictionary in which the member can be looked up:

```swift
final class EvaluationTests: XCTestCase {
    // ...
    func testMember() {
        input = "{ post.title }"
        context = EvaluationContext(values: [
            "post": .dictionary(["title": .string("Hello")])
        ])
        XCTAssertEqual(evaluated, .rawHTML("Hello"))
    }
    // ...
}
```

14:47 We could consider many ways to evaluate member expressions. Perhaps it would be useful to reference properties, like `someArray.isEmpty`, or to choose a protocol-based system, like JavaScript. 

But for our template language, we decided it makes the most sense to make member expressions work with dictionaries (and referencing a non-existent dictionary key throws an error). 

15:48 We add a `.dictionary` case to `TemplateValue`:

```swift
public enum TemplateValue: Hashable {
    case string(String)
    case rawHTML(String)
    case array([TemplateValue])
    case bool(Bool)
    case dictionary([String: TemplateValue])
}
```

16:14 If the `toHTMLString` helper method is called on a `.dictionary` value, we throw an error because a dictionary can't be directly inserted into HTML:

```swift
extension TemplateValue {
    func toHtmlString(range: Range<String.Index>) throws -> String {
        switch self {
        case let .string(str): return str.escaped
        case let .rawHTML(html): return html
        case .array, .bool, .dictionary: throw EvaluationError(range: range, reason: .expectedHTMLConvertible)
        }
    }
}
```

16:28 To evaluate a member expression, we first evaluate its left-hand-side value and make sure it's a dictionary. We throw an error if it's another kind of template value or if it doesn't contain the key we're looking for:

```swift
public struct EvaluationError: Error, Hashable {
    public var range: Range<String.Index>
    public var reason: Reason
    
    public enum Reason: Hashable {
        case variableMissing(String)
        case expectedString
        case expectedHTMLConvertible
        case expectedArray
        case expectedBool
        case expectedDictionary
        case missingProperty(String)
    }
}

extension EvaluationContext {
    // ...
    
    public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
        switch expr.expression {
        // ...
        case .member(lhs: let lhs, rhs: let rhs):
            guard case let .dictionary(dict) = try evaluate(lhs) else {
                throw EvaluationError(range: lhs.range, reason: .expectedDictionary)
            }
            guard let value = dict[rhs] else {
                throw EvaluationError(range: expr.range, reason: .missingProperty(rhs))
            }
            return value
        }
    }
}
```

18:39 Our large example already parses correctly, so let's make sure it also evaluates correctly. We copy the sample string into a new evaluation test. We lose the indentation inside the string in the process, but that doesn't matter for the test.

20:17 We define an evaluation context with values for a page title and an array of posts. Each post is a dictionary with three entries: a title, a URL, and a Boolean to represent the post's publication state:

    final class EvaluationTests: XCTestCase {
        // ...
    
        func testSyntax() {
            input = """
            <head><title>{ title }</title></head>
            <body>
            <ul>
            { for post in posts }
            { if post.published }
            <li><a href={post.url}>{ post.title }</a></li>
            { end }
            { end }
            </ul>
            </body>
            """
            context = EvaluationContext(values: [
                "posts": .array([
                    .dictionary([
                        "published": .bool(true),
                        "title": .string("Hello"),
                        "url": .string("post1.html")
                    ]),
                    .dictionary([
                        "published": .bool(false),
                        "title": .string("World"),
                        "url": .string("post2.html")
                    ])
                ]),
                "title": .string("Title")
            ])
        }
    }

21:37 The resulting HTML should be equal to the input string, with each of its expressions replaced by the expected result:

    final class EvaluationTests: XCTestCase {
        // ...
    
        func testSyntax() {
            input = """
            <head><title>{ title }</title></head>
            <body>
            <ul>
            { for post in posts }
            { if post.published }
            <li><a href={post.url}>{ post.title }</a></li>
            { end }
            { end }
            </ul>
            </body>
            """
            context = EvaluationContext(values: [
                "posts": .array([
                    .dictionary([
                        "published": .bool(true),
                        "title": .string("Hello"),
                        "url": .string("post1.html")
                    ]),
                    .dictionary([
                        "published": .bool(false),
                        "title": .string("World"),
                        "url": .string("post2.html")
                    ])
                ]),
                "title": .string("Title")
            ])
            XCTAssertEqual(evaluated, .rawHTML("""
            <head><title>Title</title></head>
            <body>
            <ul>
            <li><a href="post1.html">Hello</a></li>
            </ul>
            </body>
            """
        }
    }

22:23 This still fails because we render HTML without any whitespace. We can quickly work around this issue by removing the newlines from the string that we check the evaluated result against. This makes our last test pass:

    final class EvaluationTests: XCTestCase {
        // ...
    
        func testSyntax() {
            // ...
            XCTAssertEqual(evaluated, .rawHTML("""
            <head><title>Title</title></head>
            <body>
            <ul>
            <li><a href="post1.html">Hello</a></li>
            </ul>
            </body>
            """.split(separator: "\n").joined()))
        }
    }

## Left to Do

23:15 There are some things that need to be done before our template language is a finished product. As mentioned earlier, we should support literals — or atomic expressions. This, combined with operators, would allow us to say something like the following:

```
{ if posts.title == "foo" }
```

24:30 If we really want to release the template language into production, we first need to test its performance and optimize it where needed. And finally, it would be nice to improve our output so that the HTML can be pretty-printed. In short: there's plenty of stuff for our to-do list.
