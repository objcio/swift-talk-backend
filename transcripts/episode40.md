00:06 Let's continue with our reactive implementation. We want to be able to map over a `Signal`, in order to transform the underlying object into a different type. Additionally, we want to unsubscribe from a `Signal` in order to have more control over our subscriptions.

## Mapping Over Signals

00:33 We'll start with mapping over `Signal` classes. The generic `map` function of `Signal<A>` looks somewhat familiar; it takes a function that transforms an `A` to a `B`, and the return value is a new `Signal<B>`:

```swift
func map<B>(_ transform: @escaping (A) -> B) -> Signal<B> {
	let (sink, signal) = Signal<B>.pipe()
	subscribe { result in
		sink(result.map(transform))
	}
	return signal
}
```

We do this by subscribing to the original `Signal<A>`, and in the callback, we transform the received `A` into a `B` with the given function. The result is then passed into the new `Signal`'s sink. We also have to mark the transform closure as `@escaping` because we're storing it.

03:01 Now we can use `map` in our view controller to turn the `Signal<String>` into a `Signal<Int?>`. The latter uses an optional `Int?` because the conversion from `String` to `Int` might fail:

```swift
var intSignal: Signal<Int?>?
```

03:26 Then in `viewDidLoad`, we map over `stringSignal` to create `intSignal`, which is done by passing the `String` value into the `Int` initializer:

```swift
func viewDidLoad() {
	stringSignal = textField.signal()
	intSignal = stringSignal?.map { Int($0) }
	intSignal?.subscribe { result in
		print(result)
	}
}
```

When we subscribe to the `intSignal` and change the test input to a `"17"` string, we get an integer, `17`, as output.

04:03 `intSignal` depends on `stringSignal`, which isn't ideal because it means we have to keep strong references to both to keep them alive and prevent a crash. This can easily be fixed by changing the ownership model. If a signal depends on another signal, it should own that dependency with a strong reference. So in this case, the `intSignal` should retain the `stringSignal`.

04:53 We can use the same trick we did earlier with our `KeyValueObserver`, by storing an array of objects that are dependencies. So when we create the new `Signal` in the `map` function, we add the original `Signal` into the `objects` array of that newly created signal. In the future, we should give this property a more descriptive name than `objects`, but we'll work with it as is for now:

```swift
func map<B>(_ transform: @escaping (A) -> B) -> Signal<B> {
	let (sink, signal) = Signal<B>.pipe()
	subscribe { result in
		sink(result.map(transform))
	}
	signal.objects.append(self)
	return signal
}
```

05:53 Now we no longer need to declare the `stringSignal` in our view controller, and we instead create the `intSignal` inline using `map`. We still get two prints of `"Removing signal"`, proving both signals are created:

```swift
final class VC {
	// ...
	var intSignal: Signal<Int?>?
	func viewDidLoad() {
		intSignal = textField.signal().map { Int($0) }
		intSignal?.subscribe { result in
			print(result)
		}
	}
	// ...
}
```

## Unsubscribing from a Signal

06:16 As long as the `Signal` lives, subscribers get their callbacks. But we'd like to be able to unsubscribe without having to remove the `Signal` itself. To do that, we need a way to remove individual subscriptions. Because a callback is a function and therefore doesn't implement the `Equatable` protocol, we're not able to remove a specific callback from the `callbacks` array right now.

07:39 We need a unique `Token` that can be used to reference each subscription. We change the callbacks array into a private dictionary, with `Token` as keys and the callback closures as values. Under the hood, `Token` can be a type alias for Foundation's `UUID`:

```swift
final class Signal<A> {
	private typealias Token = UUID
	private var callbacks: [Token:(Result<A>) -> ()] = [:]
	//...
}
```

07:55 To make this work, we only need to loop over the values of the dictionary in `send`, and in `subscribe`, we create a new `Token` for each subscription and store it in the dictionary:

```swift
private func send(_ value: Result<A>) {
	for callback in callbacks.values {
		callback(value)
	}
}

func subscribe(callback: @escaping (Result<A>) -> ()) {
	let token = UUID()
	callbacks[token] = callback
}
```

08:29 We could return this `Token` to be used with a new unsubscribe method, but this forces the view controller to keep record of its subscriptions and remember to unsubscribe. A better solution would be to use an object's lifecycle to automatically unsubscribe — similar to how RxSwift uses a `DisposeBag`, the contents of which are thrown away on `deinit`. We'll no longer hold on to the signal itself, but rather to some disposable object that we get back from subscribing, until we no longer want to receive callbacks. Consequently, when no subscriptions are left, the `Signal` can also be discarded.

09:47 We create a `Disposable` class that'll be returned from the `subscribe` function. Then we initialize `Disposable` with a function that does the cleaning up when `Disposable` goes away:

```swift
final class Disposable {
    let dispose: () -> ()
    init(_ dispose: @escaping () -> ()) {
        self.dispose = dispose
    }
    deinit {
        dispose()
    }
}
```

11:07 The signal's `subscribe` method can now return a `Disposable` that, in the end, will remove its corresponding callback from the `Signal`. And because we reference `self`, the `Disposable` holds on to the `Signal`, causing it to be around as long as the `Disposable` is around:

```swift
func subscribe(callback: @escaping (Result<A>) -> ()) -> Disposable {
	let token = UUID()
	callbacks[token] = callback
	return Disposable {
		self.callbacks[token] = nil
	}
}
```

## Using Subscriptions

11:53 In the view controller, we just have to keep a list of disposables around and we can remove the stored `Signals`. If we keep `Disposables` in this array, the subscriptions — along with the `Signals` — will be kept alive until the view controller goes away. So we can now remove the references to the `Signal`:

```swift
final class VC {
	let textfield = NSTextField()
	var disposables: [Disposable] = []
	func viewDidLoad() {
		let intSignal = textField.signal().map { Int($0) }
		let disposable = intSignal.subscribe { result in
			print(result)
		}
		disposables.append(disposable)
	}
	// ...
}
```

13:12 When we test this, we see that we're now missing the output (`17`) from our test `stringValue`. The problem lies in the `map` function of `Signal`. We make a `subscribe` call there, but we aren't doing anything with the returned `Disposable`. Right now, it's released as soon as we leave this scope, which is before the `Signal` sends any output. But it's actually a good sign that we aren't getting output, because it means our unsubscribe mechanism works! So instead of the `Signal`, we add the `Disposable` to the disposable objects array, and this fixes the early unsubscribing:

```swift
func map<B>(_ transform: @escaping (A) -> B) -> Signal<B> {
    let (sink, result) = Signal<B>.pipe()
    let disposable = subscribe { value in
        sink(value.map(transform))
    }
    result.objects.append(disposable)
    return result
}
```

14:11 In the console, we now see the success value printed, followed by the removal of `Signal`. To use a subscription, the view controller has to hold on to the returned `Disposable` for as long as needed. To unsubscribe, we discard the `Disposable`, or we could even call `dispose` on it.

## Conclusion

15:17  There are many more functions we could implement on `Signal`, like `flatMap`, `combineLatest`, and other functionality that we could look up on [RxMarbles](http://rxmarbles.com). Also, we haven't thought about making any of this thread-safe, which means this code isn't yet ready for production. But we're keeping it simple on purpose, in order to understand the basic concepts. Let's revisit `Signal` in a future episode.
