00:06 Today, we'll take another look at the environment in our SwiftUI-like backend library. Currently, it's a static struct with two values: the request, and the array of remaining path components. But we want the environment to be both accessible from anywhere in the rule tree, and extensible with user-defined values. This way, the environment will enable us to pass values — like the site's title or the database connection — through to any rule that needs it.

00:46 What's so cool about SwiftUI is that the environment is made extensible in a type-safe way, and that accessing an environment value from within the body of a view is as easy as writing `@Environment`. We want the same concepts in our environment.

## Environment Keys

01:05 Let's get started by adding a subscript to `EnvironmentValues`. This subscript takes an environment key to get or set a custom value on the environment, so the subscript needs to be generic over the key's type:

```swift
public struct EnvironmentValues {
    public var request: Request
    public var remainingPath: [String]

    public init(request: Request) {
        // ...
    }

    public subscript<Key: EnvironmentKey>(key: Key.Type) -> Key.Value {


    }
}
```

01:48 An environment key both defines a `Value` type and provides a default value:

```swift
public protocol EnvironmentKey {
    associatedtype Value
    static var defaultValue: Value { get }
}
```

02:10 In `EnvironmentValues`, we need a dictionary of environment keys and their values. We can store a key using an `ObjectIdentifier` — [according to the documentation](https://developer.apple.com/documentation/swift/objectidentifier), this is "a unique identifier for a class instance or a metatype," which is fitting, because the `key` parameter of the subscript is a metatype. The values are stored in the dictionary as `Any`:

```swift
public struct EnvironmentValues {
    public var request: Request
    public var remainingPath: [String]
    public var userDefined: [ObjectIdentifier: Any] = [:]

    // ...
}
```

03:04 In the subscript's getter, we take the value for the given environment key out of the dictionary. We need to cast this to the key's value type. If the dictionary doesn't contain the key, or if the stored value has the wrong type, we get `nil` from the casting, and then we return the key's default value instead:

```swift
public struct EnvironmentValues {
    public var request: Request
    public var remainingPath: [String]
    public var userDefined: [ObjectIdentifier: Any] = [:]

    // ...

    public subscript<Key: EnvironmentKey>(key: Key.Type) -> Key.Value {
        get { (userDefined[ObjectIdentifier(key)] as? Key.Value) ?? Key.defaultValue }
        
    }
}
```

03:48 The setter stores the given key and value in the dictionary:

```swift
public struct EnvironmentValues {
    public var request: Request
    public var remainingPath: [String]
    public var userDefined: [ObjectIdentifier: Any] = [:]

    // ...

    public subscript<Key: EnvironmentKey>(key: Key.Type) -> Key.Value {
        get { (userDefined[ObjectIdentifier(key)] as? Key.Value) ?? Key.defaultValue }
        set { userDefined[ObjectIdentifier(key)] = newValue }
    }
}
```

## Greeting Rule

04:02 To see how extending and reading from the environment will work, we can start with a test. We write a `Greeting` rule that returns a greeting string from the environment. We also define a `GreetingKey` with a default value of `"Hello"`:

```swift
struct GreetingKey: EnvironmentKey {
    static var defaultValue: String = "Hello"
}

struct Greeting: Rule {
    @Environment(\.greeting) var greeting
    var rules: some Rule {
        greeting
    }
}
```

05:07 The first test assertion could be that running the `Greeting` rule returns the default greeting: 

```swift
final class EnvironmentTests: XCTestCase {
    func testEnvironment() throws {
        XCTAssertEqual(Greeting().run(environment: .init(request: .init(path: "/"))), Response(body: "Hello".toData))
    }
}
```

## Writing to the Environment

05:27 Besides reading the default value, we'll also need to be able to write to the environment. For this, we'll write a built-in rule, `EnvironmentWriter`. This takes a writable key path from `EnvironmentValues` to the value's type, and it takes a value to write:

```swift
struct EnvironmentWriter<Value, Content: Rule>: BuiltinRule, Rule {
    var keyPath: WritableKeyPath<EnvironmentValues, Value>
    var value: Value
    var content: Content


}
```

08:28 In its `execute` method, `EnvironmentWriter` makes a copy of the environment, it modifies the copy using the key path and the passed-in value, and then it runs its wrapped rule with the modified environment:

```swift
struct EnvironmentWriter<Value, Content: Rule>: BuiltinRule, Rule {
    var keyPath: WritableKeyPath<EnvironmentValues, Value>
    var value: Value
    var content: Content

    func execute(environment: EnvironmentValues) -> Response? {
        var copy = environment
        copy[keyPath: keyPath] = value
        return content.run(environment: copy)
    }
}
```

09:38 The `EnvironmentWriter` wrapper itself can be kept private, because we'll expose a helper method that wraps a rule and returns the opaque type `some Rule`:

```swift
extension Rule {
    public func environment<Value>(_ keyPath: WritableKeyPath<EnvironmentValues, Value>, _ value: Value) -> some Rule {
        EnvironmentWriter(keyPath: keyPath, value: value, content: self)
    }
}
```

11:30 Going back to our test, we can now express what it would look like to change the greeting string on the environment:

```swift
final class EnvironmentTests: XCTestCase {
    func testEnvironment() throws {
        XCTAssertEqual(Greeting().run(environment: .init(request: .init(path: "/"))), Response(body: "Hello".toData))

        let rule = Greeting().environment(\.greeting, "Overridden")
        XCTAssertEqual(rule.run(environment: .init(request: .init(path: "/"))), Response(body: "Overridden".toData))
    }
}
```

12:46 We create a writable key path by extending `EnvironmentValues` with a computed property:

```swift
extension EnvironmentValues {
    var greeting: String {
        get { self[GreetingKey.self] }
        set { self[GreetingKey.self] = newValue }
    }
}
```

13:22 To make the test compile, we can temporarily comment out the `@Environment` line until we've implemented the property wrapper:

```swift
struct Greeting: Rule {
//    @Environment(\.greeting) var greeting
    var greeting = "Hello"
    var rules: some Rule {
        greeting
    }
}
```

## @Environment

14:08 Next, we need the `Environment` property wrapper for reading values from the environment. This wrapper is also generic over a `Value` type, and it takes a key path with read access:

```swift
@propertyWrapper
public struct Environment<Value> {
    var keyPath: KeyPath<EnvironmentValues, Value>
    
    public var wrappedValue: Value {

    }
}
```

Just before a rule is executed, we need to pass the current environment into the rule's `Environment` properties so that they can return their `wrappedValue`s. To make this mutation work, we can hide the `EnvironmentValues` in a box, i.e. a reference type that allows us to mutate its contents without mutating the `Environment` struct itself:

```swift
final class Box<A> {
    var value: A
    init(value: A) {
        self.value = value
    }
}

@propertyWrapper
public struct Environment<Value> {
    var keyPath: KeyPath<EnvironmentValues, Value>
    var box: Box<EnvironmentValues?> = Box(value: nil)

    public var wrappedValue: Value {

    }
}
```

16:14 In `wrappedValue`, we verify that the environment has been installed; otherwise, we need to throw a fatal error. But if it is installed, we use the key path to get the value from the environment:

```swift
@propertyWrapper
public struct Environment<Value> {
    public init(_ keyPath: KeyPath<EnvironmentValues, Value>) {
        self.keyPath = keyPath
    }

    var keyPath: KeyPath<EnvironmentValues, Value>
    var box: Box<EnvironmentValues?> = Box(value: nil)

    public var wrappedValue: Value {
        guard let env = box.value else {
            fatalError("Using the environment outside of the rules")
        }
        return env[keyPath: keyPath]
    }
}
```

17:51 If we run the test now, we run into the above fatal error because we aren't yet passing the environment in. We can't do this at initialization, because at that time, we don't know the context in which the rule is run. The same goes for `@Environment` properties of views in SwiftUI: we can't read from the environment inside the initializer; we can only do so from the `body` property. This is proven by the fact that we can initialize a view (or rule) once and use it in different places (with different environment values).

18:44 So, at some point, we have to install an `EnvironmentValues` value into the `box` property. We add a method for doing this:

```swift
@propertyWrapper
public struct Environment<Value> {
    // ...

    var keyPath: KeyPath<EnvironmentValues, Value>
    var box: Box<EnvironmentValues?> = Box(value: nil)

    func install(_ env: EnvironmentValues) {
        box.value = env
    }

    // ...
}
```

19:14 We'll call this method from the `run` method on `Rule`, just before running its `rules`:

```swift
extension Rule {
    public func run(environment: EnvironmentValues) -> Response? {
        if let b = self as? BuiltinRule {
            return b.execute(environment: environment)
        }
        // ...
        return rules.run(environment: environment)
    }
}
```

20:19 Using a `Mirror`, we iterate over the properties of the rule and figure out on which properties the environment can be installed. The `Environment` wrapper itself is generic over the key type, which means we're unable to try casting a property to `Environment`. So we need another protocol to identify the properties that have the `install` method. SwiftUI's equivalent of this protocol is called `DynamicProperty`, and even though that version probably does other things as well, we can adopt the same name here:

```swift
extension Rule {
    public func run(environment: EnvironmentValues) -> Response? {
        if let b = self as? BuiltinRule {
            return b.execute(environment: environment)
        }
        let m = Mirror(reflecting: self)
        for child in m.children {
            guard let p = child.value as? DynamicProperty else { continue }
            p.install(environment)
        }
        return rules.run(environment: environment)
    }
}
```

```swift
protocol DynamicProperty {
    func install(_ env: EnvironmentValues)
}
```

22:43 Finally, we conform the `Environment` wrapper to the protocol:

```swift
@propertyWrapper
public struct Environment<Value>: DynamicProperty {
    // ...
}
```

## Propagation

23:22 Our test now runs and succeeds. We can also check that environment values propagate down the rule tree by writing a rule, `Home`, that includes the `Greeting` rule:

```swift
struct Home: Rule {
    var rules: some Rule {
        Greeting().path("greeting")
    }
}
```

24:29 When we run `Home` with an overridden greeting string, the contained `Greeting` rule correctly picks up that string:

```swift
final class EnvironmentTests: XCTestCase {
    func testEnvironment() throws {
        // ...

        let rule2 = Home().environment(\.greeting, "Overridden")
        XCTAssertEqual(rule2.run(environment: .init(request: .init(path: "/greeting"))), Response(body: "Overridden".toData))

    }
}
```

24:55 It feels almost magical how environment values are propagated through the entire rule tree. At any point, we can write `@Environment` to pick out the database connection, the session, or whatever we need. And although it might be implemented differently, this is very similar to how we use the environment in SwiftUI.
