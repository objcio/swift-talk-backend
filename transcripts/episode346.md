00:06 Today, we'll continue the development of our backend library. So far, we've implemented it abstractly, and we've written some tests, but it'd be interesting to hook it up to an actual web server.

## Creating a Server

00:39 Ideally, we'd make this work with [SwiftNIO](https://github.com/apple/swift-nio), the standard framework for building servers. However, it's a bit complicated, and the API seems to change a lot, so we can just use a simple web server instead. What we've built so far isn't tied to any specific server anyway.

01:09 So, we add the [Flying Fox](https://github.com/swhitty/FlyingFox) package — a very lightweight web server — as a dependency. We also create an executable target, `BackendFF`, for our server:

```swift
let package = Package(
    name: "Backend",
    platforms: [
        .macOS(.v12),
    ],
    products: [
        .library(
            name: "Backend",
            targets: ["Backend"]),
    ],
    dependencies: [
        .package(url: "https://github.com/swhitty/FlyingFox.git", .upToNextMajor(from: "0.10.0")),
    ],
    targets: [
        .target(
            name: "Backend",
            dependencies: []),
        .executableTarget(
            name: "BackendFF",
            dependencies: [
                "Backend",
                .product(name: "FlyingFox", package: "FlyingFox"),
            ]),
        .testTarget(
            name: "BackendTests",
            dependencies: ["Backend"]),
    ]
)
```

01:47 In the `main.swift` file of the `BackendFF` target, we import both Flying Fox and our backend library:

```swift
import Foundation
import Backend
import FlyingFox
```

02:49 Now we can create an `HTTPServer` by passing in a port and a handler function. The handler function receives an `HTTPRequest`, and it returns an `HTTPResponse`. We start out by always returning a response with the "OK" status code, and we run the server by calling `start` on it — an async and throwing method:

```swift
let server = HTTPServer(port: 8002, handler: { request in
    let body = "Hello, world".data(using: .utf8)
    return HTTPResponse(statusCode: .ok, body: body)
})

try await server.start()
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/346-1.png)

04:28 When we go to `http://localhost:8002` in our browser, it shows the expected response of "Hello, world." If we include the path in the response, we can try opening more URLs, e.g. `http://localhost:8002/test/bar`:

```swift
let server = HTTPServer(port: 8002, handler: { request in
    let path = request.path
    let body = path.data(using: .utf8)
    return HTTPResponse(statusCode: .ok, body: body)
})

try await server.start()
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/346-2.png)

## Rules

04:56 Next, we want to use our backend library for routing. We create a `Home` rule, and we just let it return the string "Home" for now. Now we'll see if we can get this to work with the server:

```swift
struct Home: Rule {
    var rules: some Rule {
        "Home"
    }
}
```

05:53 In the server's handler function, we construct a `Home` value, and we run it by passing in an environment with the requested path:

```swift
Home().run(environment: .init(request: .init(path: request.path)))
```

06:31 Running a rule gives us an optional `Response?`. This will be `nil` if the rule doesn't match with the request, in which case we probably should respond with a `.notFound` status code. Otherwise, if we do get a response back from the rule, we pass its body data on to the server's `HTTPResponse`:

```swift
let server = HTTPServer(port: 8002, handler: { request in
    guard let resp = Home().run(environment: .init(request: .init(path: request.path))) else {
        return HTTPResponse(statusCode: .notFound)
    }
    return HTTPResponse(statusCode: .ok, body: resp.body)
})
```

07:52 When we refresh the browser, we see the "Home" response, no matter which path we request, because the `Home` rule currently accepts any path.

08:17 If we want to create different routes for our server, we can introduce a second rule and make it depend on some subpath. For this, we write a `Users` rule, and we add it to the `Home` rule, using the `path` modifier to route requests for `/users` to the `Users` rule:

```swift
struct Users: Rule {
    var id: Int
    var rules: some Rule {
        "User \(id)"
    }
}

struct Home: Rule {
    var rules: some Rule {
        Users(id: 1)
            .path("users")
        "Home"
    }
}
```

09:34 We can now go to `/` for the home page, and to `/users` for the users page. And if we go to any other path, e.g. `/test`, we still end up on the home page, which we can prevent by making the final text rule in the `rules` definition of `Home` only match against an empty path. We can fix this later by adding an if statement or a path reader to `Home`.

## Async and Error Throwing

10:46 In principle, we now have a working server, and we can start to further build up our tree of rules, but there's something lacking in our backend library. If we take a closer look at the handler function, we notice it's marked with `async throws`, which means it can do async work, and it can throw errors. We eventually want to support both these capabilities in our rules as well, because this will allow us to, for example, load something from the database or from the file system. And rather than crashing when something goes wrong, we can throw an error. Let's see how we need to change the library to make these things possible.

11:40 For the `Users` rule, let's say we need to load a user's information from the database. We might have the following async throwing function that returns an optional user:

```swift
struct User { }

func loadUser(id: Int) async throws -> User? {
    // ...
    return User()
}
```

12:09 In `Users`, we want to be able to call that function:

```swift
struct Users: Rule {
    var id: Int

    var rules: some Rule {
        if let _ = try await loadUser(id: id) {
            // ...
        }
    }
}
```

12:21 The first thing we need to do to make this work is add a method to `RuleBuilder` to support if statements that don't have `else` branches. Specifically, we need to implement the `buildOptional` method for this:

```swift
@resultBuilder
public struct RuleBuilder {
    // ...

    public static func buildOptional<R: Rule>(_ component: R?) -> R? {
        return component
    }
}
```

12:59 We can return the optional rule itself as long as we make `Optional` conform. So, we write a conditional conformance for optionals whose wrapped values conform to the `Rule` protocol:

```swift
extension Optional: Rule, BuiltinRule where Wrapped: Rule {
    func execute(environment: EnvironmentValues) async throws -> Response? {
        try await self?.run(environment: environment)
    }
}
```

13:52 The next problem we face is that we aren't allowed to call `try await loadUser(...)` inside the `rules` definition. To create an async context and to allow errors to be thrown, we need to convert `rules` into a function:

```swift
struct Users: Rule {
    var id: Int
    
    func rules() async throws -> some Rule {
        if let _ = try await loadUser(id: id) {
            "User \(id)"
        }
    }
}
```

14:14 This unfortunately means we have to change the `Rule` protocol in our library:

```swift
public protocol Rule {
    associatedtype R: Rule
    @RuleBuilder func rules() async throws -> R
}
```

14:28 Even though the `rules` function is marked `async throws` in the protocol, not every implementation needs to be. If we don't do any async work and we don't throw any errors, we can skip the keywords:

```swift
extension BuiltinRule {
    public func rules() -> Never {
        fatalError()
    }
}

extension Never: Rule {
    public func rules() -> some Rule {
        fatalError()
    }
}
```

14:41 In `run`, we now have to write `try await` when calling the `rules` function. This means that `run` itself also needs to be marked `async throws`:

```swift
extension Rule {
    public func run(environment: EnvironmentValues) async throws -> Response? {
        if let b = self as? BuiltinRule {
            return try await b.execute(environment: environment)
        }
        let m = Mirror(reflecting: self)
        for child in m.children {
            guard let p = child.value as? DynamicProperty else { continue }
            p.install(environment)
        }
        return try await rules().run(environment: environment)
    }
}
```

15:14 The `execute` method on `BuiltinRule` changes as well:

```swift
protocol BuiltinRule {
    func execute(environment: EnvironmentValues) async throws -> Response?
}
```

15:17 These changes propagate through the entire codebase, because we need to update every built-in rule and all of our tests. Most types conforming to `Rule` only need to change their syntax by converting their `rules` properties into functions, but their implementations can remain the same.

16:33 For example, the `rules` function of the `Home` rule doesn't need to be marked `async throws`, even though that of the `Users` rule is. That's because it isn't the rule struct's initializer that's `async throws`, but rather its `rules` implementation:

```swift
struct Users: Rule {
    var id: Int
    
    func rules() async throws -> some Rule {
        if let _ = try await loadUser(id: id) {
            "User \(id)"
        }
    }
}

struct Home: Rule {
    func rules() -> some Rule {
        Users(id: 1)
            .path("users")
        "Home"
    }
}
```

16:53 In our server's handler function, we now `try await` the running of the `Home` value:

```swift
let server = HTTPServer(port: 8002, handler: { request in
    let path = request.path
    let body = path.data(using: .utf8)
    guard let resp = try await Home().run(environment: .init(request: .init(path: request.path))) else {
        return HTTPResponse(statusCode: .notFound)
    }
    return HTTPResponse(statusCode: .ok, body: resp.body)
})
```

17:02 The compiler helps us out by pointing to all the places where code needs to be updated, but it's still very annoying to have to do this. Ideally, we'd avoid forcing the users of our library to do all this work, so it'd be wise to more carefully design our APIs earlier on.

17:51 After we comment out the test assertions — because we can't do async work inside the `XCTAssertEqual` function — our server works again. And now that the rules are async, our server can do all the things it typically does, like I/O operations.

## Next Steps

18:34 There are various things we can do to further improve our library. We could consider adding a `RuleModifier` protocol, similar to SwiftUI's `ViewModifier`. In doing so, we'll find that we'll also need some kind of `AnyRule`, because of how the generics system works.

19:04 We could also look into routing more. It's already possible to define a path for a subrule and to read path components. But at some point, we'll also need to be able to go in the other direction and construct a path from a rule — for example, to link to a specific user profile. And we want to do this in a type-safe way, so we want to avoid strings. It's become common practice to create a routing enum, so it'd make sense to add support for this in our rules.
