00:06 [Last week](https://talk.objc.io/episodes/S01E141-functional-dependencies), we refactored the `interpret` method so that we didn't have to explicitly pass a session value around. Today we'll continue with the same sample code and look at how we can test the interpreter.

00:30 Our `interpret` function returns a `Response`, which is a type alias for `Reader<Session, NIOInterpreter>`. This means the interpreted response can read (and use) the session information, and it eventually returns a `NIOInterpreter`:

```swift
typealias Response = Reader<Session, NIOInterpreter>

func interpret(path: [String]) -> Response {
    // ...
}
```

## Protocol-Based Testing

00:46 In order to test the `interpret` function, we need a return type that's different than a `NIOInterpreter`. This is because a `NIOInterpreter` performs low-level operations like writing a string or data, but we want to test the outcome of the interpreter. It would be useful if the result from `interpret` is a protocol to which both `NIOInterpreter` and a test interpreter can conform.

02:20 We write a protocol that has the same `write` method as the one `Reader` calls on `NIOInterpreter`:

```swift
protocol ResponseProtocol {
    static func write(_ s: String, status: HTTPResponseStatus, headers: [String: String]) -> Self
}
```

03:25 To avoid having to always specify a status and headers, we provide an additional version of the `write` method that just takes a string and uses default values for the other parameters:

```swift
extension ResponseProtocol {
    static func write(_ s: String) -> Self {
        return .write(s, status: .ok, headers: [:])
    }
}
```

04:32 Then we state `NIOInterpreter`'s conformance to the protocol:

```swift
extension NIOInterpreter: ResponseProtocol {}
```

## Making Response Generic

04:43 This is where things get interesting. We can make `Response` generic over its result type, as long as this result type conforms to `ResponseProtocol`:

```swift
typealias Response<I: ResponseProtocol> = Reader<Session, I>
```

05:03 This means we have to make `interpret` generic as well:

```swift
func interpret<I>(path: [String]) -> Response<I> {
    // ...
}
```

05:13 And we have to change the constraint on our `Reader` extension to work with not just `NIOInterpreter`, but any `ResponseProtocol`:

```swift
extension Reader where Result: ResponseProtocol {
    static func write(_ node: Node<Value>) -> Reader {
        return Reader { session in
            return .write(node.render(input: session))
        }
    }
}
```

05:53 Finally, we have to explicitly state the type of result we expect from calling `interpret` in the server code:

```swift
let server = Server(resourcePaths: []) { request in
    let session  = Session(user: User(name: "Chris"), currentPath: "/" + request.path.joined(separator: "/"))
    let result: Reader<Session, NIOInterpreter> = interpret(path: request.path)
    return result.run(session)
}
```

## Creating a Test Interpreter

06:33 Now that `interpret` can deliver any type that conforms to `ResponseProtocol`, we can write a test interpreter and use that to test the outcome of `interpret`. We write our test interpreter as an enum with cases modeled after the static methods of the protocol — in this case, only the `write` method:

```swift
enum TestInterpreter {
    case _write(String, status: HTTPResponseStatus, headers: [String: String])
}
```

08:05 We implement the `write` method in order to conform the test interpreter to `ResponseProtocol`, and we make it return a `._write` value with the method's parameters as associated values:

```swift
enum TestInterpreter: ResponseProtocol {
    case _write(String, status: HTTPResponseStatus, headers: [String: String])

    static func write(_ s: String, status: HTTPResponseStatus, headers: [String: String]) -> TestInterpreter {
        return ._write(s, status: status, headers: headers)
    }
}
```

08:43 In a test function, we use a mock session and a `TestInterpreter` and call `interpret` for the account route:

```swift
func test() {
    let session = Session(user: User(name: "Florian"), currentPath: "/")
    let result: TestInterpreter = interpret(path: ["account"]).run(session)
}
```

10:46 Now we can verify that the result is a `._write` with a string that contains a value we expect (i.e. the name of the session's user):

```swift
func test() {
    let session = Session(user: User(name: "Florian"), currentPath: "/")
    let result: TestInterpreter = interpret(path: ["account"]).run(session)
    guard case let ._write(s, status, headers) = result else {
        assert(false)
    }
    assert(s.contains("Florian"))
}

test()
```

## Real-World Code

12:15 Let's take a look at the main `interpret` method in our actual backend:

```swift
extension Route {
    func interpret<I: STResponse>() throws -> I where I.Env == STRequestEnvironment {
        // ...
    }
}

typealias STResponse = ResponseRequiringEnvironment & FailableResponse
```

12:40 We compose many protocols to create our final response type. For example, the `interpret` method above returns a generic `I` that conforms to `STResponse`, which is a composition of two protocols. And if we look into the first of these protocols, `ResponseRequiringEnvironment`, we see that it in turn inherits from the `Response` protocol.

13:00 In principal, all this works the same as our sample code — there are just more protocols and methods to support all the functionality we need. For example, we don't just have a method that writes a string, but also one for writing a `Node` and one that outputs RSS responses. 

We also have a helper that creates a nested response if we pass it both a query and a function that knows how to produce a response from the query's result:

```swift
public protocol ResponseRequiringEnvironment: Response {
    // ...
    static func write(html: Node<Env>, status: HTTPResponseStatus) -> Self
    // ...
    static func execute<A>(_ query: Query<A>, _ cont: @escaping (Either<A, Error>) -> Self) -> Self
}
```

13:43 The exact same structure can be found in our actual `TestInterpreter`, which models the static methods of various protocols as enum cases, just like the test interpreter in our sample code:

```swift
enum TestInterpreter: NIOWrapper.Response, WebServer.Response, WebServer.ResponseRequiringEnvironment, FailableResponse {
    // ...
    case _write(String, status: HTTPResponseStatus, headers: [String:String])
    case _writeData(Data, status: HTTPResponseStatus, headers: [String:String])
    // ...
    case _execute(Query<Any>, cont: (Either<Any, Error>) -> TestInterpreter)
    // ...
}
```

14:31 Another interesting case is `._writeHTML`, which holds a node. It allows us to inspect the node tree and to, for example, verify that a specific link is there, or that a certain subnode contains the correct text, or that the header is included:

```swift
enum TestInterpreter: /*...*/ {
    // ...
    case _writeHTML(HTML.Node<()>, status: HTTPResponseStatus)
    // ...
}
```

14:59 Testing a node is better than the string test we wrote in our sample code, because traversing the actual HTML tree is much easier than having to parse an HTML string.

15:31 Yet another case represents a redirect, which lets us test that the interpretation of a certain route results in a redirect without us having to actually execute that redirect.

15:48 In [episode #140](https://talk.objc.io/episodes/S01E140-the-swift-talk-backend-part-3), we wrote a test using the real codebase. It followed exactly the pattern we saw today, but with a lot of syntactic sugar on top that lets us very easily test loading a specific page and clicking on a link, thereby verifying that the link is there and that it points to the correct route.

16:12 Under the hood, the code is fairly straightforward. The hardest part is the composition of protocols. This design pattern of writing static methods on protocols instead of defining an enum is called Tagless Final, and it allows us to keep extending the structure we're working with, and at the same time, have different interpreters of that structure. We explored this principle in more depth in our [episodes about extensible libraries](https://talk.objc.io/episodes/S01E88-extensible-libraries-1-enums-vs-classes), which you can check out in case you're interested in learning more.
