00:06 [Last week](https://talk.objc.io/episodes/S01E208-building-a-template-language-parsing-for-loops), we extended our template language with a parser of `for` expressions. Today, we'll evaluate these expressions.

## Evaluation Test

00:30 We first write a test that describes how we want the evaluation to work. Using the same input string as in our parse test, we want to check that the evaluation results in an HTML string that includes the template values we provide in the evaluation context:

    final class EvaluationTests: XCTestCase {
        // ...
        func testForLoop() {
            input = "{ for foo in bar }<p>{ foo }</p>{ end }"
            context = EvaluationContext(values: ["bar": .array([.string("Hello"), .string("World")])])
            XCTAssertEqual(evaluated, .rawHTML("<p>Hello</p><p>World</p>"))
        }
        // ...
    }

02:24 To make this test compile, we need to add an `.array` case to the `TemplateValue` enum:

```swift
public enum TemplateValue: Hashable {
    case string(String)
    case rawHTML(String)
    case array([TemplateValue])
}
```

02:40 And we have to handle the `.array` case in the switch statement where we escape a tag's body values in order to convert them into HTML. If one of the values is an array, we should throw an error: an array can't be directly inserted into HTML, so we need to let the user of the template language know they're making a mistake. 

03:40 We add a new error reason for this error:

```swift
public struct EvaluationError: Error, Hashable {
    public var range: Range<String.Index>
    public var reason: Reason
    
    public enum Reason: Hashable {
        case variableMissing(String)
        case expectedString
        case expectedHTMLConvertible
    }
}
```

04:50 And for the error's position, we want to use the range of the body expression that resulted in the array value. To get access to the expression's range, rather than looping over evaluated body values, we need to loop over the body expressions and move the evaluation of each body expression inside the loop:

```swift
extension EvaluationContext {
    public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
        switch expr.expression {
        case .variable(name: let name):
            // ...
        case .tag(let name, let attributes, let body):
            let bodyString = try body.map { expr in
                let value = try self.evaluate(expr)
                switch value {
                case let .string(str): return str.escaped
                case let .rawHTML(html): return html
                case .array: throw EvaluationError(range: range, reason: .expectedHTMLConvertible)
                }
            }.joined()
            // ...
        case .for(variableName: let variableName, collection: let collection, body: let body):
            fatalError()
        }
    }
}
```

## for Loop Evaluation

05:59 To render a `for` expression to HTML, we first have to evaluate the expression's collection. This should result in an array, but if it doesn't, we throw an error:

```swift
public struct EvaluationError: Error, Hashable {
    public var range: Range<String.Index>
    public var reason: Reason
    
    public enum Reason: Hashable {
        case variableMissing(String)
        case expectedString
        case expectedHTMLConvertible
        case expectedArray
    }
}

extension EvaluationContext {
    public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
        switch expr.expression {
        // ...
        case .for(variableName: let variableName, collection: let collection, body: let body):
            var result: String = ""
            guard case let .array(coll) = try evaluate(collection) else {
                throw EvaluationError(range: collection.range, reason: .expectedArray)
            }
            
        }
    }
}
```

08:01 Next, we need to loop over the collection and use each element to evaluate the body expression. That gives us an array of template values, which we subsequently have to convert into HTML strings. 

We already wrote the same conversion in the switch statement we saw above, so we pull the latter out into a method on `TemplateValue`. We give the method a range parameter, which can be used if an error has to be thrown:

```swift
extension TemplateValue {
    func toHtmlString(range: Range<String.Index>) throws -> String {
        switch self {
        case let .string(str): return str.escaped
        case let .rawHTML(html): return html
        case .array: throw EvaluationError(range: range, reason: .expectedHTMLConvertible)
        }
    }
}
```

09:42 And we pass the expression's range to the method:

```swift
extension EvaluationContext {
    public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
        switch expr.expression {
        // ...
        case .tag(let name, let attributes, let body):
            let bodyString = try body.map { expr in
                try self.evaluate(expr).toHtmlString(range: expr.range)
            }.joined()
            // ...
        // ...
        }
    }
}
```

09:58 Back in the evaluation of the for loop, we now have a single expression to evaluate. Afterward, we can append the resulting HTML string to the result:

```swift
extension EvaluationContext {
    public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
        switch expr.expression {
        // ...
        case .for(variableName: let variableName, collection: let collection, body: let body):
            var result: String = ""
            guard case let .array(coll) = try evaluate(collection) else {
                throw EvaluationError(range: collection.range, reason: .expectedArray)
            }
            for el in coll {
                for b in body {
                    result += evaluate(b).toHtmlString(range: b.range)
                }
            }
            return .rawHTML(result)
        }
    }
}
```

10:38 And for the evaluation of the body of the for loop to succeed, we have to construct a child context that includes the collection element as a template value:

```swift
extension EvaluationContext {
    public func evaluate(_ expr: AnnotatedExpression) throws -> TemplateValue {
        switch expr.expression {
        // ...
        case .for(variableName: let variableName, collection: let collection, body: let body):
            var result: String = ""
            guard case let .array(coll) = try evaluate(collection) else {
                throw EvaluationError(range: collection.range, reason: .expectedArray)
            }
            for el in coll {
                var childContext = self
                childContext.values[variableName] = el
                for b in body {
                    result += try childContext.evaluate(b).toHtmlString(range: b.range)
                }
            }
            return .rawHTML(result)
        }
    }
}
```

## Testing Type Errors

12:02 Now that the first test passes, we write another one that covers the scenario where a user tries to use a non-array type — e.g. a string — as the collection to loop over. This should result in an `expectedArray` error:

```swift
final class EvaluationTests: XCTestCase {
    // ...
    func testForLoopWithNonArrayType() {
        input = "{ for foo in bar }{ foo }{ end }"
        context = EvaluationContext(values: ["bar": .string("Hello")])
        XCTAssertThrowsError(try context.evaluate(parsed)) { err in
            let e = err as! EvaluationError
            XCTAssertEqual(e.reason, .expectedArray)
            XCTAssertEqual(e.range, input.range(of: "bar"))
        }
    }
}
```

14:02 We also test the reverse scenario, where the user inserts an array value into an HTML tag. This is not allowed because the array can't be converted into an HTML string:

    final class EvaluationTests: XCTestCase {
        // ...
        func testEvaluatingNonStringConvertibleToHTML() {
            input = "<p>{ foo }</p>"
            context = EvaluationContext(values: ["foo": .array([.string("Hello")])])
            XCTAssertThrowsError(try context.evaluate(parsed)) { err in
                let e = err as! EvaluationError
                XCTAssertEqual(e.reason, .expectedHTMLConvertible)
                XCTAssertEqual(e.range, input.range(of: "foo"))
            }
        }
    }

15:38 Both tests pass, and it's nice to know these failure cases are now under test. With the positional information contained in both parse errors and evaluation errors, we can clearly communicate mistakes to the user. If we were to create an editor for our template language, we could use this information to highlight the position or range of invalid syntax.

## Next Steps

16:20 That's it for for loops! There are many more features we could add: if statements would be valuable, as would member expressions like `foo.bar` or `array.count`. We can look into adding these features at a later point.
