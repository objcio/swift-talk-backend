0:06 In the [first episode](https://talk.objc.io/episodes/S01E01-networking) of Swift Talk, we built a lightweight networking layer that uses resource structs to bundle all the information needed for a particular endpoint, including a function that knows how to parse the data.
0:18 However, the functionality of this networking code is still very limited. Thus far, we can only make GET requests.
0:22 Back then, we were pretty confident that this code would be easy to extend if we needed to add new functionality.
0:26 So in today's episode, we'll put this to the test and add support for POST requests. 
0:32 We need POST requests to register push notification tokens with our server.

## Adding an `HttpMethod` Enum

0:52 As the first step, we'll create an enum that represents the type of HTTP request.
0:57 This enum is backed by a `String` so that we can assign the values `"GET"` and `"POST"` to the enum cases:

```swift
enum HttpMethod: String {
    case get = "GET"
    case post = "POST"
}
```

1:19 Next, we add a `method` property on the `Resource` struct:

```swift
struct Resource<A> {
    let url: NSURL
    let method: HttpMethod
    let parse: (NSData) -> A?
}
```

1:24 Although we can now specify the type of the request, we also need the ability to store the request's body somewhere.
1:48 One possibility would be to create a `body` property on `Resource`, which is of type `NSData?`. 
2:00 It's optional because we only need the body data in case of a POST request:

```swift
struct Resource<A> {
    let url: NSURL
    let method: HttpMethod
    let body: NSData?
    let parse: (NSData) -> A?
}
```

2:11 However, this results in an ambiguous API. Although it doesn't make sense to set the body data for a GET request, you can still do so.
2:26 To solve this issue, we can store the body data within the `HttpMethod` enum by adding an associated value on the `.post` case.
2:46 The downside is that the enum can no longer be `RawRepresentable`.
2:51 We have to remove the `String` backing type and manually implement a computed property that returns the string representation for each case:

```swift
enum HttpMethod {
    case get
    case post(NSData)
}

extension HttpMethod {
    var method: String {
        switch self {
        case .get: return "GET"
        case .post: return "POST"
        }
    }
}
```

3:13 We also considered making `HttpMethod` conform to `CustomStringConvertible` by adding a `description` property that returns the string representation. However, since `description` is more geared toward printing out the value, it seems like a cleaner solution to introduce our own property.

3:52 Before we create our first `.post` resource, we'll fix the resource initializer by simply assigning `.get` to the `method` property. We'll add the correct code there later on:

```swift
extension Resource {
    init(url: NSURL, parseJSON: (AnyObject) -> A?) {
        self.url = url
        self.method = .get
		// ...
    }
}
```

## Creating a POST Resource

4:06 As an example, we'll create a push notification resource. The result of this call is a boolean that indicates whether or not the token has been successfully registered.
4:27 Since we also need to pass in the token to the resource, we create a function to configure it. 
5:09 To keep things simple, we'll use an empty URL and return `true` from the resource's parsing function:

```swift
func pushNotification(token: String) -> Resource<Bool> {
    let url = NSURL(string: "")!
    let bodyData = // TODO
    return Resource(url: url, method: .post(bodyData), parse: { _ in
        return true
    })
}
```

5:21 To construct the body data, we create a dictionary and then serialize it to `NSData` using the `NSJSONSerialization` API:

```swift
func pushNotification(token: String) -> Resource<Bool> {
    let url = NSURL(string: "")!
    let dictionary = ["token": token]
    let bodyData = try! NSJSONSerialization.dataWithJSONObject(dictionary, options: [])
	// ...
}
```

5:54 We use `try!` for the JSON serialization call because we know that the dictionary is valid JSON.

6:14 While this works nicely to create one POST resource, we'll have to repeat the JSON serialization code for every additional POST resource we want to write.
6:31 It would be much nicer to encapsulate this in our existing initializer on `Resource`, which creates JSON resources.

6:44 The first step is to add a `method` parameter to the initializer. We use `.get` as a default value for this parameter:

```swift
extension Resource {
    init(url: NSURL, method: HttpMethod = .get, parseJSON: (AnyObject) -> A?) {
        self.url = url
        self.method = method
		// ...
    }
}
```

7:01 Here we run into a problem: to create a POST request, we want to pass the body in as a JSON dictionary. However, in the definition of `HttpMethod`, we've hardcoded the type of the POST data to be `NSData`.
7:15 As a result, we can't use the `HttpMethod` type to pass in JSON data to this initializer.
7:23 To fix this, we'll make `HttpMethod` generic:

```swift
enum HttpMethod<Body> {
    case get
    case post(Body)
}
```

7:40 In `Resource`, we can specify the type of the body data to be `NSData`, since that's what we have to pass on to `NSURLSession` at some point:

```swift
struct Resource<A> {
    let url: NSURL
    let method: HttpMethod<NSData>
    let parse: (NSData) -> A?
}
```

7:57 Now we can change the `Resource` initializer's `method` parameter to be of type `HttpMethod<AnyObject>`:
	
```swift
init(url: NSURL, method: HttpMethod<AnyObject> = .get, parseJSON: (AnyObject) -> A?)
```

8:06 In case of a POST request, we now have to take the JSON data that's associated with the `.post` instance and convert it into `NSData` within the initializer.
8:14 For this, we switch on `method` to handle both cases.
8:23 The `.get` case is very simple: we just assign `.get` to the `method` property.
8:31 In the `.post` case, we bind the associated value and transform it into `NSData` using the same JSON serialization code that we wrote before:

```swift
extension Resource {
    init(url: NSURL, method: HttpMethod<AnyObject> = .get, parseJSON: (AnyObject) -> A?) {
        self.url = url
        switch method {
        case .get:
            self.method = .get
        case .post(let json):
            let bodyData = try! NSJSONSerialization.dataWithJSONObject(json, options: [])
            self.method = .post(bodyData)
        }
        // ...
    }
}
```

9:10 Using this initializer makes it very simple to create our push notification resource:

```swift
func pushNotification(token: String) -> Resource<Bool> {
    let url = NSURL(string: "")!
    let dictionary = ["token": token]
    return Resource(url: url, method: .post(dictionary), parseJSON: { _ in
        return true
    })
}
```

## Creating `map` on `HttpMethod`

9:26 We can still improve the initializer on `Resource` because it's become too complex.
9:37 Looking at the switch statement, we can see that what it does is very similar to `map` on optionals. If we have an associated value, it applies a transform to it; otherwise it just returns itself.
9:49 We can pull this logic out by implementing `map` on the `HttpMethod` enum.

9:56 `map` functions all have the same pattern: they're generic over the result type `B`, and they take a function that transforms the existing value to a new value of the result type. In our case, the result of `map` is `HttpMethod<B>`:
	
```swift
extension HttpMethod {
    func map<B>(f: (Body) -> B) -> HttpMethod<B> {
		// ...
    }
}
```

10:25 Now we can take the switch statement from our initializer and move it into the `map` function.
10:30 Instead of switching on `method`, we now switch on `self`.
10:36 And instead of assigning the result to `self.method`, we return it.
10:53 In the `.post` case, we call the transform function on the associated value:

```swift
extension HttpMethod {
    func map<B>(f: (Body) -> B) -> HttpMethod<B> {
        switch self {
        case .get:
            return .get
        case .post(let body):
            return .post(f(body))
        }
    }
}
```

11:09 This implementation of `map` is exactly the same as on `Optional`.
11:15 If we would rename the `.get` case to `.none` and the `.post` case to `.some`, we would have reimplemented `Optional`.
11:28 Here you can see how `map` makes sense on very different data types. Our `HttpMethod` has a totally different purpose than `Optional` or `Array`, but semantically it makes sense to implement `map` on it.

11:47 Now we can simplify the `Resource` initializer by replacing the switch statement with a call to `map`:

```swift
extension Resource {
    init(url: NSURL, method: HttpMethod<AnyObject> = .get, parseJSON: (AnyObject) -> A?) {
        self.url = url
        self.method = method.map { json in
            // TODO try! is not safe here anymore
            return try! NSJSONSerialization.dataWithJSONObject(json, options: [])
        }
        // ...
    }
}
```

12:11 It's important to note that the `try!` is actually no longer safe. We don't know if the object of type `AnyObject` can be represented in JSON, so the JSON serialization call might actually throw. We'll keep it for now, but that's something we'll have to come back to later.

12:28 Another concern could be the parameter naming of the initializer. Often you would expect that a parameter that's named identical to a property just gets assigned. But in our case, we apply the JSON serialization transform to it. On the other hand, it's clear by the parameter's type, `HttpMethod<AnyObject>`, that it cannot be assigned directly to the `method` property in `Resource`.

## Making POST Requests

13:07 The last step we need to take to actually make POST requests is to adapt our `load` method. Currently, it doesn't take the resource's `method` property into account.

13:24 Right now, we use the `dataTaskWithURL` API, which doesn't work for POST requests.
13:32 We'll change this to `dataTaskWithRequest` and create an `NSURLRequest`.
13:47 We start with an `NSMutableURLRequest` and assign the HTTP method to its `HTTPMethod` property.
14:11 Here we encounter a property naming we'll have to revisit, because to get the method's string representation, we now have to write `resource.method.method`:

```swift
final class Webservice {
    func load<A>(resource: Resource<A>, completion: A? -> ()) {
        let request = NSMutableURLRequest(URL: resource.url)
        request.HTTPMethod = resource.method.method
        // ..
	}
}
```

14:22 To assign the `HTTPBody` in case of a POST request, we use an `if case let` statement:

```swift
final class Webservice {
    func load<A>(resource: Resource<A>, completion: A? -> ()) {
        let request = NSMutableURLRequest(URL: resource.url)
        request.HTTPMethod = resource.method.method
        if case let .post(data) = resource.method {
            request.HTTPBody = data
        }
        NSURLSession.sharedSession().dataTaskWithRequest(request) { data, _, _ in
            completion(data.flatMap(resource.parse))
        }.resume()
    }
}
		
```

14:57 In a way, our `Resource` struct is similar to `NSURLRequest`. The most important difference is that a `Resource` also knows about how to parse the data that's returned from a particular endpoint.
15:09 So it would be nice if we could pull out the code that constructs the `NSURLRequest` from the `load` function.
15:25 There are multiple approaches we can take. One option is to add a computed property to `Resource`:

```swift
extension Resource {
	var request: NSURLRequest {
		// ...
	}
}
```

15:36 That doesn't feel very Swift-like though. In Swift, we'd usually pass the resource into an initializer on `NSURLRequest`.
15:48 However, we can't do that because `NSURLRequest` is immutable. If we add a convenience initializer, we can't modify it after calling `self.init`.

16:12 We could also use a static function on `NSURLRequest`:

```swift
extension NSURLRequest {
	static func request<A>(resource: Resource<A>) -> NSURLRequest {
		// ...
	}
}
```

16:30 However, that doesn't feel very Swift-like either.

16:33 The last option is to create a convenience initializer on `NSMutableURLRequest`:

```swift
extension NSMutableURLRequest {
    convenience init<A>(resource: Resource<A>) {
        self.init(URL: resource.url)
        HTTPMethod = resource.method.method
        if case let .post(data) = resource.method {
            HTTPBody = data
        }
    }
}
```

16:50 None of these options are ideal, but we'll use the initializer on `NSMutableURLRequest` 17:21 Using this initializer cleans up the code in our `load` method quite a bit:

```swift
final class Webservice {
    func load<A>(resource: Resource<A>, completion: A? -> ()) {
        let request = NSMutableURLRequest(resource: resource)
        NSURLSession.sharedSession().dataTaskWithRequest(request) { data, _, _ in
            completion(data.flatMap(resource.parse))
        }.resume()
    }
}
```

17:40 Since the `load` method is the only asynchronous method in our networking code, we like to keep it as simple as possible. 
17:48 Now that we've pulled out the construction of the `NSURLRequest`, we can test this separately, and `load` is still pretty simple.

18:08 As you can see, adding POST support to our networking code didn't make it much more complex.
18:18 From here on out, it should be straightforward to add other HTTP methods like PUT and DELETE in case we need them.
