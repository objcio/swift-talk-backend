00:06 This week, we're adding support for templates to our SwiftUI-based static site generator. From a user’s perspective, the goal is to apply a template somewhere in our tree and have all child nodes inherit it. It should also be possible to apply multiple, nested templates — for example, a blog post might use a `BlogPostTemplate` while being part of a `BlogSectionTemplate`, and the whole thing might be wrapped in a `HomePageTemplate`. Let's first focus on making a basic version work, and then we can see how to refine it for the features we want. 

00:52 To begin, we install the [Swim](https://github.com/robb/Swim) package, which provides a library for building HTML trees, similar to [something](https://talk.objc.io/collections/template-language) we’ve built before, but better maintained and open source. We then add a convenience initializer to the `Write` rule that accepts a `Node` — Swim's representation of an HTML tree. Inside the initializer, we call the node's `write` method to render a string, which can be passed to our existing initializer:

```swift
extension Write {
    init(name: String = "index.html", node: Node) {
        var out = ""
        node.write(to: &out)
        self.init(name: name, out)
    }
}
```

03:01 We write a sample node for our index page using `@NodeBuilder`, which employs a syntax that feels very familiar to those used to writing both SwiftUI and HTML:

```swift
@NodeBuilder var indexNode: Node {
    html {
        head {
            title {
                "My homepage"
            }
        }
        body {
            h1 { "Hello, world!" }
            h2 { "Subtitle" }
        }
    }
}

// ...

struct MySite: Rule {
    // ...
    var body: some View {
        VStack(alignment: .leading) {
            Read("index.md") { data in
                Write(node: indexNode)
            }
            // ...
        }
        // ...
    }
}
```

03:51 When we run this, we see the HTML structure written to the `index.html` file. Next, we can start outlining the API we want for templates.

## Templates

04:25 In this context, a template essentially takes a node and wraps it in more HTML. So, it could be a struct with a `run` method that takes a `Node` and returns a new `Node`. And if other input or configuration is needed for a certain template, we can define additional properties on the struct.

To keep our project manageable, we first extract some core components to separate files, such as `FileObserver`, `Rule`, `Read`, and `Write`.

07:19 Now, let's write our homepage template as a struct with a `run` method. By marking the method with `@NodeBuilder`, we can move the sample node from before into this method, replacing the "Hello, world" headings with the content node passed into the method:

```swift
struct HomepageTemplate {
    @NodeBuilder func run(content: Node) -> Node {
        html {
            head {
                title {
                    "My homepage"
                }
            }
            body {
                content
            }
        }
    }
}
```

09:29 A blog post might use a template that wraps the post's content in a node with a header:

```swift
struct BlogPostTemplate {
    @NodeBuilder func run(content: Node) -> Node {
        h2 {
            "Blog"
        }
        content
    }
}
```

10:13 Based on these examples, we can define a `Template` protocol. By marking the protocol's `run` method with `@NodeBuilder`, conforming types can omit the attribute:

```swift
protocol Template {
    @NodeBuilder func run(content: Node) -> Node
}

struct HomepageTemplate: Template {
    func run(content: Node) -> Node {
        html {
            head {
                title {
                    "My homepage"
                }
            }
            body {
                content
            }
        }
    }
}

struct BlogPostTemplate: Template {
    func run(content: Node) -> Node {
        h2 {
            "Blog"
        }
        content
    }
}
```

11:13 We tweak the `Write` initializer so that we can use trailing closure syntax when constructing one of these rules:

```swift
extension Write {
    init(name: String = "index.html", @NodeBuilder node: () -> Node) {
        var out = ""
        node().write(to: &out)
        self.init(name: name, out)
    }
}
```

12:20 Now, in `MySite`, we can construct a `Write` rule with a node builder that provides content for the homepage template:

```swift
struct MySite: Rule {
    // ...
    var body: some View {
        VStack(alignment: .leading) {
            Read("index.md") { data in
                Write {
                    p { "My Homepage" }
                }
            }
            // ...
        }
        // ...
    }
}
```

13:31 Then we want to apply the homepage template on the entire `VStack`, and the blog template on the `Blog` rule inside the stack view:

```swift
struct MySite: Rule {
    // ...
    var body: some View {
        VStack(alignment: .leading) {
            Read("index.md") { data in
                WriteNode {
                    p { "My Homepage" }
                }
            }
            WriteNode { "About this site" }
                .outputDir("about")
            Blog()
                .inputDir("posts")
                .outputDir("posts")
                .apply(BlogPostTemplate())

        }
        .environment(\.inputDir, inputDir)
        .environment(\.outputDir, outputDir)
        .apply(HomepageTemplate())
        .toolbar {
            Button("Open Output Dir") {
                NSWorkspace.shared.open(outputDir)
            }
        }
    }
}
```

14:17 To make this compile, we'll extend `View` with an `apply` method, which sticks the given template into the environment. But because we're applying multiple templates at once, we need to work with an array:

```swift
extension EnvironmentValues {
    @Entry var templates: [any Template] = []
}
```

15:45 In the `apply` method, we call `transformEnvironment` to append a new element to the environment's array of templates:

```swift
extension Rule {
    func apply(_ template: any Template) -> some View {
        self.transformEnvironment(\.templates) { arr in
            arr.append(template)
        }
    }
}
```

16:21 We can also add a helper to reset the templates when needed:

```swift
extension Rule {
    func resetTemplates() -> some View {
        self.environment(\.templates, [])
    }
}
```

16:36 To actually apply the templates, we create a `WriteNode` rule. This retrieves the templates from the environment, applies them in order, and wraps a `Write` rule to render the resulting node to a file:

```swift
struct WriteNode: View {
    @Environment(\.templates) private var templates
    var name: String
    var node: Node

    init(name: String = "index.html", @NodeBuilder node: () -> Node) {
        self.name = name
        self.node = node()
    }

    var outputString: String {
        var out = ""
        outputNode.write(to: &out)
        return out
    }

    var body: some View {
        Write(name: name, outputString)
    }
}
```

18:24 Templates are appended to the array the deeper we go into the view hierarchy. This means that to render the templates, we have to start with the last one and work our way back. For this, we can first reverse the templates array and then reduce it to render each template and feed the result into the next template:

```swift
struct WriteNode: View {
    @Environment(\.templates) private var templates
    var name: String
    var node: Node

    init(name: String = "index.html", @NodeBuilder node: () -> Node) {
        self.name = name
        self.node = node()
    }

    var outputString: String {
        let outputNode = templates.reversed().reduce(node) { result, template in
            template.run(content: result)
        }
        var out = ""
        outputNode.write(to: &out)
        return out
    }

    var body: some View {
        Write(name: name, outputString)
    }
}
```

21:11 After we update our example page to use `WriteNode` instead of `Write`, we confirm that the sample paragraph is rendered inside the homepage template:

```swift
struct MySite: Rule {
    // ...
    var body: some View {
        VStack(alignment: .leading) {
            Read("index.md") { data in
                WriteNode {
                    p { "My Homepage" }
                }
            }
            WriteNode { "About this site" }
                .outputDir("about")
            Blog()
                .inputDir("posts")
                .outputDir("posts")
                .apply(BlogPostTemplate())
                .environment(\.pageTitle, "Blog")
        }
        .environment(\.inputDir, inputDir)
        .environment(\.outputDir, outputDir)
        .apply(HomepageTemplate())
        // ...
    }
}
```

21:35 It's easy to update the `Blog` and `Blogpost` rules to also pick up the templates from the environment — we just have to use `WriteNode` instead of `Write`:

```swift
struct Blogpost: Rule {
    var path: String
    var body: some View {
        Read(path) { data in
            WriteNode {
                String(decoding: data!, as: UTF8.self)
            }
            .outputDir((path as NSString).deletingPathExtension)
        }
    }
}

struct Blog: Rule {
    @State var titles: [String] = []

    var body: some View {
        ReadDir() { files in
            Text(titles.joined(separator: ", "))
            WriteNode {
                titles.joined(separator: "<br>") // todo: angle brackets are escaped by Swim
            }
            ForEach(files, id: \.self) { file in
                Blogpost(path: file)
            }
        }
        .onPreferenceChange(BlogpostTitleKey.self) {
            titles = $0
        }
    }
}
```

## Page Title

23:27 It'd be cool to support page-specific metadata like a title. This is tricky because the template is set at the root of the tree, but the title might be known only deeper in the hierarchy.

24:05 Preferences don’t work well here because templates are rendered at a leaf node. So, in this case, it makes more sense to use the environment to pass the title down and resolve it at the time of rendering. We can't read from the environment in a template, but we can pass the environment values into the `run` method:

```swift
protocol Template {
    @NodeBuilder func run(content: Node, environment: EnvironmentValues) -> Node
}

struct HomepageTemplate: Template {
    func run(content: Node, environment: EnvironmentValues) -> Node {
        html {
            head {
                title {
                    environment.pageTitle
                }
            }
            body {
                content
            }
        }
    }
}
```

25:06 In `WriteNode`, we read the entire environment and pass it to `run`:

```swift
struct WriteNode: View {
    @Environment(\.templates) private var templates
    @Environment(\.self) private var env
    var name: String
    var node: Node

    // ...

    var outputString: String {
        let outputNode = templates.reversed().reduce(node) { result, template in
            template.run(content: result, environment: env)
        }
        var out = ""
        outputNode.write(to: &out)
        return out
    }

    // ...
}
```

25:20 We add the page title entry to `EnvironmentValues`:

```swift
extension EnvironmentValues {
    @Entry var templates: [any Template] = []
    @Entry var pageTitle: String = "My Site"
}
```

25:55 This renders the default "My Site" title to every page, unless we override it for specific sections or pages:

```swift
// ...
Blog()
    .inputDir("posts")
    .outputDir("posts")
    .apply(BlogPostTemplate())
    .environment(\.pageTitle, "Blog")
// ...
```

26:56 Even though using environment values for templates feels slightly unintuitive, it behaves consistently. It's like how SwiftUI would treat a call of `.foregroundColor(.blue)` — the actual value is resolved at the point of drawing, and not when it's declared.

## Conclusion

27:40 We now have a good foundation for building a static site, and hopefully it demonstrates a cool and interesting — or perhaps horrible — way to use the infrastructure of SwiftUI. For further development, we could consider decoupling it from Swim if we wanted to do other things than render HTML — e.g. render a JSON sitemap — but we'll leave it at this for now.
