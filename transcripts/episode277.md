00:06 Today we'll improve our static site generator's handling of the environment. So far, we've mainly used environment values in our templates, but it's also very common to read environment values in rules. This is currently done by adding an `EnvironmentReader` to the tree:

```swift
struct Index: Rule {
    var body: some Rule {
        EnvironmentReader(keyPath: \.title) { title in
            Write(contents: h1 { "Homepage \(title)" }, to: "index.html")
        }
    }
}
```

00:59 In practice, our rules rely extensively on the environment for state and data. Taking inspiration from SwiftUI, we'd like to use the following syntax, which eliminates a level of nesting for each value read from the environment:

```swift
struct Index: Rule {
    @Environment(\.title) var title: String

    var body: some Rule {
        Write(contents: h1 { "Homepage \(title)" }, to: "index.html")
    }
}
```

01:24 To make this syntax work, we need a property wrapper that takes a key path and returns the environment value for that path as its `wrappedValue`:

```swift
@propertyWrapper
struct Environment<Value> {
    var keyPath: KeyPath<EnvironmentValues, Value>

    init(_ keyPath: KeyPath<EnvironmentValues, Value>) {
        self.keyPath = keyPath
    }

    var wrappedValue: Value {
        fatalError() // todo
    }
}
```

Obviously, the property wrapper needs the environment to return its `wrappedValue`, but it can be tricky to figure out when and how to pass the environment to it. During the initialization of a rule, the environment may not yet be fully configured. In other words, we can only guarantee that the environment is ready when a rule's `body` is being executed.

02:34 We might also be tempted to store the environment in a global variable and access that variable from the `Environment` property wrapper. But environment values can be set and overridden from anywhere in the rule tree, so we'd have to keep many different versions of the environment around, and we'd also have to keep track of which version belongs to which rule. In short: a global variable isn't going to work.

04:42 So we know the environment needs to be passed into the property wrapper at some point:

```swift
@propertyWrapper
struct Environment<Value> {
    var keyPath: KeyPath<EnvironmentValues, Value>
    var values: EnvironmentValues

    init(_ keyPath: KeyPath<EnvironmentValues, Value>) {
        self.keyPath = keyPath
    }

    var wrappedValue: Value {
        values[keyPath: keyPath]
    }
}
```

05:26 And this should happen just before we execute the rule's `body`. Since we can't mutate the property wrapper while doing so, we need to store the `EnvironmentValues` in a `Box`. We give the box an optional value so that we can initialize it with `nil`:

```swift
final class Box<A> {
    var value: A
    init(_ value: A) {
        self.value = value
    }
}

@propertyWrapper
struct Environment<Value> {
    var keyPath: KeyPath<EnvironmentValues, Value>
    var values: Box<EnvironmentValues?> = Box(nil)
    // ...
}
```

06:40 The box must contain a non-`nil` value when `wrappedValue` is accessed. So, if it doesn't, we throw a fatal error:

```swift
@propertyWrapper
struct Environment<Value> {
    var keyPath: KeyPath<EnvironmentValues, Value>
    var values: Box<EnvironmentValues?> = Box(nil)

    init(_ keyPath: KeyPath<EnvironmentValues, Value>) {
        self.keyPath = keyPath
    }

    var wrappedValue: Value {
        guard let env = values else { fatalError("Cannot access the environment outside the body") }
        return env[keyPath: keyPath]
    }
}
```

07:33 As a side step, we can also turn `Box` into a property wrapper. Doing so makes our code slightly cleaner, because we no longer have to explicitly reach for the `value` property of the box:

```swift
@propertyWrapper
final class Box<A> {
    var wrappedValue: A
    init(wrappedValue: A) {
        self.wrappedValue = wrappedValue
    }
}

@propertyWrapper
struct Environment<Value> {
    var keyPath: KeyPath<EnvironmentValues, Value>
    @Box var values: EnvironmentValues? = nil

    init(_ keyPath: KeyPath<EnvironmentValues, Value>) {
        self.keyPath = keyPath
    }

    var wrappedValue: Value {
        guard let env = values else { fatalError("Cannot access the environment outside the body") }
        return env[keyPath: keyPath]
    }
}
```

08:19 Before we `run` a rule, we need to pass the environment to each of the rule's `@Environment` properties. We do this in `AnyBuiltinRule`. There, we distinguish between built-in rules and regular rules, and when we `run` a regular rule, its `body` gets executed — this is where we need the environment:

```swift
struct AnyBuiltinRule: BuiltinRule {
    let _run: (EnvironmentValues) throws -> ()
    init<R: Rule>(_ rule: R) {
        if let builtin = rule as? BuiltinRule {
            self._run = builtin.run
        } else {
            self._run = { env in
                env.install(on: rule)
                try AnyBuiltinRule(rule.body).run(environment: env)
            }
        }
    }

    func run(environment: EnvironmentValues) throws {
        try _run(environment)
    }
}
```

09:31 Using a mirror, we loop over the rule's properties to pass the environment to each `@Environment` property. We can't cast a property to `Environment` because we'd need to know the wrapper's generic type parameter, `Value`. Instead, we have to define a non-generic protocol to which we can conform the `Environment` property wrapper, and which provides a method for setting the environment:

```swift
protocol EnvironmentSettable {
    func set(values: EnvironmentValues)
}

@propertyWrapper
struct Environment<Value>: EnvironmentSettable {
    // ...
    func set(values: EnvironmentValues) {
        self.values = values
    }
    // ...
}

extension Rule {
    func install(environment: EnvironmentValues) {
        let m = Mirror(reflecting: self)
        for child in m.children {
            if let envProperty = (child.value as? EnvironmentSettable) {
                envProperty.set(values: environment)
            }
        }
    }
}
```

12:23 This code compiles, and after running it, we get the expected results. So the `Environment` property works for rules.

## Templates

12:35 It'd also be useful if templates supported the same `@Environment` syntax. Currently, we have to pass the environment in explicitly when we apply the template to a node:

```swift
struct SiteTemplate: Template {
    func apply(environment: EnvironmentValues, content: Node) -> Node {
        HTML.html {
            head {
                title { environment.title }
            }
            body {
                content
            }
        }
    }
}
```

13:15 If we can also make the `Environment` property wrapper work for templates, we can write this instead:

```swift
struct SiteTemplate: Template {
    @Environment(\.title) var title

    func apply(content: Node) -> Node {
        HTML.html {
            head {
                HTML.title { title }
            }
            body {
                content
            }
        }
    }
}
```

13:40 In that case, the environment parameter could then be removed from the `apply` method:

```swift
protocol Template {
    func apply(content: Node) -> Node
}
```

14:00 Instead, we have to install the environment on the template to make the property wrapper work:

```swift
struct Write: BuiltinRule, Rule {
    var contents: Node
    var to: String // relative path

    func run(environment: EnvironmentValues) throws {
        var c = contents
        for t in environment.template.reversed() {
            t.install(environment: environment)
            c = t.apply(content: c)
        }
        // ...
    }
}
```

14:42 This would require the same code as installing the environment on a rule does, so it makes sense to turn the logic around — rather than letting a template (or rule) install an environment, we tell the environment to install itself on a template (or on a rule):

```swift
struct Write: BuiltinRule, Rule {
    var contents: Node
    var to: String // relative path

    func run(environment: EnvironmentValues) throws {
        var c = contents
        for t in environment.template.reversed() {
            environment.install(on: t)
            c = t.apply(content: c)
        }
        // ...
    }
}
```

15:05 That means the `install` method moves from `Rule` to `EnvironmentValues`:

```swift
extension EnvironmentValues {
    func install<A>(on obj: A) {
        let m = Mirror(reflecting: obj)
        for child in m.children {
            if let envProperty = (child.value as? EnvironmentSettable) {
                envProperty.set(values: self)
            }
        }
    }
}
```

16:20 And we update `AnyBuiltinRule` to use the new `install` method:

```swift
struct AnyBuiltinRule: BuiltinRule {
    let _run: (EnvironmentValues) throws -> ()
    init<R: Rule>(_ rule: R) {
        if let builtin = rule as? BuiltinRule {
            self._run = builtin.run
        } else {
            self._run = { env in
                env.install(on: rule)
                try AnyBuiltinRule(rule.body).run(environment: env)
            }
        }
    }

    func run(environment: EnvironmentValues) throws {
        try _run(environment)
    }
}
```

16:55 When we run the site generator and look at the generated index page, we see that the `title` from the environment is inserted into both the `header` node (via the site template) and the `h1` node (via the `Index` rule), which means everything works correctly.

17:55 This wraps up the series about our static site generator, in which we've also learned more about how SwiftUI works. The open source project, [StaticSite](https://github.com/objcio/StaticSite), includes many more features than we discussed here — such as asset hashing, YAML and Markdown parsers, link checking, and syntax highlighting.
