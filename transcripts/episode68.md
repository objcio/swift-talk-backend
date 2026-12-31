00:06 We're going to continue working on our currency converter app using The Elm Architecture. We'll see how the framework deals with a more dynamic view hierarchy by adding some functionality, like choosing a currency from a table.

## Adding a Table View Controller

00:41 Instead of the converter view controller, we set up a table view controller. The table view needs data, for which we add a dictionary of conversion rates as a property to `State`. This dictionary is optional, because we need to be able to express the state where no conversion rates have been loaded yet — for example, when the app was just launched. If the `rates` dictionary is `nil`, we adjust the UI accordingly:

```swift
struct State: RootComponent {
    // ...
    private var rates: [String: Double]?
    // ...
}
```

01:47 Previously, we took the USD rate out of the loaded data where we handle the `dataReceived` message, but now we'll store the entire dictionary:

```swift
mutating func send(_ message: Message) -> [Command<Message>] {
    switch message {
    // ...
    case .dataReceived(let data):
        guard let data = data,
            let json = try? JSONSerialization.jsonObject(with: data, options: []),
            let dict = json as? [String:Any],
            let dataDict = dict["rates"] as? [String:Double] else { return [] }
        self.rates = dataDict
        return []
    // ...
    }
}
```

02:11 Now we have to change the virtual view controller we return into a table view controller. It's instantiated with an array of cells, for which we use the rates. But the rates might not yet be loaded, so we check for them first, and if we don't have rates, we return a simple view controller with a label:

```swift
var viewController: ViewController<State.Message> {
    if let r = rates {
        let cells = // ...
        return ViewController.tableViewController(TableView(items: cells)
    } else {
        return ViewController.viewController(View.label(text: "Loading rates", font: UIFont.systemFont(ofSize: 20)))
    }
}
```

03:46 The virtual table view cells are generic over the message type they use for actions like selection and deletion. We create the array of cells by mapping over the rates dictionary's keys, which are currency strings. We have to define an "identity" for each cell, and the framework uses this hash to differentiate between cells. We can use the currency string for this:

```swift
let cells: [TableViewCell<Message>] = r.keys.sorted().map { currency in
    TableViewCell(identity: currency, text: currency, onSelect: nil, onDelete: nil)
}
```

05:38 We'll send the reload message immediately when the app launches in order to load the data we need:

```swift
// ...
driver = Driver(State())
driver?.send(action: .reload)
window?.rootViewController = driver?.viewController
// ...
```

## Root Navigation Controller

06:04 When we run the app, we see the loading message, but nothing else happens. The framework is limited in the sense that it can't swap out the root view controller. We're not actually stuck in the loading state; it's just that the new view controller doesn't get displayed. We fix this by wrapping the view controllers in a navigation controller, which we'll be needing soon anyway.

06:38 We have to feed the navigation controller an array of navigation items. This is the other way around when compared to UIKit, where view controllers can supply a navigation item to a navigation controller:

```swift
var viewController: ViewController<State.Message> {
    let viewController: ViewController<Message>
    if let r = rates {
        let cells: [TableViewCell<Message>] = r.keys.sorted().map { currency in
            TableViewCell(identity: currency, text: currency, onSelect: nil, onDelete: nil)
        }
        viewController = .tableViewController(TableView(items: cells))
    } else {
        viewController = .viewController(View.label(text: "Loading rates", font: UIFont.systemFont(ofSize: 20)))
    }
    return ViewController.navigationController(viewControllers: [
        NavigationItem(title: "Rates", leftBarButtonItem: nil, rightBarButtonItems: [], leftItemSupplementsBackButton: false, viewController: viewController)
    ])
}
```

08:31 Now we see the loading message, immediately followed by the table with currencies. After we select a currency, we want to switch back to the original screen and use the selected conversion rate.

## A Dedicated State for Converter

09:00 It's a good idea to split up our state struct in order to keep things compact and easy to read. We create a separate struct, `Converter`, for the second screen. We move the properties we need into the new struct and add a property called `currency`. Because we'll only use the `Converter` state struct in the second screen — where a rate is already selected — the `rate` property no longer has to be optional:

```swift
struct Converter {
    var inputText: String? = "100"
    var rate: Double
    var currency: String

    var inputAmount: Double? {
        guard let text = inputText, let number = Double(text) else {
            return nil
        }
        return number
    }
    
    var outputAmount: Double? {
        guard let input = inputAmount else { return  nil }
        return input * rate
    }

    
}
```

10:26 `Converter` also needs to return a virtual view controller, generic over `State.Message` — the type of message it'll send. We paste in the code we had earlier and make some adjustments. We can remove the refresh button here, because its functionality is now handled by the rates view controller, and in the label text, we replace the hardcoded "USD" with the actual selected currency:

```swift
struct Converter {
    // ...
    
    var viewController: ViewController<State.Message> {
        return .viewController(View.stackView(views: [
            View.textField(text: inputText ?? "", backgroundColor: inputAmount == nil ? .red : .white, onChange: State.Message.setInputText),
            View.label(text: outputAmount.map { "\($0) \(currency)" } ?? "...", font: UIFont.systemFont(ofSize: 20))
            ]))
    }
}
```

12:18 Now we can use a `Converter` in the `State` struct, and we add an optional property to hold a converter. If it's `nil`, it means we're in the root view controller. Otherwise, we should be seeing the converter view controller:

```swift
struct State: RootComponent {
    private var rates: [String: Double]?
    var converter: Converter? = nil
    
    // ...
}
```

12:48 The compiler now complains about `State` not conforming to `Codable`, which is caused by `Converter` not conforming. `State` has to be `Codable` because this protocol is inherited by the `RootComponent` so that the framework can serialize and reload the state. We get the conformance for free from Swift:

```swift
struct Converter: Codable {/*...*/}
```

13:30 In the place where we handle the `setInputText` message in `State`, we also have to update the converter's input text, which can't be private anymore. If there's no converter, we disregard the message. We could decide to log an error or show a warning, but instead we treat this situation the same way as we do an asynchronous web request from a view controller that went away — by ignoring the result:

```swift
struct State: RootComponent {
    // ...
    mutating func send(_ message: Message) -> [Command<Message>] {
        switch message {
        case .setInputText(let text):
            converter?.inputText = text
            return []
        // ...
        }
    }
    // ...
}
```

15:12 We're now ready to create a `Converter` struct when we select a currency in the rates table view. We need a new message for this:

```swift
enum Message {
    // ...
    case currencySelected(String)
}
```

And where we create the table view cells, we use the new message for `onTap`:

```swift
let cells: [TableViewCell<Message>] = r.keys.sorted().map { currency in
    TableViewCell(identity: currency, text: currency, onSelect: Message.currencySelected(currency), onDelete: nil)
}
```

16:29 The compiler says we have to deal with the new message in the `send` method. We create a `Converter` using the given currency, and we look up the rate from the rates dictionary. The dictionary is an optional, and so is the value we look up, but we know for sure they are present, so we can force-unwrap both:

```swift
mutating func send(_ message: Message) -> [Command<Message>] {
    switch message {
    // ...
    case .currencySelected(let currency):
        converter = Converter(inputText: "100", rate: rates![currency]!, currency: currency)
        return []
    }
}
```

18:03 We're now changing the state when we select a currency, but the state doesn't return a different view hierarchy yet. If we have a converter, we have to append a view controller to the navigation controller:

```swift
var viewController: ViewController<State.Message> {
    let viewController: ViewController<Message>
    // ...
    var viewControllers = [
        NavigationItem(title: "Rates", leftBarButtonItem: nil, rightBarButtonItems: [
            BarButtonItem.system(.refresh, action: .reload)
            ], leftItemsSupplementsBackButton: false, viewController: viewController)
    ]
    if let c = converter {
        viewControllers.append(NavigationItem(title: c.currency, leftBarButtonItem: nil, rightBarButtonItems: [], leftItemsSupplementsBackButton: false, viewController: c.viewController))
    }
    return ViewController.navigationController(viewControllers: viewControllers)
}
```

20:05 By appending the converter view controller, we're not actually pushing it onto the navigation stack. Rather we're declaring the entire view hierarchy, and the framework figures out there's a new virtual view controller and that it should push an actual view controller to the navigation stack.

## Reload Button

20:29 An odd detail of our implementation is that we're not removing the converter when the user navigates back to the rates table. This isn't causing any problems in this case, but if we wanted to be correct, we'd catch that back navigation and update the state accordingly.

21:10 Finally, we add a reload button to the rates table view controller. We won't send the reload message at launch anymore; instead, we add the message to a bar button item:

```swift
NavigationItem(title: "Rates", leftBarButtonItem: nil, rightBarButtonItems: [
    BarButtonItem.system(.refresh, action: .reload)
    ], leftItemsSupplementsBackButton: false, viewController: viewController)
```

22:12 When we don't yet have rates, we show the label "Loading rates" — we should change this to a more accurate description: "No rates loaded."

## Discussion

22:32 The Elm Architecture gives us a very flexible way to create our views. From the code we wrote, we can estimate how much work must be done by the framework. We're not working with actual views or view controllers, but with shadow entities in the form of enum values. The framework translates everything to UIKit, and it does the diffing between the view hierarchies of two states. 

23:21 Diffing can be expensive, as the operation scales up with the size of the view hierarchy. People already use this approach in React and Elm on the web. It might also work well for iOS, but it depends entirely on the application.

23:51 By writing regular UIKit code, we have a very efficient way of changing the UI. If we want to push a view controller, we push it. If we want to add a row to a table view, we add an element to the model and tell the table view what changed. The Elm Architecture, on the other hand, is more declarative: we don't have to keep the state and the UI in sync; we only declare our state, and the framework takes care of the rest. Each approach has its own overhead.