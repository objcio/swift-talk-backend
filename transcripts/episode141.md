00:06 Over the course of the previous three episodes, we've looked at various parts of the infrastructure of our Swift Talk backend while [implementing a new feature](https://talk.objc.io/episodes/S01E138-the-swift-talk-backend-part-1). In the past, we also discussed other aspects related to our backend, like [how we use Codable to interact with the database](https://talk.objc.io/episodes/S01E114-reflection-with-mirror-and-decodable). Today, we're going to show how we've made it easier to write our views.

00:52 Some views need access to global variables — or singletons — that hold information about, for example, the currently logged-in user, the current route, or the database connection. When we're building an app on iOS, we have a single user, and global variables are safe to use.

01:13 But the server process isn't isolated to a single user. Multiple users can make requests to the server at the same time, and if we set a global variable with one specific user's data, then other users will have access to it as well. So we need a different way to access global information.

## Using Function Arguments

02:11 A very low-tech way to access global information is to pass every piece of information we need into any function that needs it. Let's look at how that works with our view building functions, which can be found in today's sample playground containing a simplified version of our backend.

02:38 We use our NIOWrapper framework, which abstracts away SwiftNIO, to create a small web server, and we set up a mock session with hardcoded values, which would normally be loaded from a database:

```swift
import Foundation
import NIOWrapper

// ...

let server = Server(resourcePaths: []) { request in
    let session = Session(user: User(name: "Chris"), currentPath: "/" + request.path.joined(separator: "/"))
    let result = interpret(session: session, path: request.path)
    return result
}

try server.listen(port: 9999)
```

02:56 A pseudo-router interprets the requests, and it knows about an account page and a homepage. Both view functions take the session as a parameter:

```swift
func interpret(session: Session, path: [String]) -> Response {
    if path == ["account"] {
        return .write(accountView(session: session).render())
    } else if path == [] {
        return .write(homePage(session: session).render())
    } else {
        return .write("Not found")
    }
}
```

03:19 If we look at `homePage`, we can see that the function itself doesn't need the session, but the `layout` helper does:

```swift
func homePage(session: Session) -> Node {
    return layout(session: session, .p([.raw("The homepage")]))
}
```

03:35 The `layout` function renders everything around the page's main content, including elements like a header and a footer. In the top-right corner of the Swift Talk pages, you see a "Log in" button. Or, if you're already logged in, you'll see an "Account" button. Almost every page we render has this element, and so almost every page needs to know if the user is logged in.

04:33 A CSRF token — used to protect against cross-site request forgery — is another example of information that's needed by some part of the page and which could be somewhere deep in our layout. In the beginning, we passed this token on everywhere so that it could be used anywhere, but it quickly becomes tedious to do this, especially as we depend on more and more information.

## Injecting Session into Node

05:19 So we started looking for other solutions. Ideally, we want to write the homepage, the account view, and even the `layout` function without explicitly passing in the session:

```swift
func accountView() -> Node {
    return layout(.p([.raw("Your account: \(session.user.name)")]))
}

func homePage() -> Node {
    return layout(.p([.raw("The homepage")]))
}
```

```swift
func layout(_ node: Node) -> Node {
    return .div([
        .raw("Title"),
        .raw("Link to login with \(session.currentPath)"),
        node
    ])
}
```

06:02 Now the question is: How do we access the session from within these functions? One solution would be to inject the session into our `Node` type. Our call sites could then look like what's shown below — only the elements that need the session ask for it:

```swift
func accountView() -> Node {
    return layout(.p([Node.withSession { session in .raw("Your account: \(session.user.name)") }]))
}
```

```swift
func layout(_ node: Node) -> Node {
    return .div([
        .raw("Title"),
        Node.withSession { session in .raw("Link to login with \(session.currentPath)") },
        node
    ])
}
```

07:05 The `Node` type is our representation of the HTML tree, but we stripped it down for this example to just two cases: `.node` represents an HTML tag — like `<br>`, `<p>`, or `<div>` — and `.raw` represents any unescaped string:

```swift
enum Node {
    case node(Element)
    case raw(String)
}
```

07:52 We add another case that holds a function that takes a `Session` and returns a `Node`:

```swift
enum Node {
    case node(Element)
    case raw(String)
    case withSession((Session) -> Node)
}
```

08:07 Then we let the compiler guide us to what we have to change to handle the new case. 

In the `Node.render` method, we want to call the function that's stored as the associated value, but we need the session for that, so we add the session as an argument to the render method. Calling the function gives us a `Node`, on which we recursively call `render`:

```swift
extension Node {
    static func p(_ children: [Node]) -> Node {/*...*/}
    static func div(_ children: [Node]) -> Node {/*...*/}

    func render(session: Session) -> String {
        case let .node(e):
            return e.render(session: session)
        case let .raw(str):
            return str
        case let .withSession(f):
            return f(session).render(session: session)
    }
}
```

09:38 The `Element` type calls the `render` method of each child node, so here we need the session as well:

```swift
struct Element {
    var name: String
    var children: [Node]

    func render(session: Session) -> String {
        return "<\(name)>\(children.map { $0.render(session: session) }.joined(separator: " "))</\(name)>"
    }
}
```

10:25 In the `interpret` function, we're calling the render method and we now have to pass the session into it, but we no longer need to pass the session into the individual view functions:

```swift
func interpret(session: Session, path: [String]) -> Response {
    if path == ["account"] {
        return .write(accountView().render(session: session))
    } else if path == [] {
        return .write(homePage().render(session: session))
    } else {
        return .write("Not found")
    }
}
```

## Making Node Generic

10:54 Now the code compiles again and the view functions have become simpler without us having to pass the session on unnecessarily. The downside of this change is that `Node` has become specific to our `Session` type, so it's no longer reusable, say, as an HTML representation in other projects. 

We can fix this by making `Node` and `Element` generic over any kind of input. We then rename `Node.withSession` to `Node.withInput`, and we update all the call sites:

```swift
enum Node<Input> {
    case node(Element<Input>)
    case raw(String)
    case withInput((Input) -> Node)
}

struct Element<Input> {
    var name: String
    var children: [Node<Input>]
    
    func render(input: Input) -> String {/*...*/}
}
```

13:03 Since `Node` is now generic, our view functions have to specify what type of `Node` they return. Instead of adding the type parameter everywhere, we create a type alias for `Node`, with `Session` as its input type:

```swift
typealias SNode = Node<Session>
```

13:23 And we update the type used by the view functions to the type alias we created:

```swift
func layout(_ node: SNode) -> SNode {
    return .div([
        .raw("Title"),
        Node.withInput { session in .raw("Link to login with \(session.currentPath)") },
        node
    ])
}

func accountView() -> SNode {
    return layout(.p([Node.withInput { session in .raw("Your account: \(session.user.name)") }]))
}

func homePage() -> SNode {
    return layout(.p([.raw("The homepage")]))
}

func interpret(session: Session, path: [String]) -> Response {
    if path == ["account"] {
        return .write(accountView().render(input: session))
    } else if path == [] {
        return .write(homePage().render(input: session))
    } else {
        return .write("Not found")
    }
}
```

13:57 That's much better: now we still have a reusable `Node` type, but it also takes our specific context containing the session, and perhaps also a CSRF token and whatever else we'll need.

## Cleaning Up interpret

14:31 But what we don't like is the fact that we have to pass the session into the interpreter. In our actual backend project, the `interpret` function calls other interpreters specific to each route, and the current setup requires us to pass the session down to all these interpreter helpers. 

It would be much nicer if we could strip the session from `interpret` as well, and even better, if we could get rid of the calls to `render`:

```swift
func interpret(path: [String]) -> Response {
    if path == ["account"] {
        return .write(accountView())
    } else if path == [] {
        return .write(homePage())
    } else {
        return .write("Not found")
    }
}
```

15:29 This proposed change becomes even more valuable when we consider that, in our real backend, we need more things than the session — for example, we need the database connection. So it makes sense to look for a solution that prevents us from having to pass around the entire context.

15:53 We can make this work by returning not a `Response`, but rather a function from `Session` to `Response`. The interpreter then doesn't create the final response, but instead creates a function we can call at the very end to transform our session into the real response:

```swift
func interpret(path: [String]) -> (Session) -> Response {
    return { session in
        if path == ["account"] {
            return .write(accountView().render(input: session))
        } else if path == [] {
            return .write(homePage().render(input: session))
        } else {
            return .write("Not found")
        }
    }
}
```

17:17 This makes it so that we don't have to pass the session to all the interpret functions; instead, now they all have to return a function, and their code is indented an extra level. This isn't a big improvement yet, but let's make the rest of the code compile before we continue refactoring.

17:51 Where we create our server, we no longer pass the session into `interpret`; instead, we call the function that `interpret` returns:

```swift
let server = Server(resourcePaths: []) { request in
    let session = Session(user: User(name: "Chris"), currentPath: "/" + request.path.joined(separator: "/"))
    let result = interpret(path: request.path)
    return result(session)
}
```

## Wrapping the Response Function

18:13 In order to write `interpret` the way we proposed earlier, we'd have to make it return some type that we can extend with a `write` method. So we create a wrapper around the function it currently returns:

```swift
struct Reader {
    let run: (Session) -> Response
}

func interpret(path: [String]) -> Reader {
    if path == ["account"] {
        return .write(accountView())
    } else if path == [] {
        return .write(homePage())
    } else {
        return .write("Not found")
    }
}
```

20:19 And then we add a static `write` method in an extension of the wrapper:

```swift
extension Reader {
    static func write(_ node: SNode) -> Reader {
        return Reader { session in
            return .write(node.render(input: session))
        }
    }
}
```

20:55 To make `interpret` compile, we wrap the `"Not found"` string in an `SNode.raw`:

```swift
return .write(.raw("Not found"))
```

21:06 In the server, `result` is now of type `Reader`, on which we call `run` with the session in order to get the `Response` out:

```swift
let server = Server(resourcePaths: []) { request in
    let session = Session(user: User(name: "Chris"), currentPath: "/" + request.path.joined(separator: "/"))
    let result = interpret(path: request.path)
    return result.run(session)
}
```

21:21 This makes everything work again, and the `interpret` function is now as short as we wanted it to be. While working on the backend, this function has really proven to be the meat of the project, and so we want it to be as short and clear as possible.

## Making Reader Generic

21:45 We can still improve the `Reader` type's reusability by making it generic. It then becomes a wrapper around any function that takes a value and produces a result:

```swift
struct Reader<Value, Result> {
    let run: (Value) -> Result
}
```

22:42 We then have to specify what type of `Reader` is returned from `interpret`:

```swift
func interpret(path: [String]) -> Reader<Session, Response> {
    // ...
}
```

23:03 And we have to constrain the `Reader` extension's `Result` type to be a `Response`, since we're calling `write` on `Response` — a type alias of `NIOInterpreter`. We also have to constrain the input `Value` to be a `Session`:

```swift
extension Reader where Result == Response, Value == Session {
    static func write(_ node: SNode) -> Reader {
        return Reader { session in
            return .write(node.render(input: session))
        }
    }
}
```

24:11 We can actually remove the constraint on `Value` again, as long as we make sure that `Value` and the `Node`'s `Input` type match up:

```swift
extension Reader where Result == Response {
    static func write(_ node: Node<Value>) -> Reader {
        return Reader { session in
            return .write(node.render(input: session))
        }
    }
}
```

24:47 The interpreter functions become even cleaner if we change the `Response` type alias:

```swift
typealias Response = Reader<Session, NIOInterpreter>

// ...

extension Reader where Result == NIOInterpreter {
    // ...
}

func interpret(path: [String]) -> Response {
    // ...
}
```

25:11 The `Response` type alias is now really specific to our project, but the `Reader` type and the extension of `Reader` are not.

## Conclusion

25:26 We wrote quite a lot of infrastructure and it wasn't very simple. But our code that uses this infrastructure becomes much simpler to read and write, because we removed a lot of boilerplate code needed to write an interpreter or a view, and we only have to inject our session once at the very end before we output the response.

25:52 It's also clearer which parts of the code actually use the session — or another kind of input — because we explicitly request the input at these places, instead of passing it down to every part of the code.

26:24 There's a lot more we can do to simplify, and also test, our views. Let's look at that in another episode.
