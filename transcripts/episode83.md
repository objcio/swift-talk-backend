00:06 Following a recent debate among developers on Twitter and in their blog posts about implementing analytics in Swift, we'll look at various solutions today. In the end, no solution is intrinsically better than the others, as they have different capabilities. Choosing the ideal approach is a matter of personal preference and whatever works best in a specific app.

00:36 If we think of analytics as a domain, then today's solutions are new domain-specific languages, and according to functional programming, they can be classified as either shallow or deep embeddings. Simply calling (or wrapping) a function is a shallow embedding. We can also write a custom data type for analytics events, allowing us to analyze and modify events while we process them — we call this a deep embedding.

01:30 We have a simple demo app with a master view controller and a detail view controller, along with a button. We send an event to an `AnalyticsBackend` when the master view controller appears and when the button is tapped:

```swift
final class AnalyticsBackend {
    static let shared = AnalyticsBackend()
    
    func send(_ event: Event) {
        print("Sending event \(event.data.name), metadata: \(event.data.metadata)")
    }
}

class ViewController: UIViewController {
    
    @IBAction func tapMe(_ sender: Any) {
        AnalyticsBackend.shared.send(event: "viewController1.tapMeTapped", metadata: [:])
    }
    
    override func viewWillAppear(_ animated: Bool) {
        AnalyticsBackend.shared.send(event: "viewController.appear", metadata: ["name": "master", "time": "\(Date().timeIntervalSince1970)"])
    }
}
```

01:58 In the detail view controller, we send an event using nearly identical code — only the name of the view controller differs:

```swift
class DetailViewController: UIViewController {
    override func viewWillAppear(_ animated: Bool) {
        AnalyticsBackend.shared.send(event: "viewController.appear", metadata: ["name": "detail", "time": "\(Date().timeIntervalSince1970)"])
    }
}
```

## Shallow Embedding

02:10 On the one hand, this approach is fine: it uses straightforward code and it works. On the other hand, it's easy to use the wrong name for an event or accidentally pass in a `Date` instead of a timestamp. We can make the interface more type-safe by providing static functions that send the various events:

```swift
extension AnalyticsBackend {
    func tapMeTapped() {
		    send(event: "viewController1.tapMeTapped", metadata: [:])
    }
}
```

03:53 This gives us the benefit of autocompletion, and we don't have to think about the metadata to pass in:

```swift
class ViewController: UIViewController {
    
    @IBAction func tapMe(_ sender: Any) {
        AnalyticsBackend.shared.tapMeTapped()
    }
    
    // ...
}
```

04:17 We can do the same when a view controller appears. In this case, we need the name of the view controller as a parameter. For the timestamp, we can just use the current time of when the function is called:

```swift
extension AnalyticsBackend {
    func tapMeTapped() {
		    send(event: "viewController1.tapMeTapped", metadata: [:])
    }
    
    func viewControllerAppeared(name: String) {
		    send(event: "viewController.appear", metadata: ["name": name, "time": "\(Date().timeIntervalSince1970)"])
    }
}

class ViewController: UIViewController {
    // ...
    
    override func viewWillAppear(_ animated: Bool) {
        AnalyticsBackend.shared.viewControllerAppeared(name: "master")
    }
}

class DetailViewController: UIViewController {
    override func viewWillAppear(_ animated: Bool) {
        AnalyticsBackend.shared.viewControllerAppeared(name: "detail")
    }
}
```

05:34 By wrapping the calls to the analytics backend in methods, we've made the code at the call site a bit cleaner. Furthermore, the methods give us type safety, and we don't have to repeat ourselves as much.

## Deep Embedding with Structs

06:01 However, one problem with this approach is that it's hard to test. The simplest way to improve the testability is to create an `Event` struct. We then send these structs to the `AnalyticsBackend`:

```swift
struct Event {
    let name: String
    let metadata: [String:String]
}

final class AnalyticsBackend {
    static let shared = AnalyticsBackend()
    
    func send(_ event: Event) {
		    print("Sending event \(event.name), metadata: \(event.metadata)")
    }
}
```

07:12 We turn the methods from before into static methods of `Event` — almost like initializers — that return event instances we can send to the `AnalyticsBackend`:

```swift
extension Event {
    static func tapMeTapped() -> Event {
		    return Event(name: "viewController1.tapMeTapped", metadata: [:])
    }
    
    static func viewControllerAppeared(name: String) -> Event {
		    return Event(name: "viewController.appear", metadata: ["name": name, "time": "\(Date().timeIntervalSince1970)"])
    }
}

class ViewController: UIViewController {
    
    @IBAction func tapMe(_ sender: Any) {
        AnalyticsBackend.shared.send(.tapMeTapped())
    }
    
    override func viewWillAppear(_ animated: Bool) {
        AnalyticsBackend.shared.send(.viewControllerAppeared(name: "master"))
    }
}

class DetailViewController: UIViewController {
    override func viewWillAppear(_ animated: Bool) {
        AnalyticsBackend.shared.send(.viewControllerAppeared(name: "detail"))
    }
}
```

08:13 Because we can now inspect events, this approach is already considered a deep embedding. We test an event method and assert that the returned event's metadata is correct:

```swift
class AnalyticsEmbeddingTests: XCTestCase {    
    func testExample() {
		    let e = Event.viewControllerAppeared(name: "test")
		    XCTAssertEqual(e.metadata["name"], "test")
    }
}
```

## Deep Embedding with Enums

09:55 The above struct-embedding solution was posted by [Matt Diephouse](http://matt.diephouse.com/2017/12/when-not-to-use-an-enum/) in response to a proposal by [John Sundell](https://www.swiftbysundell.com/posts/building-an-enum-based-analytics-system-in-swift), in which he uses enums.

10:17 Instead of modeling our events as static methods on `Event`, we have an enum with a case for each event with associated values for the metadata:

```swift
enum Event {
    case tapMeTapped
    case viewControllerAppeared(name: String, date: Date)
}
```

11:40 In order to send an event to the analytics service, we need its name and metadata. For this, we add a property to the enum:

```swift
extension Event {
    var data: (name: String, metadata: [String:String]) {
        switch self {
        case .tapMeTapped:
            return (name: "viewController1.tapMeTapped", metadata: [:])
        case .viewControllerAppeared(let name, let date):
            return (name: "viewController.appear", metadata: ["name": name, "time": "\(date.timeIntervalSince1970)")
        }
    }
}
```

13:07 We update `AnalyticsBackend` and the view controllers to use the events enum:

```swift
final class AnalyticsBackend {
    static let shared = AnalyticsBackend()
    
    func send(_ event: Event) {
        print("Sending event \(event.data.name), metadata: \(event.data.metadata)")
    }
}

class ViewController: UIViewController {

    @IBAction func tapMe(_ sender: Any) {
        AnalyticsBackend.shared.send(.tapMeTapped)
    }
    
    override func viewWillAppear(_ animated: Bool) {
        AnalyticsBackend.shared.send(.viewControllerAppeared(name: "master", date: Date()))
    }
}

class DetailViewController: UIViewController {
    override func viewWillAppear(_ animated: Bool) {
        AnalyticsBackend.shared.send(.viewControllerAppeared(name: "detail", date: Date()))
    }
}
```

14:08 So far, this rewrite gives us the same functionality. But where the enum approach really shines is modifying events. Let's say `tapMeTapped` events have an associated value for the number of taps, and we want to combine many of these events into one. We can write a function, `simplify`, that takes two events and, if possible, returns a new combined event:

```swift
enum Event {
    case tapMeTapped(count: Int)
    // ...
}

func simplify(e1: Event, e2: Event) -> Event? {
    switch(e1, e2) {
    case let (.tapMeTapped(x), .tapMeTapped(y)):
		    return .tapMeTapped(count: x + y)
		default: 
				return nil
		}
}
```

15:27 The flexibility to rewrite events while maintaining type safety is a big advantage of using enums over structs. A disadvantage of the enum approach is the fact that we have to come up with all events we want to track upfront. If we want to send a new event, we have to go back and add it to the original `Event` enum, which can be a problem if we're working in a different module.

## Protocol-Based Dependency Injection

16:58 There's one more alteration to consider. Currently, we can test the correctness of an event, but we might also want to test that the view controllers do the right thing and send events when they should.

17:53 To do this kind of test, we add an `Analytics` protocol, to which `AnalyticsBackend` already conforms:

```swift
protocol Analytics {
    func send(_ event: Event)
}

extension AnalyticsBackend: Analytics {}
```

18:58 Instead of using a singleton, we use a property of type `Analytics` in our view controllers. We still assign the shared `AnalyticsBackend` instance to this property:

```swift
class ViewController: UIViewController {
    var analytics: Analytics = AnalyticsBackend.shared

    @IBAction func tapMe(_ sender: Any) {
        analytics.send(.tapMeTapped(count: 1))
    }
    
    override func viewWillAppear(_ animated: Bool) {
        analytics.send(.viewControllerAppeared(name: "master", date: Date()))
    }
}
```

19:50 In the test suite, we can swap out the `Analytics` dependency with a custom `FakeAnalytics` class that stores the events it receives:

```swift
final class FakeAnalytics: Analytics {
    var events: [Event] = []
    func send(_ event: Event) {
        events.append(event)
    }
}
```

21:21 To test, we create a view controller, inject a `FakeAnalytics` class, trigger a button tap, and count the events received by analytics:

```swift
class AnalyticsEmbeddingTests: XCTestCase {    
    func testExample() {
        let vc = ViewController()
        let fakeAnalytics = FakeAnalytics()
        vc.analytics = fakeAnalytics
        vc.tapMe(self)
        XCTAssertEqual(fakeAnalytics.events.count, 1)
    }
}
```

22:07 This test works for any kind of embedding because we only test the connection between the view controller and an analytics solution.

22:23 In this episode, we saw various approaches to implementing analytics, each with its own pros and cons. But the most important advice is to follow your gut and go with the solution that offers the functionality you need.
