00:06 Today we want to wrap up our work on the static site generator — at least for now. The big missing feature is an embedded HTTP server, which would be a nice addition.

00:17 Off-camera, we added the Hummingbird package, along with the Hummingbird WebSocket package. It pulled in a huge list of dependencies, which we don't really like, but it seems like the simplest solution for running a server and adding live reloading. The idea is to serve the files we write to the file system, and then establish a WebSocket connection that tells the client to reload when something changes.

## Writing a Server Function

00:58 Let's write a simple server function. As long as this asynchronous function runs, the server stays up:

```swift
import Hummingbird
import Foundation

func runServer(path: URL) async throws {

}
```

01:37 In the long run, it might make sense to wrap this in a class — especially if we want to track the server's state or expose more information. But let's go with the simplest setup for now.

01:59 We can take inspiration from sample code in Hummingbird's documentation to set up our server. We need to create a `Router` and add an instance of `FileMiddleware`, which we configure with our output folder. Then we create an `Application` with the router, and we call `run` on it:

```swift
func runServer(path: URL) async throws {
    let router = Router()
    router.add(middleware: FileMiddleware(path.path(percentEncoded: false)))
    let app = Application(router: router)
    try await app.run()
}
```

In addition to `run`, there's also a `runService` method, which listens to POSIX signals, but we probably don't need that.

## Running the Server

03:03 We call the server function in a `task` on `MySite`, passing in the output directory path:

```swift
struct MySite: Rule {
    @State var outputDir: URL = .temporaryDirectory.appending(path: "static_site")
    // ...

    var body: some View {
        VStack(alignment: .leading) {
            // ...
        }
        // ...
        .task {
            do {
                try await runServer(path: outputDir)
            } catch {
                print(error)
            }
        }
    }
}
```

03:39 If we open Safari and go to `http://localhost:8080`, we get a blank page. Checking the `FileMiddleware` API, there's a parameter we can pass in to tell the middleware to automatically resolve the `index.html` file:

```swift
func runServer(path: URL) async throws {
    let router = Router()
    router.add(
        middleware: FileMiddleware(
            path.path(percentEncoded: false),
            searchForIndexHtml: true
        )
    )
    let app = Application(router: router)
    try await app.run()
}
```

05:12 Now we get the homepage when we reload the browser. We previously removed part of the content, but we can bring it back by decoding the received `data` to a string:

```swift
struct MySite: Rule {
    // ...

    var body: some View {
        VStack(alignment: .leading) {
            Read("index.md") { data in
                WriteNode {
                    p { "My Homepage" }
                    if let data {
                        p { String(decoding: data, as: UTF8.self) }
                    }
                }
            }
            // ...
        }
        // ...
    }
}
```

06:03 So the server is running, and it’s correctly serving all the paths we’ve defined so far; the `/about` page is there, and our blog posts — like `posts/one` — are working too.

Now we want to go a step further: once one of our write rules executes, we want to send something to the browser via a WebSocket connection, telling it to reload the page.

06:48 Maybe we should also clean up the GUI a bit to avoid confusion about the URLs. But that can wait.

## WebSocket

07:07 To set up the WebSocket connection, we first need to import Hummingbird WebSocket. Then we can take a snippet from their GitHub page to get started. We can skip the authentication middleware, but we do add a route for the WebSocket, and we use the `onUpgrade` closure to handle incoming connections:

```swift
func runServer(path: URL, changes: @escaping () -> AsyncStream<String>) async throws {
    let router = Router(context: BasicWebSocketRequestContext.self)
    router.add(
        middleware: FileMiddleware(
            path.path(percentEncoded: false),
            searchForIndexHtml: true
        )
    )
    router.ws("/livereload") { request, context in
        // allow upgrade
        .upgrade()
    } onUpgrade: { inbound, outbound, context in
        for try await packet in inbound {
            // send "Received" for every packet we receive
            try await outbound.write(.text("Received"))
        }
    }
    let app = Application(
        router: router,
        server: .http1WebSocketUpgrade(webSocketRouter: router)
    )
    try await app.run()
}
```

08:35 In the closure, we listen for inbound connections, and we send a message back as feedback. Then we update the initialization of the `Application`  to incorporate the WebSocket:

```swift
func runServer(path: URL, changes: @escaping () -> AsyncStream<String>) async throws {
    // ...
    let app = Application(
        router: router,
        server: .http1WebSocketUpgrade(webSocketRouter: router)
    )
    try await app.run()
}
```

09:18 If we run this and open the browser, we should be able to initiate a connection by pasting some JavaScript — which prints any message it receives from the server — into the console:

```js
const ws = new WebSocket('ws://localhost:8080/livereload'); // or wss:// for secure

// Listen for connection open
ws.onopen = function(event) {
    console.log('Connected to WebSocket');
    ws.send('Hello Server!'); // Send a test message
};

// Listen for messages
ws.onmessage = function(event) {
    console.log('Received:', event.data);
};

// Listen for errors
ws.onerror = function(error) {
    console.log('WebSocket Error:', error);
};

// Listen for connection close
ws.onclose = function(event) {
    console.log('Connection closed');
}; 
```

10:01 When the connection opens, the JavaScript code sends a message to the server, and we get an immediate "Received" message, which means the connection works. On the server side, we can try printing a description of the received message:

```swift
func runServer(path: URL, changes: @escaping () -> AsyncStream<String>) async throws {
    // ...
    router.ws("/livereload") { request, context in
        // allow upgrade
        .upgrade()
    } onUpgrade: { inbound, outbound, context in
        for try await packet in inbound {
            // send "Received" for every packet we receive
            print("\(packet)")
            try await outbound.write(.text("Received"))
        }
    }
    // ...
}
```

11:18 In Xcode's console, we see that the received packet contains 13 bytes, which matches the length of the "Hello Server!" message sent by the client.

## Notifying about Writes

11:28 Next, we want to send a message over the WebSocket whenever a write happens. For this, we create a new file for a `LiveReload` class, which can be passed down through the environment:

```swift
class LiveReload {
    func send(path: String) {
        print("Sending", path)
    }
}
```

12:24 We can treat this class like a value and pass it through the environment without needing an environment key:

```swift
struct MySite: Rule {
    @State var outputDir: URL = .temporaryDirectory.appending(path: "static_site")
    @State var inputDir: URL = {
        let base = #file
        return URL(fileURLWithPath: base).deletingLastPathComponent().appending(path: "input")
    }()
    @State var livereload = LiveReload()

    var body: some View {
        VStack(alignment: .leading) {
            // ...
        }
        .environment(\.inputDir, inputDir)
        .environment(\.outputDir, outputDir)
        .environment(\.baseOutputDir, outputDir)
        .environment(livereload)
        // ...
    }
}
```

13:13 In the `Write` rule, we pick up the `LiveReload` instance from the environment by referencing its type. And we make the property optional to avoid crashing when no instance has been set on the environment:

```swift
struct Write: Rule {
    @Environment(\.outputDir) var outputDir
    @Environment(LiveReload.self) var liveReload: LiveReload?
    // ...
}
```

13:31 Now, in the `run` method, we can call `send` with the changed file's URL:

```swift
struct Write: Rule {
    // ...

    func run() {
        let fileURL = outputDir.appending(path: payload.name)
        try! FileManager.default.createDirectory(at: outputDir, withIntermediateDirectories: true)
        try! payload.data.write(to: fileURL)
        liveReload?.send(path: fileURL.path)
    }
}
```

14:01 When we reload the site and change a file, we see an absolute path of the changed file, but we'll want to turn that into a relative path from the root directory.

14:38 In addition to the `outputDir` environment value — which we keep transforming throughout the view tree — we also want to set a `baseOutputDir` that won't change:

```swift
struct MySite: Rule {
    @State var outputDir: URL = .temporaryDirectory.appending(path: "static_site")
    // ...

    var body: some View {
        VStack(alignment: .leading) {
            // ...
        }
        .environment(\.inputDir, inputDir)
        .environment(\.outputDir, outputDir)
        .environment(\.baseOutputDir, outputDir)
        .environment(livereload)
        // ...
    }
}
```

15:55 Then we define the new entry in the environment values:

```swift
extension EnvironmentValues {
    @Entry var baseOutputDir: URL = .temporaryDirectory
}
```

16:54 Back in `Write` where we call `send`, we can calculate the relative path by stripping the base path from the changed file's absolute path. The return type of `dropFirst` is `Substring`, so we need to convert it back to a `String`:

```swift
struct Write: Rule {
    @Environment(\.outputDir) var outputDir
    @Environment(LiveReload.self) var liveReload: LiveReload?
    @Environment(\.baseOutputDir) var baseOutputDir
    var payload: WritePayload

    // ...

    func run() {
        let fileURL = outputDir.appending(path: payload.name)
        try! FileManager.default.createDirectory(at: outputDir, withIntermediateDirectories: true)
        try! payload.data.write(to: fileURL)
        liveReload?.send(path: String(fileURL.path.dropFirst(baseOutputDir.path.count)))
    }
}
```

18:00 Let’s test it — we reload the page, and then we make a change to an input file. This prints the expected path from the root folder.

## Connecting Live Reload to Socket Clients

18:37 We now have the `LiveReload` object that we propagate through the environment, and we call send on it. We also have the server with WebSocket clients. But we still have to connect these two.

19:02 In the router's `onUpgrade` closure, instead of responding to messages from the client, we want to iterate over a stream of changes and broadcast those to the client. We can model this stream as an `AsyncStream` of file paths, and we'll pass it in to the `runServer` function from the outside:

```swift
func runServer(path: URL, changes: AsyncStream<String>) async throws {
    let router = Router(context: BasicWebSocketRequestContext.self)
    // ...
    router.ws("/livereload") { request, context in
        // allow upgrade
        .upgrade()
    } onUpgrade: { inbound, outbound, context in
        for await change in changes {
            try await outbound.write(.text(change))
        }
    }
    // ...
}
```

19:49 In `MySite`, we have to create an `AsyncStream<String>` and pass it to the server. We use the continuation-based initializer for `AsyncStream`, which is great for hooking up callback-based APIs. It gives us a `continuation` object on which we can call `yield` any time we want to send a new value, and `finish` if we want to close the stream. We want to be able to add an observer closure to the `LiveReload` instance so that we can send changes over the stream:

```swift
struct MySite: Rule {
    // ...
    @State var livereload = LiveReload()

    var body: some View {
        VStack(alignment: .leading) {
            // ...
        }
        // ...
        .task {
            do {
                let changeStream: AsyncStream<String> = .init { continuation in
                    livereload.addObserver {
                        continuation.yield($0)
                    }
                }
                try await runServer(path: outputDir, changes: changeStream)
            } catch {
                print(error)
            }
        }
    }
}
```

21:00 This means we have to store an array of observer functions in `LiveReload`. Any time we want to notify observers, we'll just call all the functions. And if we ever want to deregister observers, we could create a token for each function and store the tokens and functions in a dictionary:

```swift
class LiveReload {
    // todo deregister
    var observers: [(String) -> ()] = []

    func send(path: String) {
        print("Sending", path)
        for o in observers {
            o(path)
        }
    }

    func addObserver(_ fn: @escaping (String) -> ()) {
        observers.append(fn)
    }
}
```

22:22 Now we can restart the server, go to the browser, and paste in the JavaScript client code again, and we see that we receive a message containing the path of the changed file when an input file changes.

## Multiple Clients

24:24 Let's see what happens if we open multiple browser tabs. If we open the site in two tabs and paste the JavaScript snippet into both tabs' consoles, they're both “connected.” But when we edit an input file, only the first tab receives the change message.

24:49 So right now it looks like we’re only sending to one client. That’s probably because the stream is shared between all connections and each tab is listening to the same stream. So we need to change that — we need a separate stream for each connection.

25:19 Before we fix that, we can make a small tweak. It's annoying to have to paste the JavaScript snippet into the console each time we load the website, so let's include it in our `HomepageTemplate`. That way, the site immediately connects to the WebSocket when it loads:

```swift
struct HomepageTemplate: Template {
    func run(content: Node, environment: EnvironmentValues) -> Node {
        html {
            head {
                title {
                    environment.pageTitle
                }
            }
            body {
                if let i = environment.shareImage {
                    p {
                        "Share Image: "
                        i
                    }
                }
                content
                script {
                    Node.raw(websocketJS)
                }
            }
        }
    }
}

let websocketJS = """
    const ws = new WebSocket('ws://localhost:8080/livereload'); // or wss:// for secure
    // ...
    """
```

## Creating Per-Client Streams

26:33 Now we want to create one stream per WebSocket connection. In `MySite`, we’re currently creating the stream once, inside the `task`. And that only runs once when the app launches, so we can’t create multiple streams there. But we can wrap the stream creation in a closure and pass that closure into `runServer` so that it can generate a new `AsyncStream` for each connecting WebSocket client:

```swift
struct MySite: Rule {
    // ...

    var body: some View {
        VStack(alignment: .leading) {
            // ...
        }
        // ...
        .task {
            do {
                let changeStream: () -> AsyncStream<String> = {
                    .init { continuation in
                        livereload.addObserver {
                            continuation.yield($0)
                        }
                    }
                }
                try await runServer(path: outputDir, changes: changeStream)
            } catch {
                print(error)
            }
        }
    }
}
```

28:08 We change the parameter of `runServer` to accept a function that generates a stream. And we update the `onUpgrade` handler to call the function for a new stream any time a new connection is made:

```swift
func runServer(path: URL, changes: @escaping () -> AsyncStream<String>) async throws {
    let router = Router(context: BasicWebSocketRequestContext.self)
    router.add(
        middleware: FileMiddleware(
            path.path(percentEncoded: false),
            searchForIndexHtml: true
        )
    )
    router.ws("/livereload") { request, context in
        // allow upgrade
        .upgrade()
    } onUpgrade: { inbound, outbound, context in
        let stream = changes()
        for await change in stream {
            try await outbound.write(.text(change))
        }
    }
    let app = Application(
        router: router,
        server: .http1WebSocketUpgrade(webSocketRouter: router)
    )
    try await app.run()
}
```

28:47 Now we get messages in both tabs when we change a file in Xcode.

## Reloading

29:20 There’s just one small thing left: actually reloading the page when we receive a message. In the JavaScript code, let’s add `location.reload()` when a message is received — the simplest way to trigger a reload. This reloads the whole page, even if just an image changes. More sophisticated live reload tools can handle that more efficiently:

```swift
let websocketJS = """
    const ws = new WebSocket('ws://localhost:8080/livereload'); // or wss:// for secure

    // Listen for connection open
    ws.onopen = function(event) {
        console.log('Connected to WebSocket');
    };

    // Listen for messages
    ws.onmessage = function(event) {
        console.log('Received:', event.data);
        location.reload()
    };

    // Listen for errors
    ws.onerror = function(error) {
        console.log('WebSocket Error:', error);
    };

    // Listen for connection close
    ws.onclose = function(event) {
        console.log('Connection closed');
    };    
    """
```

30:11 Now the client reloads the page whenever we make a change to a file. This works across all tabs. It's a brute-force approach, but it works.

30:57 Of course, a proper live reload library would do more. It could detect CSS changes, update stylesheets without a full reload, hot-replace images, and things like that. In our setup, if we try to be smart and match the path of the change to the current URL, we’d still miss a lot. So for now, doing a full reload on every change is the most reliable solution.

## UI Improvements

31:18 There are a few small UI improvements we could make. We could give the stacks in our app a leading alignment and indent the child nodes. That would make our interface a bit cleaner.

31:37 We could also generate a link for every `Write` node, so that we could quickly open an output file in the browser. On top of that, we could even visualize which pages are currently open, if we send the title of the page being observed by a client. It's more busy work, but all doable.

31:53 In the hypothetical case that SwiftUI gets abandoned as a UI framework, we found an alternative use for it. And there are a million more things we could do, but we should wrap it up here.
