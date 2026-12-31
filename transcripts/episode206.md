00:06 In this episode, we want to improve the error messages coming from the evaluation of our template language. We already throw evaluation errors, but we are only reporting the error reason and not the position of the error.

## Annotated Expressions

00:41 The `evaluate` method currently only receives an expression as its input, and the `Expression` type holds no information about where in the original input string it was parsed. So we need to think of a way to store positions along with expressions.

01:06 We could add a range property to each case, but it's more practical to wrap our expressions in another type:

```swift
public struct AnnotatedExpression: Hashable {
    public var expression: Expression<AnnotatedExpression>
    public var range: Range<String.Index>
}
```

01:59 Tag expressions contain other expressions for their attributes and body elements, so we also need to change the type of these expressions into `AnnotatedExpression`:

```swift
public indirect enum Expression: Hashable {
    case variable(name: String)
    case tag(name: String, attributes: [String: AnnotatedExpression] = [:], body: [AnnotatedExpression] = [])
}
```

## Updating the Parser

02:37 Now we need to make the rest of the code work with the new type. We first change the parser to return an annotated expression. Then, in order to construct the range for the variable expression we're parsing, we store the current position before and after the parsing of the identifier:

```swift
extension Substring {
    // ...
    mutating func parse() throws -> AnnotatedExpression {
        if remove(prefix: "{") {
            skipWS()
            let start = startIndex
            let name = try parseIdentifier()
            let end = startIndex
            skipWS()
            try remove(expecting: "}")
            return AnnotatedExpression(expression: .variable(name: name), range: start..<end)
        } else if remove(prefix: "<") {
            // ...
        } else {
            throw err(.unexpectedRemainder)
        }
    }
    // ...
}
```

03:48 When parsing a tag expression, we have to know what the index is before parsing the opening bracket, so we have to store the index at the start of the expression. Then we can use that index, along with the index after the closing tag, to construct the tag's range. And we also update the type of the tag's body element to `AnnotatedExpression`:

    extension Substring {
        // ...
        mutating func parse() throws -> AnnotatedExpression {
            let expressionStart = startIndex
            if remove(prefix: "{") {
                // ...
            } else if remove(prefix: "<") {
                let name = try parseTagName()
                try remove(expecting: ">")
                let closingTag = "</\(name)>"
                var body: [AnnotatedExpression] = []
                while !remove(prefix: closingTag) {
                    guard !isEmpty else {
                        throw err(.expectedClosingTag(name))
                    }
                    body.append(try parse())
                }
                let end = startIndex
                return AnnotatedExpression(expression: .tag(name: name, body: body), range: expressionStart..<end)
            } else {
                throw err(.unexpectedRemainder)
            }
        }
        // ...
    }

## Updating the Evaluation

05:23 Next, we update the input parameter of the `evaluate` method to be an annotated expression:

```swift
extension EvaluationContext {
    public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
        switch expr.expression {
        // ...
        }
    }
}
```

05:48 And finally, the `String.parse` method now returns an annotated expression:

```swift
extension String {
    public func parse() throws -> AnnotatedExpression {
        var remainder = self[...]
        return try remainder.parse()
    }
}
```

## Working with Annotated Expressions

06:07 That makes our main module compile again, but we still have to update the test module to work with `AnnotatedExpression`:

```swift
final class ParserTests: XCTestCase {
    var input: String! = nil
    var parsed: AnnotatedExpression {
        do {
            return try input.parse()
        } catch {
            // ...
        }
    }

    // ...

    func testTag() throws {
        input = "<p></p>"
        XCTAssertEqual(parsed, .tag(name: "bar")) // compiler error
    }

    // ...
}
```

In each parser test, we now need to compare a parsed result of type `AnnotatedExpression` to a test value.

06:36 We could make sure that we always have an `AnnotatedExpression` against which we compare the parsed result, but it isn't convenient to always have to construct the positions of every expression that we want to parse — apart from when we're actually testing the reported positions. This gets especially cumbersome if we're working with more complicated parse trees.

07:17 Another solution is to write an alternative comparison function for annotated expressions that compares just the expressions and not the ranges. But we usually try to avoid writing custom implementations of `==`. It's easy to forget updating this implementation if we later add more properties or cases that should be considered when comparing two values, because the compiler doesn't warn us about this.

08:48 On top of that risk, we'd also need to write helpers to construct annotated expressions with dummy ranges that get ignored in the comparisons.

09:19 But here's another idea. What if we add a version that mirrors `AnnotatedExpression` but without the range property:

```swift
public struct AnnotatedExpression: Hashable {
    public var expression: Expression
    public var range: Range<String.Index>
}

public struct SimpleExpression: Hashable {
    public var expression: Expression
}
```

09:46 And then we can make `Expression` generic over the type that's used at the recursion, so that an expression tree can be made up of both annotated and simple expressions:

```swift
public indirect enum Expression<R>: Hashable where R: Hashable {
    case variable(name: String)
    case tag(name: String, attributes: [String: R] = [:], body: [R] = [])
}

public struct AnnotatedExpression: Hashable {
    public var expression: Expression<AnnotatedExpression>
    public var range: Range<String.Index>
}

public struct SimpleExpression: Hashable {
    public var expression: Expression<SimpleExpression>
}
```

10:18 This allows us to work with the two different expression types, but we don't need to maintain two separate enums — if we were to add a new case to `Expression`, both annotated and simple expressions would get that case.

11:01 In order to convert an `AnnotatedExpression` into a `SimpleExpression`, we can implement `map` on `Expression`. Given a function that transforms an `R` into a `B`, `map` transforms an `Expression<R>` into an `Expression<B>`:

```swift
extension Expression {
    func map<B>(_ transform: (R) -> B) -> Expression<B> {
        switch self {
        case .variable(name: let name): return .variable(name: name)
        case let .tag(name: name, attributes: attributes, body: body):
            return .tag(name: name, attributes: attributes.mapValues(transform), body: body.map(transform))
        }
    }
}
```

12:54 Finally, we add a property to convert an annotated expression into a simple one:

```swift
extension AnnotatedExpression {
    public var simple: SimpleExpression {
        SimpleExpression(expression: expression.map { $0.simple })
    }
}
```

## Updating Tests

13:45 We're now ready to adjust our tests. We update all parsing tests to use the `parsed` property of the test class, and we update the `parsed` property to return a `SimpleExpression`:

```swift
final class ParserTests: XCTestCase {
    var input: String! = nil
    var parsed: SimpleExpression {
        do {
            return try input.parse().simple
        } catch {
            // ...
        }
    }
    
    // ...
}
```

14:59 In each test, we're trying to compare a `SimpleExpression` to an `Expression`, which obviously doesn't work:

```swift
final class ParserTests: XCTestCase {
    // ...
    
    func testVariable() throws {
        for input in ["{ foo }", "{foo}"] {
            XCTAssertEqual(try input.parse().simple, .variable(name: "foo"))
        }
    }
    
    func testTag() throws {
        input = "<p></p>"
        XCTAssertEqual(parsed, .tag(name: "bar"))
    }

    func testTagBody() throws {
        input = "<p><span>{ foo }</span><div></div></p>"
        XCTAssertEqual(parsed, .tag(name: "p", body: [
            .tag(name: "span", body: [
                .variable(name: "foo")
            ]),
            .tag(name: "div")
        ]))
    }

    // ...
}
```

15:16 Instead of having to wrap each of our test expressions (including their nested expressions) in a `SimpleExpression`, we can define static functions on `SimpleExpression` that mirror the cases of the `Expression` enum:

```swift
extension SimpleExpression {
    public static func variable(name: String) -> Self {
        return SimpleExpression(expression: .variable(name: name))
    }

    public static func tag(name: String, attributes: [String: Self] = [:], body: [Self] = []) -> Self {
        return SimpleExpression(expression: .tag(name: name, attributes: attributes, body: body))
    }
}
```

17:43 The tests now compile and succeed like they did before, with the difference that every parsed expression provides positional information. So we can pass that information on to our evaluation errors:

```swift
public struct EvaluationError: Error, Hashable {
    public var range: Range<String.Index>
    public var reason: Reason
    
    public enum Reason: Hashable {
        case variableMissing(String)
    }
}

extension EvaluationContext {
    public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
        switch expr.expression {
        case .variable(name: let name):
            guard let value = values[name] else {
                throw EvaluationError(range: expr.range, reason: .variableMissing(name))
            }
            return value
        // ...
        }
    }
}
```

19:01 And then we can verify the range in the missing variable error:

```swift
final class EvaluationTests: XCTestCase {
    var input: String! = nil
    var parsed: AnnotatedExpression {
        do {
            return try input.parse()
        } catch {
            // ...
        }
    }
    
    // ...

    func testNonExistentVariable() {
        input = "<p>{ title }</p>"
        XCTAssertThrowsError(try context.evaluate(parsed)) { err in
            let e = err as! EvaluationError
            XCTAssertEqual(e.reason, .variableMissing("title"))
            XCTAssertEqual(e.range, input.range(of: "title"))
        }
    }
}
```

20:21 Instead of dumping the error, we now have all the information we need for printing out the same type of error message as we print out in the parsing tests, including the caret pointing to the position in the input string where the evaluation error occurs:

```swift
final class EvaluationTests: XCTestCase {
    // ...
    var evaluated: TemplateValue {
        do {
            return try context.evaluate(parsed)
        } catch {
            dump(error) // todo
            fatalError()
        }
    }
    // ...
}
```

20:46 There's one more detail we can look at before calling it a day. The printed description of an expression has become harder to read because of the many mentions of the `SimpleExpression` name:

![](https://d2sazdeahkz1yk.cloudfront.net/images/207-1@2x.png)

21:12 By conforming `SimpleExpression` to `CustomStringConvertible`, we can override the printed description to include only the wrapped expression:

```swift
public struct SimpleExpression: Hashable, CustomStringConvertible {
    public var expression: Expression<SimpleExpression>
    
    public var description: String {
        "\(expression)"
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/207-2@2x.png)

21:49 Next time, we can use the infrastructure we built to add more advanced features, such as conditions and loops.
