00:06 Today, let's have a look at the `path` modifier for our rules. It's currently implemented with a fatal error, so we should think about what we need to do to make this work:

```swift
extension Rule {
    public func path(_ component: String) -> some Rule {
        fatalError("TODO")
        return self
    }
}
```

00:20 Looking at the sample rules in our tests, we can figure out how `path` should work — when we get a request containing a "users" path, we want to run the `Users` rule. Otherwise, we want to respond with `"Index"`:

```swift
struct Root: Rule {
    var rules: some Rule {
        Users().path("users")
        "Index"
    }
}

struct Users: Rule {
    var rules: some Rule {
        // ...
        "User Index"
    }
}
```

00:37 This suggests we should keep track of a remaining path. It makes sense to pass this path down through the environment. That way, we can access it from anywhere. The `path` modifier then needs to check if the path in the environment matches the expected component. If it does, the underlying rule is run. If there isn't a match, the modifier returns `nil`, and we proceed with the next rule.

## Creating the Environment

01:19 So let's start to implement the environment by writing an `EnvironmentValues` struct (reserving the `Environment` name for a property wrapper we'll implement later on). We add properties for a `Request` and an array of `remainingPath` components:

```swift
public struct EnvironmentValues {
    public var request: Request
    public var remainingPath: [String]
}
```

01:53 `Request` only holds a path for now. Later, it might contain more information, like headers:

```swift
public struct Request: Hashable, Codable {
    var path: String
    // TODO headers, etc.

    public init(path: String) {
        self.path = path
    }
}
```

02:18 In the initializer of `EnvironmentValues`, we store the passed-in request, and we separate the request's path into components separated by slashes:

```swift
public struct EnvironmentValues {
    public var request: Request
    public var remainingPath: [String]

    public init(request: Request) {
        self.request = request
        self.remainingPath = request.path.components(separatedBy: "/")
    }
}
```

03:01 Next, we need to loop the environment through the (built-in) rules via the `run` and `execute` methods:

```swift
protocol BuiltinRule {
    func execute(environment: EnvironmentValues) -> Response?
}

extension Rule {
    public func run(environment: EnvironmentValues) -> Response? {
        if let b = self as? BuiltinRule {
            return b.execute(environment: environment)
        } else {
            return rules.run(environment: environment)
        }
    }
}
```

For now, the environment is a static value: it only has the two predefined properties — `request` and `remainingPath` — and it's not yet extensible like SwiftUI's environment.

03:37 We update `Response` to take the environment parameter:

```swift
extension Response: Rule, BuiltinRule {
    func execute(environment: EnvironmentValues) -> Response? {
        return self
    }
}
```

03:56 And we implement `RulePair`. Its behavior is simple — if the first rule's response is non-`nil`, we return it. Otherwise, we run the second rule:

```swift
struct RulePair<R0: Rule, R1: Rule>: BuiltinRule, Rule {
    var r0: R0
    var r1: R1

    func execute(environment: EnvironmentValues) -> Response? {
        if let r = r0.run(environment: environment) {
            return r
        }
        return r1.run(environment: environment)
    }
}
```

04:35 For our `Users` rule test, we now need to create an environment and a request. For this test, we want to assert that running the rule with a request whose path is `"/"` returns the user index response:

```swift
final class BackendTests: XCTestCase {
    func testUsers() throws {
        XCTAssertEqual(Users().run(environment: .init(request: .init(path: "/"))), Response(body: "User Index".toData))
    }
}
```

## Path

05:34 We also want to test the `Root` rule. Unlike the `Users` test, this still fails because the `path` modifier hasn't yet been implemented:

```swift
final class BackendTests: XCTestCase {
    func testUsers() throws {
        XCTAssertEqual(Users().run(environment: .init(request: .init(path: "/"))), Response(body: "User Index".toData))

        XCTAssertEqual(Root().run(environment: .init(request: .init(path: "/"))), Response(body: "Index".toData))
    }
}

// ...
```

06:10 The `path` method should return a rule, so we need to create a wrapper struct that conforms to `Rule`. In this struct, we check whether or not the given path component matches the environment's remaining path. If it does, we return the wrapped rule. Otherwise, we return `nil`:

```swift
struct Path<Content: Rule>: BuiltinRule, Rule {
    var expectedPathComponent: String

    func execute(environment: EnvironmentValues) -> Response? {
        guard let c = environment.remainingPath.first, c == expectedPathComponent else { return nil }
        

    }
}
```

08:11 And if there's a match, we should also modify the environment by removing the matched path component. So we create a copy of the environment, we drop the first element of the `remainingPath` array, and we run the wrapped rule with the modified environment:

```swift
struct Path<Content: Rule>: BuiltinRule, Rule {
    var expectedPathComponent: String
    var content: Content

    func execute(environment: EnvironmentValues) -> Response? {
        guard let c = environment.remainingPath.first, c == expectedPathComponent else { return nil }
        var copy = environment
        copy.remainingPath.removeFirst()
        return content.run(environment: copy)
    }
}
```

09:09 From the `path` method, we can now return a `Path` wrapper containing `self`:

```swift
extension Rule {
    public func path(_ component: String) -> some Rule {
        Path(expectedPathComponent: component, content: self)
    }
}
```

09:33 Running the `Root` rule with `"/"` as the requested path, we now get the expected response of `"Index"` back. We write a third test to assert that the response changes to `"User Index"` if we request the `"/users"` path:

```swift
final class BackendTests: XCTestCase {
    func testUsers() throws {
        XCTAssertEqual(Users().run(environment: .init(request: .init(path: "/"))), Response(body: "User Index".toData))

        XCTAssertEqual(Root().run(environment: .init(request: .init(path: "/"))), Response(body: "Index".toData))

        XCTAssertEqual(Root().run(environment: .init(request: .init(path: "/users"))), Response(body: "User Index".toData))
    }
}
```

10:28 This test fails, due to how we create the `remainingPath` array. We split the request's path into components separated by slashes. For an absolute path (with a leading slash), this means we end up with an empty string for the first path component. 

We don't need to support requests with relative paths, so we could add an assertion that every path starts with a slash, and then immediately remove that slash:

```swift
public struct EnvironmentValues {
    public var request: Request
    public var remainingPath: [String]

    public init(request: Request) {
        self.request = request
        assert(request.path.first == "/")
        let p = request.path.dropFirst()
        self.remainingPath = p.components(separatedBy: "/")
    }
}
```

11:31 We don't want a server to crash, so it'd be better to throw errors, let them propagate all the way up, and handle them with some catch-all rule. But we'll fix that later.

12:11 The test now passes. Next, we should be able to make the full version of the `Users` rule work:

```swift
struct Users: Rule {
    var rules: some Rule {
        PathReader { comp in
            if let id = UUID(uuidString: comp) {
                Profile(id: id)
            } else {
                "Not found"
            }
        }
        "User Index"
    }
}
```

## PathReader

12:37 For this, we need to implement `PathReader`. This struct is similar to `Path`, but instead of an expected path component, it stores a `content` closure that takes the path and returns a rule:

```swift
public struct PathReader<Content: Rule>: BuiltinRule, Rule {
    var content: (String) -> Content

    public init(@RuleBuilder content: @escaping (String) -> Content) {
        self.content = content
    }

    func execute(environment: EnvironmentValues) -> Response? {
        // ...
    }
}
```

13:32 In the `execute` method, we check that the remaining path isn't empty. Otherwise, we return `nil`. If we do have a path, we remove its first component, and we run the `content` closure with it:

```swift
public struct PathReader<Content: Rule>: BuiltinRule, Rule {
    var content: (String) -> Content

    public init(@RuleBuilder content: @escaping (String) -> Content) {
        self.content = content
    }

    func execute(environment: EnvironmentValues) -> Response? {
        guard let component = environment.remainingPath.first else { return nil }
        var copy = environment
        copy.remainingPath.removeFirst()
        return content(component).run(environment: copy)
    }
}
```

13:55 `RuleBuilder` needs more work to support if statements, so we first try out the `PathReader` with a simpler example in which we consume whatever path component we read:

```swift
struct Users: Rule {
    var rules: some Rule {
        PathReader { comp in
            "User \(comp)"
//            if let id = UUID(uuidString: comp) {
//                Profile(id: id)
//            } else {
//                "Not found"
//            }
        }
        "User Index"
    }
}
```

14:26 Now we should be able to request `"/users/foo"` and receive a profile response:

```swift
final class BackendTests: XCTestCase {
    func testUsers() throws {
        XCTAssertEqual(Users().run(environment: .init(request: .init(path: "/"))), Response(body: "User Index".toData))

        XCTAssertEqual(Root().run(environment: .init(request: .init(path: "/"))), Response(body: "Index".toData))

        XCTAssertEqual(Root().run(environment: .init(request: .init(path: "/users"))), Response(body: "User Index".toData))

        XCTAssertEqual(Root().run(environment: .init(request: .init(path: "/users/foo"))), Response(body: "User foo".toData))
    }
}
```

14:37 Unfortunately, the first test now fails. For some reason, requesting the `"/"` path no longer results in the user index response. Instead, the `PathReader` rule gets executed. We set a breakpoint in the path reader, and we run the test again, after which we find out that the remaining path in the environment is an empty string. That's no good: after removing the slash from `"/"`, we expect an empty `remainingPath` array. So, something is wrong in our parsing.

15:54 When we split an empty string, we also end up with an empty string. So maybe we should keep the leading slash and instead drop the first component of the array:

```swift

```

17:07 This isn't beautiful code, and it doesn't even do the job; there's another empty string in the `remainingPath` array, because splitting the `"/"` string results in two empty string components — one before the slash and one after the slash. This is getting quite messy, so let's switch to using an `NSString` API that's actually meant for this use case.

17:35 We cast the path string to an `NSString`, and we read its `pathComponents` property. This gives us an array of components. If the path is an absolute path, the first component is a `"/"`. So, now we can assert the first element in the array is a slash and then remove it:

```swift
public struct EnvironmentValues {
    public var request: Request
    public var remainingPath: [String]

    public init(request: Request) {
        self.request = request
        remainingPath = (request.path as NSString).pathComponents
        assert(remainingPath.first == "/")
        remainingPath.removeFirst()
    }
}
```

18:32 The test finally succeeds.

## If-Else Statements

18:37 Lastly, we want to comment the if-else statement back in and make that work. And to simplify things, we change the user ID type to be an integer instead of a `UUID`:

```swift
struct Users: Rule {
    var rules: some Rule {
        PathReader { comp in
            if let id = Int(comp) {
                Profile(id: id)
            } else {
                "Not found"
            }
        }
        "User Index"
    }
}

struct Profile: Rule {
    var id: Int
    var rules: some Rule {
        "User Profile \(id)"
    }
}
```

19:21 We test that we get a user profile response if we request a path with an integer as a user ID, and that we get the `"Not found"` response if the ID isn't an integer:

```swift
final class BackendTests: XCTestCase {
    func testUsers() throws {
        // ...

        XCTAssertEqual(Root().run(environment: .init(request: .init(path: "/users/1"))), Response(body: "User Profile 1".toData))

        XCTAssertEqual(Root().run(environment: .init(request: .init(path: "/users/foo"))), Response(body: "Not found".toData))
    }
}
```

20:05 This last response describes an error, so it should contain a different status code than the default `200`, but we'll worry about that later.

20:37 Let's take a look at `RuleBuilder`. Currently, it only has `buildPartialBlock` methods, but we now also need `buildEither` methods to add support for if-else statements. To be precise, we need two of these methods — the first one is called with the result of the `if` case, and the second one is called with the result of the `else` case:

```swift
@resultBuilder
public struct RuleBuilder {
    // ...

    public static func buildEither(first component: Component) -> Component {

    }

    public static func buildEither(second component: Component) -> Component {

    }
}
```

20:59 The methods need two generic parameters, because both will return an `Either` value, which also has two generic parameters:

```swift
@resultBuilder
public struct RuleBuilder {
    // ...

    public static func buildEither<R0: Rule, R1: Rule>(first component: R0) -> some Rule {
        Either<R0, R1>.left(component)
    }

    public static func buildEither<R0: Rule, R1: Rule>(second component: R1) -> some Rule {
        Either<R0, R1>.right(component)
    }
}
```

22:31 The `Either` rule is an enum with two cases. In the `execute` method, we switch on `self`, and we run the rule stored as the associated value of each case:

```swift
public enum Either<R0: Rule, R1: Rule>: BuiltinRule, Rule {
    case left(R0)
    case right(R1)

    func execute(environment: EnvironmentValues) -> Response? {
        switch self {
        case .left(let r): return r.run(environment: environment)
        case .right(let r): return r.run(environment: environment)
        }
    }
}
```

24:23 The test passes after we help the compiler out by specifying the type of rule returned by the `buildEither` methods:

```swift
@resultBuilder
public struct RuleBuilder {
    // ...

    public static func buildEither<R0: Rule, R1: Rule>(first component: R0) -> Either<R0, R1> {
        Either<R0, R1>.left(component)
    }

    public static func buildEither<R0: Rule, R1: Rule>(second component: R1) -> Either<R0, R1> {
        Either<R0, R1>.right(component)
    }
}
```

## Discussion

25:16 We've already built quite a lot of infrastructure up to now. With it, we can define simple rules that only return some data. We can write more complex rules with if-else statements. We can define static paths (e.g. `users`). And we can work with dynamic paths by reading a single path component.

25:46 The next step is to build out the environment in such a way that we can read from it in our rule structs using an `@Environment` property wrapper, and that we can modify the environment without needing to use built-in rules. This would help to clean up our path logic.

26:12 In the end, the environment could hold many useful things, such as simple strings needed for rendering (e.g. a site name), helpers to construct paths, and breadcrumbs.
