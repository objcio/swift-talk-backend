00:06 Today we're returning to our reactive implementation. In this episode, we'll make the `Signal` type thread-safe. We've been promising to make the code production ready, and making our code thread-safe is the first and biggest step toward doing so.

00:47 We could also consider not worrying about thread safety. Many frameworks, like UIKit, don't provide thread safety in order to force the user to use the framework on the main thread only, thus solving the problem on a different level. If you do decide to make a class thread-safe, it means adding a lot of overhead. In our case it's necessary, and implementing thread safety will teach us about generic solutions that can be used in a lot of other code as well.

## Demonstrating the Crash

02:18 First, we'll show the problem with our current code. We copy all of the code from our Playground into a new command line project, because this makes it easy to show the crash at runtime. We can remove all the dummy view controller code, as we don't need it for this part.

02:42 To demonstrate the crash, we create a `Signal`, along with a lot of subscriptions in two loops on different queues. The compiler gives us some warnings about unused return values of the `subscribe` calls; we can ignore these. The subscription callback doesn't need to do anything, because we're just listening for new values right now:

```swift
let (sink, signal) = Signal<String>.pipe()

DispatchQueue.global(qos: .userInitiated).async {
    for _ in 0..<300 {
        signal.subscribe { _ in }
    }
}

for _ in 0..<300 {
    signal.subscribe { _ in }
}
```

03:58 The crash we're looking for doesn't always occur, which is one of the main problems with asynchronous programming; the bug only presents itself sometimes, and rather unreliably at that. But by running the code a couple of times, we should see a crash occurring.

04:25 What we're doing here is assigning into the dictionary from two different threads at the same time. You might think value types in Swift are safe, but that's only true in single-threaded programs. These mutating operations aren't atomic, so if two mutations take place at the same time, very bad things could occur. For example, one operation could be trying to use a dictionary index that's invalidated by another operation on the other thread, and then everything just breaks.

05:26 It's hard to tell exactly what goes wrong, but we need to safeguard any resources that can be accessed from different threads. So whenever you have a piece of memory like a property, or a file descriptor, or any other kind of resource, you should make sure only one operation can access it at a time. In other words, execute the operations serially instead of simultaneously.

06:10 One could argue that our specific example is unrealistic, but let's see what happens when we read on one queue and write on the other. It's harder to get this to crash unless we increase the iteration count:

```swift
let (sink, signal) = Signal<String>.pipe()

DispatchQueue.global(qos: .userInitiated).async {
    for _ in 0..<30000 {
        signal.subscribe { _ in }
    }
}

for _ in 0..<30000 {
    sink(.success(""))
}
```

06:50 The problem occurs in the `send` method, where we iterate over the values of the callbacks dictionary. This iterator probably uses indices, while on the other queue, the dictionary is being modified, thereby invalidating those same indices. This causes a crash if the iterator tries to use an index that has become invalid.

07:22 In a real project — one where you don't set it up to crash as we're doing now — this bug might be harder to find. Xcode offers a helpful utility called Thread Sanitizer, which we can use to diagnose these issues preventively. It can be enabled in the Diagnostics tab of the scheme editor. Xcode will then report about risks found in our code. One useful thing to keep in mind is that the utility works dynamically at runtime, so it will only check the code that actually runs. There's a [WWDC talk](https://developer.apple.com/videos/play/wwdc2016/412/) that covers more details of the Thread Sanitizer.

## Making Signal Thread-Safe

08:50 We switch back to the Playground, where we'll try to fix the thread issue. We should make sure that every time the callbacks dictionary is accessed, it takes place in order: one operation after the other. We can do this with a serial queue, onto which we'll push code blocks, either synchronously or asynchronously. A `DispatchQueue` is serial by default. Let's use it to create a queue, which will be private to the `Signal` class. Then, in `send`, we can wrap everything in an asynchronous call:

```swift
final class Signal<A> {
    // ...
    private var queue = DispatchQueue(label: "serial queue")
    // ...
    private func send(_ value: Result<A>) {
        queue.async {
            for callback in self.callbacks.values {
                callback(value)
            }
        }
    }
}
```

10:31 If you now send a value, the receiver gets this value on a different queue, and possibly on a different thread. That's not very nice; it would be better if the message arrives on the same queue. And it's still quite dangerous, because we call out to a callback on a different queue, which in turn could call out synchronously to the original queue, creating a deadlock. It would be better if we can avoid this.

11:12 To improve upon the above, we can synchronously make a copy of the callbacks dictionary and iterate over that copy. This safeguards the `send` method:

```swift
private func send(_ value: Result<A>) {
    let cb = queue.sync { self.callbacks }
    for callback in cb.values {
        callback(value)
    }
}
```

11:52 To apply the same principal to the `subscribe` method, we could wrap the whole method body in a `sync` as well, but then the callback in the Disposable wouldn't be executed synchronously. Instead, we have to wrap the two individual lines that use the callbacks dictionary in a sync block:

```swift
func subscribe(callback: @escaping (Result<A>) -> ()) -> Disposable {
    let token = UUID()
    queue.sync {
        self.callbacks[token] = callback
    }
    return Disposable {
        self.queue.sync {
            self.callbacks[token] = nil
        }
    }
}
```

12:42 How should we decide between using `sync` and `async`? For one, `async` doesn't work with return values, which, in this case, isn't a problem because we don't need to return anything. The problem is, however, that depending on what we do, it could be more expensive to use `async`. That's because GCD might be able to optimize the code to be run on the same thread when using `sync`, whereas it might need to expensively switch to a different thread or context when using `async`. 

13:31 In other cases, `async` might be better if we expect to have a lot of contention in a piece of code — in other words, when we find that we often have to wait for code blocks to be executed. If we use `async` in that case, we're not blocking the queue with our call. Because we're controlling what happens in our `sync` blocks, we can be sure there's no deadlock, since we're only doing assignments to the dictionary and not calling out to callbacks.

## Refactoring for Simplicity

14:23 Our code has become quite complex: it was hard to write and will be hard to refactor. We have to keep in mind that we should always use our queue in the correct way if we want to do something new with the callbacks dictionary. All the overhead we get from accessing the callbacks is polluting our `Signal` class, but pulling the queue functionality out into an abstraction will simplify our code.

15:11 We'll wrap the callbacks dictionary in a new generic `Atomic` class, which encapsulates all the serialization code. We move the `queue` property from `Signal` inside this class, and we simply use a getter and setter to safely access the generic `value` we store in the class:

```swift
final class Atomic<A> {
    private var queue = DispatchQueue(label: "serial queue")
    private var _value: A
    init(_ value: A) {
        self._value = value
    }
    
    var value: A {
        get {
            return queue.sync { self._value }
        }
        set {
            queue.sync { self._value = newValue }
        }
    }
}
```

17:31 Then, in the `Signal` class, we update the `callbacks` property's type into `Atomic<Callbacks>`, initialized with an instance of `Atomic`:

```swift
final class Signal<A> {
    // ...
    private typealias Callbacks = [Token:(Result<A>) -> ()]
    private var callbacks: Atomic<Callbacks> = Atomic([:])
    // ...
}
```

17:44 Now the compiler will help us update the rest of our code by pointing out where we're still trying to access `callbacks` as a dictionary. After reverting our last changes, we should update our calls from `callbacks` to `callbacks.value`. This simplifies our code again:

```swift
final class Signal<A> {
    // ...
    private func send(_ value: Result<A>) {
        for callback in callbacks.value.values {
            callback(value)
        }
    }

    func subscribe(callback: @escaping (Result<A>) -> ()) -> Disposable {
        let token = UUID()
        self.callbacks.value[token] = callback
        return Disposable {
            self.callbacks.value[token] = nil
        }
    }
    // ...
}
```

19:00 We're almost done. We only need to take care of the `objects` array, which we use to keep certain objects alive. The naming of this API was only temporary, so we need to improve it. We'll make the array into an `Atomic` as well, so we'll have both `callbacks` and `objects` as independently atomic properties. If it were necessary to have these two combined and synchronized, we would write a wrapper around the two and put that wrapper in an `Atomic`, but there's no need for this right now.

20:15 We'll make the `objects` property private. The only thing we're doing with this array is appending to it, so we just need one piece of API: a method, `keepAlive`, that adds elements to the array. This method is called from `Signal`'s `map` to keep a `Disposable` alive and in `NSTextField`'s `Signal` to keep the observer alive:

```swift
final class Signal<A> {
    // ...
    func keepAlive(_ object: Any) {
        objects.value.append(object)
    }
    
    func map<B>(_ transform: @escaping (A) -> B) -> Signal<B> {
        let (sink, result) = Signal<B>.pipe()
        let disposable = subscribe { value in
            sink(value.map(transform))
        }
        result.keepAlive(disposable)
        return result
    }
}
// ...
extension NSTextField {
    func signal() -> Signal<String> {
        let (sink, result) = Signal<String>.pipe()
        let observer = KeyValueObserver(object: self, keyPath: #keyPath(stringValue)) { str in
            sink(.success(str))
        }
        result.keepAlive(observer)
        return result
    }
}
```

## Discussion

21:09 Now `Signal` is thread-safe. In the end, thread safety is a complex topic. We don't have time to go into the many different options here, nor do we feel qualified to do so. Our solution, using `DispatchQueue`, is probably the safest thing to do in many cases — and this is also Apple's recommendation. But there are many other locking APIs with different tradeoffs and properties regarding performance, safety, and quality of service. It's easier to run into deadlocks with some APIs than it is with others. You may also have issues like race conditions and priority inversions. If you — understandably — don't feel confident about all of these notions, using `DispatchQueue` is a good go-to solution.

*Update*: it turns out there's a bug in our code; it's not thread-safe. See the episode's [update](https://talk.objc.io/episodes/S01E42-thread-safety-reactive-programming-5#update-f9769fb7-e9d0-48a0-ab11-ab67472ff9b3) for the details.
