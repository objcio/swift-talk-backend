00:05 Today we're going to continue where we left off in the [previous episode](https://talk.objc.io/episodes/S01E76-understanding-reactive-glitches): we'll take the simple reactive library we wrote and refactor it using a topological sort algorithm, in order to not produce glitches in the output under certain conditions. This episode assumes you've seen the previous one, in which we explained in principle what we're going to implement today.

00:46 We'll take two steps to implement the technique: first, we'll assign heights to every `Observable` in the reactive graph. Then we'll modify `Observable`'s `send` method to use a queue instead of triggering all its successors right away.

01:17 The output of the code as of the last episode looks like this:

    true
    ---
    false
    false
    ---
    false
    true

Although we just send one new value at a time (where the dashes get printed), two outputs get produced. The second time we send a value, the output is incoherent: we first receive `false` and then `true` where we'd just expect `true`.

## Calculating Heights in the Graph

01:44 To calculate the height of a node (an `Observable`) in the reactive graph, we need to know the heights of its children. Currently, an `Observable` only stores observe functions that propagate new values to its children:

```swift
typealias Observers = Register<(A) -> ()>
var observers: Observers = Observers()
```

(`Register` is a simple wrapper around `Dictionary` that automatically assigns tokens to new values to be able to remove them later on.)

02:07 Instead of simply storing observe functions, we want to store something that also contains the height of the child. To do this, we create a new class, `Observer`, which wraps the height, along with a way to fire the observer:

```swift
final class Observer {
    let _height: () -> Int
    let fire: () -> ()
    
    init(fire: @escaping () -> (), height: @escaping () -> Int) {
        self.fire = fire
        self._height = height
    }
    var height: Int {
        return _height()
    }
}
```

Now we can change our `Observers` type alias to the following:

```swift
typealias Observers = Register<Observer>
```

03:46 The reason we have to pass the height to the initializer as a function is that the height can change dynamically when we use `flatMap`; the height varies depending on the observable returned from the `flatMap` body.

04:48 To make our code compile again, we have to make a few adjustments in the `send` and `observe` methods of `Observable`. In `send`, we now have to call each observer's `fire` method:

```swift
func send(_ value: A) {
    self.value = value
    for o in observers.values {
        o.fire()
    }
}
```

05:11 We create an instance of our new `Observer` class in `observe`. In the `fire` function we pass to the initializer, we call the observer function with the `Observable`'s current value. In the height function, we return zero, because `observe` is a public-facing method that's only used to observe values at the leaves of the reactive graph:

```swift
@discardableResult func observe(_ observer: @escaping (A) -> ()) -> Token {
    observer(value)
    return observers.add(Observer(fire: {
        observer(self.value)
    }, height: {
        return 0
    }))
}
```

Since we're referencing `self` strongly in the closure above, this is a good point to mention that we're not going to worry about memory management in this episode at all. Our code will contain reference cycles, but we'll clean this up another time, since it presents an additional hurdle at this point.

06:50 Furthermore, we have to make some changes to the implementations of `map` and `flatMap`. In `map`, we have to replace the call to `observe` by adding another instance of the `Observer` class to the `observers` registry. For the `fire` function, we reuse the function that we previously passed to `observe`:

```swift
func map<B>(_ f: @escaping (A) -> B) -> Observable<B> {
    let result = Observable<B>(f(value))
    observers.add(Observer(fire: {
        result.send(f(self.value))
    }, height: {
        // TODO
    }))
    return result
}
```

08:08 To figure out what needs to go into the implementation of the `height` function, it's helpful to recall why we're introducing heights in the first place: they serve the purpose of specifying dependencies, i.e. determining which observables need to be processed first.

In the case of `map`, `self` needs to be processed before `result` (what gets returned from `map`). For example, if we call `wifi.map { ... }`, the `wifi` observable needs to be processed before the result of the call to `map`. Since nodes with greater heights are processed first, we can achieve this by using `result.height` as the height for the observer:

```swift
func map<B>(_ f: @escaping (A) -> B) -> Observable<B> {
    let result = Observable<B>(f(value))
    observers.add(Observer(fire: {
        result.send(f(self.value))
    }, height: {
        result.height
    }))
    return result
}
```

08:45 We can see that this results in the correct order when we implement the `height` property on `Observable` itself. To calculate the height of a particular observable, we take the maximum height of its children and add one to it:

```swift
var height: Int {
    let maxChildHeight = observers.values.map { $0.height }.max()
    return (maxChildHeight ?? 0) + 1
}
```

By specifying `result.height` as the height of the child we're adding in `map`, the height of `self` will at least be `result.height + 1`.

10:09 Before we rewrite `flatMap`, we can pull out the pattern of adding an `Observer` child into a helper method, since we'll need this for `flatMap` as well:

```swift
@discardableResult func addChild(fire: @escaping () -> (), height: @escaping () -> Int) -> Token {
    fire()
    return observers.add(Observer(fire: fire, height: height))
}
```

Now we rewrite `map` using `addChild`:

```swift
func map<B>(_ f: @escaping (A) -> B) -> Observable<B> {
    let result = Observable<B>(f(value))
    addChild(fire: {
        result.send(f(self.value))
    }, height: {
        result.height
    })
    return result
}
```

11:39 To better clarify the intent of the `height` function, we'll express it in terms of specifying a dependency. After all, in `map` for example, we want to say that `result` is dependent on `self`. So we change the `height` parameter of `addChild` to a function that returns an `Observable` and call this parameter `dependent`:

```swift
@discardableResult func addChild<A>(fire: @escaping () -> (), dependent: @escaping () -> Observable<A>) -> Token {
    fire()
    return observers.add(Observer(fire: fire, height: {
        dependent().height
    }))
}
```

## Adapting `flatMap`

12:43 Next, we'll update `flatMap` in a way that's very similar to `map`. As a first step, we replace calls to `observe` with calls to `addChild`:

```swift
func flatMap<B>(_ f: @escaping (A) -> Observable<B>) -> Observable<B> {
    var currentBody = f(value)
    let result = Observable<B>(f(value).value)
    var token: Token?
    addChild(fire: {
        if let t = token {
            currentBody.stopObserving(t)
        }
        currentBody = f(self.value)
        token = currentBody.addChild(fire: {
            result.send(currentBody.value)
        }, dependent: {
            // TODO
        })
    }, dependent: {
        // TODO
    })
    return result
}
```

The important part is to figure out the correct dependencies. For this, let's look at the following example:

```swift
let result = wifiEnabled.flatMap { wifi in /* returns an observable */ }
```

Here we want `wifiEnabled` to be processed first, because the observable we return from `flatMap`'s body might be dependent on the value of `wifiEnabled`. Next, we want the observable returned from the closure to be processed before the result of the whole `flatMap`. This means that `flatMap`'s `currentBody` is dependent on `result`, and `self` (the observable we call `flatMap` on) is dependent on `currentBody`:

```swift
func flatMap<B>(_ f: @escaping (A) -> Observable<B>) -> Observable<B> {
    var currentBody = f(value)
    let result = Observable<B>(f(value).value)
    var token: Token?
    addChild(fire: {
        if let t = token {
            currentBody.stopObserving(t)
        }
        currentBody = f(self.value)
        token = currentBody.addChild(fire: {
            result.send(currentBody.value)
        }, dependent: {
            result
        })
    }, dependent: {
        currentBody
    })
    return result
}
```

15:20 Figuring out the correct way to implement the heights or dependencies is tricky. It took us quite a while to get this right; it took us an especially long time to develop an understanding of why the heights have to be that way. But once we have them in place, we can use them to implement `send` using a queue.


## The Send Queue

16:00 First, we change the `Observable`'s `send` method to use a queue (that we still have to implement) instead of firing all the observers straightaway:

```swift
func send(_ value: A) {
    self.value = value
    Queue.shared.enqueue(Array(observers.values))
}
```

16:47 Now we model our `Queue` class accordingly. The queue is backed by an array of observers, and each time we add new observers to the queue, we resort them by their height and kick off the processing of the queue. During processing, we pop observers off from the back of the array, because the observers are sorted ascendingly by height:

```swift
final class Queue {
    var observers: [Observer] = []
    static let shared = Queue()
    
    func enqueue(_ newObservers: [Observer]) {
        observers.append(contentsOf: newObservers)
        observers.sort { $0.height < $1.height }
        process()
    }
    
    func process() {
        while let observer = observers.popLast() {
            observer.fire()
        }
    }
}
```

19:29 In order to prevent reentrant calls of `process`, we add a Boolean `isProcessing` property to the queue. It should be noted that this code is meant to be used single-threadedly; therefore, we don't need to take any precautions around accessing `isProcessing`:

```swift
final class Queue {
    var isProcessing = false

    // ...
    
    func process() {
        guard !isProcessing else { return }
        isProcessing = true
        while let observer = observers.popLast() {
            observer.fire()
        }
        isProcessing = false
    }
}
```

20:36 The last step to make our code compile is to convert `observers.values` into an array when we're adding its contents to the queue in `send`. Alternatively, we could also make `enqueue` accept a sequence instead of an array:

```swift
func send(_ value: A) {
    self.value = value
    Queue.shared.enqueue(Array(observers.values))
}
```

21:01 Running our code now produces the following output:

    true
    ---
    false
    false
    ---
    true
    true

We still get duplicate observer calls, but at least we only get correct values.

21:21 The reason for the duplicate outputs are observers that have already been added to the queue before `flatMap` removes them from their parent observable. This problem will go away once we manage our strong references carefully and implement the queue to only hold pending observers weakly. However, for the time being, we add a `cancelled` property to the `Observer` class and set it to `true` in `stopObserving`:

```swift
final class Observer {
    var cancelled = false
    // ...
}

class Observable<A> {
    // ...
    func stopObserving(_ token: Token) {
        observers[token]?.cancelled = true
        observers.remove(token)
    }
    // ...
}
```

We change the `Queue`'s process method to respect this `cancelled` flag:

```swift
final class Queue {
    // ...
    func process() {
        guard !isProcessing else { return }
        isProcessing = true
        while let observer = observers.popLast() {
            guard !observer.cancelled else { continue }
            observer.fire()
        }
        isProcessing = false
    }
}
```

22:54 Finally, the output is what we expect:

    true
    ---
    false
    ---
    true


## Outlook

23:15 There are still a bunch of outstanding tasks. We definitely have to fix the memory management issue to avoid any reference cycles. Then we can also build more useful functionality on top of the `map` and `flatMap` primitives.

23:48 For example, instead of using `flatMap` to combine two Boolean observables with a logical *and* operation, we can provide a `&&` operator that works on observables:

```swift
func &&(lhs: Observable<Bool>, rhs: Observable<Bool>) -> Observable<Bool> {
    return lhs.flatMap { l in rhs.map { $0 && l } }
}
```

The operator turns this code:

```swift
let wifiAndCellular = wifiEnabled.flatMap { wifiOn in
    cellularEnabled.map { $0 && wifiOn }
}
```

into this:

```swift
let wifiAndCellular = wifiEnabled && cellularEnabled
```

24:26 We can now use the `&&` operator in all cases where we combine two observables with a logical *and*, since our reactive library no longer produces glitches (i.e. temporary wrong values). If we were to deal with glitches, we'd have to use different combinators for the same operation (a logical *and*) just to manage the temporary wrong outputs.
