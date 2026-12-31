00:06 In the last episode, we simplified the tiny networking library by using `Codable` for parsing JSON, implementing `map` on `Resource`, and doing a few other things.

00:26 Today, we'll add the ability to define resources that consist of more than one request, and we'll do so by implementing `flatMap`.

00:43 For a few pages in our Swift Talk backend, we need to query a third-party API multiple times. Ideally, we would perform these requests in parallel, but we can start by doing them serially and construct the result we want after all the requests are done.

## Serial Requests

01:07 We can write down an example of these combined requests. Let's say we want to load the episodes of the first collection. Inside a function, we would load the collections resource first and check that there's a result. If we don't have any collections, we have to call the completion handler with `nil` and return the following:

```swift
func loadEpisodes(_ completion: @escaping ([Episode]?) -> ()) {
    URLSession.shared.load(collections) { colls in
        guard let c = colls?.first else { completion(nil); return }
        // ...
    }
}
```

02:16 In the past, we've made the mistake of forgetting to call the completion handler at this point and instead only returning from the function. Unfortunately, the compiler doesn't warn us about not calling the completion handler; it's just something we have to remember to do at each step.

02:41 If we do have a collection, we can make the second request to load the episodes. 

We don't actually have an endpoint for episodes of a specific collection, so as a workaround, we load all episodes and then call the completion handler with the episodes filtered by whether or not they belong to the selected collection:

```swift
func loadEpisodes(_ completion: @escaping ([Episode]?) -> ()) {
    URLSession.shared.load(collections) { colls in
        guard let c = colls?.first else { completion(nil); return }
        URLSession.shared.load(episodes) { eps in
            completion(eps?.filter { $0.collection == c.id })
        }
    }
}
```

03:18 When we perform our request, we see that it works the way we expect:

```swift
loadEpisodes { print($0) }
```

03:35 It's not very difficult to write this code, but there are some things we don't like about it. What we really just want to express here is: first load the collections, then load the episodes of the first collection. But our code has a lot of added noise from having to deal with the actual loading and calls to the completion handler at every step along the way.

## Combining Resources with flatMap

03:57 To make the code easier to read, we can implement `flatMap` and pass it a function that encapsulates the logic of how one resource depends on another. Any time we want to load a number of resources in succession, we can then simply call `flatMap`.

04:44 Let's look back at our `Resource` struct. It holds a request and a parse function, and we defined `map` on it. But we can't define `flatMap` because `Resource` is inherently a single request:

```swift
struct Resource<A> {
    var urlRequest: URLRequest
    let parse: (Data) -> A?
}

extension Resource {
    func map<B>(_ transform: @escaping (A) -> B) -> Resource<B> {
        return Resource<B>(urlRequest: urlRequest) { self.parse($0).map(transform) }
    }
}
```

05:03 So to define a `flatMap` function, we could change `Resource`, or we could write a wrapper. We like how simple `Resource` is now, so we'll try the wrapper approach first.

05:23 We define the wrapper as an enum, and its first case is a representation of a single resource:

```swift
enum CombinedResource<A> {
    case single(Resource<A>)
    // ...
}
```

05:52 Then it will have a `flatMap` method that takes a transform function that creates a second resource from the results of the first one:

```swift
extension CombinedResource {
    func flatMap<B>(_ transform: @escaping (A) -> CombinedResource<B>) -> CombinedResource<B> {
        // ...
    }
}
```

06:35 Using this enum wrapper, we can write our example in a new way. We map over the collections resource to get a resource for the first collection, for which we'll take a shortcut, and we'll — for now — force-unwrap the result from `first` to avoid a doubly nested optional, since we don't have `compactMap`:

```swift
collections.map { $0.first! }
```

07:21 We then wrap this resource in a `CombinedResource.single` so we can `flatMap` over it to create a sequence:

```swift
CombinedResource.single(collections.map { $0.first! })
```

07:34 The `flatMap` closure receives a single collection, and we have to return a resource of episodes wrapped in a `CombinedResource.single`. We map over our all episodes resource to filter out the ones that don't belong to the collection:

```swift
let eps: CombinedResource<[Episode]> = CombinedResource.single(collections.map { $0.first! }).flatMap { c in
    .single(episodes.map { eps in eps.filter { ep in ep.collection == c.id } })
}
```

08:38 That's more compact than what we had before. The syntax can be improved, but the good thing is that this code is decoupled from `URLSession`. We're not loading anything yet; we're only defining the steps we need to take to load our resources, and we'll also need an interpreter to execute those steps.

09:17 But first, we have to actually implement `flatMap`, because we only wrote the signature. In `flatMap`, we'll need a second case on `CombinedResource` to represent a sequence of two requests.

09:36 Users of `CombinedResource` should always call `flatMap` to create a sequence instead of manually creating one of these sequence enum cases. We can’t make the case private, so we use an underscore to indicate to the user that they should consider this case to be private:

```swift
indirect enum CombinedResource<A> {
    case single(Resource<A>)
    case _sequence(CombinedResource<B>, (B) -> CombinedResource<A>)
}
```

10:13 The problem is we can't write our case the way we did: today's Swift doesn't let us add a generic type parameter to an enum case. There are some workarounds, but they're very complicated. Something we can do is erase the `B` type:

```swift
indirect enum CombinedResource<A> {
    case single(Resource<A>)
    case _sequence(CombinedResource<Any>, (Any) -> CombinedResource<A>)
}
```

Although the enum case stores an `Any`, the interface to the outside — the `flatMap` method — is still type-safe.

11:21 Now we can use the sequence case inside `flatMap`. We'll have to convert `self` to a `Resource<Any>`, which we'll do in a bit, so for the moment, let's assume it already works.

12:00 The second associated value of the sequence case is a function that takes the first request's result and returns a new resource, which is exactly what the passed-in `transform` function does. We create a closure from which we call `transform`:

```swift
extension CombinedResource {
    func flatMap<B>(_ transform: @escaping (A) -> CombinedResource<B>) -> CombinedResource<B> {
        return CombinedResource<B>._sequence(self, { x in
            transform(x as! A)
        })
    }
}
```

12:32 We force-cast to `A` because we know this is safe. Users of our library don't need to worry or even know about it, because `flatMap` uses the actual types.

12:46 Now, in order to convert `self` into a `Resource<Any>` — the task we postponed earlier — we add a helper property: `asAny`. 

To convert the `.single` case, we map over the contained resource and return `$0`. That might seem like it doesn't do anything, but it allows the compiler to interpret the return type of the closure to be an `Any`:

```swift
extension CombinedResource {
    var asAny: CombinedResource<Any> {
        switch self {
        case let .single(r): return .single(r.map { $0 })
        // ...
        }
    }
    
    // ...
}
```

13:56 To convert the `._sequence` case, we return another `._sequence` with the same left-hand-side value, but with a new function that transforms to a `CombinedResource<Any>` instead of a `CombinedResource<A>`:

```swift
extension CombinedResource {
    var asAny: CombinedResource<Any> {
        switch self {
        case let .single(r): return .single(r.map { $0 })
        case let ._sequence(l, transform): return ._sequence(l, { x in
            transform(x).asAny
        })
        }
    }
    
    func flatMap<B>(_ transform: @escaping (A) -> CombinedResource<B>) -> CombinedResource<B> {
        return CombinedResource<B>._sequence(self.asAny, { x in
            transform(x as! A)
        })
    }
}
```

## Loading Combined Resources

15:31 This makes our code compile again, but we're not yet using our `CombinedResource` definition; we still need an interpreter to perform the requests. We add an overload of the `load` method on `URLSession` that takes a `CombinedResource` and a callback:

```swift
extension URLSession {
    func load<A>(_ resource: CombinedResource<A>, completion: @escaping (A?) -> ()) {
        // ...
    }
}
```

16:26 We switch over the combined resource, and if it's a `.single`, we can call the original version of `load` with the contained `Resource`:

```swift
extension URLSession {
    func load<A>(_ resource: CombinedResource<A>, completion: @escaping (A?) -> ()) {
        switch resource {
        case let .single(r): load(r, completion: completion)
        // ...
        }
    }
}
```

16:57 In the `._sequence` case, we have to do a little more work. We start by loading the left-hand-side resource, and then we check whether or not the load was successful. 

This is the one place where we have to do this check and call the completion handler with `nil` if the load fails. Each combined resource will use this same piece of code, so we never have to think about this logic again:

```swift
extension URLSession {
    func load<A>(_ resource: CombinedResource<A>, completion: @escaping (A?) -> ()) {
        switch resource {
        case let .single(r): load(r, completion: completion)
        case let ._sequence(l, transform):
            load(l) { result in
                guard let x = result else { completion(nil); return }
                // ...
            }
        }
    }
}
```

18:00 If the result is not `nil`, we call `transform` to get the second resource, a `CombinedResource<B>`, which we can load recursively:

```swift
extension URLSession {
    func load<A>(_ resource: CombinedResource<A>, completion: @escaping (A?) -> ()) {
        switch resource {
        case let .single(r): load(r, completion: completion)
        case let ._sequence(l, transform):
            load(l) { result in
                guard let x = result else { completion(nil); return }
                self.load(transform(x), completion: completion)
            }
        }
    }
}
```

18:34 Let's see if this works. We update the load call and see that we get the correct result:

```swift
URLSession.shared.load(eps) { print($0) }
```

## Small Wrapper Helper

18:51 One small improvement we can make is that of adding a property on `Resource` that wraps the resource in a `CombinedResource.single`:

```swift
extension Resource {
    var c: CombinedResource<A> {
        return .single(self)
    }
}
```

19:27 This cleans up the syntax of our resource definition:

```swift
let eps: CombinedResource<[Episode]> = collections.map { $0.first! }.c.flatMap { c in
    episodes.map { eps in eps.filter { ep in ep.collection == c.id } }.c
}
```

## About map and zip

20:03 After `flatMap`, it would also be useful to have `map` and `zip`:

```swift
extension CombinedResource {
    // ...

    func map<B>(_ transform: @escaping (A) -> B) -> CombinedResource<B> {
        fatalError()
    }
    
    func zip<B>(_ other: CombinedResource<B>) -> CombinedResource<(A,B)> {
        fatalError()
    }
}
```

20:18 We don't use `map` to combine multiple requests, but rather to synchronously transform a single, existing resource.

20:50 Meanwhile, `zip` loads two separate resources, and when they're done, it returns a tuple containing both results.

21:35 Once we've implemented all these functions, we can combine them to create a complex structure of resources. We could first have three resources that load in parallel, followed by another resource that combines values from the previous three resources, and so on and so forth.

22:01 And in theory, the way we define resource values makes it easy to test as well. For example, we could check if a certain resource is a sequence or a zip.

22:25 As our next step, we'll implement `map` and `zip`, and then we'll look at how to test our combined resources.
