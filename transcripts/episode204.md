00:06 In this episode, we'll improve the errors thrown by our template language parser. If the user makes a syntax mistake, we want to show the correct error message and the position in the input string that causes the error.

## Missing Closing Tag Error

00:41 We start by writing a test case in which we verify that the correct error (which we still have to write) is thrown if a closing tag is missing:

    final class ParserTests: XCTestCase {
        // ...
    
        // MARK: Error Tests

        func testOpenTag() {
            let input = "<p>"
            XCTAssertThrowsError(try input.parse()) { err in
                let parseError = err as! ParseError
                // todo parseError.reason == .expectedClosingTag("p")
                // todo check position
            }
        }
    
        // ...
    }

02:07 Ultimately, we also want to check the error's reported position: the error type should communicate the string index where the parsing fails.

02:27 We write our error type, `ParseError`, which consists of a `reason` and an `offset`. And by conforming the error type to `Hashable`, we can compare errors in our tests:

```swift
public struct ParseError: Error, Hashable {
    public enum Reason: Hashable {
        case expectedClosingTag(String)
    }
    public var reason: Reason
    public var offset: String.Index
}
```

03:32 In the following snippet, we try parsing an element's body in a `while` loop until we see the closing tag:

    extension Substring {
        // ...
        mutating func parse() throws -> Expression {
            if remove(prefix: "{") {
                // ...
            } else if remove(prefix: "<") {
                let name = try parseTagName()
                guard remove(prefix: ">") else { fatalError() }
                let closingTag = "</\(name)>"
                var body: [Expression] = []
                while !remove(prefix: closingTag) {
                    body.append(try parse())
                }
                return .tag(name: name, body: body)
            } else {
                fatalError("Unexpected token")
            }
        }
        // ...
    }

04:51 But if the string is empty within this `while` loop — in other words, if we hit the end of the string — it means there is no closing tag, so then we throw an error:

    // ...
    let closingTag = "</\(name)>"
    var body: [Expression] = []
    while !remove(prefix: closingTag) {
        guard !isEmpty else {
    	      throw ParseError(reason: .expectedClosingTag(name), offset: startIndex)
        }
        body.append(try parse())
    }
    // ...

06:42 Now we can finish the test case by asserting that the error's reason is the missing closing tag, and that the reported `offset` position is at the end of the string:

    final class ParserTests: XCTestCase {
        // ...
    
        func testOpenTag() {
            let input = "<p>"
            XCTAssertThrowsError(try input.parse()) { err in
                let parseError = err as! ParseError
                XCTAssertEqual(parseError.reason, .expectedClosingTag("p"))
                XCTAssertEqual(parseError.offset, input.endIndex)
            }
        }
    
        // ...
    }

## Testing More Errors

07:26 Let's move on to the next test case: an error should also be thrown if a closing curly brace is missing from a variable expression. We add a second, more generic `Reason` case for any expected string that's missing:

```swift
public struct ParseError: Error, Hashable {
    public enum Reason: Hashable {
        case expected(String)
        case expectedClosingTag(String)
    }
    public var reason: Reason
    public var offset: String.Index
}
```

08:20 Instead of having to type out the parse error in many places, we write a little helper method that wraps the given reason in an error, automatically using the current start index for the error's offset:

```swift
extension Substring {
    // ...
    func err(_ reason: ParseError.Reason) -> ParseError {
        ParseError(reason: reason, offset: startIndex)
    }
    // ...
}
```

09:15 Now we can throw an error by only specifying the reason:

```swift
extension Substring {
    // ...
    mutating func parse() throws -> Expression {
        if remove(prefix: "{") {
            skipWS()
            let name = try parseIdentifier()
            skipWS()
            guard remove(prefix: "}") else {
                throw err(.expected("}"))
            }
            return .variable(name: name)
        } else if remove(prefix: "<") {
            // ...
        }
    }
    // ...
}
```

09:31 We add a test that checks the error thrown because of a missing curly brace:

```swift
final class ParserTests: XCTestCase {
    // ...
    func testOpenVariable() {
        let input = "{ foo "
        XCTAssertThrowsError(try input.parse()) { err in
            let parseError = err as! ParseError
            XCTAssertEqual(parseError.reason, .expected("}"))
            XCTAssertEqual(parseError.offset, input.endIndex)
        }
    }
    // ...
}
```

10:08 And then we add another test with a tag expression that doesn't have its closing angle bracket:

```swift
final class ParserTests: XCTestCase {
    // ...
    func testMissingClosingAngleBracket() {
        let input = "<p</p>"
        XCTAssertThrowsError(try input.parse()) { err in
            let parseError = err as! ParseError
            XCTAssertEqual(parseError.reason, .expected(">"))
            XCTAssertEqual(parseError.offset, input.range(of: "</p>")!.lowerBound)
        }
    }
    // ...
}
```

10:54 The above test succeeds after we replace the fatal error in question with the correct `ParseError`:

```swift
extension Substring {
    // ...
    mutating func parse() throws -> Expression {
        if remove(prefix: "{") {
            // ...
        } else if remove(prefix: "<") {
            let name = try parseTagName()
            guard remove(prefix: ">") else {
                throw err(.expected(">"))
            }
            // ...
        } else {
            fatalError("Unexpected token")
        }
    }
    // ...
}
```

11:08 It might feel a bit like busy work to write all these detailed tests, but they're especially important now that we're building a language. If, in the future, we change any aspect of the implementation or add features, we want to be sure we aren't breaking the parser. By writing tests, we don't have to manually check that the parser is working as expected.

## Refactor

11:50 We're seeing a pattern of checking for the existence of a string and removing it if it's there, or else throwing an error, so it would be nice to pull this pattern out into a helper method. Doing so would clean up the call site nicely:

```swift
extension Substring {
    // ...
    mutating func parse() throws -> Expression {
        if remove(prefix: "{") {
            skipWS()
            let name = try parseIdentifier()
            skipWS()
            try remove(expecting: "}")
            return .variable(name: name)
        } else if remove(prefix: "<") {
            let name = try parseTagName()
            try remove(expecting: ">")
            // ...
        } else {
            fatalError("Unexpected token")
        }
    }
    // ...
}
```

12:24 This is how we implement the above helper method, `remove(expecting:)`:

```swift
extension Substring {
    // ...
    mutating func remove(expecting: String) throws {
        guard remove(prefix: expecting) else {
            throw err(.expected(expecting))
        }
    }
    // ...
}
```

13:11 There are more fatal errors to be replaced by `ParseError`s, but we'll finish that job off camera.

## Pretty-Printing

13:20 What's more interesting to look at now is to print out error messages in a helpful way. If we make a mistake in an input string of one of the parser tests, it would be useful if the console prints out the original string and the position at which the error is caused.

14:53 Matt Diephouse [shared a nice trick](https://twitter.com/mdiep/status/1258856849706754049) that allows us to implement the parsing behavior in a computed property on the test case. Instead of calling `parse` on a local variable in the test method, we assign our input string to a property, and we also read the parsed result from a property:

    final class ParserTests: XCTestCase {
        var input: String! = nil
        var parsed: Expression {
            // todo
        }
    
        // ...
    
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

15:08 The `parsed` property will catch errors and print out the error message:

```swift
final class ParserTests: XCTestCase {
    var input: String! = nil
    var parsed: Expression {
        do {
            return try input.parse()
        } catch {
            let p = error as! ParseError
            dump(p)
            fatalError()
        }
    }
    // ...
}
```

16:03 It's important that we don't forget resetting the input value, and we can make sure it's set back to `nil` in a teardown method. This way, the test crashes if we forget to set an input, and we won't accidentally be using the input of a previous test:

```swift
final class ParserTests: XCTestCase {
    var input: String! = nil
    var parsed: Expression {
        // ...
    }
    
    override func tearDown() {
        input = nil
    }
    // ...
}
```

16:22 Now we can compose the message that we want to print in case of an error. First, we print out the line on which the error occurred:

```swift
final class ParserTests: XCTestCase {
    var input: String! = nil
    var parsed: Expression {
        do {
            return try input.parse()
        } catch {
            let p = error as! ParseError
            let lineRange = input.lineRange(for: p.offset..<p.offset)
            print(input[lineRange])
            
            fatalError()
        }
    }
    // ...
}
```

17:29 On the next line, we print a caret character at the error's offset so that it points to the position where the error is caused:

```swift
final class ParserTests: XCTestCase {
    var input: String! = nil
    var parsed: Expression {
        do {
            return try input.parse()
        } catch {
            let p = error as! ParseError
            let lineRange = input.lineRange(for: p.offset..<p.offset)
            print(input[lineRange])
            let dist = input.distance(from: lineRange.lowerBound, to: p.offset)
            print(String(repeating: " ", count: dist) + "^")
            print(p.reason)
            fatalError()
        }
    }
    // ...
}
```

18:19 And finally, we also print the error's `reason` value. If we now were to make a mistake in our input string, we would receive the following helpful output in the console:

```text
...
<p<span>{ foo }</span><div></div></p>
  ^
expected(">")
...
```

19:27 There are some more things to consider about the `lineRange` API — e.g. it could return multiple lines, in which case we should use the first range it returns. But we'll finetune this later when we continue to work on pretty-printing.

19:47 In the next episode, we'll finish updating the rest of the error cases to throw `ParseErrors` instead of fatal errors so that we can start evaluating our parsed expressions.
