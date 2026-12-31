00:06 We get a lot of questions about optionals. More specifically, when we force-unwrap something, we usually get some feedback that people don't like it. But in Swift, we're dealing with optionals all the time, and each time, we as developers have to ask ourselves: can the `nil` case occur, and if so, how should we handle it? Today we want to look at various ways we come across optionals and how we think they should be treated.

## Forced Unwrapping

00:59 In a [recent episode](https://talk.objc.io/episodes/S01E90-concurrent-map), we wrote a function called `concurrentMap`, in which we force-unwrapped the results before returning them. Here is a non-final version of that code:

```swift
extension Array {
    func concurrentMap<B>(_ transform: @escaping (Element) -> B) -> [B] {
        var result = Array<B?>(repeating: nil, count: count)
        let q = DispatchQueue(label: "sync queue")
        DispatchQueue.concurrentPerform(iterations: count) { idx in
            let element = self[idx]
            let transformed = transform(element)
            q.sync {
                result[idx] = transformed
            }
        }
        return result.map { $0! }
    }
}
```

01:12 In the function, we first created a result array populated with a specific number of elements, all set to `nil`, and then we concurrently replaced each `nil` with a value. Finally, we `map`ped over the array to force-unwrap each element before returning the result array of non-optionals.

01:41 Some viewers argued we should've used `flatMap` instead of `map`, in order to safely filter out the `nil` values. But that really isn't the behavior we want here. A `map` operation should only transform all elements of an array, and the resulting array should have the same structure as the original array — including the same number of elements.

02:23 If a `nil` element ends up in the result array, it means we've made a programming mistake. So we deliberately force-unwrap the values, because we should be able to do so without crashing. What's more is that we actually want to crash if there's a `nil` so that we can quickly find out about the mistake we made.

## Time Formatter

03:24 Let's look at another example where it makes sense to force-unwrap an optional. For the Recordings app, which we're working on for our new [book](https://www.objc.io/books/app-architecture), we wrote a function that returns a string describing a given time interval:

```swift
private let formatter: DateComponentsFormatter = {
    let formatter = DateComponentsFormatter()
    formatter.unitsStyle = .positional
    formatter.zeroFormattingBehavior = .pad
    formatter.allowedUnits = [.hour, .minute, .second]
    return formatter
}()

func timeString(_ time: TimeInterval) -> String {
    return formatter.string(from: time)!
}
```

03:50 The method `formatter.string(from:)` returns an optional string, so do we force-unwrap the result in order to make our `timeString` method return a `String`? Or do we return the optional `String?`? Or should we perhaps even use a default string value, like `""`? The answer is quite simple, since there isn't any `TimeInterval` value we can pass in that causes the formatter to return `nil`. The only explanation for a `nil` result would be that we configured the formatter incorrectly, which again would mean we made a programming mistake. So force-unwrapping makes the most sense here.

04:53 It would be a different story if the formatter was configured to use a date format string defined by the user. It would then be possible for the user to enter an unusable format string, and we'd want to let them know by presenting an error message. In such a case, the `timeString` method would return an optional `String?`.

## URLs

05:23 When we write static URLs, we tend to force-unwrap a lot as well:

```swift
let url = URL(string: "http://www.objc.io")!
```

05:43 The `URL.init(string:)` initializer is failable, returning a `URL?`, which makes sense since not every string describes a valid URL. But here we're creating a static URL, and we force-unwrap it because we're responsible for using a valid string.

06:30 On the other hand, if the URL string comes from user input, our web server, or a third-party API, then we have to decide how to treat it: can we rely on the string being a valid URL, and if not, how should we handle an incorrect string? In case we're processing a string entered by a user, we'd probably want to return the optional and signal the user if they entered an invalid URL:

```swift
func didEnterText(_ string: String) -> URL? {
    return URL(string: string)
}
```

07:31 But in other situations, it might be more difficult to decide what to do with invalid input. If we make a request to our server and it responds with an invalid URL string because the server team made a mistake somewhere, then we have to decide if we want to present an error message to the user, or if this puts us in a scenario where we can't do anything but crash.

## API Design

08:11 We should carefully consider our use of optionals when we design our API. The following method takes an optional `URL?` to load data, checking if the value is non-`nil`:

```swift
func load(_ url: URL?) {
    guard let u = url else { return }
    // continue with u
}
```

08:50 We believe the code above is a bad pattern. If we can't continue without the input — we're not doing anything if the URL is `nil` — then we shouldn't be accepting an optional value in the first place.

09:16 However, we can make parameters optional if they aren't needed for the method to continue to work — for example, if the method still works with a default value for a parameter:

```swift
func load(_ url: URL, session: URLSession?) {
    // ...
}
```

## Dictionaries

09:59 There's a big difference between the interfaces of arrays and dictionaries. If we try to access an array element at an index that doesn't exist, we run into an exception. But we can try to look up a value from a dictionary with any key, and we get `nil` back if the key doesn't exist.

10:55 Let's consider an empty dictionary like this one:

```swift
var wordFrequencies: [String:Int] = [:]
```

11:12 Now we want to increment a value. The following doesn't compile, because the `+=` operator expects a mutable integer on its left-hand side, and not an optional `Int?` like we have:

```swift
wordFrequencies["hello"] += 1
```

11:45 We could try to use optional chaining. But that's not the solution we're looking for either, because now the value is only incremented if it wasn't `nil` to begin with:

```swift
wordFrequencies["hello"]? += 1
```

12:07 Instead, we want to do something like this, where we supply a default value using the `nil`-coalescing operator:

```swift
wordFrequencies["hello"] = (wordFrequencies["hello"] ?? 0) + 1
```

12:21 This is such a common operation that Swift offers a subscript that does exactly this — but with neater syntax. Using this subscript, we can bring back the `+=` operator:

```swift
wordFrequencies["hello", default: 0] += 1
```

## Optional Chaining

13:21 If having `nil` for an optional is actually a valid case for our program, then optional chaining can be very handy. Instead of unwrapping a value and then calling it, we can use optional chaining to call an object only if it's non-`nil`:

```swift
var delegate: NSTableViewDelegate? = nil

if let d = delegate {
    d.selectionShouldChange(in: tableView)
}

// or:

delegate?.selectionShouldChange(in: tableView)
```

## Pattern Matching with Optionals

14:55 Swift gives us a lot of syntactic sugar for working with optionals. If we parse an integer from a user-entered string and we want to switch over the resulting `Int?`, then we can use various notations to pattern match a non-`nil` value. The most straightforward option is to treat the `Optional` like the enum it is under the hood and check for its `.some` case:

```swift
func parseInt(_ string: String) {
    switch Int(string) {
    case .some(3): print("THREE")
    default: print("WRONG PASSWORD")
    }
}
```

16:05 The same thing can be written like this:

```swift
func parseInt(_ string: String) {
    switch Int(string) {
    case 3?: print("THREE")
    default: print("WRONG PASSWORD")
    }
}
```

16:16 And we can do even more intricate matching:

```swift
func parseInt(_ string: String) {
    switch Int(string) {
    case let x? where x < 10: print("THREE")
    default: print("WRONG PASSWORD")
    }
}
```

16:36 This pattern matching can also be written outside of a switch statement — this is the same as writing `if let x`:

```swift
if case let x = Int("5") {
    // ...
}
```

17:15 And the same notation works when iterating over an array of optionals. This way, we only print the non-`nil` values:

```swift
var values = [1,2,nil,3]
for case let x? in values {
    print(x)
}
```

18:19 Alternatively, we could've written this by filtering non-`nil` values with a `where` clause, but then we'd still be dealing with an optional in the body of the for-loop.

## Implicitly Unwrapped Optionals

18:40 View controllers use optionals heavily — often, their outlets are implicitly unwrapped optionals:

```swift
class MyViewController {
    @IBOutlet weak var textField: UITextField!
}
```

19:25 We can write an outlet as either an optional or an implicitly unwrapped optional, depending on how the view controller works. If we can continue properly without the outlet, we can just make it an optional and use optional chaining to safely call it. But if the view controller can't work without the outlet, then it makes sense to make it an implicitly unwrapped optional, because we'll crash if we haven't correctly configured the view controller.

20:08 We can compare this to our URL example above if we think of the view controller as a statically configured object from the storyboard. If we expect things to be set up correctly, and if we want to notice right away if that's not the case, then implicitly unwrapped optionals are useful because they'll cause a crash if anything's wrong.

20:40 Another good use case for an implicitly unwrapped optional is the view controller's model, which may not be guaranteed to be available before `viewDidLoad` is called. An exclamation mark here means you shouldn't touch the property before `viewDidLoad` is called, and afterward, the property is guaranteed to be set:

```swift
class MyViewController {
    @IBOutlet weak var textField: UITextField!
    var person: Int!

    func viewDidLoad() {
        super.viewDidLoad()
        person = 42
    }
}
```

## Useful Crashing

21:46 It's not necessarily a bad thing to force-unwrap optionals. We should definitely do so with caution, but the goal isn't to avoid them completely. It's a fact that we as programmers can and will do wrong, and we should crash if we do. With that in mind, an exclamation point is a good thing!
