00:06 In this episode, we'll add for loops to our template language. We'll first work on parsing `for` expressions, and later we'll work on evaluating them.

## Writing a Test

00:20 The first step is writing a test in which we lay out our expectation of what a for loop looks like in the template language. Each `for` expression holds a variable name, the collection that the loop operates on, and a body:

    final class ParserTests: XCTestCase {
        // ...
        func testForLoop() throws {
            input = "{ for foo in bar }<p>{ foo }</p>{ end }"
            XCTAssertEqual(parsed, .for(variableName: "foo", collection: .variable(name:  "bar"), body: [
                .tag(name: "p", body: [
                    .variable(name: "foo")
                ])
            ]))
        }
        // ...
    }

02:27 The collection and body properties of the `for` expression both contain expressions themselves. We type these expressions with the generic type parameter `R` so that they can be either `AnnotatedExpression`s or `SimpleExpression`s:

```swift
public indirect enum Expression<R>: Hashable where R: Hashable {
    case variable(name: String)
    case tag(name: String, attributes: [String: R] = [:], body: [R] = [])
    case `for`(variableName: String, collection: R, body: [R])
}
```

03:39 We also add a static function on `SimpleExpression` that makes it convenient to create a `for` expression wrapped in a `SimpleExpression`:

```swift
extension SimpleExpression {
    // ...
    
    public static func `for`(variableName: String, collection: Self, body: [Self]) -> Self {
        return  SimpleExpression(expression: .for(variableName: variableName, collection: collection, body: body))
    }
}
```

04:26 Then we need to handle the `for` case in our implementation of `map`, which we do by using the given function to transform both the collection expression and each body element:

```swift
extension Expression {
    func map<B>(_ transform: (R) -> B) -> Expression<B> {
        switch self {
        case .variable(name: let name): return .variable(name: name)
        case let .tag(name: name, attributes: attributes, body: body):
            return .tag(name: name, attributes: attributes.mapValues(transform), body: body.map(transform))
        case let .for(variableName: variableName, collection: collection, body: body):
            return .for(variableName: variableName, collection: transform(collection), body: body.map(transform))
        }
    }
}
```

05:05 And we add a temporary fatal error in the `for` case of the evaluation method, which we'll fill in shortly:

```swift
extension EvaluationContext {
    public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
        switch expr.expression {
        case .variable(name: let name):
            // ...
        case .tag(let name, let attributes, let body):
            // ...
        case .for(variableName: let variableName, collection: let collection, body: let body):
            fatalError()
        }
    }
}
```

05:25 Now when we run the test, we get an error that actually makes sense. After parsing the `for` keyword, the parser still expects a closing curly brace:

```text
    { for foo in bar }<p>{ foo }</p>{ end }
          ^
    expected("}")
```

## Parsing the for Loop

05:55 In the `parse` method, we look for an opening curly brace followed by an expression. At this point, it makes sense to add a helper that looks for either an expression (e.g. a variable) or a statement (e.g. a for loop or a condition):

```swift
extension Substring {
    // ...
    mutating func parse() throws -> AnnotatedExpression {
        let expressionStart = startIndex
        if remove(prefix: "{") {
            skipWS()
            let result = try parseStatementOrExpression()
            skipWS()
            try remove(expecting: "}")
            return result
        } else if remove(prefix: "<") {
            // ...
        } else {
            throw err(.unexpectedRemainder)
        }
    }
    
    mutating func parseStatementOrExpression() throws -> AnnotatedExpression {
        try parseExpression()
    }
    // ...
}
```

07:09 Instead of specifically looking for the prefix `"for"` followed by whitespace, we simply parse an expression and see if the result is a variable named `foo`. If it is, we can continue parsing the `for` expression. And if the parsed expression is anything else, we just return it:

```swift
extension Substring {
    // ...
    mutating func parseStatementOrExpression() throws -> AnnotatedExpression {
        let result = try parseExpression()
        guard case .variable("for") = result.expression else {
            return result
        }
        
    }
    // ...
}
```

08:32 After having parsed the `for` keyword, we expect an identifier for the variable name, followed by the keyword `in`, then another identifier for the collection, and a closing curly brace. Between each of those elements, we skip over any whitespace:

```swift
extension Substring {
    // ...
    mutating func parseStatementOrExpression() throws -> AnnotatedExpression {
        let result = try parseExpression()
        guard case .variable("for") = result.expression else {
            return result
        }
        skipWS()
        let variableName = try parseIdentifier()
        skipWS()
        try remove(expecting: "in")
        skipWS()
        let collection = try parseExpression()
        skipWS()
        try remove(expecting: "}")
        
    }
    // ...
}
```

10:03 That makes up the opening block of the `for` statement. Next, we need to parse the for loop's body, which is an array of annotated expressions:

```swift
extension Substring {
    // ...
    mutating func parseStatementOrExpression() throws -> AnnotatedExpression {
        let result = try parseExpression()
        guard case .variable("for") = result.expression else {
            return result
        }
        skipWS()
        let variableName = try parseIdentifier()
        skipWS()
        try remove(expecting: "in")
        skipWS()
        let collection = try parseExpression()
        skipWS()
        try remove(expecting: "}")
        var body: [AnnotatedExpression] = []
        // todo
        return AnnotatedExpression(expression: .for(variableName: variableName, collection: collection, body: body), range: startIdx..<startIndex)
    }
    // ...
}
```

10:38 Eventually, we'll need to know the range of the for loop, so we have to store the string's current index before we parse the `for` keyword:

```swift
extension Substring {
    // ...
    mutating func parseStatementOrExpression() throws -> AnnotatedExpression {
        let startIdx = startIndex
        let result = try parseExpression()
        guard case .variable("for") = result.expression else {
            return result
        }
        // ...
        return AnnotatedExpression(expression: .for(variableName: variableName, collection: collection, body: body), range: startIdx..<startIndex)
    }
    // ...
}
```

11:25 In order to populate the array of body expressions, we keep calling `parse` until the string is empty, or until we parse the `end` keyword:

```swift
extension Substring {
    // ...
    mutating func parseStatementOrExpression() throws -> AnnotatedExpression {
        let startIdx = startIndex
        let result = try parseExpression()
        guard case .variable("for") = result.expression else {
            return result
        }
        skipWS()
        let variableName = try parseIdentifier()
        skipWS()
        try remove(expectingKeyword: "in")
        skipWS()
        let collection = try parseExpression()
        skipWS()
        try remove(expecting: "}")
        var body: [AnnotatedExpression] = []
        while !isEmpty {
            let part = try parse()
            if case .variable("end") = part.expression {
                break
            }
            body.append(part)
        }
        return AnnotatedExpression(expression: .for(variableName: variableName, collection: collection, body: body), range: startIdx..<startIndex)
    }
    // ...
}
```

12:55 When we run the test, we see that we're now parsing the entire input string, but the parser still expects another closing curly brace:

```text
    { for foo in bar }<p>{ foo }</p>{ end }
                                           ^
    expected("}")
```

13:32 After we initiate the parsing of the for loop by calling `parseStatementOrIdentifier`, we indeed still expect a curly brace:

```swift
extension Substring {
    // ...
    mutating func parse() throws -> AnnotatedExpression {
        let expressionStart = startIndex
        if remove(prefix: "{") {
            skipWS()
            let result = try parseStatementOrExpression()
            skipWS()
            try remove(expecting: "}")
            return result
        } else if remove(prefix: "<") {
            // ...
        } else {
            throw err(.unexpectedRemainder)
        }
    }
    // ...
}
```

13:56 But that curly brace is in this case already removed by `parseStatementOrExpression`. The solution is to move the parsing of the closing curly brace into that method, even though it goes against our intuition of keeping the parsing of the opening and closing braces together:

```swift
extension Substring {
    // ...
    mutating func parse() throws -> AnnotatedExpression {
        let expressionStart = startIndex
        if remove(prefix: "{") {
            skipWS()
            return try parseStatementOrExpression()
        } else if remove(prefix: "<") {
            // ...
        } else {
            throw err(.unexpectedRemainder)
        }
    }
    // ...
}
```

14:40 Now, if an expression other than the `for` keyword is parsed, we skip more whitespace and parse the closing curly brace that follows the expression. But if we do parse `for`, then the final curly brace is parsed together with the `end` keyword:

```swift
extension Substring {
    // ...    
    mutating func parseStatementOrExpression() throws -> AnnotatedExpression {
        let startIdx = startIndex
        let result = try parseExpression()
        guard case .variable("for") = result.expression else {
            skipWS()
            try remove(expecting: "}")
            return result
        }
        // ...
    }
    // ...
}
```

15:14 The parsing of the closing curly brace feels like it's hidden away in our code. Luckily, it's under test, so we can be confident that everything we wrote so far is correct.

## Removing Keywords

15:37 As a next step, we want to make the parser more robust. Let's see what happens if there's no whitespace after the `in` keyword:

```swift
final class ParserTests: XCTestCase {
    // ...
    func testForLoop2() throws {
        input = "{ for foo inbar }<p>{ foo }</p>{ end }"
        XCTAssertEqual(parsed, .for(variableName: "foo", collection: .variable(name:  "bar"), body: [
            .tag(name: "p", body: [
                .variable(name: "foo")
            ])
        ]))
    }
    // ...
}
```

16:11 This should cause an error because the `in` keyword is missing. But the test passes, which means the input string is still considered to be correct. That's because we currently don't require whitespace after the `in` keyword.

17:00 We write a helper that removes an expected keyword. It does this by parsing an identifier and comparing it to the passed-in keyword. By using `parseIdentifier`, we're making sure there are no other identifier characters after the expected keyword:

```swift
extension Substring {
    // ...
    mutating func remove(expectingKeyword keyword: String) throws {
        let name = try parseIdentifier()
        guard name == keyword else {
            throw err(.expected(keyword))
        }
    }
    // ...
}
```

19:02 Now the malformed input string can't be parsed, and we get an error as expected. We change our test to verify this error:

```swift
final class ParserTests: XCTestCase {
    // ...
    func testForLoop2() throws {
        input = "{ for foo inbar }{ foo }{ end }"
        XCTAssertThrowsError(try input.parse()) { err in
            let parseError = err as! ParseError
            XCTAssertEqual(parseError.reason, .expected("in"))
            XCTAssertEqual(parseError.offset, input.range(of: "inbar")!.lowerBound)
        }
    }
    // ...
}
```

20:14 The test still fails because the reported offset is incorrect. This makes sense because we first parse an identifier and subsequently throw an error if the identifier isn't equal to the expected keyword:

```swift
extension Substring {
    // ...
    mutating func remove(expectingKeyword keyword: String) throws {
        let name = try parseIdentifier()
        guard name == keyword else {
            throw err(.expected(keyword))
        }
    }
    // ...
}
```

20:47 The `err` helper constructs an error value with the current index, which is the index after the parsed keyword. Instead of using the `err` helper, we have to manually create a `ParseError` with the index at the start of the keyword:

```swift
extension Substring {
    // ...
    mutating func remove(expectingKeyword keyword: String) throws {
        let start = startIndex
        let name = try parseIdentifier()
        guard name == keyword else {
            throw ParseError(reason: .expected(keyword), offset: start)
        }
    }
    // ...
}
```

21:27 Getting the errors right is a lot of work, but it's definitely worth it for our users. Now that the parsing is correct, we'll look at the evaluation of for loops next time.
