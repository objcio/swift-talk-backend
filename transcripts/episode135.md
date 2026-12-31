00:06 Last week we started to work on combined resources. By implementing `flatMap`, we could define a sequence of resources that are loaded serially. This is useful if we need the result of one request in order to create another.

## Adding compactMap to Resource

00:37 We also defined the signatures for `map` and `zip`. But before we implement those functions, there's one small thing we want to fix: in our definition of a resource that loads the first collection of an array, we had to force-unwrap the result from `first` because we didn't yet have `compactMap`.

01:14 `compactMap` is similar to `map`, except it takes a transform function that returns an optional type. If it's operating on a non-`nil` value, then it forwards this value into the transform function. Otherwise, it simply returns `nil` without nesting the optionals. 

In our implementation, we return a new resource with a parsing function that first calls the original resource's `parse` function. Then it `flatMap`s the parsed result using the passed-in `transform` function:

```swift
extension Resource {
    func compactMap<B>(_ transform: @escaping (A) -> B?) -> Resource<B> {
        return Resource<B>(urlRequest: urlRequest, parse: { data in
            self.parse(data).flatMap(transform)
        })
    }
}
```

## Implementing zip

02:45 Let's continue by implementing `zip`. This function will allow us to perform two requests in parallel. The interpreter will execute these requests and wait for all of them to complete before returning a combined result.

03:16 Performing the requests in parallel is straightforward, but the combining of the results in a thread-safe way is the actual challenge. We just have to get it right once, and then we can keep reusing the logic for every combination of resources we need to make.

03:47 Just like how `flatMap` returns a `CombinedResource._sequence`, we want to return a new `CombinedResource` from `zip`. We add another pseudo-private case, `._zipped`, which stores two type-erased `CombinedResource`s:

```swift
indirect enum CombinedResource<A> {
    case single(Resource<A>)
    case _sequence(CombinedResource<Any>, (Any) -> CombinedResource<A>)
    case _zipped(CombinedResource<Any>, CombinedResource<Any>)
}
```

04:48 Now we have to handle this extra case in the `asAny` helper, which is easy, because the stored resources are already of type `CombinedResource<Any>`:

```swift
extension CombinedResource {
    var asAny: CombinedResource<Any> {
        switch self {
        // ...
        case let ._zipped(l, r): return ._zipped(l, r)
        }
    }
}
```

05:24 In the `zip` function, we type-erase the receiver and the `other` resource, and we wrap them in a `._zipped`:

```swift
extension CombinedResource {
    func zip<B>(_ other: CombinedResource<B>) -> CombinedResource<(A,B)> {
        return CombinedResource<(A,B)>._zipped(self.asAny, other.asAny)
    }
}
```

06:15 In the interpreter, we load the two resources:

```swift
extension URLSession {
    func load<A>(_ resource: CombinedResource<A>, completion: @escaping (A?) -> ()) {
        switch resource {
        // ...
        case let ._zipped(l, r):
            var resultA: Any?
            var resultB: Any?
            load(l) { resultA = $0 }
            load(r) { resultB = $0 }
        }
    }
}
```

07:43 We have to wait for both of the two requests to finish before we can combine their results. We choose to do this using a `DispatchGroup`. Each time we start a load, we call `group.enter()`, and when a load finishes, we call `group.leave()`:

```swift
extension URLSession {
    func load<A>(_ resource: CombinedResource<A>, completion: @escaping (A?) -> ()) {
        switch resource {
        // ...
        case let ._zipped(l, r):
            let group = DispatchGroup()
            var resultA: Any?
            var resultB: Any?
            group.enter()
            load(l) { resultA = $0; group.leave() }
            group.enter()
            load(r) { resultB = $0; group.leave() }
        }
    }
}
```

08:38 When we get notified that the group is empty, that means both requests are done. We then check that we were able to load both results. If one or both are `nil`, we call the completion handler with `nil` and return immediately.

09:48 If we have both results, we combine them in a tuple, and we convert this tuple back to the correct type by force-casting to `A`:

```swift
extension URLSession {
    func load<A>(_ resource: CombinedResource<A>, completion: @escaping (A?) -> ()) {
        switch resource {
        // ...
        case let ._zipped(l, r):
            let group = DispatchGroup()
            var resultA: Any?
            var resultB: Any?
            group.enter()
            load(l) { resultA = $0; group.leave() }
            group.enter()
            load(r) { resultB = $0; group.leave() }
            group.notify(queue: .global(), execute: {
                guard let x = resultA, let y = resultB else {
                    completion(nil); return
                }
                completion((x, y) as! A)
            })
        }
    }
}
```

10:21 When we test `zip` with a collections resource and an episodes resource, we see that we've successfully loaded a tuple with an array of collections and an array of episodes:

```swift
URLSession.shared.load(collections.c.zip(episodes.c)) { print($0) }
```

10:42 The zipped resources are loaded in parallel. We may not notice a big difference in our example, but in the Swift Talk backend, we have one place where we load four or five requests at the same time, and we save a lot of time there by not having to load those requests one after the other.

## Implementing map

11:02 The next step is to implement `map`. There are two ways we can go about this. We could add another case to `CombinedResource`, just like we did for `zip` and `flatMap`. But let's try transforming the existing cases instead.

11:30 We switch on `self`, and in the `.single` case, we transform the contained `Resource`:

```swift
extension CombinedResource {
    func map<B>(_ transform: @escaping (A) -> B) -> CombinedResource<B> {
        switch self {
        case let .single(r): return .single(r.map(transform))
        // ...
        }
    }
}
```

11:48 In the `._sequence` case, we return a new sequence with the same left-hand side resource and a new transforming function. Inside this function, we use the sequence's contained transforming function to convert the left-hand side resource to a `CombinedResource<A>`, and then we recursively transform that resource by calling `map` on it:

```swift
extension CombinedResource {
    func map<B>(_ transform: @escaping (A) -> B) -> CombinedResource<B> {
        switch self {
        // ...
        case let ._sequence(l, f):
            return ._sequence(l, { x in
                f(x).map(transform)
            })
        // ...
        }
    }
}
```

12:47 The last case, `._zipped`, is problematic. The enum case holds two `CombinedResource<Any>`s, so there's nothing for us to transform: the creation of the result tuple is done later by the interpreter. In order to transform the `._zipped` case, we need to store the combining function in the case itself:

```swift
indirect enum CombinedResource<A> {
    // ...
    case _zipped(CombinedResource<Any>, CombinedResource<Any>, (Any, Any) -> A)
}
```

14:33 We update the `asAny` helper to include the combining function. We use a closure to call the function, which works because the result, of type `A`, can be interpreted as `Any`:

```swift
extension CombinedResource {
    var asAny: CombinedResource<Any> {
        switch self {
        // ...
        case let ._zipped(l, r, f): return ._zipped(l, r, { x, y in
            f(x, y)
        })
        }
    }
}
```

15:31 In `map`, we can now transform the combining function to produce a `B`:

```swift
extension CombinedResource {
    func map<B>(_ transform: @escaping (A) -> B) -> CombinedResource<B> {
        switch self {
        // ...
        case let ._zipped(l, r, f):
            return CombinedResource<B>._zipped(l, r, { x, y in
                transform(f(x, y))
            })
        }
    }
}
```

16:34 In the interpreter, we no longer return a tuple, but we call the stored combining function from the `._zipped` case to create the result:

```swift
extension URLSession {
    func load<A>(_ resource: CombinedResource<A>, completion: @escaping (A?) -> ()) {
        switch resource {
        // ...
        case let ._zipped(l, r, transform):
            let group = DispatchGroup()
            var resultA: Any?
            var resultB: Any?
            group.enter()
            load(l) { resultA = $0; group.leave() }
            group.enter()
            load(r) { resultB = $0; group.leave() }
            group.notify(queue: .global(), execute: {
                guard let x = resultA, let y = resultB else {
                    completion(nil); return
                }
                completion(transform(x, y))
            })
        }
    }
}
```

17:12 In our implementation of `zip`, we have to provide the combining function that force-casts the results and puts them in a tuple:

```swift
extension CombinedResource {
    func zip<B>(_ other: CombinedResource<B>) -> CombinedResource<(A,B)> {
        return CombinedResource<(A,B)>._zipped(self.asAny, other.asAny, { x, y in
            (x as! A, y as! B)
        }
    }
}
```

17:53 Now that we have `map`, we could, for example, use it to convert our episodes resource into a resource of episode titles:

```swift
let eps: CombinedResource<[String]> = collections.compactMap { $0.first }.c.flatMap { c in
    episodes.map { eps in eps.filter { ep in ep.collection == c.id } }.c
    }.map { $0.map { $0.title } }
```

## A More Generic zip

18:35 We can add a more generic version of `zip` — conventionally called `zipWith` — which calls a custom combining function to produce its result. Our `zip` is basically a specialized version of `zipWith`:

```swift
extension CombinedResource {
    func zipWith<B, C>(_ other: CombinedResource<B>, _ combine: @escaping (A,B) -> C) -> CombinedResource<C> {
        return CombinedResource<C>._zipped(self.asAny, other.asAny, { x, y in
            combine(x as! A, y as! B)
        })
    }
    
    func zip<B>(_ other: CombinedResource<B>) -> CombinedResource<(A,B)> {
        return zipWith(other, { ($0, $1) })
    }
}
```

20:29 `zipWith` allows us to do things other than wrapping the two results in a tuple. Let's say we have a resource that loads an email address and one that loads a name. We can use `zipWith` to create a resource that loads a `User` struct — this is one step less than zipping the results into a tuple and then mapping over the tuple to create a `User`.

## Next Steps

21:07 There are a few more things we'll do with our networking library in the following episodes. First, we'll write an alternative version of the library using promises (or futures). And later, we'll look into testing our resources.

21:38 We'll leave today with an interesting exercise. In the beginning of this episode, we added `compactMap` to `Resource`, but the same function can also be implemented for `CombinedResource`. It's a little bit tricky to do, so here's a hint: we approached it similarly to how we wrote `CombinedResource.map`, but we had to let the types guide us a bit more...
