00:06 Today we want to actually try to solve the problem we outlined last time. The core issue with view models, as we saw, is that we want to create them locally and tie their lifetime to the lifetime of the view, ideally using something like a state property. At the same time, if we pass different values in from the outside, we also want the view model to update correctly. That combination requires a lot of manual work, and it's very easy to get wrong. Our goal is to create a view model protocol and a view model property wrapper that automate most of this.

00:46 To be clear about the problem, we want to get rid of `onChange(of:)`. Right now, for every property we use to initialize the view model — at the moment it's just a `name` — we need a corresponding `onChange(of:)` call. We want to eliminate those calls entirely while still keeping everything working correctly.

01:09 We bundled all the initializer properties into a struct, `UserViewModelInit`. We can move this struct inside of `UserViewModel` and just call it `Init`. As an alternative to the `make` method, we can write an initializer that consumes an `Init` payload:

```swift
@Observable
final class UserViewModel {
    var name: String
    var clicks = 0

    init(name: String) {
        self.name = name
        print("UserViewModel init")
    }

    struct Init: Equatable {
        var name: String
    }

    convenience init(_ value: Init) {
        self.init(name: value.name)
    }
}
```

01:47 This makes the intent very clear. All this struct does is package up the parameters to the initializer so we can compare them later.

02:02 To make use of this, we can update `UserView`. Instead of passing in a name, we remove that property and take the initializer struct, `UserViewModel.Init`. We can also make that struct `Equatable`. We no longer need the name directly; we just keep the initializer. At this point, it almost works, but it still doesn't pick up changes:

```swift
struct UserView: View {
    @State var viewModel: UserViewModel

    init(initializer: UserViewModel.Init) {
        self.viewModel = UserViewModel(initializer)
    }

    var body: some View {
        VStack {
            Text(viewModel.name)
            Stepper("User clicks \(viewModel.clicks)", value: $viewModel.clicks)
        }
        .fixedSize()
    }
}
```

02:37 In `ContentView`, we update what we pass into the `UserView` accordingly:

```swift
struct ContentView: View {
    @State var value = 0
    @State var toggle = false

    var body: some View {
        VStack {
            UserView(initializer: toggle ? .init(name: "Florian"): .init(name: "Chris"))
                .border(.blue)
            Stepper("Counter: \(value)", value: $value)
            Toggle("Switch user", isOn: $toggle)
        }
        .padding()
    }
}
```

03:03 Although this already improves our code, the user switching still doesn't work. However, we can increment the counter without recreating or resetting values.

## View Model Protocol

03:13 The next step is to define a protocol for view models. We can call it `ViewModelProtocol`, because we want to reserve the name `ViewModel` for the property wrapper we'll write next. The key requirement is an `init` that takes the view model's associated initializer payload type. For now, we can also require that the initializer payload is equatable, though we might relax that requirement later:

```swift
protocol ViewModelProtocol {
    associatedtype Init: Equatable // drop the equatable later
    init(_ initializer: Init)
}
```

04:16 We probably want to constrain this even further. The view model should be an observable reference type, so we can say it must conform to `AnyObject` and `Observable`:

```swift
protocol ViewModelProtocol: AnyObject, Observable {
    associatedtype Init: Equatable // drop the equatable later
    init(_ initializer: Init)
}
```

04:34 With that protocol in place, we can conform `UserViewModel` to it. It almost does already, but Swift complains about initializer requirements. If we make the class final, things get simpler. We still need the mark the initializer with `convenience`, but it no longer has to be marked as `required`:

```swift
@Observable
final class UserViewModel: ViewModelProtocol {
    var name: String
    var clicks = 0

    init(name: String) {
        self.name = name
        print("UserViewModel init")
    }

    struct Init: Equatable {
        var name: String
    }

    convenience init(_ value: Init) {
        self.init(name: value.name)
    }
}
```

05:11 Now we want to replace the state property in `UserView`. Instead of `@State`, it should be marked with `@ViewModel`. The idea is that this wrapper will take care of the `onChange(of:)` logic that we already removed:

```swift
struct UserView: View {
    @ViewModel var viewModel: UserViewModel

    // ...
}
```

05:34 Let's sketch out the structure of this property wrapper. We define a `ViewModel` struct that's both a property wrapper and a dynamic property, because we need to react to updates. For a property wrapper, we need a `wrappedValue`:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {

    var wrappedValue: VM {
        // todo
    }

    func update() {

    }
}
```

06:08 When we write something like `@State var x = 10`, the type of `10` is the wrapped value type. The same applies here: our wrapped value will be a view model type that conforms to `ViewModelProtocol`. So we introduce a generic parameter, `VM`, constrained to that protocol.

06:25 We also need to store the initializer payload. The initializer of the property wrapper will receive something like `VM.Init`, and we store that value:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    var initializer: VM.Init

    init(_ initializer: VM.Init) {
        self.initializer = initializer
    }

    var wrappedValue: VM {
        // todo
    }

    func update() {

    }
}
```

06:53 We still need an actual instance of the view model. We can store that in a state property. The `wrappedValue` then just returns this stored view model:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    var initializer: VM.Init
    @State private var viewModel: VM

    init(_ initializer: VM.Init) {
        self.initializer = initializer
    }

    var wrappedValue: VM {
        viewModel
    }

    func update() {

    }
}
```

07:12 At this point, we get a bunch of errors, as we'd expect. In `UserView`, we're still trying to assign the view model directly, which we no longer want. For now, we can remove the binding access through the `$` syntax to simplify things:

```swift
struct UserView: View {
    @ViewModel var viewModel: UserViewModel

    init(initializer: UserViewModel.Init) {
        self.viewModel = UserViewModel(initializer) // error
    }

    var body: some View {
        VStack {
            Text(viewModel.name)
//            Stepper("User clicks \(viewModel.clicks)", value: $viewModel.clicks)
        }
        .fixedSize()
    }
}
```

07:50 Now the question is: What should we do in the view's initializer? We need to initialize the property wrapper, not its wrapped value, using the `UserViewModel.Init` we receive. This happens every time the view initializer runs, but that's cheap because the initializer payload is just a small value type:

```swift
struct UserView: View {
    @ViewModel var viewModel: UserViewModel

    init(initializer: UserViewModel.Init) {
        self._viewModel = .init(initializer)
    }

    // ...
}
```

08:29 We still have one error left. The view model itself isn't initialized yet. One option is to make it optional and force-unwrap it before we return it from `wrappedValue`. This will crash if we never actually create it:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    var initializer: VM.Init
    @State private var viewModel: VM?

    init(_ initializer: VM.Init) {
        self.initializer = initializer
    }

    var wrappedValue: VM {
        viewModel!
    }

    func update() {

    }
}
```

08:46 So the question now is where we actually generate the view model instance. We clearly need to do it in `update` — not always, but at least sometimes, depending on whether or not the initializer payload has changed. But perhaps we also need to do something earlier.

09:16 We might want to initialize the model in the property wrapper's initializer:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    var initializer: VM.Init
    @State private var viewModel: VM?

    init(_ initializer: VM.Init) {
        self.initializer = initializer
        self._viewModel = .init(initialValue: VM(initializer))
    }

    var wrappedValue: VM {
        viewModel!
    }

    func update() {

    }
}
```

09:44 In theory, this should already work, although we don't yet update anything in `update`. Let's see if we can at least run this without crashing. We lost the stepper for now, but that's OK. We still see the print statements showing that the user model is being initialized. That's fine. We can toggle the user, which still doesn't work yet.

## Detecting Initializer Changes

10:38 Next, we want to also store the previous initializer value in a state property so that we can regenerate the view model when the payload changes. In `update`, we compare the current initializer with the previous one. If they're equal, we do nothing. If they're different, we regenerate the view model. This gives us the hook we need:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    var initializer: VM.Init
    @State private var viewModel: VM?
    @State private var previousValue: VM.Init?

    init(_ initializer: VM.Init) {
        self.initializer = initializer
        self._viewModel = .init(initialValue: VM(initializer))
        self._previousValue = .init(initialValue: initializer)
    }

    var wrappedValue: VM {
        viewModel!
    }

    func update() {
        guard initializer != previousValue else {
            return
        }
        self.viewModel = VM(initializer)
        previousValue = initializer
    }
}
```

11:25 The `update` method of a dynamic property gets called just before the `body` is evaluated. It can't run in the view initializer, because the view doesn't have a position in the view tree yet.

12:11 Let's see what happens now. We can still increment the counter. When we switch the user, we get an error, and the view model counter also resets, which we expected. The error message is important though. It says that we're modifying state during a view update, which causes undefined behavior. That makes sense, because we're mutating state synchronously inside the update.

To work around that, we can try dispatching to the main queue. It isn't pretty, but it lets us keep experimenting and see if this approach will work:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    var initializer: VM.Init
    @State private var viewModel: VM?
    @State private var previousValue: VM.Init?

    init(_ initializer: VM.Init) {
        self.initializer = initializer
        self._viewModel = .init(initialValue: VM(initializer))
        self._previousValue = .init(initialValue: initializer)
    }

    var wrappedValue: VM {
        viewModel!
    }

    func update() {
        guard initializer != previousValue else {
            return
        }
        DispatchQueue.main.async {
            self.viewModel = VM(initializer)
            previousValue = initializer
        }
    }
}
```

12:40 We can now change the counter and switch the user. As a simpler alternative to the stepper, we can add a button that increments `viewModel.clicks`:

```swift
struct UserView: View {
    @ViewModel var viewModel: UserViewModel

    init(initializer: UserViewModel.Init) {
        self._viewModel = .init(initializer)
    }

    var body: some View {
        VStack {
            Text(viewModel.name)
            Button("\(viewModel.clicks)") {
                viewModel.clicks += 1
            }
//            Stepper("User clicks \(viewModel.clicks)", value: $viewModel.clicks)
        }
        .fixedSize()
    }
}
```

13:02 The state now persists correctly. The view models do get recreated, but since the recreated instance is only used as the initial value for the state property, SwiftUI keeps using the existing instance until the initializer actually changes. Functionally, this behaves how we want.

## Open Issues

13:22 There are still a few problems left. One is that we really want to avoid this `DispatchQueue.main.async` workaround. The other is that we don't want to write all of this extra code manually.

13:51 If we look at `UserViewModel`, there's already quite a bit of boilerplate. Right now it's manageable, but in a real application, this initializer payload struct can easily grow large. Ideally, we'd like to generate this code instead of writing it by hand:

```swift
@Observable
final class UserViewModel: ViewModelProtocol {
    // ...

    struct Init: Equatable {
        var name: String
    }

    convenience init(_ value: Init) {
        self.init(name: value.name)
    }
}
```

14:08 There's also another concern. Right now, we recreate the class eagerly. Ideally, we'd like to do this lazily. Object creation feels expensive, and we want to be able to rely on the initializer and deinitializer for actual lifetime management. That includes things like starting network requests in the initializer and cleaning them up in deinit. The initializer should define the lifetime, and not just produce a temporary value.

14:38 Let's leave it here for today and solve those remaining issues next time.
