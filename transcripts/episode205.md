00:06 Today we'll look at how to evaluate an expression tree that we parse from our template language, turning it into HTML. Later on, we'll add more complex features, but we want to evaluate the expression types we already have so that we can see the process from beginning to end.

## Evaluating Variables

00:41 We create a new file for our evaluation tests, and we test the evaluation of a single variable. The first step in this test is parsing the input string in the usual way:

```swift
final class EvaluationTests: XCTestCase {
    var input: String! = nil
    var parsed: Expression {
        // ...
    }
    
    override func tearDown() {
        input = nil
    }

    func testVariable() {
        input = "{ title }"
        let expr = parsed
        
    }
}
```

02:14 In order to evaluate the parsed expression, we need a context that provides the values for the variables found in the template. We create the context type with a dictionary that maps variable names to their values:

```swift
public struct EvaluationContext {
    public var values: [String: TemplateValue]
}
```

03:06 The dictionary's value type could've also been `Any`, in which case we'd use something like mirroring to figure out the actual type of each value. But by using an enum with cases for a few specific value types, we have more control over which types we're working with:

```swift
public enum TemplateValue {
    case string(String)
}
```

04:06 On `EvaluationContext`, we write a method that evaluates expressions. By returning the result as `TemplateValue` instead of as `String`, we make it possible to later evaluate more complex expressions, such as arrays and for loops:

```swift
extension EvaluationContext {
    public func evaluate(_ expr: Expression) -> TemplateValue {
        
    }
}
```

04:55 In order to create a context in our tests, we need to write a public initializer for `EvaluationContext`. This also allows us to default to an empty dictionary, which results in a context without any variable definitions:

```swift
public struct EvaluationContext {
    public init(values: [String : TemplateValue] = [:]) {
        self.values = values
    }
    
    public var values: [String: TemplateValue]
}
```

05:47 In the test, we use a context with a `title` value to evaluate our parsed expression:

```swift
final class EvaluationTests: XCTestCase {
    var input: String! = nil
    var parsed: Expression {
        do {
            return try input.parse()
        } catch {
            // ...
        }
    }
    
    override func tearDown() {
        input = nil
    }

    func testVariable() {
        input = "{ title }"
        let expr = parsed
        let context = EvaluationContext(values: ["title": .string("Title")])
        XCTAssertEqual(context.evaluate(expr), .string("Title"))
    }
}
```

06:42 For the test to run, it needs `TemplateValue` to be `Equatable`. We make that happen by conforming `TemplateValue` to `Hashable`, which inherits from `Equatable`:

```swift
public enum TemplateValue: Hashable {
    case string(String)
}
```

06:56 Now the test runs, and we hit the fatal error in the `evaluate` method, so it's time to implement this method.

07:07 We switch over the expression, looking at each case individually. In the variable case, we just need to look up the value in the context:

```swift
extension EvaluationContext {
    public func evaluate(_ expr: Expression) -> TemplateValue {
        switch expr {
        case .variable(name: let name):
            return values[name]!
        case .tag(let name, let attributes, let body):
            fatalError()
        }
    }
}
```

## Missing Variable Error

07:40 Instead of force-unwrapping, we want to throw a descriptive error if the context doesn't contain the value for a parsed variable.

08:07 But before we test that error, we repeat last week's trick of using properties instead of local variables to clean up the tests. We store a default empty context in a property that can be overwritten for individual tests, and we write a computed property that returns the evaluated expression:

```swift
final class EvaluationTests: XCTestCase {
    var input: String! = nil
    var parsed: Expression {
        do {
            return try input.parse()
        } catch {
            // ...
        }
    }
    
    var context: EvaluationContext = EvaluationContext()
    
    override func tearDown() {
        input = nil
        context = EvaluationContext()
    }
    
    var evaluated: TemplateValue {
        context.evaluate(parsed)
    }
    
    func testVariable() {
        input = "{ title }"
        context = EvaluationContext(values: ["title": .string("Title")])
        XCTAssertEqual(evaluated, .string("Title"))
    }
}
```

09:38 Then we test that our evaluation throws an error if we can't find a value for a parsed variable:

```swift
final class EvaluationTests: XCTestCase {
    // ...

    func testNonExistentVariable() {
        input = "{ title }"
        XCTAssertThrowsError(try context.evaluate(parsed)) { err in
            print(err)
        }
    }
}
```

10:15 For this test to succeed, the `evaluate` method needs to be throwing and we have to define a new error type:

```swift
public struct EvaluationError: Error, Hashable {
    // todo: position
    public var reason: Reason
    
    public enum Reason: Hashable {
        case variableMissing(String)
    }
}

extension EvaluationContext {
    public func evaluate(_ expr: Expression) throws -> TemplateValue {
        switch expr {
        case .variable(name: let name):
            guard let value = values[name] else {
                throw EvaluationError(reason: .variableMissing(name))
            }
            return value
        case .tag(let name, let attributes, let body):
            fatalError()
        }
    }
}
```

We can't yet include a position in the error because the expression tree doesn't contain this information. We'll come back to this in a later step.

11:32 In our test, we expect the evaluation error's reason to be the missing variable:

```swift
final class EvaluationTests: XCTestCase {
    // ...

    func testNonExistentVariable() {
        input = "{ title }"
        XCTAssertThrowsError(try context.evaluate(parsed)) { err in
            let e = err as! EvaluationError
            XCTAssertEqual(e.reason, .variableMissing("title"))
        }
    }
}
```

## Evaluating Tags

13:06 With everything in place, it should be easy to evaluate tag expressions as well.

13:34 We add another test that evaluates a variable inside a paragraph tag. We expect the result of evaluating a tag to not be a plain string, but a raw HTML string instead. This distinction helps us figure out whether or not a string is properly escaped:

```swift
final class EvaluationTests: XCTestCase {
    // ...

    func testTag () {
        input = "<p>{ title }</p>"
        context = EvaluationContext(values: ["title": .string("Title")])
        XCTAssertEqual(evaluated, .rawHTML("<p>Title</p>"))
    }

    // ...
}
```

14:46 We add the `.rawHTML` case to the template value enum:

```swift
public enum TemplateValue: Hashable {
    case string(String)
    case rawHTML(String)
}
```

15:06 And then we have to handle `.tag` cases in the `evaluate` method, which produces an HTML element from the tag's properties. We wrap the tag's name in angle brackets, but we skip the tag's attributes for now:

```swift
extension EvaluationContext {
    public func evaluate(_ expr: Expression) throws -> TemplateValue {
        switch expr {
        case .variable(name: let name):
            // ...

        case .tag(let name, let attributes, let body):
            var result = "<\(name)></\(name)>"
            return .rawHTML(result)
        }
    }
}
``` 

15:58 The tag's body is an array of expressions, so we need to evaluate each of them, escaping the plain strings so that they can be inserted into HTML. Then we join the results together in a single string, and we insert the string into the tag:

    extension EvaluationContext {
        public func evaluate(_ expr: Expression) throws -> TemplateValue {
            switch expr {
            case .variable(name: let name):
                // ...

            case .tag(let name, let attributes, let body):
                let bodyValues = try body.map { try self.evaluate($0) }
                var bodyString = bodyValues.map { value in
                    switch value {
                    case let .string(str): return str.escaped
                    case let .rawHTML(html): return html
                    }
                }.joined()
            
                var result = "<\(name)>\(bodyString)</\(name)>"
                return .rawHTML(result)
            }
        }
    }

19:17 The simplest way to escape plain strings is to replace a few special characters with their HTML-encoded versions — we'll still have to verify at a later stage that this is the correct way to do this:

```swift
extension String {
    // todo verify that this is secure
    var escaped: String {
        self
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
    }
}
```

20:26 Now the tests succeed. We can use a slightly more interesting expression by adding more HTML elements. This way, we can also check that we aren't accidentally double-escaping strings in the recursive process:

    final class EvaluationTests: XCTestCase {
        // ...

        func testTag () {
            input = "<p><span>{bar}</span>{ title }</p>"
            context = EvaluationContext(values: ["title": .string("Title & Foo"), "bar": .string("&")])
            XCTAssertEqual(evaluated, .rawHTML("<p><span>&amp;</span>Title &amp; Foo</p>"))
        }

        // ...
    }

## Next

21:48 Now that we are properly evaluating everything the parser handles, we can add more features, like an if statement and a for loop. To support new features, we need to parse these new expressions, and then we need to evaluate the new expression types.

22:27 What's still missing from our evaluation is the error position. For example, it would be nice to pinpoint the location of a variable whose value is missing. Let's look at how to do that in the next episode.
