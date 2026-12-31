00:06 Today we'll test the networking code we've been working on over the last [few episodes](https://talk.objc.io/collections/networking). Let's look at a simple example.

## Testing the Outcome

00:44 We run our resource that loads a collection's episode titles from our backend, and we populate a text field with the results:

```swift
import AppKit

let label = NSTextField()

func displayEpisodes() {
    let future = URLSession.shared.future(collections).compactMap { $0.first }.flatMap { c in
        URLSession.shared.future(episodes).map { eps in
            eps.filter { ep in ep.collection == c.id }
        }
    }.map { $0.map { $0.title } }
    future.run { label.stringValue = $0?.joined(separator: ",") ?? "" }
}
```

01:50 It doesn't really matter what exactly this example does. It could be any code, buried in an app or a backend, that loads data from a resource and then uses it to do other work, such as updating an app's UI or rendering an HTML page.

02:14 To test the code, we can run it and then check whether its outcome is what we expect — in this case, whether the text field contains a certain value:

```swift
displayEpisodes()
assert(label.stringValue == "")
```

02:35 By calling `displayEpisodes`, we're performing several network requests. This is a bad idea for a unit test, because networking takes a lot of time and the results aren't always predictable. Ideally, we don't do any networking in our tests.

## Uncoupling URLSession

02:53 But as it stands, we have `URLSession.shared` baked into our code. In order to make this code testable, we need to be able to replace the shared session with our own test session. A simple first step would be to stop using `URLSession.shared` throughout the code and to instead use a value that we pass in as a parameter:

```swift
func displayEpisodes(session: URLSession = URLSession.shared) {
    let future = session.future(collections).compactMap { $0.first }.flatMap { c in
        session.future(episodes).map { /*...*/ }
    } // ...
}
```

03:47 This is a simple change now, but it becomes complicated if we're dealing with a hierarchy of classes (e.g. view controllers) because we have to pass on the session to every place we need it.

03:56 We learned an alternative technique from the Kickstarter codebase: [using a global environment struct](https://www.pointfree.co/episodes/ep16-dependency-injection-made-easy) to hold all the singletons and settings we need in our project. The struct has a static property that stores an instance of the struct, and we use this property from anywhere we need to access the session:

```swift
struct Environment {
    let session = URLSession.shared
    static var env = Environment()
}

func displayEpisodes() {
    let future = Environment.env.session.future(collections).compactMap { $0.first }.flatMap { c in
        Environment.env.session.future(episodes).map { /*...* }
    } // ...
}
```

## Mocking with a Protocol

05:32 For testing, we want to use a mock session that doesn't do any networking. The environment struct makes it easy to swap out the session, because we just need to change it in a single place.

06:15 We define a protocol to which both `URLSession` and our test session can conform:

```swift
protocol Session {
    func load<A>(_ resource: Resource<A>, completion: @escaping (A?) -> ())
}

extension URLSession: Session {}
```

07:03 Then we can take the `future` method, which we added to `URLSession` last time, and move it onto `Session`. This works because it only depends on the `load` method, which is provided by the protocol:

```swift
extension Session {
    func future<A>(_ resource: Resource<A>) -> Future<A> {
        return Future<A> { cb in
            self.load(resource, completion: cb)
        }
    }
}
```

07:50 And finally, we can say that the environment's session property is of type `Session` instead of `URLSession`, so that we can later replace the value with something else that implements the same protocol:

```swift
struct Environment {
    let session: Session = URLSession.shared
    static var env = Environment()
}
```

08:03 We could also move the `load` method that loads a `CombinedResource` to an extension of `Session`. That way, we wouldn't have to define it for both `URLSession` and our test session.

## Writing TestSession

08:42 Let's write the test session. We add the `load` method to conform to `Session`. Inside this method, we'll use fake responses instead of loading anything from the network:

```swift
struct TestSession: Session {
    func load<A>(_ resource: Resource<A>, completion: @escaping (A?) -> ()) {
        // ...
    }
}
```

08:56 Now we need some mock data, because we have to call the completion handler with a result type that matches up with the resource being loaded. We write a struct to combine a resource with a response:

```swift
struct ResourceAndResponse<A> {
    let resource: Resource<A>
    let response: A?
}
```

09:42 Unfortunately, this definition doesn't work for us, because we'll have various `ResourceAndResponse` structs, all with different resource types (one for the collections resource, one for the episodes, and so on), and we need to store these structs in an array. And because all elements in an array have to be the same type, we can't make the `ResourceAndResponse` struct generic.

10:14 We make the struct non-generic by storing a `Resource<Any>` and a response of `Any?`. We use a type-safe initializer to make sure we don't construct a value with a resource and a response that don't match up:

```swift
struct ResourceAndResponse {
    let resource: Resource<Any>
    let response: Any?
    init<A>(_ resource: Resource<A>, response: A?) {
        // ...
    }
}
```

10:47 In the initializer, we map over the resource to tell the compiler that it's possible to convert it from a `Resource<A>` to a `Resource<Any>`. We do the same thing with the response parameter because it's an `Optional<A>` and, just like with `Resource`, we need to convert its contained type to `Any`:

```swift
struct ResourceAndResponse {
    let resource: Resource<Any>
    let response: Any?
    init<A>(_ resource: Resource<A>, response: A?) {
        self.resource = resource.map { $0 }
        self.response = response.map { $0 }
    }
}
```

11:18 Now we can store an array of these structs and let the `load` method look up the response for a given resource. In order to look up this response, we need to compare the passed-in resource to the resources stored in the `responses` array. 

Unfortunately, `Resource` doesn't implement `Equatable`, and it can't because it stores a function and we can't equate two functions directly. So we take a shortcut and look up the resource by its `URLRequest` property. Given the fact that `URLRequest`'s implementation of `Equatable` doesn't take all of its properties into account (e.g. the body of a POST request), this doesn't always work, but it does for our simple use case.

13:02 After we find the right resource and response, we need to check the response's type. We actually don't expect it not to match up with the resource, but since we've stored it as an `Any?`, we should be careful and add this check to the guard statement:

```swift
struct TestSession: Session {
    var responses: [ResourceAndResponse]

    func load<A>(_ resource: Resource<A>, completion: @escaping (A?) -> ()) {
        guard let resAndRes = responses.first(where: { $0.resource.urlRequest == resource.urlRequest }), let response = resAndRes.response as? A? else {
            fatalError("No such resource: \(resource.urlRequest.url)")
        }
        // ...
    }
}
```

13:42 If all checks are passed, we can call the completion handler with the response:

```swift
struct TestSession: Session {
    var responses: [ResourceAndResponse]

    func load<A>(_ resource: Resource<A>, completion: @escaping (A?) -> ()) {
        guard let resAndRes = responses.first(where: { $0.resource.urlRequest == resource.urlRequest }), let response = resAndRes.response as? A? else {
            fatalError("No such resource: \(resource.urlRequest.url)")
        }
        completion(response)
    }
}
```

## Creating a Test Environment

13:54 Now we can set up our test suite. We first create a test session with an empty array of mock responses, and we create a test environment that stores the session:

```swift
let testSession = Session(responses: [])
let testEnv = Environment(session: testSession)
```

14:52 For this, we need to write an initializer for `Environment` that lets us specify the session we want to store:

```swift
struct Environment {
    let session: Session
    static var env = Environment()

    init(session: Session = URLSession.shared) {
        self.session = session
    }
}
```

15:31 Finally, we assign our test environment to the static `env` property so that it gets used by the code we want to test:

```swift
Environment.env = testEnv

displayEpisodes()
assert(label.stringValue == "")
```

15:45 We immediately get a crash in our console, because the test session couldn't find a `Resource<[Collection]>`. This is what we want to happen, because we haven't yet added any mock responses to the test session.

## Providing Mock Responses

16:01 As a first version, we create a `ResourceAndResponse` value from the `collections` resource and an empty array for its response:

```swift
let testSession = Session(responses: [
    ResourceAndResponse(collections, response: [])
])
```

16:36 This gets rid of the error, meaning the test session has called us back with the empty array and the text field remained empty.

16:44 Because of the type-safe initializer on `ResourceAndResponse`, the compiler doesn't let us construct responses that don't make sense. For example, we can't use a string to respond to the collections resource:

```swift
ResourceAndResponse(collections, response: "asd") // compiler error
```

16:59 When we supply a non-empty array of collections, as well as a mock response for an episodes resource, we can verify that the text field now contains the correct value:

```swift
let testSession = Session(responses: [
    ResourceAndResponse(collections, response: [Collection(title: "Test", id: "test"]),
    ResourceAndResponse(episodes, response: [Episode(number: 1, title: "Test", collection: "test"]),
])

// ...

displayEpisodes()
assert(label.stringValue == "Test")
```

18:14 No errors means we passed the test! And it's worth mentioning that we're able to check the label's text right after we run the code, because our test session works synchronously. It calls us back immediately with a response because it doesn't have to do any networking.

18:33 What we're testing here is our code inside the `displayEpisodes` function, and not the networking or JSON serialization parts. That's why it's nice we can use our actual models, like `Collection` and `Episode`, to provide test values instead of JSON strings or `Data`.

## Verifying Executed Resources

18:56 Another useful addition to the test suite is to check that all expected resources are being loaded. Then we can write our test in a way that more precisely describes what we expect to happen, and it should fail if any of the provided resources don't get executed.

19:38 We add a method on `TestSession` to verify that the mock responses array is empty, and we call it after our tested code is run:

```swift
displayEpisodes()
assert(label.stringValue == "Test")
testSession.verify()
```

```swift
struct TestSession: Session {
    var responses: [ResourceAndResponse]

    // ...

    func verify() {
        assert(responses.isEmpty)
    }
}
```

20:03 For every load, we remove the found `RequestAndResponse` from the array. Because `TestSession` is a struct, we now have to mark `load` as mutating, which means we have to mark the protocol method as mutating as well.

20:24 But this causes a problem. If we look at the `future` method, we see that we call `self.load` from inside an escaping closure, which means that `self` gets captured in the closure. This won't work, because if `self` is captured and mutated, we'll be working with a copy, which makes it impossible for us to keep track of which resources are done.

21:00 Besides, it doesn't feel right to have to mark `load` as mutating in every implementation of `Session` just because `TestSession` needs it. So instead, we turn `TestSession` into a class. That way, `load` can mutate the responses array under the hood.

21:21 We then need an initializer, and in the process, we can also make the `responses` property private:

```swift
class TestSession: Session {
    private var responses: [ResourceAndResponse]
    init(responses: [ResourceAndResponse]) {
        self.responses = responses
    }

    // ...
}
```

21:37 In the `load` method, we look up the index of the requested resource, and we remove the response before we call the completion handler:

```swift
class TestSession: Session {
    // ...
    
    func load<A>(_ resource: Resource<A>, completion: @escaping (A?) -> ()) {
        guard let idx = responses.firstIndex(where: { $0.resource.urlRequest == resource.urlRequest }), let response = responses[idx].response as? A? else {
            fatalError("No such resource: \(resource.urlRequest.url)")
        }
        responses.remove(at: idx)
        completion(response)
    }

    func verify() {
        assert(responses.isEmpty)
    }
}
```

22:23 The playground runs without any errors now, and when we duplicate one of the mock resources, we correctly get an error because this extra resource doesn't get loaded by our code.

## Final Thoughts

22:42 There's another approach to verify the loading of all resources — one that doesn't require us to use a class instead of a struct. We won't type it out now, but we could also wrap the execution of our tests in a function and pass that function to the test session to be executed. Inside that function, we could use a local, mutable copy of the responses array.

23:11 Beyond this demo, it would be a good next step to migrate our test suite to `XCTest` and remove the fatal errors.

23:24 Before we wrap up, we want to emphasize that we're currently only testing higher-level application code; we're just verifying the correct endpoints get called and that the overall result meets our expectation. We're not testing `CombinedResource`'s combining functions, like `flatMap` and `zip`, nor are we testing whether we're using those functions correctly.

24:26 We'll leave this series for now, but as always, we're open to questions or feature requests for this library.
