00:06 Today we'll teach you all about the new tabs in Safari. Just kidding — that topic seems too difficult for us to explore. Instead, we'll continue working on our static site generator by implementing a result builder, which will let us compose rules. And when we can have multiple rules side by side, we'll be better equipped to test the environment we built last time.

## RuleBuilder

01:02 We want to be able to add an archive page to our site, next to the index page:

```swift
struct MySite: Rule {
    var body: some Rule {
        Index()
            .environment(\.title, "objc.io")
        Archive()
    }
}

struct Archive: Rule {
    var body: some Rule {
        EnvironmentReader(keyPath: \.title) { title in
            Write(contents: html {
                HTML.body {
                    h1 { title }
                    h2 { "Archive" }
                }
            }, to: "archive.html")
        }
    }
}
```

01:40 To use a statement like the one above — where we return multiple, adjacent rules — we need a result builder for rules. We write `RuleBuilder` as an enum without any cases so that we have a namespace for the static methods required for a result builder:

```swift
@resultBuilder
enum RuleBuilder { }
```

02:12 We mark the `body` property of the rule protocol with `@RuleBuilder`. This turns every rule's `body` into an implicit rule builder:

```swift
protocol Rule {
    associatedtype Body: Rule
    @RuleBuilder var body: Body { get }
}
```

02:29 To make a result builder work, we need to implement various overloads of the `buildBlock` method. Since we're working with generic elements of type `Rule`, we can't use a variadic parameter to implement a method that takes any number of elements. Instead, we need to write an overload for each number of elements we want to support, starting with an overload of `buildBlock` that takes a single rule:

```swift
extension RuleBuilder {
    static func buildBlock<R0: Rule>(_ r0: R0) -> some Rule {
        r0
    }
}
```

03:49 We also write a method that takes a pair of rules:

```swift
extension RuleBuilder {
    static func buildBlock<R0: Rule>(_ r0: R0) -> some Rule {
        r0
    }
    
    static func buildBlock<R0: Rule, R1: Rule>(_ r0: R0, _ r1: R1) -> some Rule {
        Pair(r0, r1)
    }
}
```

This method also needs to return a `Rule`, so we create a built-in rule that wraps a pair of rules. In the `run` method of `Pair`, we run both wrapped rules:

```swift
struct Pair<A, B> {
    var left: A
    var right: B
    
    init(_ left: A, _ right: B) {
        self.left = left
        self.right = right
    }
}

extension Pair: BuiltinRule, Rule where A: Rule, B: Rule {
    func run(environment: EnvironmentValues) throws {
        try AnyBuiltinRule(left).run(environment: environment)
        try AnyBuiltinRule(right).run(environment: environment)
    }
}
```

06:02 The compiler shows an error in the extension where we conformed `Never` to `Rule`. There, we throw a fatal error in the `body` property, which is equivalent to passing a `Never` block to the `RuleBuilder`:

```swift
extension Never: Rule {
    var body: Never {
        fatalError()
    }
}
```

For this to work, we have to tell `RuleBuilder` how to handle `Never`, which means adding an overload of `buildBlock` that takes a `Never`. This overload will never be executed, so we also don't have to do anything to make it compile:

```swift
extension RuleBuilder {
    static func buildBlock(_ r0: Never) -> Never { }
}
```

07:21 When we now run the code, both `index.html` and `archive.html` are generated. So multiple rules are being executed successfully, but the generated archive page doesn't use the correct title, because the environment is applied to the `Index` rule alone:

```swift
struct MySite: Rule {
    var body: some Rule {
        Index()
            .environment(\.title, "objc.io")
        Archive()
    }
}
```

08:10 This is easily fixed by removing the `environment` call from the `Index` rule and instead applying it to the entire site:

```swift
struct MySite: Rule {
    var body: some Rule {
        Index()
        Archive()
    }
}

// ...

try MySite()
    .environment(\.title, "objc.io")
    .execute(outputDirectory: outputDirectory)
```

## Subdirectories

08:27 Next, let's say the `Archive` rule generates a blog archive with several pages. It'd make sense to let this rule output files to a subdirectory, e.g. `archive`:

```swift
struct Archive: Rule {
    var body: some Rule {
        EnvironmentReader(keyPath: \.title) { title in
            Write(contents: html {
                HTML.body {
                    h1 { title }
                    h2 { "Archive" }
                }
            }, to: "archive/index.html")
        }
    }
}
```

08:52 When we run this, we get a crash because the `archive` folder doesn't exist. This needs to be fixed in the `Write` rule — before writing contents to the file, we first try creating the destination file's parent directory. We can ignore the possible error thrown by `createDirectory`, because it would only mean the directory already exists:

```swift
struct Write: BuiltinRule, Rule {
    var contents: Node
    var to: String // relative path
    
    func run(environment: EnvironmentValues) throws {
        print(environment)
        var result = ""
        contents.write(to: &result)
        let dest = environment.outputDirectory.appendingPathComponent(to)
        let dir = dest.deletingLastPathComponent()
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try result.write(to: dest, atomically: false, encoding: .utf8)
    }
}
```

09:55 It'd be cool if we could specify a directory for the `Archive` rule, and if nested rules inside `Archive` would output to relative paths within that directory. This would make it possible to have multiple blogs in the same website, each outputting to their own directory:

```swift
struct Archive: Rule {
    var body: some Rule {
        EnvironmentReader(keyPath: \.title) { title in
            Write(contents: html {
                HTML.body {
                    h1 { title }
                    h2 { "Archive" }
                }
            }, to: "index.html")
        }
    }
}

struct MySite: Rule {
    var body: some Rule {
        Index()
        Archive()
            .outputPath("archive")
    }
}
```

11:04 To make this work, we have to append the path component to the output directory defined in the environment. We write an `outputPath` helper on `Rule` that uses the `EnvironmentWritingModifier` from last week to modify the `outputDirectory` property of the environment:

```swift
extension Rule {
    func environment<Value>(_ keyPath: WritableKeyPath<EnvironmentValues, Value>, _ value: Value) -> some Rule {
        EnvironmentWritingModifier(content: self) { env in
            env[keyPath: keyPath] = value
        }
    }
    
    func outputPath(_ path: String) -> some Rule {
        EnvironmentWritingModifier(content: self, modify: { values in
            values.outputDirectory.appendPathComponent(path)
        })
    }
}
```

12:01 We can use this helper at any place in our tree of rules to easily change where the files of the given subtree go. We could, for example, generate the entire site inside a custom build folder:

```swift
try MySite()
    .environment(\.title, "objc.io")
    .outputPath("build")
    .execute(outputDirectory: outputDirectory)
```

12:31 The reason we can't use the `environment` helper to override the path is that it only lets us set a new value. Instead, we need to create an `EnvironmentWritingModifier` because we want to append a component to the existing `outputDirectory` value.

## Next

13:11 What's missing for a blog section is a `ForEach` rule, which would give us the ability to loop over Markdown files to generate output.

13:29 And another thing we still have to tackle is adding some kind of template support, which would prevent us from having to write out the same HTML tree for similar pages.
