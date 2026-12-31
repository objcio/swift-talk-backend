00:05 Today we'll talk about the delegate pattern and callback functions as a potential alternative. Delegates are the go-to pattern in Apple's frameworks, and we often implement this pattern for our own components as well.

00:26 As a starting point, we've set up a simple example with a view that draws a bar chart from an array of `Double` values, along with a view controller that instantiates this view:

```swift
class BarChartView: UIView {
    var values: [Double] = [] { /* ... */ }

    func didTap(sender: UIView) {
        print(sender)
    }
}


class MyViewController: UIViewController {
    var barChart: BarChartView = { /* ... */ }
    
    override func viewDidLoad() {
        view.backgroundColor = .white
        view.addSubview(barChart)
    }
}

```

## The Delegate Pattern

00:47 Currently, the `BarChartView` just prints something to the console whenever the user taps one of the bars. We'll start by adding a delegate to the `BarChartView` in order for the view controller to be notified when the user taps a bar. First we define the `BarChartViewDelegate` protocol:

```swift
protocol BarChartViewDelegate: class {
    func barTapped(at index: Int)
}
```

01:46 Next we add a `delegate` property to the `BarChartView` and use it in the view's `didTap` method:

```swift
class BarChartView: UIView {
    // ...
    weak var delegate: BarChartViewDelegate?
    
    func didTap(sender: UIView) {
        delegate?.barTapped(at: sender.tag)
    }
}
```

Note that we use the bars' `tag` to store the bar index. This is just a quick hack for the sake of this example. In production code, we'd definitely solve this differently.

02:03 Since `BarChartViewDelegate` is a class-only protocol, we can make the `delegate` property `weak`. This is so the view won't hold a strong reference to the view controller (which will be assigned as the delegate), and so that we're not in danger of creating a retain cycle.

02:35 Now we just have to make the view controller conform to the protocol and assign it to the view's `delegate` property:

```swift
class MyViewController: UIViewController, BarChartViewDelegate {
    // ...
    var selectedIndex: Int?

    override func viewDidLoad() {
        view.backgroundColor = .white
        view.addSubview(barChart)
        barChart.delegate = self
    }
    
    func barTapped(at index: Int) {
        print("Bar tapped: \(index)")
        self.selectedIndex = index
    }
}
```

03:42 The above code is standard Cocoa code that we've all written many times. So let's explore some other ideas you might get to when using Swift.

## Structs as Delegates?

04:09 First, we can try to remove the `class` constraint on the `BarChartViewDelegate` protocol. Currently, this requirement restricts us to only using objects as delegates. But if we remove it, we could also use structs. As a word of warning: doing this isn't a good idea. That said, let's try it anyway and explore why it doesn't make sense.

04:36 If we remove the `class` keyword from the protocol, the compiler will immediately give us an error, because the `weak` keyword can only be used with `class` protocols. So we have to remove the `weak` as well:

```swift
protocol BarChartViewDelegate {
    func barTapped(at index: Int)
}

class BarChartView: UIView {
    var delegate: BarChartViewDelegate?
    // ...
}
```

04:48 But removing the `weak` keyword is bad, because now we can easily create reference cycles if we assign an object as delegate. For example, the view controller would now strongly reference the view, and the view would strongly reference the view controller through the `delegate` property. However, we could still argue that we're fine as long as we're only using structs as delegates, so let's keep exploring if this leads anywhere.

05:33 Now let's try to see whether we can use a struct as delegate. For that, we implement a simple `TapLogger` struct:

```swift
struct TapLogger: BarChartViewDelegate {
    func barTapped(at index: Int) {
        print(index)
    }
}
```

06:33 Now we can create a `TapLogger`, assign it to the view's `delegate` property, and then simulate a tap:

```swift
let logger = TapLogger()
let view = BarChartView()
view.delegate = logger
view.delegate?.barTapped(at: 0)
```

07:07 The compiler accepts this code, and it seems to work at first. However, the problem is the line where we assign the `logger` as the view's delegate. Since `TapLogger` is a struct, it gets copied on assignment. So at this point, we already have two tap logger values: one in the `logger` variable, and one in the view's `delegate` property.

07:39 We can make the problem even clearer if we add a tap counter to the `TapLogger`. To do that, we have to mark the `barTapped` delegate method as `mutating`:

```swift
protocol BarChartViewDelegate {
    mutating func barTapped(at index: Int)
}

struct TapLogger: BarChartViewDelegate {
    var tapCount = 0
    
    mutating func barTapped(at index: Int) {
        tapCount += 1
    }
}
```

08:12 Now we use the same code as above to simulate a tap on a bar, and then we log the tap count:

```swift
let logger = TapLogger()
let view = BarChartView()
view.delegate = logger
view.delegate?.barTapped(at: 0)
logger.tapCount // 0
```

08:38 After executing this code, `logger.tapCount` is still zero because only the `TapLogger` value stored in the view's `delegate` property has been changed.

08:45 This demonstrates that it doesn't make sense to try to use structs as delegates. When you use a delegate, you want one specific entity to know about certain events. When you use a struct, you never get that behavior, since assigning the delegate already results in a copy of the delegate. Furthermore, since we've removed the `weak` keyword from the `delegate` property, it's now very easy to create reference cycles.

## Callbacks Instead of Delegates

09:35 Another popular approach in Swift is to use callback functions instead of delegates. We can refactor our `BarChartView` class to try this out by removing the protocol and exchanging the `delegate` property for a `barTapped` property (which holds the callback function):

```swift
class BarChartView: UIView {
    // ...
    var barTapped: ((Int) -> ())?
    
    func didTap(sender: UIView) {
        barTapped?(sender.tag)
    }
}
```

10:25 Now we adapt the view controller accordingly. We remove the protocol conformance, and instead of assigning `self` as the delegate, we'll just assign `self.barTapped` to the view's `barTapped` callback property:

```swift
class MyViewController: UIViewController {
    // ...
    override func viewDidLoad() {
        view.backgroundColor = .white
        view.addSubview(barChart)
        barChart.barTapped = self.barTapped
    }
    // ...
}
```

10:41 This seems like a leaner approach if you have just one or very few delegate methods. We actually use this approach in some places as well, but it has a rather severe drawback: in the code above, we've just introduced a reference cycle. The view controller references the view, the view references the closure, and the closure references the view controller.

11:43 To break this cycle, we can specify `weak self` when we assign the `barTapped` callback:

```swift
barChart.barTapped = { [weak self] in
    self?.barTapped(at: $0)
}
```

12:15 Instead of calling `self?.barTapped`, we could also inline the method in the closure, but this doesn't change the need for specifying `weak self` in the capture list.

12:31 There's just no way around it: once you start using these callbacks, you're shifting the responsibility to avoid reference cycles to the consumer of the API. Each time you assign a callback function, you have to be very careful to add `weak self` or `unowned self` if necessary. Using `unowned` is an even more dangerous choice, as it's very easy to break the assumptions of `unowned` when you later refactor this code.

## Conclusion

13:18 What we like about the callback approach is that it's very lean, flexible, and quick to write. However, you really have to watch out to avoid creating reference cycles when using an API that uses callbacks where you'd normally use a delegate. We'd strongly suggest using the traditional delegate pattern in most cases.

14:08 Another advantage of delegate protocols is that you can group multiple methods that belong together. Furthermore, it's relatively easy to implement an API where you can register and unregister multiple delegates. This is much more difficult with callback functions, e.g. you'd need to return a token when registering a callback, which you can use later on to unregister this specific callback.

14:46 As a closing note: despite the drawbacks of callback functions, we do use them in some places, and we've used them in previous Swift Talk episodes as well. It's just very important to be aware of the burden you're placing on the consumer of a certain API. How you weigh those tradeoffs will vary from case to case.


