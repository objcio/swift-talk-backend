00:06 Last week, we added file observation to our SwiftUI-based static site generator, but we can't observe directories yet, which would allow us to iterate over files to dynamically add and remove output files. We can reuse a lot of our GCD-based observation logic and adapt it to observe directories.

## Making FileObserver Generic

00:33 Currently, we store the contents of a read file as `Data?`:

```swift
@Observable @MainActor class FileObserver {
    var fileURL: URL? = nil {
        didSet {
            observe()
        }
    }
    var contents: Data? = nil
    var dispatchSource: DispatchSourceFileSystemObject? = nil

    // ...
}
```

00:47 To observe both files and directories, we want to make the observer generic so that it can work with any kind of content type. Instead of hardcoding the read operation in the observer, we pass in a closure from the outside, and we rename the existing `read` method to `reload`:

```swift
@Observable @MainActor class FileObserver<Content> {
    var fileURL: URL? = nil {
        didSet {
            observe()
        }
    }
    var contents: Content? = nil
    var read: (URL) -> Content?
    var dispatchSource: DispatchSourceFileSystemObject? = nil

    init(read: @escaping (URL) -> Content?) {
        self.read = read
    }

    func observe() {
        cancel()
        let fd = open(self.fileURL!.path(percentEncoded: false), O_EVTONLY)
        let obj = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: .all, queue: .main)
        obj.setEventHandler { [weak self] in
            self?.handle(event: obj.data)
        }
        obj.setCancelHandler {
            close(fd)
        }
        reload()
        obj.resume()
        dispatchSource = obj
    }

    func cancel() {
        dispatchSource?.cancel()
        dispatchSource = nil
    }

    func handle(event: DispatchSource.FileSystemEvent) {
        if event.contains(.write) {
            reload()
        } else if event.contains(.delete) {
            observe()
        } else if event.contains(.attrib) {
            // nothing
        } else {
            print("Unhandled", event.pretty)
        }
    }

    func reload() {
        guard let url = fileURL else {
            contents = nil
            return
        }

        self.contents = read(url)
    }
}
```

01:54 From `Read`, we pass in a closure that reads the contents of a file:

```swift
struct Read<Nested: View>: View {
    @Environment(\.inputDir) private var inputDir
    @State private var observer = FileObserver { url in
        try? Data(contentsOf: url)
    }
    // ...
}
```

02:17 When we run the app and edit an input file, we can see the number of bytes written changing, which means everything still works as it did before.

## Adding a ReadDir View

02:50 Now we can copy `Read` and adapt it into a version that can read a directory's contents. We use the same observer, but we give it a different closure. If the given URL is invalid or if it doesn't point to a directory, we return `nil`. Otherwise, we return an array of filenames:

```swift
struct ReadDir<Nested: View>: View {
    @Environment(\.inputDir) private var inputDir
    @State private var observer = FileObserver<[String]> { url in
        let fm = FileManager.default
        var isDirectory: ObjCBool = false
        let path = url.path(percentEncoded: false)
        guard fm.fileExists(atPath: path, isDirectory: &isDirectory), isDirectory.boolValue else {
            return nil
        }
        return try? fm.contentsOfDirectory(atPath: path)
    }
    // ...
}
```

06:05 We update the `nested` closure to accept an array of strings. In the body view, we set the input directory as the observer's `fileURL`, and we pass the observer's contents to the nested view:

```swift
struct ReadDir<Nested: View>: View {
    @Environment(\.inputDir) private var inputDir
    @State private var observer = FileObserver<[String]> { url in
        // ...
    }
    var nested: ([String]) -> Nested

    init(@ViewBuilder nested: @escaping ([String]) -> Nested) {
        self.nested = nested
    }

    var body: some View {
        Text("Reading directory \(inputDir)")
            .onChange(of: inputDir, initial: true) {
                observer.fileURL = inputDir
            }
        if let files = observer.contents {
            nested(files)
        }
    }
}
```

07:33 In our sample site, we want to add a new `ReadDir` rule to read files from the "posts" subfolder in our input directory. `ReadDir` doesn't have a path parameter, so instead we use environment values to specify the input and output directories:

```swift
struct MySite: Rule {
    // ...
    var body: some View {
        VStack(alignment: .leading) {
            Read("index.md") { data in
                Write(data: data!)
            }
            Write("About this site")
                .outputDir("about")
            ReadDir() { files in

            }
            .inputDir("posts")
            .outputDir("posts")

        }
        // ...
    }
}
```

08:09 We already implemented the `outputDir` helper, so let's add the `inputDir` helper:

```swift
extension View {
    func outputDir(_ name: String) -> some View {
        transformEnvironment(\.outputDir) { url in
            url.append(path: name)
        }
    }

    func inputDir(_ name: String) -> some View {
        transformEnvironment(\.inputDir) { url in
            url.append(path: name)
        }
    }
}
```

08:44 We can now iterate over the array of files. The `ForEach` handles diffing for us, so only added or removed files will trigger changes:

```swift
struct MySite: Rule {
    // ...
    var body: some View {
        VStack(alignment: .leading) {
            Read("index.md") { data in
                Write(data: data!)
            }
            Write("About this site")
                .outputDir("about")
            ReadDir() { files in
                ForEach(files, id: \.self) { file in
                    Text(file)
                }
            }
            .inputDir("posts")
            .outputDir("posts")

        }
        // ...
    }
}
```

09:22 To prevent crashing when the input directory doesn't exist, we have to add a check before passing the file descriptor to `makeFileSystemObjectSource`:

```swift
@Observable @MainActor class FileObserver<Content> {
    // ...
    func observe() {
        cancel()
        let fd = open(self.fileURL!.path(percentEncoded: false), O_EVTONLY)
        guard fd != -1 else { return }
        let obj = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: .all, queue: .main)
        obj.setEventHandler { [weak self] in
            self?.handle(event: obj.data)
        }
        obj.setCancelHandler {
            close(fd)
        }
        reload()
        obj.resume()
        dispatchSource = obj
    }
    // ...
}

```

09:47 We test the directory observation by creating and removing Markdown files in the "posts" directory; output files show up and disappear as expected.

## Writing Blog Posts

10:12 We can extract the logic for each post to a separate `BlogPost` rule:

```swift
struct MySite: Rule {
    // ...
    var body: some View {
        VStack(alignment: .leading) {
            Read("index.md") { data in
                Write(data: data!)
            }
            Write("About this site")
                .outputDir("about")
            ReadDir() { files in
                ForEach(files, id: \.self) { file in
                    Blogpost(path: file)
                }
            }
            .inputDir("posts")
            .outputDir("posts")

        }
        // ...
    }
}
```

10:42 This rule reads the blog post file and writes its contents to an `index.html` file in an output directory named after the post's input filename, without the extension:

```swift
struct Blogpost: Rule {
    var path: String

    var body: some View {
        Read(path) { data in
            Write(data: data!)
                .outputDir((path as NSString).deletingPathExtension)
        }
    }
}
```

11:55 Running this, we verify that the output folder contains a subfolder per post, with each one containing an `index.html` file with the post's contents. As we add, delete, or edit input files, the corresponding output gets regenerated.

## Propagating Posts with a Preference

13:44 What's cool about using SwiftUI for our infrastructure is that we can now use a preference to propagate up all the blog post's titles — or for now, just the file names — and use them in a blog index file. We write a preference key that appends the file names to an array:

```swift
struct BlogpostTitleKey: PreferenceKey {
    static var defaultValue: [String] = []
    static func reduce(value: inout [String], nextValue: () -> [String]) {
        value.append(contentsOf: nextValue())
    }
}
```

14:12 In `Blogpost`, we set the post's path as the preference value:

```swift
struct Blogpost: Rule {
    var path: String
    var body: some View {
        Read(path) { data in
            Write(data: data!)
                .outputDir((path as NSString).deletingPathExtension)
        }
        .preference(key: BlogpostTitleKey.self , value: [path])
    }
}
```

14:36 We pull the `ReadDir` rule out of `MySite` and turn it into a separate `Blog` rule. In it, we observe changes to the preference, and we store the array of blog titles in a state property. Finally, we write them into an index file:

```swift
struct Blog: Rule {
    @State var titles: [String] = []

    var body: some View {
        ReadDir() { files in
            Text(titles.joined(separator: ", "))
            Write(titles.joined(separator: "<br>"))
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

16:08 We add `Blog` to `MySite`, which is where we still define the input and output directories for the blog posts:

```swift
struct MySite: Rule {
    @State var outputDir: URL = .temporaryDirectory.appending(path: "static_site")
    @State var inputDir: URL = {
        // ...
    }()

    var body: some View {
        VStack(alignment: .leading) {
            Read("index.md") { data in
                Write(data: data!)
            }
            Write("About this site")
                .outputDir("about")
            Blog()
                .inputDir("posts")
                .outputDir("posts")

        }
        .environment(\.inputDir, inputDir)
        .environment(\.outputDir, outputDir)
        .toolbar {
            Button("Open Output Dir") {
                NSWorkspace.shared.open(outputDir)
            }
        }
    }
}
```

## Fixing Issues

17:06 Something weird is going on, because we're not seeing all the blog posts written to the output directory. This has to do with the structure of our views and our usage of `onPreferenceChange`. We call this method on a `ReadDir` rule, whose body actually consists of two views — a `Text` view and a conditional nested view. If we apply `.onPreferenceChange` to a list of views, SwiftUI may not merge the preference values as expected. We fix this by wrapping everything in a `VStack` to ensure a stable container:

```swift
struct ReadDir<Nested: View>: View {
    // ...

    var body: some View {
        VStack {
            Text("Reading directory \(inputDir)")
                .onChange(of: inputDir, initial: true) {
                    observer.fileURL = inputDir
                }
            if let files = observer.contents {
                nested(files)
            }
        }
    }
}
```

18:41 The same issue occurs with the `Read` rule, so we also wrap its subviews in a `VStack`:

```swift
struct Read<Nested: View>: View {
    // ...

    var body: some View {
        VStack {
            let url = inputDir.appending(path: path)
            Text("Reading \(path)")
                .onChange(of: url, initial: true) {
                    observer.fileURL = url
                }
            if let data = observer.contents {
                nested(data)
            }
        }
    }
}
```

19:15 With that change, we see all filenames collected and written to the index page. Adding or removing files updates the list correctly.

20:05 Using preferences demonstrates how we leverage any SwiftUI feature for our static site generation. We could also fetch content from Core Data or SQLite. Or, we could generate shareable images for our blog posts using `ImageRenderer`.

20:34 One limitation to consider is memory usage. If we have thousands of blog posts — or worse, thousands of images — everything loads into memory at once. We can think about strategies for improvement next time.
