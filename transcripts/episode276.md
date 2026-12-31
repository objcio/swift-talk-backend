00:06 Today we'll add the ability to iterate over a sequence of inputs, such as Markdown files, to generate pages. For this, we need to extend `RuleBuilder` to support for loops. And we'll also add templates to our static site generator.

## For Loop

00:34 Ideally, the following is how we'd like to define and incorporate a `Blog` rule. Eventually, we'll probably need a `Post` struct, but for now, we can just loop over simple string values instead:

```swift
struct Blog: Rule {
    var body: some Rule {
        for post in ["one", "two", "three"] {
            Write(contents: .text(post), to: "\(post).html")
        }
    }
}

struct MySite: Rule {
    var body: some Rule {
        Index()
        Archive()
            .outputPath("archive")
        Blog()
            .outputPath("blog")
    }
}
```

01:36 For this to work, we need to extend `RuleBuilder` to take a set of three rules and to support for loops. In SwiftUI, the `ForEach` view mostly handles iterating over values, but in this case, we can work with a for loop directly by implementing a special result builder method.

02:17 In `RuleBuilder`, we first add a `buildBlock` method that takes three elements. We implement this method by nesting two `Pair`s:

```swift
@resultBuilder
enum RuleBuilder { }

// ...

extension RuleBuilder {
    // ...
    
    static func buildBlock<R0: Rule>(_ r0: R0) -> some Rule {
        r0
    }
    
    static func buildBlock<R0: Rule, R1: Rule>(_ r0: R0, _ r1: R1) -> some Rule {
        Pair(r0, r1)
    }
    
    static func buildBlock<R0: Rule, R1: Rule, R2: Rule>(_ r0: R0, _ r1: R1, _ r2: R2) -> some Rule {
        Pair(r0, Pair(r1, r2))
    }
}
```

02:52 Next, we can make `RuleBuilder` support for loops by implementing the `buildArray` method. This method receives an array of `Rule`s, and it needs to return a single `Rule`. One way of achieving this is by conditionally conforming `Array` to `Rule` if the array's `Element` type conforms to `Rule`. With this conformance, we can simply return the array itself:

```swift
extension RuleBuilder {
    // ...
    
    static func buildArray<R: Rule>(_ rules: [R]) -> some Rule {
        rules
    }
}
```

04:09 To conform `Array` to `Rule`, or rather `BuiltinRule`, we run each element of the array:

```swift
extension Array: BuiltinRule, Rule where Element: Rule {
    func run(environment: EnvironmentValues) throws {
        for rule in self {
            try AnyBuiltinRule(rule).run(environment: environment)
        }
    }
    
    var body: Never {
        fatalError()
    }
}
```

We also need to add a `body` property of type `Never` to satisfy the compiler.

05:17 As an alternative to extending `Array`, we could create a specific wrapper type, and it'd basically do the same thing as the `Array` extension:

```swift
struct ForEach<R>: Rule {
    let rules: [R]
    // ...
}
```

06:00 In SwiftUI, we use a `ForEach` view — instead of conforming `Array` to `View` — because it stores more information for the system to identify each view. This is needed to establish each view's lifetime, and to avoid unnecessary rerenders of views that don't change between view tree rebuilds. Our site generator always rebuilds the entire site anyway, so we don't have to worry about that kind of optimization.

## Templates

06:47 Next, we should think about templates, because there's a lot of duplication in our rules. We're currently constructing a complete HTML structure in each rule:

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
```

07:14 Ideally, we could define a main template for the entire site, as well as nested templates for the archive and the blog:

```swift
try MySite()
    .environment(\.title, "objc.io")
    .wrap(SiteTemplate())
    .execute(outputDirectory: outputDirectory)

struct SiteTemplate: Template {
    // ...
}
```

07:42 The `Template` protocol describes a type that can take a content node and wrap it in some other node. As we explored this idea, we found out that we almost always need the environment at this step — for example, to insert the website title or a footer into the template:

```swift
protocol Template {
    func apply(environment: EnvironmentValues, content: Node) -> Node
}
```

08:53 We want to nest templates so that we can apply an overall template to the entire site and a more specific template to the blog section. The result of rendering the inner blog template will be used as the content of the outer site template.

09:13 We define a key and a computed property to store the applied templates as an array in the environment:

```swift
enum TemplateKey: EnvironmentKey {
    static var defaultValue: [Template] = []
}

extension EnvironmentValues {
    var template: [Template] {
        get { self[TemplateKey.self] }
        set { self[TemplateKey.self] = newValue }
    }
}
```

10:11 And we write a helper method, `wrap`, to wrap a rule in a template. This is where we add the template to the environment:

```swift
extension Rule {
    func wrap<T: Template>(_ t: T) -> some Rule {
        EnvironmentWritingModifier(content: self, modify: { values in
            values.template.append(t)
        })
    }
}
```

10:53 We append each template to the environment's template array, so when we apply the templates in the `Write` rule, we'll need to reverse this array to work our way back from the innermost to the outermost template. While looping over the reversed array, we apply each template and reassign the result to `c`:

```swift
struct Write: BuiltinRule, Rule {
    var contents: Node
    var to: String // relative path
    
    func run(environment: EnvironmentValues) throws {
        var c = contents
        for t in environment.template.reversed() {
            c = t.apply(environment: environment, content: c)
        }
        var result = ""
        c.write(to: &result)
        let dest = environment.outputDirectory.appendingPathComponent(to)
        let dir = dest.deletingLastPathComponent()
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try result.write(to: dest, atomically: false, encoding: .utf8)
    }
}
```

14:05 We move the shared HTML structure from the `Index` and `Archive` rules into the site's template:

```swift
struct Index: Rule {
    var body: some Rule {
        Write(contents: h1 { "Homepage" }, to: "index.html")
    }
}

struct Archive: Rule {
    var body: some Rule {
        Write(contents: h1 { "Archive" }, to: "index.html")
    }
}

// ...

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

15:38 When we run this, the generated `index.html` file includes the expected structure, including the `head` element with the site's title:

```html
<html>
	<head>
		<title>
			objc.io
		</title>
	</head>
	<body>
		<h1>
			Homepage
		</h1>
	</body>
</html>
```

15:55 Next, we construct another template for the blog. We turn the `apply` method into a `NodeBuilder` so that we can build a single result from the separate header and content statements:

```swift
struct BlogTemplate: Template {
    @NodeBuilder func apply(environment: EnvironmentValues, content: Node) -> Node {
        h1 { "Blog" }
        content
    }
}

struct MySite: Rule {
    var body: some Rule {
        Index()
        Archive()
            .outputPath("archive")
        Blog()
            .outputPath("blog")
            .wrap(BlogTemplate())
    }
}
```

17:14 Inside the generated blog folder, we see each post's page includes the `head` and `body` elements from the site template, as well as the `h1` header from the blog template:

```html
<html>
	<head>
		<title>
			objc.io
		</title>
	</head>
	<body>
		<h1>
			Blog
		</h1>
		one
	</body>
</html>
```

## Conclusion

17:37 This simple infrastructure already allows us to build complicated sites: we can create various templates, we can reuse rules and assign different output folders to them, and it's easy to define general variables and override them using the environment.

17:58 The way we nest templates and only apply them when we write out the file has a cool benefit: values set deeply in the structure of our site can be used in the outermost template. For example, a blog post can modify the site title used in `SiteTemplate`:

```swift
struct Blog: Rule {
    var body: some Rule {
        for post in ["one", "two", "three"] {
            Write(contents: .text(post), to: "\(post).html")
                .environment(\.title, "Blog - \(post)")
        }
    }
}
```

```html
<html>
	<head>
		<title>
			Blog - one
		</title>
	</head>
	<body>
		<h1>
			Blog
		</h1>
		one
	</body>
</html>
```

19:25 Furthermore, the infrastructure doesn't impose any preconceived notions of what a site should be. Instead, we can create a website with any structure by defining our own rules.

20:31 We'll see whether we can extend this in another episode, or if it's time for a new topic.
