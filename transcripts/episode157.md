00:06 In this episode, we'll continue working on the currency converter we started building in the [previous episode](https://talk.objc.io/episodes/S01E156-a-first-look-at-swiftui). Today, we'll see how asynchronous networking plays together with SwiftUI.

## Preparing for Networking

00:18 We'll be using our [tiny networking library](https://talk.objc.io/collections/networking), and Xcode 11 lets us add it as a package to our project. In the *File* menu, under *Swift Packages*, we choose *Add Package Dependency...*. In the dialog that pops up, we enter the repository URL, choose the master branch as the version, and add the package's library product to our app target.

00:50 We also edit the `Info.plist` file to allow arbitrary loads over the network in order to not be restricted to secure resources. We do so by adding the `App Transport Security Settings` dictionary and setting its `Allow Arbitrary Loads` Boolean property to `YES`.

01:18 Now we can go into our code and import the `TinyNetworking` module:

```swift
import SwiftUI
import TinyNetworking
```

01:25 This lets us define an `Endpoint` for the list of currency rates that we'll load from [fixer.io](https://fixer.io):

```swift
struct FixerData: Codable {
    var rates: [String:Double]
}

let latest = Endpoint<FixerData>(json: .get, url: URL(string: "http://data.fixer.io/api/latest?access_key=dd7e****fa72&format=1")!)
```

02:26 We can test that the endpoint works by printing its result. The view's initializer is definitely not the right place for loading a resource, but this line of code is only temporary:

```swift
struct ContentView : View {
    var body: some View {
        init() {
            URLSession.shared.load(latest, onComplete: { print($0) })
        }

        Converter()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
```

02:44 When running this, we see the conversion rates printed to the console. So we can remove the load from the view's initializer and think of a better place for it.

## Integrating the Network Call with SwiftUI

02:55 SwiftUI automatically rerenders the view when our state changes, and we want to integrate the asynchronous loading of the conversion rates into that process. In other words, we want to set our loaded data in such a way that it triggers the view to be rendered.

03:28 We first need a wrapper class that does the loading, and then we need a way to bind to this wrapper. We name the wrapper `Resource` and we make it store an `Endpoint`:

```swift
final class Resource<A> {
    let endpoint: Endpoint<A>

    init(endpoint: Endpoint<A>) {
        self.endpoint = endpoint
    }
}
```

04:29 We immediately load the endpoint in the initializer of `Resource`, and we store the loaded value to another property. We unwrap the value from the received `Result` by calling `get` on the `Result`. This method throws an error if the `Result` contains an error, and by using `try?`, we convert any thrown error into a `nil` value:

```swift
final class Resource<A> {
    let endpoint: Endpoint<A>
    var value: A?

    init(endpoint: Endpoint<A>) {
        self.endpoint = endpoint
        reload()
    }

    func reload() {
        URLSession.shared.load(endpoint: endpoint) { result in
            self.value = try? result.get()
        }
    }
}
```

06:06 Now we have to make the wrapper into something we can bind to. We can make any type bindable by conforming it to `BindableObject`. This protocol requires us to implement a `didChange` property that holds a publisher.

06:54 We use the same publisher type as can be seen in all SwiftUI tutorials: `PassthroughSubject`. This publisher has two type parameters: one for the type of value that it sends out, and one for the failure type. The failure type of a `BindableObject`'s publisher has to be `Never`, which means that the publisher can never fail. In other words, we have to handle errors further upstream before binding to the view.

07:31 In the stored value's `didSet` property observer, we send out new values:

```swift
import Combine

final class Resource<A>: BindableObject {
    let didChange = PassthroughSubject<A?, Never>()
    // ...
    var value: A? {
        didSet {
            didChange.send(value)
        }
    }
    // ...
}
```

07:57 We instantiate a `Resource` in our view, and we make it `@ObjectBinding` so that it's observable by SwiftUI:

```swift
struct ContentView : View {
    @ObjectBinding var resource = Resource(endpoint: latest)
    // ...
}
```

08:39 Now we can use the resource's value to show one thing if there's a value, and something else if the value is `nil`:

```swift
struct ContentView : View {
    @ObjectBinding var resource = Resource(endpoint: latest)
    var body: some View {
        Group {
            if resource.value == nil {
                Text("Loading")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Converter()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
    }
}
```

08:53 Because we turned the `Resource` into an `ObjectBinding` and we call `send` on the publisher within the `Resource`, SwiftUI picks up that signal, and it invalidates and rerenders the view.

09:10 Note that we wrapped the `Text` and `Converter` views in a `Group`, because otherwise the return types from the two code paths are different from each other. The compiler forces us to return a single type if the return statement includes the `some` keyword.

09:40 The code compiles, but we're still doing something wrong. We get the warning that we are publishing changes from a background thread, which is true because we are calling `didChange.send` from the queue where `URLSession` calls us back. Because this event will trigger updates to the UI, we have to publish changes on the main thread.

10:19 Normally, we would fix this by using the `receive(on:)` operator:

```swift
let didChange = PassthroughSubject<A?, Never>().receive(on: RunLoop.main)
```

10:25 But that doesn't seem to work in the current beta version of Xcode 11, so instead, we dispatch to the main queue manually. And just to see that the state change works, we add a timeout of two seconds:

```swift
final class Resource<A>: BindableObject {
    // ...
    var value: A? {
        didSet {
            sleep(2)
            DispatchQueue.main.async {
                self.didChange.send(self.value)
            }
        }
    }
    // ...
}
```

We run the app and we see the loading state for two seconds. Directly afterward, the converter view appears. But we're not yet using the loaded conversion rates.

11:12 To fix that, we remove the hardcoded rates from the `Converter` view, and instead we pass in the rates dictionary from the loaded resource:

```swift
struct Converter: View {
    let rates: [String: Double]
    // ...
}

struct ContentView : View {
    @ObjectBinding var resource = Resource(endpoint: latest)
    var body: some View {
        Group {
            if resource.value == nil {
                Text("Loading")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Converter(rates: resource.value!.rates)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
    }
}
```

11:58 Now the loaded currency rates show up in the interface. At the time of recording, we sometimes see some rendering artifacts when we scroll in the picker, but aside from that bug, everything functions as it should.

## Embedding an NSView

12:22 It would be cool to show a progress indicator (or an activity indicator, on iOS). We can create a custom view that wraps an `NSView`. We conform this wrapper to `NSViewRepresentable` (on iOS, this would be `UIViewRepresentable`) by implementing two methods: one to make the `NSView`, and one to update the `NSView`'s bindings. We won't have any bindings in this view, so the latter method stays empty:

```swift
struct ProgressIndicator: NSViewRepresentable {
    func makeNSView(context: NSViewRepresentableContext<ProgressIndicator>) -> NSProgressIndicator {
        let progressIndicator = NSProgressIndicator()
        progressIndicator.startAnimation(nil)
        progressIndicator.style = .spinning
        return progressIndicator
    }

    func updateNSView(_ nsView: NSProgressIndicator, context: NSViewRepresentableContext<ProgressIndicator>) {
    }
}
```

13:50 And that's all we have to do to include the existing `NSProgressIndicator` view in our UI:

```swift
struct ContentView : View {
    @ObjectBinding var resource = Resource(endpoint: latest)
    var body: some View {
        Group {
            if resource.value == nil {
                VStack {
                    Text("Loading")
                    ProgressIndicator()
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Converter(rates: resource.value!.rates)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
    }
}
```

## Discussion

14:18 In another episode, we still want to add some other features that will allow us to discover more ways to work with SwiftUI. We had the idea to allow users to flip the conversion, and it would be nice if the UI also reversed (with the text field on the right and the outcome on the left). It'd also be interesting to see how we can implement the spinner ourselves.

14:42 Something worth noting about the `Resource` wrapper we wrote is that it could be useful inside table view cells — known in SwiftUI lingo as `List` items. A list item could own a `Resource` and only load that resource when the view gets rendered. Upon deinitialization, we would then have to stop loading the resource and cancel the subscription. This technique could be used to lazily load an image when the `List` row scrolls into view.
