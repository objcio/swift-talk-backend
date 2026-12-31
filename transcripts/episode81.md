00:06 We're continuing with our reactive implementation that avoids glitches, and today we'll start to think about memory management. We'll first deal with reference cycles and then define an ownership model, i.e. which object holds a strong reference to what and why.

00:45 We're using the code as we left it at the end of [episode #77](https://talk.objc.io/episodes/S01E77-a-technique-to-avoid-reactive-glitches); we've only added some `debugInfo` strings to our observables, which makes it easier to identify them at runtime:

```swift
class Observable<A> {
    // ...
    var debugInfo: String
    // ...
}

extension Observable: CustomDebugStringConvertible {
    var debugDescription: String {
        return debugInfo
    }
}

// ...

notAirplaneMode.debugInfo = "notAirplaneMode"
```

01:04 If we run the program, we get the same output as last time: as the code toggles, the simulated airplane mode switches, the expected Booleans are printed to the console, and finally, the program exits.

## Memory Debugger

01:22 We expect some reference cycles, since we haven't bothered preventing them and we're passing around closures that reference `self` a lot. We set a breakpoint at the end of the program, and when execution stops there, we can open the memory debugger to see an object graph. At this point, the function in which we've defined our observables has exited. Therefore, all observables should be discarded, but we notice a lot of them are still around:

![](https://d2sazdeahkz1yk.cloudfront.net/images/81-screenshot1.jpg)

02:11 Xcode tries to mark objects kept alive by reference cycles with exclamation points, which works well only half the time. By clicking around, we find a proper cycle with an observable that references itself via an observer and two closures:

![](https://d2sazdeahkz1yk.cloudfront.net/images/81-screenshot2.jpg)

02:49 We right-click the observable and print its description to the console. This description includes the debug info we defined earlier, which shows us that this is the observable returned from `notAirplaneMode.flatMap body`.

03:13 We find another cycle that involves an observable and a single closure. The observable, which prints `airplaneMode`, has an observer that references back to `airplaneMode`. To diagnose what's going on, we simplify the code by commenting out everything except `airplaneMode` and `notAirplaneMode`. Running this code, we still get some reference cycles:

```swift
func test() {
    let airplaneMode = Observable<Bool>(false, debugInfo: "airplaneMode")

    let notAirplaneMode = airplaneMode.map { !$0 }
    notAirplaneMode.debugInfo = "notAirplaneMode"

}

test()
```

## Breaking Reference Cycles

04:11 Because we've commented out so much code, it's easy to find the cause of the cycles: the culprit can only be `map`. And indeed, we see that we add children with a closure that references `self`. We break this cycle by making `self` unowned:

```swift
func map<B>(_ f: @escaping (A) -> B) -> Observable<B> {
    let result = Observable<B>(f(value))
    addChild(fire: { [unowned self] in
        result.send(f(self.value))
    }, dependent: {
        result
    })
    return result
}
```

05:33 After running this, we no longer see any observables in the memory debugger when the program exits. Only the shared `Queue` instance and some Foundation objects are alive. That's good, because it means we broke the cycle.

05:56 We reenable one more observable, `cellular`, along with a `flatMap` operation called by the `&&` operator:

```swift
func test() {
    let airplaneMode = Observable<Bool>(false, debugInfo: "airplaneMode")
    let cellular = Observable<Bool>(true, debugInfo: "cellular")

    let notAirplaneMode = airplaneMode.map { !$0 }
    notAirplaneMode.debugInfo = "notAirplaneMode"

    let cellularEnabled = notAirplaneMode && cellular
    cellularEnabled.debugInfo = "cellularEnabled"

}

test()
```

06:20 The memory graph shows a bunch of observables again, which should've been released at the breakpoint. Clicking through the cycles, we see a wild variation in complexity. The bigger the cycle, the harder it is to understand what's going on, so we look for a simpler cycle and find one caused by `flatMap`.

07:48 In the `flatMap` function, we add a child with the `fire` closure that references `self` — just like we did in `map`. Again, we make `self` unowned. We can do so instead of making it weak, because we know for sure that `self` will be around if the child is:

```swift
func flatMap<B>(_ f: @escaping (A) -> Observable<B>) -> Observable<B> {
    var currentBody = f(value)
    currentBody.debugInfo = "\(self).flatMap body"
    let result = Observable<B>(f(value).value)
    var token: Token?
    addChild(fire: { [unowned self] in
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

08:29 With this, the memory graph now shows fewer observables. There's another cycle that looks exactly the same as the one we just broke, caused by `flatMap`. We've fixed the problem of referencing `self`, but a bit further down we're adding a child that references back to `currentBody` — different name, same issue. We mark `currentBody` as unowned as well:

```swift
func flatMap<B>(_ f: @escaping (A) -> Observable<B>) -> Observable<B> {
    var currentBody = f(value)
    currentBody.debugInfo = "\(self).flatMap body"
    let result = Observable<B>(f(value).value)
    var token: Token?
    addChild(fire: { [unowned self] in
        if let t = token {
            currentBody.stopObserving(t)
        }
        currentBody = f(self.value)
        token = currentBody.addChild(fire: { [unowned currentBody] in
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

09:33 Now all observables are deallocated when the program exits. This gives us enough courage to bring back all the sample code and see what happens:

```swift
func test() {
    let airplaneMode = Observable<Bool>(false, debugInfo: "airplaneMode")
    let cellular = Observable<Bool>(true, debugInfo: "cellular")
    let wifi = Observable<Bool>(true, debugInfo: "wifi")

    let notAirplaneMode = airplaneMode.map { !$0 }
    notAirplaneMode.debugInfo = "notAirplaneMode"

    let cellularEnabled = notAirplaneMode && cellular
    cellularEnabled.debugInfo = "cellularEnabled"
    let wifiEnabled = notAirplaneMode && wifi
    wifiEnabled.debugInfo = "wifiEnabled"
    let wifiAndCellular = wifiEnabled && cellularEnabled
    wifiAndCellular.debugInfo = "wifiAndCellular"

    _ = wifiAndCellular.observe { print($0) }
    print("---")
    airplaneMode.send(true)
    print("---")
    airplaneMode.send(false)
}

test()
```

09:53 We end up with just one observable left alive: `wifiAndCellular`. It's being kept alive because, in the `observe` method, we're again creating a cycle by strongly referencing `self` — so we add a final `unowned self`:

```swift
@discardableResult func observe(_ observer: @escaping (A) -> ()) -> Token {
    observer(value)
    return observers.add(Observer(fire: { [unowned self] in
        observer(self.value)
    }, height: {
        return 0
    }))
}
```

## Ownership Model

10:40 We've now taken care of all reference cycles, but we still have to think about how the ownership should work in our library. Ideally, we'd like to get back a disposable when we subscribe to an observable. This disposable, an opaque object, should keep the entire graph of objects the observer depends on alive.

11:53 Let's look at an example where we use `map` on `airplaneMode` to create `notAirplaneMode`:

```swift
func map<B>(_ f: @escaping (A) -> B) -> Observable<B> {
    let result = Observable<B>(f(value))
    addChild(fire: { [unowned self] in
        result.send(f(self.value))
    }, dependent: {
        result
    })
    return result
}
```

By capturing the `result` variable in the `fire` closure, we make `airplaneMode` hold a reference to `notAirplaneMode` — this is the opposite of how we want the ownership to work: we want lower nodes to reference upward. In other words, `airplaneMode` should be kept alive as long as other things, like `notAirplaneMode`, are dependent on it.

12:44 In order to break the strong reference from the parent to the child, we have to make `result` unowned in both closures:

```swift
func map<B>(_ f: @escaping (A) -> B) -> Observable<B> {
    let result = Observable<B>(f(value))
    addChild(fire: { [unowned self, unowned result] in
        result.send(f(self.value))
    }, dependent: { [unowned result] in
        result
    })
    return result
}
```

13:02 To establish a reference in the opposite direction — from the child to the parent — we add a property, `strongReferences`, and add `self` to the child's references:

```swift
var strongReferences: [Any] = []

func map<B>(_ f: @escaping (A) -> B) -> Observable<B> {
    let result = Observable<B>(f(value))
    addChild(fire: { [unowned self, unowned result] in
        result.send(f(self.value))
    }, dependent: { [unowned result] in
        result
    })
    result.strongReferences.append(self)
    return result
}
```

13:39 We have another problem: if `result` goes away, its strong reference to `self` also goes, but the observer we added with `addChild` is still around. This observer can still call out to the no longer existing `result`. We could make `result` weak instead of unowned, which stops the observer from sending when the object becomes `nil`. But it'd be nicer to actually remove the observer itself. For this, we'll make use of a disposable:

```swift
final class Disposable {
    private let dispose: () -> ()
    init(_ dispose: @escaping () -> ()) {
        self.dispose = dispose
    }
    
    deinit {
        dispose()
    }
}
```

14:56 When we add a child, we return a disposable that does the work that should be done — which is removing the observer from `self` — when the disposable goes away: 

```swift
@discardableResult func addChild<A>(fire: @escaping () -> (), dependent: @escaping () -> Observable<A>) -> Disposable {
    fire()
    let token = observers.add(Observer(fire: fire, height: {
        dependent().height
    }))
    return Disposable {
        self.observers.remove(token)
    }
}
```

15:46 By capturing `self`, we're creating a strong reference from the disposable to the observable, which is what we want.

16:01 Let's see how `map` can work with this. We store the disposable, returned by `addChild`, in the result's `strongReferences`:

```swift
func map<B>(_ f: @escaping (A) -> B) -> Observable<B> {
    let result = Observable<B>(f(value))
    let disposable = addChild(fire: { [unowned self, unowned result] in
        result.send(f(self.value))
    }, dependent: { [unowned result] in
        result
    })
    result.strongReferences.append(disposable)
    return result
}
```

16:18 The `result` observable now strongly references the disposable instead of `self`. If a `result` (e.g. `notAirplaneMode`) goes away, its strong references, including the disposable and its reference to `self`, go away. This makes the disposable remove the child observer. Finally, the parent observable on which we called `map` (e.g. `airplaneMode`) will also go away if there aren't any other strong references to it.

17:01 We have to make similar changes to `flatMap`. The nested calls to `addChild` make it a little more complicated, but it's the same principle; we don't want `self` to reference `result`, so we mark it as unowned, and we have to store the disposables returned by `addChild`:

```swift
func flatMap<B>(_ f: @escaping (A) -> Observable<B>) -> Observable<B> {
    var currentBody = f(value)
    currentBody.debugInfo = "\(self).flatMap body"
    let result = Observable<B>(f(value).value)
    var bodyDisposable: Disposable?
    let disposable = addChild(fire: { [unowned self, unowned result] in
        bodyDisposable = nil
        currentBody = f(self.value)
        bodyDisposable = currentBody.addChild(fire: { [unowned currentBody] in
            result.send(currentBody.value)
        }, dependent: {
            result
        })
    }, dependent: {
        currentBody
    })
    result.strongReferences.append(disposable)
    return result
}
```

17:48 We replaced `token` with a `bodyDisposable`, which deals with removing the observer when we set it to `nil`, and we're storing the disposable returned from the outer `addChild` call in the strong references of the result, just like we did in `map`.

18:52 This way, the result references the disposable, and the disposable references `self`. Everything is rather delicately entangled, which took us quite a while to figure out how to do.

19:14 In the `fire` function of the `bodyDisposable`, we reference `result` as well. We technically don't have to mark it as unowned here, because we've already done so where we pass `result` to the outer `addChild` call. However, restating `unowned result` makes the effect clearer and more explicit when you're just reading these lines:

```swift
func flatMap<B>(_ f: @escaping (A) -> Observable<B>) -> Observable<B> {
    // ...
    let disposable = addChild(fire: { [unowned self, unowned result] in
        // ...
        bodyDisposable = currentBody.addChild(fire: { [unowned currentBody, unowned result] in
            result.send(currentBody.value)
        }, dependent: { [unowned result] in
            result
        })
    }, dependent: {
        currentBody
    })
    // ...
}
```

19:56 For the `dependent` of the outer `addChild` call, we don't need to mark `currentBody` as unowned, because the body function doesn't reference `self`, so we don't have a cycle here.

20:43 When we run the code, we get a crash. When we set the `bodyDisposable` to `nil`, we assume no more references to the disposable exist, causing it to remove its observer. But just before we remove the disposable, its observer might have been added to the queue already.

21:38 We either have to set the observer to some kind of canceled state, or we have to make sure the observer really goes away by not making the queue strongly reference the observer. We prefer the latter, because the queue should not be the last thing to hold on to an observer. If the object graph dictates that an observer can be discarded, the queue should get rid of it as well.

22:20 We modify `Queue` to only hold weak references to observers. For this, we use a `Weak` box in which we can wrap our observers:

```swift
final class Weak<A> {
    weak var value: A?

    init(_ value: A) {
        self.value = value
    }
}
```

22:52 In the queue, we'll now store weak observers, and when we enqueue observers, we'll wrap them in a `Weak` box. Whenever we need the observer, we have to use the box's `value` property:

```swift
final class Queue {
    var observers: [Weak<Observer>] = []
    static let shared = Queue()
    var isProcessing = false

    func enqueue(_ newObservers: [Observer]) {
        observers.append(contentsOf: newObservers.map { Weak($0) })
        observers.sort { ($0.value?.height ?? 0) < ($1.value?.height ?? 0) }
        process()
    }

    func process() {
        guard !isProcessing else { return }
        isProcessing = true
        while let observer = observers.popLast()?.value {
            observer.fire()
        }
        isProcessing = false
    }
}
```

24:04 To make `Weak` work, we have to constrain its generic type to classes, since we need weak references to the values:

```swift
final class Weak<A: AnyObject> {
    weak var value: A?

    init(_ value: A) {
        self.value = value
    }
}
```

24:23 The code now runs and the memory graph doesn't show any observers being kept alive longer than they need to be.

24:39 Last time, we added the `cancelled` flag on `Observer` to deal with the problem of enqueued observers that should no longer be triggered. Since we have proper memory management now, we no longer need this property. We remove both the flag from every place we checked it, and the entire `stopObserving` method, and everything still works.

## Final Graph

25:26 In order to take a look at the object graph before anything is deallocated, we set a breakpoint just after we construct the last observer:

```swift
let disposable = wifiAndCellular.observe { print($0) }
```

25:59 In the memory debugger, we see that the reference arrows flow from `wifiAndCellular`, via some steps in between, all the way to `airplaneMode`, showing the ownership model in the way we intended it:

![](https://d2sazdeahkz1yk.cloudfront.net/images/81-screenshot3.jpg)


## Conclusion?

27:34 All the changes we made today are implementation details. As users of the library, we don’t have to think about what the ownership looks like internally — as long as we keep our disposables alive, everything should simply work.

27:46 Working on this project, we were reminded of what Chris Lattner [once said](http://atp.fm/205-chris-lattner-interview-transcript/#gc): you always have to think about memory management, even if there's garbage collection. Today's work is a good example: after we fixed the reference cycles, we still had to think about both how memory is managed and the ownership of our objects.

## Fixing More Crashes

28:25 We thought we were finished at this point, but then we found an example where our code crashes. In this example, we use `flatMap` on an observable, and in the body of the `flatMap` call, we use the observable's `map`:

```swift
func test2() {
    let x = Observable(1)
    let sum = x.flatMap { value in x.map { value + $0 }}
    let disposable = sum.observe { print($0) }
    x.send(2)
}

test2()
```

29:01 We find that `map` tries to access an unowned reference, which fails. It took us some time to understand what's going on, but it's quite interesting.

29:22 `Queue` has weak references to the observers it calls. In `enqueue`, we immediately call `process`, and while `process` is working, the `enqueue` function is holding a reference to the observers through the `newObservers` parameter:

```swift
func enqueue(_ newObservers: [Observer]) {
    observers.append(contentsOf: newObservers.map { Weak($0) })
    observers.sort { ($0.value?.height ?? 0) < ($1.value?.height ?? 0) }
    process()
}
```

30:03 So only after `enqueue` returns do the observers lose a reference and, where applicable, are deallocated. While `enqueue` is still running, the observers are prevented from behaving in the `weak` fashion we intended them to. The easiest fix is to move the `process` call outside `enqueue` to the place where we also call `enqueue`:

```swift
final class Queue {
    // ...
    func enqueue(_ newObservers: [Observer]) {
        observers.append(contentsOf: newObservers.map { Weak($0) })
        observers.sort { ($0.value?.height ?? 0) < ($1.value?.height ?? 0) }
    }
    // ...
}

// ...

class Observable<A> {
    // ...
    func send(_ value: A) {
        self.value = value
        Queue.shared.enqueue(Array(observers.values))
        Queue.shared.process()
    }
    // ...
}
```

30:50 Before, while running `enqueue`, `process` called `enqueue` again, causing a reentrancy problem. By separating `enqueue` and `process`, we no longer have this bug.

31:08 If we run the code now, the original problem appears solved, but another one emerges. Now we get a crash because of simultaneous access while removing an observer. We use a dictionary to store observers, keyed by tokens. At some point, we try to remove an observer, which results in other child observers being removed as well before the setter of the dictionary returns:

```swift
struct Register<A> {
    // ...
    mutating func remove(_ token: Token) {
        items[token] = nil
    }
    // ...
}
```

32:02 Setting an observer to `nil` can trigger its dependencies to become nil as well. By first taking the observer out of the dictionary, we make sure there's still a reference to it until after the setter of the dictionary returns:

```swift
struct Register<A> {
    // ...
    mutating func remove(_ token: Token) {
        let tmp = items[token]
        items[token] = nil
    }
    // ...
}
```

32:52 Now the observer will only become nil just after the dictionary is done being modified, and it's safe for children of the observer to become nil as well.

32:58 We still get the same crash — not on the dictionary, but on the `Register` struct itself. We turn it into a class, and for this we have to remove the `mutating` keywords:

```swift
final class Register<A> {/*...*/}
```

## Final Thoughts

33:45 We're no longer crashing now, but in order to be really confident about our implementation, we'd need a big test suite.

34:01 We don't like the fact that we changed `Register` from a struct to a class, so we could look for another solution in the future.

34:11 Another note about this library is that it's meant to be single-threaded. We're not even trying to make it work multithreaded — something which we expect to be impossible, or at least very hard.

34:31 The code is quite fragile. If we want to go in and change something, we have to be extremely careful, since there are many details to be aware of. This stems from the fact that our implementation is hugely dependent on the Swift runtime and ARC.

35:10 It's possible to build upon this library and use it in an app without touching the library itself, like Chris experienced in [his Laufpark project](https://github.com/chriseidhof/laufpark-stechlin). But building the library itself, we come across all these flaws. A lot of testing, or trying to build a big app with it, helps to iron out the bugs.
