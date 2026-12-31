00:06 Two episodes ago, we looked at reactive programming and how to use RxSwift. Expanding on that topic, this episode will be the first in a short series on how to build your own reactive library. Today we'll look at how to implement futures. This is a starting point in working toward a reactive programming library.

00:28 A future is a concept related to reactive programming, only simpler. It's really just a wrapper around a callback, i.e. it doesn't handle multiple values over time. This makes the implementation easier.

00:47 Building a future is a good first step toward building a reactive library. However, it's important to note that our code won't be production ready. For example, we won't make our code thread-safe. Nonetheless, it's still a good exercise to understand what futures are and how they work:

01:30 We'll use the web service from [episodes #1](https://talk.objc.io/episodes/S01E01-networking) and [#8](https://talk.objc.io/episodes/S01E08-networking-post-requests). It has a `load` method with a completion handler, similar to other APIs around networking. We want to replace the completion handler with a future:

```swift
func load<A>(_ resource: Resource<A>, completion: @escaping (Result<A>) -> ()) {
    // ...
}
```

01:52 Replacing the completion handler with a `Future` return value, the `load` method looks like this:

```swift
func load<A>(_ resource: Resource<A>) -> Future<A> {
    // ...
}
```

## Creating the Future Type

02:10 We'll create the `Future` type first and then see how we can make the `load` method work again. In our `Future` type, we'll at least need some kind of array that stores the callbacks of the subscribers. The type of each callback will be `(Result<A>) -> ()`. It doesn't need to be `Result<A>`, but we're hardcoding the notion of `Result` into our `Future` type. You could also have a function of type `(A) -> ()` as the callback, but the nice thing about building in `Result` is that we can then write operations like `map` and `flatMap`, which deal with the error cases for us:

```swift
final class Future<A> {
    private var callbacks: [(Result<A>) -> ()] = []
    // ...
}
```

03:40 Now we need an initializer, which will take a function, `compute`. This function will compute the final value and return it to our future via a callback once it's computed. Just like in our networking example, the `compute` function might work asynchronously, and the value won't be available directly. The `compute` function has another function, the completion handler, as its parameter. We simply call it, and we'll use `self.send` as the completion handler:

```swift
init(compute: ((Result<A>) -> ()) -> ()) {
    compute(self.send)
}
```

04:52 The `send` method takes a value of `Result<A>`. We'll implement it later:

```swift
func send(value: Result<A>) {
    // TODO
}
```

## An API Using Futures

05:07 We can already look at the call site (the `load` method) and see how the initializer will be used. We immediately return a `Future`. The initializer takes a function, which again takes a completion function as its parameter. We can simply take our existing code and paste it back in:

```swift
func load<A>(_ resource: Resource<A>) -> Future<A> {
    return Future { completion in
        session.dataTask(with: resource.url, completionHandler: { data, _, _ in
            guard let data = data else {
                completion(.error("No data"))
                return
            }
            completion(Result(resource.parse(data), or: "Couldn't parse data"))
        }).resume()
    }
}
```

05:38 We don't have to change anything about the previous code, because we can still call the completion handler. The only thing we'll have to fix is the type of our `compute` function in the `Future`'s initializer. The callback function will be escaping, so we need to mark it as such:

```swift
init(compute: (@escaping (Result<A>) -> ()) -> ()) {
    compute(self.send)
}
```

05:56 Note that we don't mark the `compute` function as `@escaping`, but rather the callback inside. We can't really use our `Future` yet, because we haven't implemented our `send` method. The implementation is simple — once we get a value, we have to notify all the callbacks:

```swift
func send(value: Result<A>) -> () {
    for callback in callbacks {
        callback(value)
    }
}
```

06:33 We have a guarantee that every callback gets called exactly once. After calling all callbacks, we simply set the `callbacks` array to an empty array. Also, we want to cache the result, so we'll introduce a second property which will store the cached value. We'll make it an optional. If it's not computed yet, it'll be `nil`, and once we have a result, it'll be `.some`:

```swift
final class Future<A> {
    private var callbacks: [(Result<A>) -> ()] = []
    private var cached: Result<A>?

    // ...
}
```

07:10 We'll store it once we get a value. We'll also assert that `send` only gets called once. Calling `send` multiple times is a programming error. We can also mark `send` as private in order to be clear about our intentions:

```swift
private func send(value: Result<A>) -> () {
    assert(cached == nil)
    cached = value
    for callback in callbacks {
        callback(value)
    }
    callbacks = []
}
```

## Futures at the Call Site

08:11 We also need to change the code that works with the `Webservice`. We'll change the code to use `onResult`, a method we still have to write:

```swift
webservice.load(Episode.all).onResult { result in
    print(result)
}
```

08:16 In the implementation of `onResult`, we get a callback as a parameter. We can simply append to the callbacks. We also have to distinguish between the case where we already have a cached value and the case where we don't have a cached value:

```swift
func onResult(_ callback: @escaping (Result<A>) -> ()) -> Future<A> {
    if let result = cached {
        callback(result)
    } else {
        callbacks.append(callback)
    }
    return self
}
```

09:20 This is another example of why our `Future` type isn't thread-safe. We're mutating our `callbacks` array without using any locks or a serial queue. In a production environment, you'd have to take care of this. In any case, we can now see in the console that our code works. We haven't really gained much so far, except for adding more indirection.

09:56 Now that we've replaced the callback with a `Future` type, we can add some operations on `Future`. Because the `Future` is returned synchronously, we don't have to wait for a result before we do something, but we can immediately change the `Future` value with a chain of operations.

10:21 For example, we might want to wait until the result arrives and then fire off a second request based on the first result. We can first add a `guard` to make sure we have a `.success` result with episodes. We can then request the details of the first episode:

```swift
webservice.load(Episode.all).onResult { result in
    guard case let .success(episodes) = result else { return }
    webservice.load(episodes[0].details).onResult { result in
        print(result)
    }
}
```

## Implementing flatMap

11:24 The code above is similar to what we'd do using callbacks. Just like with callbacks, the code gets nested for each web service call. We can see that the request works, but we can simplify the code. Instead of waiting for the result to arrive, we can immediately tell the `Future` what we'd like to do once the result is there. We can do this by implementing `flatMap` on `Future`.

11:59 Writing `map` would take a transform function of type `(A) -> B` and return a `Future<B>`. `flatMap` is similar, but the transform function has type `(A) -> Future<B>`. Instead of returning `Future<Future<B>>`, it flattens the result to a single `Future<B>`. We can use `flatMap` for chaining operations where the second operation depends on the result of the first operation. We start by returning a `Future<B>`. Then we have to wait for the result of the current future, and once it arrives, we can switch on it. In the error case, we propagate the error, and in the success case, we continue with the second operation:

```swift
func flatMap<B>(_ transform: @escaping (A) -> Future<B>) -> Future<B> {
    return Future<B> { completion in
        self.onResult { result in
            switch result {
            case .success(let value):
                transform(value).onResult(completion)
            case .error(let error): 
                completion(.error(error))
            }
        }
    }
}
```

14:50 The code above looks tricky to write, but in a way, it's not. Implementing these methods is a bit like putting together a puzzle: you get a number of pieces; with each step, you get more pieces; and there's usually only one way to fit the pieces together. Once you know the type of `flatMap`, there's almost only one way to build it. Watching this might make it look harder than it is, but if you write it yourself, you'll see that it can be quite straightforward. 

15:34 We can now refactor our code to use `flatMap`. This allows us to get rid of the nesting:

```swift
webservice.load(Episode.all)
    .flatMap { episodes in
        webservice.load(episodes[0].details)
    }.onResult { result in
        print(result)
    }
```

16:20 The code is now very declarative: we load the episodes, then load the details, and finally print the details. In a similar manner, we could write `map` or something like `combine`, the latter of which waits in parallel. There are many useful operations we could implement. 

17:02 The other direction we could take is to implement something like a signal, where we add a time dimension and send multiple values over time. Let's do that in a future episode.
