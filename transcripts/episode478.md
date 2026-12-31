00:06 Last week we made our `ViewModel` property wrapper work, but it's not pretty, it's not efficient, and there's a `DispatchQueue.main.async`, which we really don't like.

00:20 The other issue is that we're creating the view model every time in the initializer, and that's something we should avoid. And at the end, we can also look at how we might generate some of the code we've written manually in the view model.

## Avoiding State Updates

00:38 Currently, we dispatch to the main queue to avoid modifying a state property during a view update, which SwiftUI complains about. But we're only using an `@State` property — not because we want to observe changes, but because we want a value that's stable across view updates. So what we really want from `@State` is lifetime management, not observation.

01:33 We can put this entire thing into a `Box`. That way, we lose observation, which we don't need here anyway, but it allows us to write to it inside `update`. So let's write `Box` first:

```swift
class Box<Wrapped> {
    var wrapped: Wrapped
    init(_ wrapped: Wrapped) {
        self.wrapped = wrapped
    }
}
```

01:50 Now we can store a box of an optional view model and a box of the optional previous value. That means we no longer need those two separate state properties. This already feels much nicer, because we're really just storing the initializer struct and nothing else:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    var initializer: VM.Init
    @State private var viewModel: Box<VM?> = Box(nil)
    @State private var previousValue: Box<VM.Init?> = Box(nil)

    init(_ initializer: VM.Init) {
        self.initializer = initializer
    }
    // ...
}
```

02:21 In `wrappedValue`, we can force-unwrap and return `viewModel.wrapped`:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    // ...
    var wrappedValue: VM {
        viewModel.wrapped!
    }
    // ...
}
```

02:29 And in `update`, we need to check if `viewModel.wrapped` isn't `nil`. If it is, we create it and assign it, and then we return from the function. Otherwise, we continue. Then we check if the current `initializer` is equal to the previous value. If it is, we can return as well. Otherwise, we create a new view model:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    // ...
    func update() {
        guard viewModel.wrapped != nil else {
            viewModel.wrapped = VM(initializer)
            return
        }
        guard initializer != previousValue.wrapped else {
            return
        }
        self.viewModel.wrapped = VM(initializer)
        previousValue.wrapped = initializer
    }
}
```

03:15 This second guard that compares the two values brings back the `Equatable` requirement we still have. We can revisit later whether we can drop that. For now, let's see what happens with this setup.

03:28 Tapping the button to increment the click count didn't work the very first time, but then it worked on subsequent taps. We can switch the user, and only then do we initialize a new view model, so we're very efficient in that sense.

04:00 The first time `update` runs, the view model is `nil`, so it gets created. Then on the second update, the comparison against the previous value is wrong, because we forgot to set the previous value. That's the issue. So we need to assign the previous value to the initial value as well:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    // ...
    func update() {
        guard viewModel.wrapped != nil else {
            viewModel.wrapped = VM(initializer)
            previousValue.wrapped = initializer
            return
        }
        guard initializer != previousValue.wrapped else {
            return
        }
        self.viewModel.wrapped = VM(initializer)
        previousValue.wrapped = initializer
    }
}
```

05:01 With that in place, this should solve the problem. We can tap the button and it updates the count immediately, and the view model only gets created once.

05:16 We can also try printing the name stored in the view model to verify if we can rely on `deinit` now. We should see that the old instance goes away because the view doesn't hold on to it anymore:

```swift
@Observable
final class UserViewModel: ViewModelProtocol {
    var name: String
    var clicks = 0

    init(name: String) {
        self.name = name
        print("UserViewModel init [\(name)]")
    }
    
    deinit {
        print("deinit [\(name)]")
    }

    struct Init: Equatable {
        var name: String
    }

    convenience init(_ value: Init) {
        self.init(name: value.name)
    }
}
```

05:41 When we run this and switch out the user, we see the new view model being initialized and the old one being deinitialized. The `Box` inside `State` isn't ideal, but the usage ends up being really nice.

05:57 One thing that still bothers us is the initializer we have to write for `UserView` to create the initial value for the view model. Ideally, this would be auto-generated. We can try to make SwiftUI automatically generate an initial value, but it's not what we want. If we look at the autocomplete for the initializer of `UserView`, it takes a view model. But we don't want to pass in the view model; we want to pass in the view model initializer — i.e. the view model's parameters.

06:36 If we try using the `wrappedValue` or `initialValue` label in our initializer, the compiler complains that the argument type must be the same as the wrapped value's type. That's the problem. Our wrapped value type is different from our initializer, and that's something property wrappers don't currently support.

## Making ViewModel Bindable

07:14 Next, let's see if we can make the stepper work again. The problem before was that the stepper expects a binding, and we couldn't provide one easily. To bring it back, we need to support the dollar syntax for creating a binding, which means we need to implement `projectedValue` on our wrapper.

07:44 We can look at `Bindable` for inspiration, since that's the property wrapper we'd normally use. `Bindable` returns itself as the projected value. So maybe we can do something similar. We could return a `Bindable<VM>`, constructed from our `wrappedValue`:

```swift
@propertyWrapper
struct ViewModel<VM: ViewModelProtocol>: DynamicProperty {
    var initializer: VM.Init
    @State private var viewModel: Box<VM?> = Box(nil)
    @State private var previousValue: Box<VM.Init?> = Box(nil)

    init(_ initializer: VM.Init) {
        self.initializer = initializer
    }

    var wrappedValue: VM {
        viewModel.wrapped!
    }

    var projectedValue: Bindable<VM> {
        Bindable(wrappedValue)
    }

    func update() {
        // ...
    }
}
```

08:44 The compiler is happy with this. We can now use the inner stepper again. We can also switch between the users. We lose the counter value when we switch, which is exactly what we want.

## Requiring Equatable

09:12 Another open question is the `Equatable` requirement for view model initializers. Can we get rid of that? When we reimplemented parts of SwiftUI's state management, we needed something similar. SwiftUI likely uses something like `memcmp` under the hood, but with `any Equatable`, we might be able to do something more generic now. If we remove the `Equatable` requirement, we'll get an error where we compare the values in the `update` method.

10:14 Instead of using the comparison operator directly, we could introduce a helper function. But to write that helper, the struct would still need to be `Equatable`. So even if we remove the requirement from the protocol, it becomes a hidden requirement anyway. That doesn't really change anything. We could drop it if we implemented something like `memcmp`, but that's probably not worth it here. Let's keep it.

## Generating Boilerplate Code

10:52 The more productive next step is looking at how we can generate the `Init` struct and initializer. This is the part we'd have to write for every view model. Let's clean things up a bit by removing some print statements so it's clearer what the actual code looks like:

```swift
@Observable
final class UserViewModel: ViewModelProtocol {
    var name: String
    var clicks = 0

    init(name: String) {
        self.name = name
    }
    
    struct Init: Equatable {
        var name: String
    }

    convenience init(_ value: Init) {
        self.init(name: value.name)
    }
}
```

11:09 This code will just grow as we add more properties. Initializers often start small, but they can easily get bigger. This isn't something we want to write by hand for every view model.

11:33 To generate this code, we need a macro. We've written macros before, and while using them is nice, writing them is tedious because it's a lot of work. That makes us wonder whether this is finally the point where we can use an LLM on Swift Talk to generate the macro for us.

12:17 Let's open Codex and prompt it with something like: "Please write a macro that generates the `Init` type and the convenience initializer for a view model. `Init` should package up all parameters from the regular initializer. We want to annotate the view model with `@ViewModelInit`."

13:10 We let it work, speed it up, and then see what we get. It generates a bunch of code. It doesn't compile yet, so we ask it to build and fix its own mistakes.

14:01 Now it builds: "Build succeeded." That's interesting. We can expand the macro to see what it generated:

```swift
@ViewModelInit
@Observable
final class UserViewModel: ViewModelProtocol {
    var name: String
    var clicks = 0

    init(name: String) {
        self.name = name
    }
struct Init: Equatable {
    var name: String
}

convenience init(_ value: Init) {
    self.init(name: value.name)
}
}
```

14:15 What happens if we add an `age` property and build again? It doesn't quite work yet, but that seems to be an issue at the call site. After we fix that and rebuild, we see the new parameter added to the generated code:

```swift
@ViewModelInit
@Observable
final class UserViewModel: ViewModelProtocol {
    var name: String
    var clicks = 0

    init(name: String, age: Int) {
        self.name = name
    }
struct Init: Equatable {
    var name: String
    var age: Int
}

convenience init(_ value: Init) {
    self.init(name: value.name, age: value.age)
}
}
```

14:39 We still need to review this code carefully, but just looking at how much code this is, it's extremely useful for prototyping and refining the concept. Writing this macro by hand would be a lot of work.

15:13 There are still things we could improve — for example, supporting default values. We might also want to support multiple initializers, which we could model with an enum.

## Conclusion

15:31 The core concept seems to work. If we look at what we ended up with, most of this is library code. If we strip that away, the user-facing code is quite small — we create a `UserViewModel` and we annotate it with `@ViewModelInit`. The macro could also add the protocol for us.

16:01 It's not ideal that we still have to write a custom initializer for the `UserView`, and it would be great if that could be auto-generated as well. But apart from that, it looks really good.

16:18 If Apple changed its property wrappers to support different initial and wrapped value types, this could go away entirely. We could try to fix it ourselves, but we don't write a lot of C++ usually. Overall, this packages up a lot of error-prone manual update logic. Let's leave it at that for now.
