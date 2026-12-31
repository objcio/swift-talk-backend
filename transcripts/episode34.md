00:07 Today we'll talk about reactive programming. This topic is one that's often requested, and the first thing we'll mention is that we're definitely no experts on it. People who are more familiar with reactive programming: please tell us what we're doing wrong or how we can improve. That said, if you haven't seen reactive programming before, it's interesting to learn what it's all about and how you use it.

00:43 During preparation, we went through of a bunch of examples and tried to implement them in a reactive way. Some of the things we thought would be easy turned out to be more complicated than the original non-reactive code. Overall, we found that the effectiveness really depends on what you're trying to make. Also, it takes a while to get into, but in the end, most concepts are fairly simple.

01:12 In this episode, we'll use a lot of terminology loosely because each of the reactive libraries uses different terminology. Reactive programming is all about handling streams of value over time; it's similar to the built-in Collection types. For example, `Sequence` is just a series of values, and reactive programming adds a time component to that. So when you observe something in a reactive way, you get back a bunch of values over time.

01:59 Another thing that's built into reactive programming is the concept of errors. You can receive three kinds of events: regular values, errors, or the `completed` event. You can also use a lot of the same operations you'd use on `Sequence`. You can `map`, `flatMap`, `filter`, and so on.

02:23 Let's take a look at our example app, where we'll hook up all the components in a reactive way. We created a simple screen with a slider to adjust the price, a country picker that determines the VAT rate, and a label that shows the total price. Currently, if we change the slider nothing happens; likewise, when we change the country nothing happens.

## Displaying the Price

02:56 To add some indirection (and to implement a custom signal), we're going to load the VAT rate from the network. We'll start with the slider and the price label and add some statements to our `viewDidLoad` method. We're using RxSwift (for no particular reason). The RxSwift extensions to the UIKit components live under the `.rx` namespace, and we can use the `.rx.value` observable to subscribe to the price slider's value:

```swift
priceSlider.rx.value.subscribe { print($0) }
```

03:52 When we run this, we can see all the values we get on the signal. We get an initial value of 500, and when we move the slider, we can see a lot of values are printed out.

04:11 The next step is to map over the values and bring them into a different form. We'll `floor` them and convert them into a `Double`. Then, in a second `map`, we'll convert the `Double` into a `String` and add a currency indicator:


```swift
priceSlider.rx.value
    .map { floor(Double($0)) }
    .map { "\($0) USD" }
    .subscribe { print($0) }
```

04:43 When we run this, we get a sequence of events printed in the console, but this time they're already converted into `String`s. Now that we have a value we can show in our UI, we can bind it to the price label's `text` property. Then we have to do something you always need to do once you bind or subscribe: add the disposable to a `DisposeBag`. We won't go into detail here; it's just a pattern you follow, which we'll look at more in a future episode:

```swift
priceSlider.rx.value
    .map { floor(Double($0)) }
    .map { "\($0) USD" }
    .bindTo(priceLabel.rx.text)
```

05:38 We now have to add a `disposeBag` property to our view controller and initialize it with a new instance of `DisposeBag`. Roughly speaking, these dispose bags are about ownership management. Putting the disposable returned from a call to `bindTo` or `subscribe` into the dispose bag ensures that the subscription goes away once the view controller gets deallocated.

## Fetching the VAT Rate

06:06 When we change the country, we want to get the VAT rate for that country. We'll start by subscribing to the `selectedIndex` from the `countriesDataSource`. This is a `Variable<Int>`. A `Variable` in RxSwift is something similar to a regular variable, but you can also observe it. To observe, we need to convert it into an observable, and then we can subscribe:

```swift
countriesDataSource.selectedIndex.asObservable().subscribe { print($0) }
```

07:04 Again, we can map over it and convert it into a country. We can take the index and look up the country in the `countriesDataSource`. We'll immediately lowercase the country name because that's what our web service expects:

```swift
countriesDataSource.selectedIndex.asObservable()
    .map { index in
        countriesDataSource.countries[index].lowercased()
    }
    .subscribe { print($0) }
```

07:35 The code doesn't yet compile because we didn't write `self.` within the closure that's passed to `map`. This is a tricky thing, as once we write `self.`, we're creating a reference cycle: the signal strongly references the view controller, and the view controller strongly references the signal. Additionally, once we write `self.`, we have to be careful and add `unowned self` to the capture list. It's safe to use `unowned` because we know the view controller will outlive the signal:

```swift
countriesDataSource.selectedIndex.asObservable()
    .map { [unowned self] index in
        self.countriesDataSource.countries[index].lowercased()
    }
    .subscribe { print($0) }
```


08:16 Now that we have the name of the country, we can get the VAT from the web service. But before we can do that, we'll need to wrap our web service. We're using the same web service as in [episode #1](https://talk.objc.io/episodes/S01E01-networking) and [episode #8](https://talk.objc.io/episodes/S01E08-networking-post-requests) when we talked about networking. The web service has a completion handler where you can pass in a callback. However, we want to instead have an `Observable` we can use with RxSwift.

## Creating an Observable

08:45 We'll write an extension on `Webservice` with a method, `load`, which takes a resource and returns an `Observable`. In `Observable.create`, we provide a function that gets an observer as the input. We need to return a `Disposable`, so we can simply return `Disposables.create()`. This might seem a bit magical, but in future episodes we'll look into it a bit more and build a tiny reactive library from scratch so that we'll be able to see how this works behind the scenes. For now, it's just a pattern we follow.

10:00 We can now start the call to our web service, and in the completion handler we get a result. Given that result, we can call the correct methods on the observer. By calling `.onError`, `.onNext`, and `.onCompleted`, we send new values into the channel. Depending on the `Observable` you're building, you might want to call `next` many times, but with our web service, we'll only call it once and then we've completed. Since we're using `localhost`, we'll add a `sleep(1)` to simulate a slow network:

```swift
extension Webservice {
    func load<A>(_ resource: Resource<A>) -> Observable<A> {
        return Observable.create { observer in
            self.load(resource) { result in
                sleep(1)
                switch result {
                case .error(let error):
                    observer.onError(error)
                case .success(let value):
                    observer.onNext(value)
                    observer.onCompleted()
                }
            }
            return Disposables.create()
        }
    }
}
```

11:35 Now we can use our new `load` observable. Currently we have a `map` that creates a lowercased country `String`. Now we have to transform this into the VAT rate we get from the network. If we'd write `.map`, the result would be `Observable<Observable<Double>>`. Just like with optionals, we can use `flatMap` to avoid the double nesting. We'll add another `[unowned self]` because we're referring to the `webservice`:

```swift
countriesDataSource.selectedIndex.asObservable()
    .map { [unowned self] index in
        self.countriesDataSource.countries[index].lowercased()
    }.flatMap { [unowned self] country in
        self.webservice.load(vat(country: country))
    }.subscribe { print($0) }
```

12:50 We now see the VAT rate in the console, and if we switch the country, we get a new result from the network. We can now bind the signal to our label, just like before. However, we have to be careful to only update UIKit components on the main queue. Now that we have a network call in between, we have to switch to the main queue. We also have to catch the error case and provide a default value:

```swift
let vatSignal = countriesDataSource.selectedIndex.asObservable()
    .map { [unowned self] index in
        self.countriesDataSource.countries[index].lowercased()
    }.flatMap { [unowned self] country in
        self.webservice.load(vat(country: country))
    }

vatSignal
    .map { "\($0) %" }
    .observeOn(MainScheduler.instance)
    .catchErrorJustReturn("")
    .bindTo(vatLabel.rx.text)
    .addDisposableTo(disposeBag)
```

## Using a Driver

14:33 It can be a bit tedious to always make sure you're on the main queue and catch the error case, and RxSwift has a construct just for this. Instead of `observeOn` and `catchError`, we can create a driver. A `Driver` drives UI elements. We don't need to switch to the main thread, and instead of `bindTo` we use `drive`:

```swift
vatSignal
    .map { "\($0) %" }
    .asDriver(onErrorJustReturn: "")
    .drive(vatLabel.rx.text)
    .addDisposableTo(disposeBag)
```

15:06 We also still have to bind the `total` label. This involves more work, because we need to combine the price and the VAT rate. To do that, we can use `combineLatest` and combine the `vatSignal` and the `priceSignal`. When we combine the two signals, we have to specify how to combine them and calculate the final price. For that, we simply add the VAT amount to the price. Then we `map` to create `String`s and bind the result to the label:

```swift
Observable.combineLatest(vatSignal, priceSignal) { vat, price in
    price * (1 + vat/100)
}.map { "\($0) USD" }
.asDriver(onErrorJustReturn: "")
.drive(totalLabel.rx.text)
.addDisposableTo(disposeBag)
```

17:23 The total label now updates, and it's dependent on the price slider and the country. However, we can see that the VAT updates a little bit after the total updates. This is because two separate requests are made: one for the total label, and one for the VAT label. By default, a signal doesn't share its values, and because we're subscribing twice, the request happens twice. If we add a log statement to the `load` method, we can see it even better.

## Removing Duplicate Requests

18:32 To fix this problem, we can share the last result of the VAT signal. This will share it among everyone observing it:

```swift
let vatSignal = countriesDataSource.selectedIndex.asObservable()
    .map { [unowned self] index in
        self.countriesDataSource.countries[index].lowercased()
    }.flatMap { [unowned self] country in
        self.webservice.load(vat(country: country))
    }.shareReplay(1)
```

19:04 Another problem is that when we select the same country again, the request will happen once again, even though the country's value hasn't changed. We can fix this by adding a `distinctUntilChanged()` call after the selected index signal. This will make sure we only get new events when the index gets a different value:

```swift
let vatSignal = countriesDataSource.selectedIndex.asObservable()
    .distinctUntilChanged()
    .map { [unowned self] index in
        self.countriesDataSource.countries[index].lowercased()
    }.flatMap { [unowned self] country in
        self.webservice.load(vat(country: country))
    }.shareReplay(1)
```

19:55 These are small optimizations and things you have to watch out for. The code was correct before, in the sense that the right values were being displayed. But loading unnecessary data isn't very efficient. Another thing we could improve is showing in the UI that we're loading something. When the network request starts, no event is sent. Only once the response arrives do we send the VAT rate. Immediately after calling load, we get an `Observable`. However, there's no event from that `Observable` yet. One solution would be to map the VAT rate to an optional, and then we can prepend a `nil` to the signal to indicate that the network loading has started. This shows how you have to think differently in this paradigm.

## Showing the Loading State

21:13 We can look at a website called [RxMarbles](http://rxmarbles.com/) where we can see interactive diagrams showing how to combine signals. It also shows `startWith`, which is exactly what we need for prepending `nil`:

```swift
let vatSignal = countriesDataSource.selectedIndex.asObservable()
    .distinctUntilChanged()
    .map { [unowned self] index in
        self.countriesDataSource.countries[index].lowercased()
    }.flatMap { [unowned self] country in
        self.webservice.load(vat(country: country)).map { Optional.some($0) }.startWith(nil)
    }.shareReplay(1)
```

22:23 Additionally, we need to change some of our other code. In calculating the total, we now get an optional VAT rate. We also have to add an explicit return type to our closure to help the compiler:

```swift
Observable.combineLatest(vatSignal, priceSignal) { vat, price -> Double? in
    guard let vat = vat else { return nil }
    return price * (1 + vat/100)
}.map { "\($0) USD" }
.asDriver(onErrorJustReturn: "")
.drive(totalLabel.rx.text)
.addDisposableTo(disposeBag)
```

23:12 As we'll see, this will compile, but the output is still ugly. We could use an activity indicator, but we'll just show "..." in the labels by mapping over the `total` and using the `nil`-coalescing operator to return the default value:

```swift
Observable.combineLatest(vatSignal, priceSignal) { vat, price -> Double? in
    guard let vat = vat else { return nil }
    return price * (1 + vat/100)
}.map { total in
    total.map { "\($0) USD" } ?? "..."
}.asDriver(onErrorJustReturn: "")
.drive(totalLabel.rx.text)
.addDisposableTo(disposeBag)
```

24:22 We have to do the same thing for the other label:

```swift
vatSignal
    .map { vat in
        vat.map { "\($0) %" } ?? "..."
    }
    .asDriver(onErrorJustReturn: "")
    .drive(vatLabel.rx.text)
    .addDisposableTo(disposeBag)
```

24:54 This is a very different way of writing your UIs, and it requires a very different way of thinking. One nice thing is that RxSwift wraps a lot of asynchronous patterns in the same way. You can use delegates, callbacks, and KVO, and all of these wrap the patterns as `Observable`s. This provides you with a single way to interact with them: you can use `map`, `flatMap`, `filter`, and so on. For your own APIs, you have to write these wrappers yourself, but for UIKit components, RxSwift has done most of the work for you already. In the upcoming episodes, let's take a look at how reactive libraries work under the hood and implement a simple version of such a library ourselves.