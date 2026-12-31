00:06 At the end of the [previous episode](https://talk.objc.io/episodes/S01E135-combined-resources-part-2), we promised to show another way of combining multiple requests into one resource using *promises* — or *futures*.

00:24 We're going to port the functionalities of `CombinedResource` to a type called `Future`. We need very little functionality, so instead of importing a large library, we can write our `Future` ourselves as a simple struct with a `run` method that takes a callback. This struct is generic over the type of the callback's parameter:

```swift
struct Future<A> {
    typealias Callback = (A?) -> ()
    let run: (@escaping Callback) -> ()
}
```

02:00 We create a `Future` by defining its `run` function, in which we do whatever we need to generate a result, and from which we eventually call the callback. We use a `Future` by calling `run` with a callback closure.

## Implementing map

02:19 In an extension of `Future`, we'll implement some of the functions we also wrote for `CombinedResource`: `map`, `flatMap`, and `zipWith`.

03:12 Let's start with `map`, the easiest one. We have to return a `Future<B>` with a `run` method that takes a callback. This is the common skeleton for all functions we'll write on `Future`:

```swift
extension Future {
    func map<B>(_ transform: @escaping (A) -> B) -> Future<B> {
        return Future<B> { cb in
            // ...
        }
    }
}
```

03:56 Inside the new future's `run` method, we run the original future by calling `self.run`. In the inner callback, we receive an optional result value, which we transform to the new type, `B`. Finally, we call the outer callback with the transformed result:

```swift
extension Future {
    func map<B>(_ transform: @escaping (A) -> B) -> Future<B> {
        return Future<B> { cb in
            self.run { value in
                cb(value.map(transform))
            }
        }
    }
}
```

## Implementing flatMap

04:46 For `flatMap`, we follow almost the same pattern: we run the original future and then use the passed-in function to transform the result into a new future. However, we have to first unwrap the original result value, because if it's `nil`, we can simply call the callback with `nil` and return. If we have a value, we call the transformed future's `run` method and pass in the callback:

```swift
extension Future {
    func flatMap<B>(_ transform: @escaping (A) -> Future<B>) -> Future<B> {
        return Future<B> { cb in
            self.run { value in
                guard let v = value else {
                    cb(nil); return
                }
                transform(v).run(cb)
            }
        }
    }
}
```

06:13 Here we see how the second future is dependent on the first one: we run the first future, `self`, and once its result is in, we use it to generate a new future, and then we run that. This corresponds with how we used `flatMap` on `CombinedResource` to create a sequence of resources.

## Implementing zipWith

06:34 The third method, `zipWith`, is slightly different. It takes two futures — `self` and `other` — runs them in parallel, and waits for both results to come in before calling the callback.

07:21 With `CombinedResource`, we stored the two resources in an enum case and left the execution logic to the interpreter. We can't do the same thing now, because we have to define our future with a `run` function that does all the work of performing the parallel requests and combining them into a result. In short: we need to move everything the interpreter did with the `CombinedResource._zipped` case into the `zipWith` method itself.

08:37 Inside the zipped future's `run` method, we run both original futures, and we use a `DispatchGroup` to get notified when they're done so that we can combine the results:

```swift
extension Future {
    func zipWith<B, C>(_ other: Future<B>, _ combine: @escaping (A,B) -> C) -> Future<C> {
        return Future<C> { cb in
            let group = DispatchGroup()
            var resultA: A?
            var resultB: B?
            group.enter()
            group.enter() // Note: in the episode, we mistakenly swapped this line and the next, which might introduce a race condition.
            self.run { resultA = $0; group.leave() }
            other.run { resultB = $0; group.leave() }
            group.notify(queue: .global(), execute: {
                guard let x = resultA, let y = resultB else {
                    cb(nil); return
                }
                cb(combine(x,y))
            })
        }
    }
}
```

10:28 With `CombinedResource`, we had to erase the type parameters of our resources in order to internally store the resources in an enum case. The advantage of our new approach is that we can use the actual result types, because we're no longer storing the resources, but instead using them directly inside functions.

## Example Using Futures

11:14 Let's look at last week's example before we try redefining it with futures:

```swift
let eps: CombinedResource<[String]> = collections.compactMap { $0.first }.c.flatMap { c in
    episodes.map { eps in eps.filter { ep in ep.collection == c.id } }.c
}.map { $0.map { $0.title } }
```

11:21 This combined resource loads all the collections and then picks the first one. Next it loads all the episodes in this first collection, and it takes the titles from these episodes.

11:46 Before we can replicate this using futures, we first need to add `compactMap` to `Future` in order to deal with the optional result from picking the first collection from an array. The implementation of `compactMap` only differs from `map` in that it calls `flatMap` on the result value to collapse a doubly nested optional:

```swift
extension Future {
    func compactMap<B>(_ transform: @escaping (A) -> B?) -> Future<B> {
        return Future<B> { cb in
            self.run { value in
                cb(value.flatMap(transform))
            }
        }
    }
}
```

12:52 Just like before, we use the `collections` and `episodes` resources as building blocks for the combined resource:

```swift
let episodes = Resource<[Episode]>(get: URL(string: "https://talk.objc.io/episodes.json")!)
let collections = Resource<[Collection]>(get: URL(string: "https://talk.objc.io/collections.json")!)
```

12:56 We have to turn the `collections` resource into a `Future`. We create this future by defining the `run` function that executes the resource's request. This execution depends on a `URLSession`, so we write a method to create `Future`s from `Resource`s in an extension on `URLSession`:

```swift
extension URLSession {
    func future<A>(_ resource: Resource<A>) -> Future<A> {
        return Future<A> { cb in
            self.load(resource, completion: cb)
        }
    }
}
```

14:24 Now we can use the shared session to create a `Future` from the collections resource. The type of this future is `Future<[Collection]>`:

```swift
let future = URLSession.shared.future(collections)
```

14:48 By calling `compactMap` on the future and returning the first collection, we turn `future` into a `Future<Collection>`:

```swift
let future = URLSession.shared.future(collections).compactMap { $0.first }
```

15:04 The next step is calling `flatMap` to convert the single collection into a `Future<[Episode]>`:

```swift
let future = URLSession.shared.future(collections).compactMap { $0.first }.flatMap { c in
    URLSession.shared.future(episodes)
}
```

15:29 We then map over this episodes future to filter out the episodes that don't belong to the selected collection, and we do this using the exact same code as last week:

```swift
let future = URLSession.shared.future(collections).compactMap { $0.first }.flatMap { c in
    URLSession.shared.future(episodes).map { eps in eps.filter { ep in ep.collection == c.id }}
}
```

15:47 Finally, we map over the episodes future to turn the array of episodes into an array of titles. Now `future`'s type is `Future<[String]>`:

```swift
let future = URLSession.shared.future(collections).compactMap { $0.first }.flatMap { c in
    URLSession.shared.future(episodes).map { eps in eps.filter { ep in ep.collection == c.id }}
}.map { $0.map { $0.title } }
```

16:16 We run the future and print the result to the console, which gives us the (optional) array of strings we expect:

```swift
future.run { print($0) }
```

## Discussion

16:32 Our example looks almost the same as the `CombinedResource` version of the previous episode. The difference is that the `Future` approach is basically a set of functions, and if we want to test a `Future`, we have to run those functions and see what comes out. Testing a `CombinedResource` is easier because we can simply inspect the enum value.

17:22 On the other hand, the implementation of `Future` is easier and it didn't require any type erasure.

17:58 We've gone back and forth between the two versions, and we're not sure if one is better than the other. When we look at how we use the code in practice, there aren't any big differences. Perhaps the only advantage of using the `CombinedResource` variant is that it allows us to test how the library combines resources.

19:38 Both approaches work well for us, and we like that they both left the tiny networking library untouched and instead just built the functionality of combining resources on top of it.

Next time, we'll look at ways to test both `CombinedResource` and `Future`.
