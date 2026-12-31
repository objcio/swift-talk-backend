00:06 Today, we're continuing work on our SwiftUI-based static site generator. In the previous session, we got basic reading and writing working. But it wasn't incremental yet; we were just generating the full static site at once. Now, we want to introduce incremental behavior. This means that when we read an input file — a Markdown file, a template partial, or a JSON file — we want to observe changes to that file and rewrite the output file. So, instead of reading the file directly inside the `body` of our `Read` view, we want to write an `Observable` class and use file observation APIs to keep track of changes.

## Creating a FileObserver

01:05 Let's begin with an observable class called `FileObserver`. It'll have a `url` property, which we make optional, because the URL we want to observe isn't yet known at the time we initialize the observer. We add an `observe` method, which we can call in the `didSet` of the `url` property:

```swift
import Observation

@Observable class FileObserver {
    var fileURL: URL? = nil {
        didSet {
            observe()
        }
    }

    init() { }

    func observe() {

    }
}
```

02:03 We'll store the read contents in an optional `Data?` property, and later we'll decide how to handle `nil` values:

```swift
@Observable class FileObserver {
    var fileURL: URL? = nil {
        didSet {
            observe()
        }
    }
    var contents: Data? = nil

    init() { }

    func observe() {

    }
}
```

02:26 In `observe`, we can consider using a few different APIs: Grand Central Dispatch (GCD), the `NSFilePresenter` API, or something more low level, like a Kqueue library. For our use case, GCD feels like the simplest and least invasive option. The `DispatchSourceFileSystemObject` observer provides `.write` and `.delete` events, which are all we care about. These will notify us when something in the file changes or when the file is replaced via an atomic write — which is a `.delete` event followed by a `.write` event.

03:46 We create this observer by calling the `DispatchSource.makeFileSystemObjectSource` function. We specify that the observer should operate on the main queue, and to enforce this, we add `@MainActor` to our class:

```swift
@Observable @MainActor class FileObserver {
    var fileURL: URL? = nil {
        didSet {
            observe()
        }
    }
    var contents: Data? = nil

    init() { }

    func observe() {
        let obj = DispatchSource.makeFileSystemObjectSource(fileDescriptor: /* ... */, eventMask: .all, queue: .main)

    }
}
```

04:36 We call `open` with the given URL's path to get a file descriptor, which we can pass to the function:

```swift
@Observable @MainActor class FileObserver {
    var fileURL: URL? = nil {
        didSet {
            observe()
        }
    }
    var contents: Data? = nil

    init() { }

    func observe() {
        let fd = open(self.fileURL!.path(percentEncoded: false), O_EVTONLY)
        let obj = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: .all, queue: .main)

    }
}
```

05:01 To start the observation, we have to call `resume` on it. And, to keep the observation alive, we have to store the observer object in a property. This will also allow us to cancel the observation later on — for example, when the URL changes:

```swift
@Observable @MainActor class FileObserver {
    var fileURL: URL? = nil {
        didSet {
            observe()
        }
    }
    var contents: Data? = nil
    var dispatchSource: DispatchSourceFileSystemObject? = nil

    init() { }

    func observe() {
        let fd = open(self.fileURL!.path(percentEncoded: false), O_EVTONLY)
        let obj = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: .all, queue: .main)

        obj.resume()
        dispatchSource = obj
    }
}
```

05:38 We then set an event handler to react to changes to the file, and a cancel handler to close the file:

```swift
@Observable @MainActor class FileObserver {
    var fileURL: URL? = nil {
        didSet {
            observe()
        }
    }
    var contents: Data? = nil
    var dispatchSource: DispatchSourceFileSystemObject? = nil

    init() { }

    func observe() {
        let fd = open(self.fileURL!.path(percentEncoded: false), O_EVTONLY)
        let obj = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: .all, queue: .main)
        obj.setEventHandler {
            print(obj.data)
        }
        obj.setCancelHandler {
            close(fd)
        }
        obj.resume()
        dispatchSource = obj
    }
}
```

06:13 Then, we add a `read` method in which we read the file and store its data in the `contents` property. This method is called in `observe`:

```swift
@Observable @MainActor class FileObserver {
    var fileURL: URL? = nil {
        didSet {
            observe()
        }
    }
    var contents: Data? = nil
    var dispatchSource: DispatchSourceFileSystemObject? = nil

    init() { }

    func observe() {
        let fd = open(self.fileURL!.path(percentEncoded: false), O_EVTONLY)
        let obj = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: .all, queue: .main)
        obj.setEventHandler { [weak self] in
            print(obj.data)
        }
        obj.setCancelHandler {
            close(fd)
        }
        read()
        obj.resume()
        dispatchSource = obj
    }

    func read() {
        guard let url = fileURL else {
            contents = nil
            return
        }

        do {
            self.contents = try Data(contentsOf: url)
        } catch {
            print("Error")
        }
    }
}
```

## Using the Observer in Read View

07:35 The next step is to use the file observer and to see what kind of events we're receiving. In the `Read` view, we initialize an observer in an `@State` property. We assign a URL to the observer in an `onChange(of:)`, so that it's reset whenever the file's relative path or the input directory URL changes:

```swift
struct Read<Nested: View>: View {
    @Environment(\.inputDir) private var inputDir
    @State private var observer = FileObserver()
    var path: String
    var nested: (Data?) -> Nested

    init(_ path: String, nested: @escaping (Data?) -> Nested) {
        self.path = path
        self.nested = nested
    }

    var body: some View {
        let url = inputDir.appending(path: path)
        Text("Reading \(path)")
            .onChange(of: url, initial: true) {
                observer.fileURL = url
            }
        // ...
    }
}
```

09:50 We set the `initial` parameter to `true` so that the observer's file URL gets set the first time the `body` view is executed, and again when something changes in the URL. This causes a new observation to be created each time, but the old observations aren't being cancelled yet.

10:22 The observation is already set up with a cancel handler — in which we close the file — but we still have to call `cancel` on it, and then set the `dispatchSource` to `nil`, so that we know it's gone:

```swift
@Observable @MainActor class FileObserver {
    var fileURL: URL? = nil {
        didSet {
            observe()
        }
    }
    var contents: Data? = nil
    var dispatchSource: DispatchSourceFileSystemObject? = nil

    init() { }

    func observe() {
        cancel()
        // ...
    }

    func cancel() {
        dispatchSource?.cancel()
        dispatchSource = nil
    }

    func read() {
        // ...
    }
}
```

11:42 Back in the `Read` view, we call `nested` with the observer's `contents` data:

```swift
struct Read<Nested: View>: View {
    @Environment(\.inputDir) private var inputDir
    @State private var observer = FileObserver()
    var path: String
    var nested: (Data?) -> Nested

    init(_ path: String, nested: @escaping (Data?) -> Nested) {
        self.path = path
        self.nested = nested
    }

    var body: some View {
        let url = inputDir.appending(path: path)
        Text("Reading \(path)")
            .onChange(of: url, initial: true) {
                observer.fileURL = url
            }
        nested(observer.contents)
    }
}
```

This crashes when we run it, because we start out without any data in `observer.contents`. It does make sense to only accept non-`nil` data in the `nested` closure. That means we have to unwrap the observer's `contents` property before calling the closure:

```swift
struct Read<Nested: View>: View {
    @Environment(\.inputDir) private var inputDir
    @State private var observer = FileObserver()
    var path: String
    var nested: (Data) -> Nested

    init(_ path: String, nested: @escaping (Data?) -> Nested) {
        self.path = path
        self.nested = nested
    }

    var body: some View {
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
```

## Handling Events

13:14 Now when we run the app and make a change to our sample input file, we get all kinds of events printed to the console. It seems like these values use a bit mask to compose multiple events — most of the raw values are powers of two, and the `17` value is the combination of `16` and `1`:

```
FileSystemEvent(rawValue: 8)
FileSystemEvent(rawValue: 8)
FileSystemEvent(rawValue: 1)
FileSystemEvent(rawValue: 32)
FileSystemEvent(rawValue: 8)
FileSystemEvent(rawValue: 17)
```

14:07 To see what these events are, we paste in a helper that pretty-prints the event types:

```swift
extension DispatchSource.FileSystemEvent {
    var pretty: String {
        var result: [String] = []

        if self.contains(.delete) {
            result.append("delete")
        } else if self.contains(.write) {
            result.append("write")
        } else if self.contains(.extend) {
            result.append("extend")
        } else if self.contains(.attrib) {
            result.append("attrib")
        } else if self.contains(.link) {
            result.append("link")
        } else if self.contains(.rename) {
            result.append("rename")
        } else if self.contains(.revoke) {
            result.append("revoke")
        } else if self.contains(.funlock) {
            result.append("funlock")
        }
        return result.joined(separator: ", ")
    }
}
```

14:24 After we change the event handler to use the helper, we should get readable output like "write" and "delete":

```swift
obj.setEventHandler {
    print(obj.data.pretty)
}
```

14:32 When we edit the input file, we only receive "delete" messages. And if we make more changes, nothing else happens. The fact that we only get a deletion event and nothing else means an atomic write happens, and we don't observe the new file being written. We can try a non-atomic write by using Terminal and appending to the input file:

```sh
$ echo "foo" >> index.md
```

15:41 We now get a "write" event followed by an "attrib" event. Let's write a `handle` method in which we can respond to the various events. For write events, we want to reread the file contents. If we receive a deletion event, we want to call `observe` again, which in turn reads the file as well. We can ignore "attrib" events, and we print an "unhandled" message for other events:

```swift
@Observable @MainActor class FileObserver {
    // ...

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
        read()
        obj.resume()
        dispatchSource = obj
    }

    // ...

    func handle(event: DispatchSource.FileSystemEvent) {
        if event.contains(.write) {
            read()
        } else if event.contains(.delete) {
            observe()
        } else if event.contains(.attrib) {
            // nothing
        } else {
            print("Unhandled", event.pretty)
        }
    }

    // ...
}
```

17:18 When we test a non-atomic write — by appending text to the file via the command line — we see that the output file gets rewritten. And this also happens when we edit the input file in Xcode — i.e. an atomic write.

18:09 The noteworthy fact here is that only `index.html` gets rewritten when we edit `index.md`. Other files that don't depend on `index.md`, like `about.html`, remain untouched.

## Discussion

19:06 It's definitely tricky to get the file observer hooked up the right way. We'll have to test it more, but it seems to work. And it delivers the incremental behavior we were looking for, because if we'd be able to read a directory and use `ForEach` to observe each of the files, then changes to one input file only cause the dependent output file to be rewritten.

20:11 And if we'd delete an input file from the directory, then the corresponding `Read` view would just disappear, cancelling the observation of that file. So the next thing would be to read and observe directories and see if everything works once we start deleting and adding files.
