00:06 Today we'll work with an already finished app and we won't add any new functionality. Does that mean we'll waste our time? Not really, because we'll be doing some refactoring in order to make the code more testable.

## Currency Converter App

00:25 We've prepared a currency converter app. At launch, no conversion rate is loaded, but by pressing the Reload button, the rate is fetched with a web request and we get live updates from then on: while typing in the input field, the converted amount is shown. If we enter invalid input, like a letter instead of a number, the input field turns red until the input value is valid again.

00:52 The app isn't very complicated, nor is the code. We created the view controller's subviews (the input text field, the output label, a stack view) with some standard boilerplate code.

01:18 There's a property, `rate`, which holds the conversion rate. Before the rate is loaded from the web, the value is `nil`:

```swift
var rate: Double?
```

01:39 We also defined two actions. In `inputChanged`, we check if the text is a number and set the text field color to red if it isn't. If we have a rate, we update the output label:

```swift
@objc func inputChanged() {
    guard let text = input.text, let number = Double(text) else {
        input.backgroundColor = .red
        return
    }
    input.backgroundColor = .white
    guard let rate = rate else { return }
    output.text = "\(number * rate) USD"
}
```

01:40 The `reload` action holds the most complicated code. We start a data task in which we try to parse a rate from the loaded JSON data and call `inputChanged`:

```swift
@objc func reload() {
    URLSession.shared.dataTask(with: ratesURL) { (data, _, _) in
        guard let data = data,
            let json = try? JSONSerialization.jsonObject(with: data, options: []),
            let dict = json as? [String:Any],
            let dataDict = dict["rates"] as? [String:Double],
            let rate = dataDict["USD"] else { return }
        DispatchQueue.main.async { [weak self] in
            self?.rate = rate
            self?.inputChanged()
        }
    }.resume()
}
```

02:05 These two methods are hard to test because, to do so, we'd need to recreate the entire view controller and run a web service or mock up `URLSession`.

02:26 Although the app is very simple, it's a good showcase of problems we frequently run into. For example, there are multiple places in our code where we have to react to changing values. The input text, the conversion rate, and the validity of the text field itself are all dynamic factors describing the state of the interface, and they could change in any order.

03:14 Just by glancing at this code, it's hard to tell if everything is correct. We have to run and manually go through the possible scenarios to test the app.

## State Struct

03:25 As a first step to refactor our code, we pull out the input text and the rate and store them together in a `State` struct. We could define the input text as a string, but by making it an optional string — just like it's stored in the text field — we can test even more:

```swift
struct State {
    var inputText: String?
    var rate: Double?
}
```

04:08 In the view controller, we remove the `rate` property and store a `State` instead, initializing it with `nil` values. In the state's `didSet`, we update our views:

```swift
var state: State = State(inputText: nil, rate: nil) {
    didSet {
        updateViews()
    }
}

func updateViews() {
    
}
```

04:49 To update the views, we need an input amount, parsed from the input text. The code in `inputChanged` does exactly this and we move it into a computed property on `State`:

```swift
struct State {
    var inputText: String?
    var rate: Double?

    var inputAmount: Double? {
        guard let text = inputText, let number = Double(text) else {
            return nil
        }
        return number
    }
}
```

05:38 This is a small improvement in order to make the code around the state easier to test. We take the rest of the code from `inputChanged` and move it into `updateViews`. In `inputChanged`, we just have to set the state's input text to trigger the update:

```swift
var state: State = State(inputText: nil, rate: nil) {
    didSet {
        updateViews()
    }
}

func updateViews() {
    guard let number = state.inputAmount else {
        input.backgroundColor = .red
        return
    }
    input.backgroundColor = .white
    guard let rate = state.rate else { return }
    output.text = "\(number * rate) USD"
}

@objc func inputChanged() {
    state.inputText = input.text
}
```

06:43 We can also define another computed property on state for the calculation of the output amount. It's an optional as well, because the input could be `nil`:

```swift
struct State {
    // ...
    var outputAmount: Double? {
        guard let input = inputAmount, let rate = rate else { return nil }
        return input * rate
    }
}
```

07:54 Now we can simplify some lines of `updateViews` by using the state's optional `outputAmount`. We `map` over it and supply a placeholder string with a `nil`-coalescing operator. This way, we have a single assignment to the text of the `output` text field:

```swift
output.text = state.outputAmount.map { "\($0) USD" } ?? "..."
```

09:25 Having a single assignment to `output.text` makes it easier to debug. In case we want to know where the text comes from, we can look in this single place, and we can do the same thing for setting the input text field's background color:

```swift
func updateViews() {
    input.backgroundColor = state.inputAmount == nil ? .red : .white
    output.text = state.outputAmount.map { "\($0) USD" } ?? "..."
}
```

10:06 In `reload`, we still have to set the `rate` property of our state. The call to `inputChanged` is no longer necessary, since updating the value of `state` already triggers the UI update:

```swift
@objc func reload() {
    URLSession.shared.dataTask(with: ratesURL) { (data, _, _) in
        guard let data = data,
            let json = try? JSONSerialization.jsonObject(with: data, options: []),
            let dict = json as? [String:Any],
            let dataDict = dict["rates"] as? [String:Double],
            let rate = dataDict["USD"] else { return }
        DispatchQueue.main.async { [weak self] in
            self?.state.rate = rate
        }
    }.resume()
}
```

10:34 We check that the app still works the same way, and it does. Meanwhile, under the hood, we've made a nice improvement. The state of the app is defined in one place, and we also have a single place where we compute the view updates from that state.

11:06 But everything is still entangled with our web service code, which is the hardest to test.

## Reducers

11:36 Some web frameworks, like React and Elm, use the idea of reducers. We can steal the concept and translate it to Swift, but before we do so, we have to prepare our code a little bit.

12:07 A reducer is a single place where we modify the state, and we do so by sending the state messages. This works slightly differently than in object-oriented programming, where we'd normally call a method to make changes. 

12:22 We define an enum with both the possible messages that `State` can receive and a method to send messages. We also make the properties of `State` private. The only way to change the state now is by sending a message:

```swift
struct State {
    private var inputText: String?
    private var rate: Double?

    enum Message {
        case setInputText(String?)
        case setRate(Double?)
    }

    mutating func send(_ message: Message) {
        switch message {
        case .setInputText(let text):
            inputText = text
        case .setRate(let rate):
            self.rate = rate
        }
    }

    // ...
}
```

13:53 We update the code to send messages to the state instead of setting its properties directly:

```swift
@objc func inputChanged() {
    state.send(.setInputText(input.text))
}

@objc func reload() {
    URLSession.shared.dataTask(with: ratesURL) { (data, _, _) in
        // ...
        DispatchQueue.main.async { [weak self] in
            self?.state.send(.setRate(rate))
        }
    }.resume()
}
```

14:40 We haven't actually done anything about the fact that the rate is being set from deep within a callback of the `URLSession` task.

14:59 A good step is to move the parsing code into the state as well. Instead of making sense of the data and getting the rate out of it in the web task, we can send the state a message that new data is received. We add a case to the `Message` enum and move the parsing code into the `send` method case:

```swift
struct State {
    // ...
    enum Message {
        case setInputText(String?)
        case setRate(Double?)
        case dataReceived(Data?)
    }
    
    mutating func send(_ message: Message) {
        switch message {
        // ...
        case .dataReceived(let data):
            guard let data = data,
                let json = try? JSONSerialization.jsonObject(with: data, options: []),
                let dict = json as? [String:Any],
                let dataDict = dict["rates"] as? [String:Double] else { return }
            self.rate = dataDict["USD"]
        }
    }
    // ...
}
```

16:51 We can get rid of the `.setRate` message because we'll only be updating the rate in the view controller's web service callback using the `.dataReceived` message:

```swift
@objc func reload() {
    URLSession.shared.dataTask(with: ratesURL) { (data, _, _) in
        DispatchQueue.main.async { [weak self] in
            self?.state.send(.dataReceived(data))
        }
    }.resume()
}
```

18:32 Because we've made the properties of `State` private, we can no longer use the default initializer. Therefore, we define `nil` as the default value for both properties and update the line where we create the view controller's state:

```swift
struct State {
    private var inputText: String? = nil
    private var rate: Double? = nil
    // ...
}

class CurrencyViewController: UIViewController {
    // ...
    var state: State = State() {
        didSet {
            updateViews()
        }
    }
    // ...
}
```

18:59 After these changes, we're able to use `State` without a view controller, and we could, for example, test its behavior in a Playground. However, since we're still using the asynchronous data task to update our state, our view controller isn't fully testable.

19:46 We want to test that, upon tapping the Reload button, a data task will be run, but we don't need to test the execution of the task itself. In other words, we only want to express that a task will be started, without actually having to run it.

20:07 We define an extra enum, `Command`, with a case for the data task, `loadData`. This command takes a URL and somehow communicates back to the `State`, which could be in the form of a `Message`:

```swift
struct State {
    // ...
    enum Command {
        case loadData(url: URL, message: Message)
    }
    // ...
}
```

20:48 But we still need to pass the data into the message. So instead, we'll use a function that takes data and produces a message:

```swift
struct State {
    // ...
    enum Command {
        case loadData(url: URL, message: (Data) -> Message)
    }
    // ...
}
```

21:05 The command basically describes an asynchronous task in terms of which message we want to send back to the `State` when the task completes.

21:27 The `send` method can now return an optional `Command`, which in most cases will be `nil`, but a new message for reloading can return a command to load data:

```swift
enum Message {
    case setInputText(String?)
    case dataReceived(Data?)
    case reload
}

enum Command {
    case loadData(url: URL, message: (Data?) -> Message)
}

mutating func send(_ message: Message) -> Command? {
    switch message {
    // ...
    case .reload:
        return .loadData(url: ratesURL, message: Message.dataReceived)
    }
}
```

23:02 Instead of doing anything with the `.reload` message, we're just returning what should be done. This allows us to test that by sending a reload message, we get back a command to load data with the correct URL, and that the correct message is associated with that task's completion.

23:55 We have to do two more things. First, we update the `reload` method of the view controller to simply send a reload message to the state. We'll cut the data task code that was in that method and use it in the next step:

```swift
@objc func reload() {
    state.send(.reload)
}
```

24:09 Lastly, we need to interpret commands. The compiler is already warning us that we're ignoring returned commands from calls to `send`. We don't want to put the logic for commands inside `State`, because this is what makes it hard to test. Instead, we want to put this logic in the view controller. 

24:36 We'll write a `send` method in the view controller and call that method instead of the one in `State`. This way, we have a place to handle any returned commands:

```swift
class CurrencyViewController: UIViewController {
    // ...
    func send(_ message: State.Message) {
        if let command = state.send(message) {
            switch(command) {
            case let .loadData(url: url, message: transform):
                URLSession.shared.dataTask(with: url) { (data, _, _) in
                    DispatchQueue.main.async { [weak self] in
                        self?.send(transform(data))
                    }
                }.resume()
            }
        }
    }
}
```

## Conclusion

27:29 Everything works. When we look at the view controller, we only see generic data-loading code, and the view controller doesn't know anything about our domain logic. Normally, this data-loading code wouldn't even be in this specific view controller, but rather in some interpreter class.

28:20 Looking at the `State` struct, we get a clear overview of its functionality from the central definition of all messages and commands. It also helps that this functionality is now separated from any view controller code. To verify that it works correctly, we can easily create an instance of `State`, send it a message, and check that we get the correct output or side effect. We can also check various combinations without network requests.

29:42 Now that we've implemented the network request (including switching back to the main queue) in the central place where we interpret commands, we can reuse it for future expansions. For example, if we want to have chained data loading or do multiple requests, we don't need to think about the networking code because we can simply run the same command.

30:22 The pattern we looked at today is also used in The Elm Architecture, which goes much further with many other interesting concepts. We can look at that another time!