00:06 Today, we'll do some more work on our backend library. Specifically, we want to take inspiration from `ViewModifier`. This protocol is used in SwiftUI to conveniently modify an existing view. In our library, we have `Rule`s, and we'd like to modify already defined rules by calling modifier methods on them.

## Refactoring Path

00:37 Let's take a look at our `Path` rule. It lets us define an expected path component, and then it basically tries to match that component against the remaining path. If there's a match, the rule executes its content. The fact that this rule stores a content rule is a hint that it'd be suitable to become a rule modifier rather than a full-blown rule:

```swift
struct Path<Content: Rule>: BuiltinRule, Rule {
    var expectedPathComponent: String
    var content: Content
    
    func execute(environment: EnvironmentValues) async throws -> Response? {
        guard let c = environment.remainingPath.first, c == expectedPathComponent else { return nil }
        var copy = environment
        copy.remainingPath.removeFirst()
        return try await content.run(environment: copy)
    }
}
```

01:02 Currently, we've implemented `Path` as a `BuiltinRule`, meaning it's a leaf node with an `execute` method. But if we rewrite this to be a normal `Rule`, we'll be in a better position to refactor it to a rule modifier later on.

01:25 So, we remove the conformance to `BuiltinRule`, we keep the two properties, and we replace the `execute` method with a `rules` method. In this method, we use `PathReader` to get the next path component. If this component is equal to the expected path component, we run the content rule:

```swift
struct Path<Content: Rule>: Rule {
    var expectedPathComponent: String
    var content: Content
    
    func rules() async throws -> some Rule {
        PathReader { comp in
            if comp == expectedPathComponent {
                content
            }
        }
    }
}
```

02:16 That's already much simpler. But now, we can convert `Path` into a rule modifier. The benefit of doing so is that it saves us a little bit of typing: both the generic `Content` parameter and the `content` property will go away, because we'll receive the content rule as a parameter of the `rules` method.

## The RuleModifier Protocol

02:47 Let's first write the `RuleModifier` protocol itself. As described above, it requires a function that takes a content rule and produces some other rule — this function is generic over the content rule's type. The protocol also needs an associated type for the type of rule it returns:

```swift
public protocol RuleModifier {
    associatedtype Result: Rule
    func rules<Content: Rule>(_ content: Content) -> Result
}
```

03:53 Next, we need a way to apply a modifier, so we extend `Rule` with a `modifier` method. This method takes a rule modifier, and it returns `some Rule`:

```swift
extension Rule {
    public func modifier<M: RuleModifier>(_ modifier: M) -> some Rule {
        // todo
    }
}
```

04:29 We can steal the implementation of this method from SwiftUI: we create a `Modified` rule. This rule stores a content rule and a modifier:

```swift
struct Modified<R: Rule, M: RuleModifier>: Rule {
    var content: R
    var modifier: M

    
}

```

05:21 In the `rules` implementation of `Modified`, we pass the content rule to the modifier, and we return the result:

```swift
struct Modified<R: Rule, M: RuleModifier>: Rule, BuiltinRule {
    var content: R
    var modifier: M

    func rules() async throws -> some Rule {
        modifier.rules(content)
    }
}
```

05:32 In the `modifier` method on `Rule`, we construct a `Modified` rule from `self` and the passed-in modifier:

```swift
extension Rule {
    public func modifier<M: RuleModifier>(_ modifier: M) -> some Rule {
        Modified(content: self, modifier: modifier)
    }
}
```

## Path as a Rule Modifier

05:51 So far, everything compiles and everything seems to be fine. Now, let's try to rewrite the `Path` rule as a rule modifier by removing its `content` property and adding a `content` parameter to the `rules` method instead:

```swift
struct Path: RuleModifier {
    var expectedPathComponent: String
    
    func rules<Content: Rule>(_ content: Content) -> some Rule {
        PathReader { comp in
            if comp == expectedPathComponent {
                content
            }
        }
    }
}
```

06:41 The compiler now says `Path` doesn't conform to `RuleModifier`, because it can't derive the `Result` associated type from the `some Rule` return type of the `rules` method. 

06:57 Typically, we don't have to specify associated types because they're automatically derived from our implementation. But we'll see why this can't work if we replace the opaque return type `some Rule` with the actual type it hides — something like `PathReader<Content>`. The `Result` type uses the generic `Content` parameter defined by the `rules` method. In other words, the protocol's associated type depends on the generic parameter of one of its functions. This is a problem because associated types need to be resolved to static types at compile time.

07:50 SwiftUI actually has the same problem, and it's solved by removing the generic parameter from the modifier's method. So, rather than `Content` being a generic parameter of `rules`, we define it as a wrapper. We need to be able to initialize this wrapper with any rule type, but we don't want it to be generic, so we store the content rule as an existential type, `any Rule`:

```swift
public struct Content: Rule {
    private var rule: any Rule

    public init<R: Rule>(rule: R) {
        self.rule = rule
    }

    public func rules() async throws -> some Rule {


    }
}
```

08:54 The problem is that we can't just return `rule` from the `rules` method. The compiler shows the typical error we sometimes get with these existential types: "Type 'any Rule' cannot conform to 'Rule'." This can't work because the `R` type — i.e. the return type of the `rules` method — of an `any Rule` is unknown.

10:05 However, we can work around this by conforming to `BuiltinRule`. In the `execute` method, we can safely call `run` on the content rule, because `run` doesn't use any of the associated types:

```swift
public struct Content: Rule, BuiltinRule {
    private var rule: any Rule

    public init<R: Rule>(rule: R) {
        self.rule = rule
    }

    func execute(environment: EnvironmentValues) async throws -> Response? {
        try await rule.run(environment: environment)
    }
}
```

10:26 And now we can construct a `Content` rule inside `Modified`:

```swift
struct Modified<R: Rule, M: RuleModifier>: Rule {
    var content: R
    var modifier: M

    func rules() async throws -> some Rule {
        modifier.rules(Content(rule: content))
    }
}
```

10:35 With those changes, we remove the generic parameter from the `Path` rule modifier, and we apply the modifier inside the `path` helper method:

```swift
extension Rule {
    public func path(_ component: String) -> some Rule {
        modifier(Path(expectedPathComponent: component))
    }
}

struct Path: RuleModifier {
    var expectedPathComponent: String

    func rules(_ content: Content) -> some Rule {
        PathReader { comp in
            if comp == expectedPathComponent {
                content
            }
        }
    }
}
```

## Environment Values in Rule Modifiers

11:19 It'd be nice to also turn `PathReader` into a rule modifier, but that's currently not possible. We'd need to read the remaining path from the environment, but we don't install environment values on rule modifiers.

12:01 Another hurdle is the fact that `PathReader` doesn't store a content rule, but a function:

```swift
public struct PathReader<Content: Rule>: BuiltinRule, Rule {
    var content: (String) -> Content
    // ...
}

```

12:12 Still, it's a good idea to allow environment values to be read from inside a rule modifier. We can start by writing a test for this by creating a rule modifier that reads from the environment. This modifier will initially crash, because the environment values won't be available, but we'll fix it.

12:45 The rule modifier we write for this test reads the environment's `.greeting` value, and it modifies it before writing it back to the environment:

```swift
struct RuleModifierTest: RuleModifier {
    @Environment(\.greeting) var greeting

    func rules(_ content: Content) -> some Rule {
        content.environment(\.greeting, "\(greeting) extended")
    }
}
```

14:37 In a test function, we construct a `Greeting` rule, we define an initial value for the greeting, and we apply the rule modifier. The expected outcome of running the rule is the initial greeting with the "extended" suffix appended to it:

```swift
final class EnvironmentTests: XCTestCase {
    // ...

    func testRuleModifier() async throws {
        let rule = Greeting()
            .modifier(RuleModifierTest())
            .environment(\.greeting, "Good day")
        let r1 = try await rule.run(environment: .init(request: .init(path: "/")))
        XCTAssertEqual(r1, Response(body: "Good day extended".toData))

    }
}
```

16:00 We run into a fatal error because we're using the environment outside of a `rules` definition. To fix this, we need to do the same for rule modifiers as we do for rules, which is installing the environment on the `@Environment` properties.

16:46 We pull the code that installs the environment out to a global function:

```swift
func install<Target>(environment: EnvironmentValues, on target: Target) {
    let m = Mirror(reflecting: target)
    for child in m.children {
        guard let p = child.value as? DynamicProperty else { continue }
        p.install(environment)
    }
}
```

17:23 We call this function when running a rule:

```swift
extension Rule {
    public func run(environment: EnvironmentValues) async throws -> Response? {
        if let b = self as? BuiltinRule {
            return try await b.execute(environment: environment)
        }

        install(environment: environment, on: self)

        return try await rules().run(environment: environment)
    }
}
```

17:37 In the `Modified` rule, we also need to install the environment on the modifier. And to get the environment, we convert the rule into a `BuiltinRule`:

```swift
struct Modified<R: Rule, M: RuleModifier>: Rule, BuiltinRule {
    var content: R
    var modifier: M

    func execute(environment: EnvironmentValues) async throws -> Response? {
        install(environment: environment, on: modifier)
        return try await modifier
            .rules(.init(rule: content))
            .run(environment: environment)
    }
}
```

19:04 Now we can use `@Environment` in `Rule`s and in `RuleModifier`s. And because of this, the `Path` modifier is much simpler.

19:21 If we hadn't already written `PathReader`, we could now also write `Path` without it. We'd use an `@Environment` property to read the remaining path, check the first component, and in the case of a match, remove the component by calling `.environment` on the content rule.
