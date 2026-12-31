00:06 We're both back in the studio today, and we're going to extend our template language with the parsing and evaluation of HTML attributes.

00:35 It's not our goal to support the entire HTML specification. When it comes to writing attributes, we'll require either a simple expression or a literal string in double quotes. By not supporting single quotes and unquoted attributes, the parser becomes simpler to write. Escaping strings will also be easier knowing we always render attributes with double quotes.

## Parsing Tag Attributes

01:21 Let's start with a test of parsing a tag with attributes. The syntax we use for attributes is similar to JSX — if we want to write an expression, we use curly braces and no quotes:

    final class ParserTests: XCTestCase {
        // ...

        func testTagAttributes() throws {
            input = "<p name={ foo }></p>"
            XCTAssertEqual(parsed, .tag(name: "p", attributes: ["name": .variable(name: "foo")]))
        }

        // ...
    }

02:50 When running the test, the parser currently throws an error about a missing closing angle bracket, which makes sense because the parser doesn't yet know about tag attributes:

    <p name={ foo }></p>
      ^
    expected(">")

03:10 Let's implement the parsing. After we find a tag name, we try to parse attributes until we see the closing brace. For now, we choose to only include letter characters in attribute names, but we should also look for dashes later:

    public struct ParseError: Error, Hashable {
        public enum Reason: Hashable {
            case expected(String)
            case expectedClosingTag(String)
            case expectedIdentifier
            case expectedTagName
            case expectedAttributeName
            case unexpectedRemainder
        }
        public var reason: Reason
        public var offset: String.Index
    }

    extension Substring {
        // ...
        mutating func parse() throws -> AnnotatedExpression {
            let expressionStart = startIndex
            if remove(prefix: "{") {
                // ...
            } else if remove(prefix: "<") {
                let name = try parseTagName()
                while !remove(prefix: ">") {
                    skipWS()
                    let attributeName = try parseAttributeName()
                


                }
                let closingTag = "</\(name)>"
                // ...
            } else {
                throw err(.unexpectedRemainder)
            }
        }
        // ...
    
        mutating func parseAttributeName() throws -> String {
            let result = remove(while: { $0.isAttributeName })
            guard !result.isEmpty else { throw err(.expectedAttributeName) }
            return String(result)
        }
    
        // ...
    }

    extension Character {
        // ...
        var isAttributeName: Bool {
            isLetter
        }
    }

05:04 After the attribute name, we expect an equals sign followed by either a curly brace for an expression or a double quote character for a literal. We first focus on making our test pass, so we just try parsing an opening curly brace. Eventually, we also expect a closing curly brace, after which we can add the attribute to an array of parsed attributes:

    extension Substring {
        // ...
        mutating func parse() throws -> AnnotatedExpression {
            let expressionStart = startIndex
            if remove(prefix: "{") {
                // ...
            } else if remove(prefix: "<") {
                let name = try parseTagName()
                var attributes: [String: AnnotatedExpression] = [:]
                while !remove(prefix: ">") {
                    skipWS()
                    let attributeName = try parseAttributeName()
                    try remove(expecting: "=")
                    try remove(expecting: "{")
                    // todo
                    try remove(expecting: "}")
                    attributes[attributeName] = attributeValue
                }
                let closingTag = "</\(name)>"
                // ...
                return AnnotatedExpression(expression: .tag(name: name, attributes: attributes, body: body), range: expressionStart..<end)
            } else {
                throw err(.unexpectedRemainder)
            }
        }
        // ...
    }

06:31 We want to parse an expression between the two curly braces. This expression must be a variable expression — it doesn't make sense to allow a tag inside an attribute. Ideally, we'd write a different type to distinguish between variables and other expressions, but for the sake of brevity, we assume that only variable expressions are used.

We extract a `parseIdentifier` method from the `parse` method's top level — where we parse a variable — so we can reuse it to parse the attribute name:

```swift
extension Substring {
    // ...
    mutating func parse() throws -> AnnotatedExpression {
        let expressionStart = startIndex
        if remove(prefix: "{") {
            skipWS()
            let result = try parseExpression()
            skipWS()
            try remove(expecting: "}")
            return result
        } else if remove(prefix: "<") {
            let name = try parseTagName()
            var attributes: [String: AnnotatedExpression] = [:]
            while !remove(prefix: ">") {
                skipWS()
                let attributeName = try parseAttributeName()
                try remove(expecting: "=")
                try remove(expecting: "{")
                let attributeValue = try parseExpression()
                try remove(expecting: "}")
                attributes[attributeName] = attributeValue
            }
            // ...
        } else {
            throw err(.unexpectedRemainder)
        }
    }
    
    mutating func parseExpression() throws -> AnnotatedExpression {
        let start = startIndex
        let name = try parseIdentifier()
        let end = startIndex
        return AnnotatedExpression(expression: .variable(name: name), range: start..<end)
    }

    // ...
}
```

At a later point, we can try to refactor the duplication of parsing curly braces and whitespaces.

09:02 We're almost done; we just have to include the parsed attributes in the returned expression:

```swift
extension Substring {
    // ...
    mutating func parse() throws -> AnnotatedExpression {
        let expressionStart = startIndex
        if remove(prefix: "{") {
            // ...
        } else if remove(prefix: "<") {
            let name = try parseTagName()
            var attributes: [String: AnnotatedExpression] = [:]
            while !remove(prefix: ">") {
                // ...
                attributes[attributeName] = attributeValue
            }
            // ...
            return AnnotatedExpression(expression: .tag(name: name, attributes: attributes, body: body), range: expressionStart..<end)
        } else {
            throw err(.unexpectedRemainder)
        }
    }
    // ...
}
```

09:27 Within the `while` loop, we should still check that the string isn't empty, because that would mean the closing angle bracket is missing. But we'll cover that scenario with a separate test.

10:21 We also have to allow whitespace inside the curly braces of an attribute value expression:

```swift
extension Substring {
    // ...
    mutating func parse() throws -> AnnotatedExpression {
        let expressionStart = startIndex
        if remove(prefix: "{") {
            // ...
        } else if remove(prefix: "<") {
            let name = try parseTagName()
            var attributes: [String: AnnotatedExpression] = [:]
            while !remove(prefix: ">") {
                skipWS()
                let attributeName = try parseAttributeName()
                try remove(expecting: "=")
                try remove(expecting: "{")
                skipWS()
                let attributeValue = try parseExpression()
                skipWS()
                try remove(expecting: "}")
                attributes[attributeName] = attributeValue
            }
            // ...
        } else {
            throw err(.unexpectedRemainder)
        }
    }
    // ...
}
```

## Updating an Error

10:42 Now a different test fails. We receive an error message about expecting an attribute name, but this test expects an error message about a missing angle bracket:

```swift
final class ParserTests: XCTestCase {
    // ...
    func testMissingClosingAngleBracket() {
        let input = "<p</p>"
        XCTAssertThrowsError(try input.parse()) { err in
            let parseError = err as! ParseError
            XCTAssertEqual(parseError.reason, .expected(">")) // XCTAssertEqual failed: ("expectedAttributeName") is not equal to ("expected(">")")
            XCTAssertEqual(parseError.offset, input.range(of: "</p>")!.lowerBound)
        }
    }
    // ...
}
```

11:03 We change the test to check that the reason for the error is the fact that we expect either an attribute name or a closing angle bracket:

```swift
final class ParserTests: XCTestCase {
    // ...
    func testMissingClosingAngleBracket() {
        let input = "<p</p>"
        XCTAssertThrowsError(try input.parse()) { err in
            let parseError = err as! ParseError
            XCTAssertEqual(parseError.reason, .expected("Attribute or >"))
            XCTAssertEqual(parseError.offset, input.range(of: "</p>")!.lowerBound)
        }
    }
    // ...
}
```

12:15 And then we have to throw that error if neither a closing bracket nor an attribute can be parsed. We do this by breaking out of the attribute-parsing loop if we encounter a closing angle bracket, and if we haven't yet seen an angle bracket, we make sure that the next character is a valid character for an attribute name. Otherwise, we throw the error:

```swift
extension Substring {
    // ...
    mutating func parse() throws -> AnnotatedExpression {
        let expressionStart = startIndex
        if remove(prefix: "{") {
            // ...
        } else if remove(prefix: "<") {
            let name = try parseTagName()
            var attributes: [String: AnnotatedExpression] = [:]
            while !isEmpty {
                skipWS()
                guard !remove(prefix: ">") else { break }
                guard first?.isAttributeName == true else { throw err(.expected("Attribute or >")) }
                let attributeName = try parseAttributeName()
                // ...
                attributes[attributeName] = attributeValue
            }
            // ...
            return AnnotatedExpression(expression: .tag(name: name, attributes: attributes, body: body), range: expressionStart..<end)
        } else {
            throw err(.unexpectedRemainder)
        }
    }
    // ...
}
```

13:47 Perhaps this isn't the most beautiful code, but in order to have good error messages, we sometimes need to get very specific and perform extra checks.

## Evaluating Attributes

14:18 Now that our parsing tests are passing, we can move on to the evaluation of attributes. We add a new test for the evaluation of a tag with an attribute. And we include a quote character in the attribute's value to test that it gets escaped correctly:

```swift
final class EvaluationTests: XCTestCase {
    // ...
    func testTagWithAttributes() {
        input = "<div id={name}></div>"
        context = EvaluationContext(values: ["name": .string("foo \" bar")])
        XCTAssertEqual(evaluated, .rawHTML("<div id=\"foo &quot; bar\"></div>"))
    }
    // ...
}
```

17:09 To make this test pass, we have to render the parsed attributes in our output string. This should be rather straightforward — we just have to loop over the attributes dictionary, evaluating each attribute's value. And if a value doesn't evaluate to a string, we throw an error:

    extension EvaluationContext {
        public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
            switch expr.expression {
            case .variable(name: let name):
                // ...
            case .tag(let name, let attributes, let body):
                let bodyValues = try body.map { try self.evaluate($0) }
                let bodyString = // ...
                let attText = try attributes.isEmpty ? "" : " " + attributes.map { (key, value) in
                    guard case let .string(valueText) = try evaluate(value) else {
                        throw EvaluationError(range: value.range, reason: .expectedString)
                    }
                    return "\(key)=\(valueText)"
                }.joined(separator: " ")
            
                let result = "<\(name)\(attText)>\(bodyString)</\(name)>"
                return .rawHTML(result)
            }
        }
    }

20:16 Finally, each value needs to be escaped and wrapped in quotes. In this case, we don't have to escape angle brackets, but only double quote characters, so we write a helper that escapes a string for use as an attribute value:

```swift
let attText = try attributes.isEmpty ? "" : " " + attributes.map { (key, value) in
    guard case let .string(valueText) = try evaluate(value) else {
        throw EvaluationError(range: value.range, reason: .expectedString)
    }
    return "\(key)=\"\(valueText.attributeEscaped)\""
}.joined(separator: " ")
```

```swift
extension String {
    // todo verify that this is secure
    var escaped: String {
        self
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
    }
    
    var attributeEscaped: String {
        replacingOccurrences(of: "\"", with: "&quot;")
    }
}
```

21:57 Something still missing is the testing of attributes that use a string literal instead of an expression for their value, but we'll leave that as an exercise for the viewer. Next time, we'll start working on supporting for loops and other control structures.
