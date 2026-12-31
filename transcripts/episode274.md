00:06 Today we'll continue building our Swift website generator. Last time, we set up the basic skeleton of the `Rule` protocol, but we haven't gotten to writing files yet.

00:24 For outputting files, we need to know the base directory to work in. For the file generation to work reliably, it's best to first remove the directory if it already exists, and to always create a clean directory when generating the website:

```swift
import Cocoa
import Foundation

let outputDirectory = URL(fileURLWithPath: "/Users/chris/Downloads/out")

try? FileManager.default.removeItem(at: outputDirectory)
try? FileManager.default.createDirectory(at: outputDirectory, withIntermediateDirectories: true, attributes: nil)

try MySite().execute(outputDirectory: outputDirectory)
```

01:47 After execution of the rules, we ask the workspace to open the output URL, which opens a Finder window with the generated output:

```swift
NSWorkspace.shared.open(outputDirectory)
```

02:32 Now we need a way to pass the `outputDirectory` path down the rule tree so that we can use it in the `Write` rule. There might be more things we want to have access to — such as the website's title, a breadcrumb, and a color scheme. By implementing an environment, we can avoid having to pass these things down individually, and we'll learn how SwiftUI's environment works.

## Environment

03:20 The `execute` function receives the output directory path. Instead of passing the path on to the rule tree, we want to add it to an environment. We create a simple struct, `EnvironmentValues`, and we store the output directory path as a property of that struct:

```swift
extension Rule {
    func execute(outputDirectory: URL) throws {
        let env = EnvironmentValues(outputDirectory: outputDirectory)
        try AnyBuiltinRule(self).run(environment: env)
    }
}

struct EnvironmentValues {
    var outputDirectory: URL
}
```

04:36 Writing a file can fail, so we make both the `execute` function and the `run` method of `BuiltinRule` throwing. This way, we can throw an error during any execution step:

```swift
protocol BuiltinRule {
    func run(environment: EnvironmentValues) throws
}

struct AnyBuiltinRule: BuiltinRule {
    let _run: (EnvironmentValues) throws -> ()
    init<R: Rule>(_ rule: R) {
        if let builtin = rule as? BuiltinRule {
            self._run = builtin.run
        } else {
            self._run = AnyBuiltinRule(rule.body).run
        }
    }
    
    func run(environment: EnvironmentValues) throws {
        try _run(environment)
    }
}
```

06:52 In the `Write` rule, we print the output directory value to see if we've received a full path:

```swift
struct Write: BuiltinRule, Rule {
    var contents: Node
    var to: String // relative path
    
    func run(environment: EnvironmentValues) throws {
        print("\(contents) - filename: \(environment.outputDirectory.appendingPathComponent(to))")
    }
}
```

07:24 That looks good. Now, let's actually write some contents to the given path:

```swift
struct Write: BuiltinRule, Rule {
    var contents: Node
    var to: String // relative path
    
    func run(environment: EnvironmentValues) throws {
        var result = ""
        contents.write(to: &result)
        let dest = environment.outputDirectory.appendingPathComponent(to)
        try result.write(to: dest, atomically: false, encoding: .utf8)
    }
}
```

## Custom Keys

08:22 Our environment has a single, hardcoded property. It'd be cool if we could also define custom variables on the environment, e.g. a title:

```swift
struct Index: Rule {
    var body: some Rule {
        Write(contents: html {
            HTML.body {
                h1 { "Hello, World!" }
            }
        }, to: "index.html")
    }
}

struct MySite: Rule {
    var body: some Rule {
        Index()
            .environment(\.title, "objc.io")
    }
}
```

09:52 The first thing we need for that is the ability to define custom `EnvironmentKey`s. This protocol defines the type of value we want to add to the environment, and it provides a default value:

```swift
protocol EnvironmentKey {
    associatedtype Value
    static var defaultValue: Value { get }
}
```

10:16 Next, we need to store keys and values in the environment. SwiftUI uses a public subscript on `EnvironmentValues` to read and write values in a private dictionary. The dictionary stores each key wrapped in an `ObjectIdentifier`, and it stores each value as `Any`. In the subscript, we try to cast the value to the expected type. We fall back to the key's default value if the cast fails:

```swift
struct EnvironmentValues {
    var outputDirectory: URL
    private var customValues: [ObjectIdentifier:Any] = [:]

    init(outputDirectory: URL) {
        self.outputDirectory = outputDirectory
    }
    
    subscript<Key: EnvironmentKey>(key: Key.Type) -> Key.Value {
        get {
            (customValues[ObjectIdentifier(key)] as? Key.Value) ?? Key.defaultValue
        }
        set {
            customValues[ObjectIdentifier(key)] = newValue
        }
    }
}
```

12:52 We create a custom key for storing a title in the environment. We also define a computed property using the subscript. The latter gives us a key path from `EnvironmentValues` to the title:

```swift
enum TitleKey: EnvironmentKey {
    static let defaultValue: String = "My Site"
}

extension EnvironmentValues {
    var title: String {
        get { self[TitleKey.self] }
        set { self[TitleKey.self] = newValue }
    }
}
```

## Writing to the Environment

13:43 Next, we write a modifier that sets a value on the environment. This modifier is a built-in rule whose `run` method first updates the environment and then passes the modified environment to the `Rule` it wraps:

```swift
struct EnvironmentWritingModifier<Content: Rule>: Rule, BuiltinRule {
    var content: Content
    var modify: (inout EnvironmentValues) -> ()
    
    func run(environment: EnvironmentValues) throws {
        var copy = environment
        modify(&copy)
        try AnyBuiltinRule(content).run(environment: copy)
    }
}
```

16:41 To apply this modifier, we extend `Rule` with a method that takes a key path to an environment value:

```swift
extension Rule {
    func environment<Value>(_ keyPath: WritableKeyPath<EnvironmentValues, Value>, _ value: Value) -> some Rule {
        EnvironmentWritingModifier(content: self) { env in
            env[keyPath: keyPath] = value
        }
    }
}
```

18:16 When we try printing out the environment in the `Write` rule, we see the custom value stored:

```swift
struct Write: BuiltinRule, Rule {
    var contents: Node
    var to: String // relative path
    
    func run(environment: EnvironmentValues) throws {
        print(environment)
        // ...
    }
}

/*
EnvironmentValues(outputDirectory: file:///Users/chris/Downloads/out/, 
    customValues: [ObjectIdentifier(0x0000001000e4430): "objc.io"])
*/
```

## Reading from the Environment

18:47 To use the title, we need to add a rule that can read a specific value from the environment.

19:18 Taking inspiration from `GeometryReader`, an `EnvironmentReader` rule passes a value for a given key path into a closure. This closure uses the environment value to produce another rule:

```swift
struct EnvironmentReader<Value, Content: Rule>: Rule, BuiltinRule {
    var keyPath: KeyPath<EnvironmentValues, Value>
    var content: (Value) -> Content
    
    func run(environment: EnvironmentValues) throws {
        let value = environment[keyPath: keyPath]
        try AnyBuiltinRule(content(value)).run(environment: environment)
    }
}
```

20:20 In the `Index` rule, we can now read the title from the environment and include it in the output:

```swift
struct Index: Rule {
    var body: some Rule {
        EnvironmentReader(keyPath: \.title) { title in
            Write(contents: html {
                HTML.body {
                    h1 { title }
                }
            }, to: "index.html")

        }
    }
}
```

20:55 We're able to pass values down to every rule using the environment. And each rule could override or modify a value — for example, the blog section of our site could append a post title to the website title.

21:23 Coming up in this series, we'll look into templates, and we'll work on the composition of rules by implementing rule builders.
