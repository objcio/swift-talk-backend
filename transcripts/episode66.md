00:06 Today we'll continue working on what we built in the [episode about reducers](https://talk.objc.io/episodes/S01E62-testable-view-controllers-with-reducers). We're going to apply The Elm Architecture, which was developed to create web apps in the programming language Elm.

00:38 The core idea of this architecture is that it works with a virtual DOM — or in our case, a virtual view hierarchy. Every time the state changes, we compute the entire view hierarchy. The architecture then takes this virtual view hierarchy and diffs it with the actual view hierarchy to figure out what should be updated and animated. For example, if in one state we have five cells in a collection view, and in the next state we only have four cells, then the framework computes the difference and removes the correct cell from the actual view hierarchy.

01:29 This allows us to very declaratively define what the view hierarchy should look like, and all the work to actually build and maintain this view hierarchy is done behind the scenes.

01:50 We're using a prototype implementation of a small virtual view hierarchy library. It seems to work well, but it hasn't been fully tested. This library can be inspected in the sample code, but we'll simply use it without going into the specifics of its implementation.

## Adopting The Elm Architecture

02:50 We start out with the app as we built it in [episode #62](https://talk.objc.io/episodes/S01E62-testable-view-controllers-with-reducers). It shows a text field to enter an amount, a reload button to fetch a conversion rate from the web, and an output label showing the converted amount. If the input is invalid (i.e. not a number), the text field turns red. The output is continuously updated as we type.

03:28 In the code, we've defined a `State` struct that holds the input text and the rate and computes the output amount. Additionally, we have a view controller in which all views are set up and laid out. We remove the entire view controller and we rebuild it from scratch.

04:17 In an Elm architecture there's always one root component and this will be our `State` struct. We have to make `State` conform to the `RootComponent` protocol:

```swift
public protocol RootComponent: Codable {
    associatedtype Message
    mutating func send(_: Message) -> [Command<Message>]
    var viewController: ViewController<Message> { get }
}
```

04:43 `State` already has a `Message` type and a `send` method (which just needs to be tweaked slightly to match the protocol), but it doesn't yet have a `viewController` property.

04:59 We remove the `Command` type we defined in `State`, because we'll use the `Command` from the Elm framework instead. We then update the `send` method to return an array of commands. In case of the `.reload` message, we need to return the Elm command for loading data:

```swift
struct State: RootComponent {
    private var inputText: String? = nil
    private var rate: Double? = nil
    
    enum Message {
        case setInputText(String?)
        case dataReceived(Data?)
        case reload
    }
    
    mutating func send(_ message: Message) -> [Command<Message>] {
        switch message {
        case .setInputText(let text):
            inputText = text
            return []
        case .dataReceived(let data):
            guard let data = data,
                let json = try? JSONSerialization.jsonObject(with: data, options: []),
                let dict = json as? [String:Any],
                let dataDict = dict["rates"] as? [String:Double] else { return [] }
            self.rate = dataDict["USD"]
            return []
        case .reload:
            return [.request(URLRequest(url: ratesURL), available: Message.dataReceived)]
        }
    }

    
    var inputAmount: Double? {
        guard let text = inputText, let number = Double(text) else {
            return nil
        }
        return number
    }
    
    var outputAmount: Double? {
        guard let input = inputAmount, let rate = rate else { return nil }
        return input * rate
    }
}
```

06:07 The `Command` type returned by `send` is generic over the message type we use. This ensures we only send commands — also called side effects — that we can also interpret.

06:43 To complete the conformance to `RootObject`, we have to add a `viewController` property that returns a case of the `ViewController` enum. For testing purposes, we'll create a simple one with only a label:

```swift
struct State: RootComponent {
    // ...
    var viewController: ViewController<State.Message> {
        return .viewController(View.label(text: "Hello", font: .systemFont(ofSize: 20)))
    }
}
```

07:39 Before we can run this, we have to update the app delegate, which is still trying to instantiate our old `CurrencyViewController`. Here we'll use a `Driver`, which is the mediator between the declarative `State` on one side and what needs to happen in UIKit on the other side. We instantiate the driver with a default `State`, and it supplies us with the actual view controller we should present to the user:

```swift
@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    var driver: Driver<State>?
    
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplicationLaunchOptionsKey: Any]?) -> Bool {
        window = UIWindow(frame: UIScreen.main.bounds)
        driver = Driver(State())
        window?.rootViewController = driver?.viewController
        window?.makeKeyAndVisible()
        return true
    }
}
```

09:05 Running this, we get a very simple app with just a label saying "Hello," but it works. Now we can recreate the view hierarchy as it was before.

## Recreating the View Hierarchy

09:26 We replace the label with a stack view as the top view. For this stack view, we have to define an array of subviews — note that these aren't instances of `UIView`, but rather cases of the virtual `View` enum.

09:52 The first subview is a text field. For its text, we can use the state's `inputText` property with a default value in case the input text is `nil`. The `onChange` parameter might look like a callback method — `(String?) -> ()` — but it's actually where we define the message the driver will interpret and send to its state:

```swift
var viewController: ViewController<State.Message> {
    return .viewController(View.stackView(views: [
        View.textField(text: inputText ?? "", backgroundColor: .white, onChange: Message.setInputText),
        // ...
        ]))
}
```

11:35 The second view is a button that needs a label and a message for when the button is tapped. And the last view is a label showing the converted amount as a string, for which we use the state's `outputAmount`. This is an optional double, so we map over it to create a string, and we supply a default value in case it's `nil`:

```swift
var viewController: ViewController<State.Message> {
    return .viewController(View.stackView(views: [
        View.textField(text: inputText ?? "", backgroundColor: .white, onChange: Message.setInputText),
        View.button(text: "Reload", onTap: Message.reload),
        View.label(text: outputAmount.map { "\($0) USD" } ?? "...", font: UIFont.systemFont(ofSize: 20))
        ]))
}
```

## Adding a Condition

12:45 We run and test the app and we see the three views behaving as we expect. The only thing missing is the background color of the text field turning red when the input is invalid. We add this condition in the place where we define the background color of the field:

```swift
View.textField(text: inputText ?? "", backgroundColor: inputAmount == nil ? .red : .white, onChange: Message.setInputText)
}
```

14:32 We also set the initial value of the input text to be `"100"` instead of `nil`, just so that we don't start the app with an aggressively red field:

```swift
struct State: RootComponent {
    private var inputText: String? = "100"
    // ...
}
```

## Done

14:52 What we did might seem like a trivial change, but what happens behind the scenes is actually quite interesting. When the state changes, we compute an entire new view hierarchy, and the driver loops through this virtual view hierarchy and compares it to the actual view hierarchy to see what needs to be updated — for example, only the background color of a text field. We're not sending updates to the views, but we're declaring the desired end result.

15:46 Depending on the state of the app, we could use the same architecture to conditionally build even bigger view hierarchies, with more conditions, or even a stack of view controllers in a navigation controller.

16:12 Those are a few of the things we'll try out in a future episode, along with adding some more logic to our app.