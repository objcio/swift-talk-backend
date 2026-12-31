00:06 We're still in the process of building our form library and we have some housekeeping to do, which is perhaps our favorite part. We refactored a lot last time — we pulled the code that constructs the form out of the driver and turned it into a free function — and we ended with some messy function signatures:

```swift
func hotspotForm(state: Hotspot, change: @escaping ((inout Hotspot) -> ()) -> (), pushViewController: @escaping (UIViewController) -> ()) -> ([Section], Observer) {
    // ...
}
```

## Cleaning the Form Function Signature

00:50 The function has three input parameters: the initial state, a function to change the state, and a function to push a view controller. We can group these parameters in a struct called `RenderingContext`:

```swift
struct RenderingContext {
    let state: Hotspot
    let change: ((inout Hotspot) -> ()) -> ()
    let pushViewController: (UIViewController) -> ()
}
```

01:50 We now call the corresponding property of the `context` anywhere we used any of the old parameters in the function body. At the cost of adding a `context` variable here and there, we now have a much cleaner function signature:

```swift
func hotspotForm(context: RenderingContext) -> ([Section], Observer) {
    // ...
}
```

02:49 Another thing we can simplify has to do with the observer pattern we're using. In a lot of places, we wrote the same logic for both setting an initial value and defining an observer to update the value:

```swift
let toggleSection = Section(cells: [toggleCell], footerTitle: context.state.enabledSectionTitle)
updates.append { state in
    toggleSection.footerTitle = state.enabledSectionTitle
}
```

03:14 If we initially set these values to `nil` and make sure the driver calls the observer immediately, we can remove a lot of lines from the form function.

04:05 In the `FormDriver`, we first create the context and pass it to the form building function, which generates the form's sections and an observer:

```swift
class FormDriver {
    // ...
    init(initial state: Hotspot, build: (RenderingContext) -> ([Section], Observer]) {
        self.state = state
        let context = RenderingContext(state: state, change: { [unowned self] f in
            f(&self.state)
        }, pushViewController: { [unowned self] vc in
                self.formViewController.navigationController?.pushViewController(vc, animated: true)
        })
        let (sections, observer) = build(context)
        // ... 
    }
}
```

04:59 Then we call the observer in order to set all initial values:

```swift
class FormDriver {
    // ...
    init(initial state: Hotspot, build: (RenderingContext) -> ([Section], Observer]) {
        self.state = state
        let context = // ...
        let (sections, observer) = build(context)
        self.sections = sections
        self.observer = observer
        observer.update(state)
        // ... 
    }
}
```

05:37 Grouping parameters in a struct is a simple technique we often make use of. It doesn't really change anything under the hood, but it's a quick way to make code easier to understand.

## Generic Components

05:59 We want to make the password detail form work in the same way as the master form. For this, our form library components need to support various types of states, but up to this point, we've hardcoded the state to be a `Hotspot` struct. We make these components generic by replacing the `Hotspot` type with a `State` parameter:

```swift
struct Observer<State> {
    var strongReferences: [Any]
    var update: (State) -> ()
}

struct RenderingContext<State> {
    let state: State
    let change: ((inout State) -> ()) -> ()
    let pushViewController: (UIViewController) -> ()
}
```

07:01 The `hotspotForm` function shouldn't become generic — its job is to build our specific form — so we make it work with the explicit types `RenderingContext<Hotspot>` and `Observer<Hotspot>`.

07:25 The `FormDriver` class becomes generic over the state type:

```swift
class FormDriver<State> {
    // ...
    var observer: Observer<State>!

    var state: State {
        didSet {
            // ...
        }
    }

    init(initial state: State, build: (RenderingContext<State>) -> ([Section], Observer<State>) {
        // ...
    }
}
```

08:24 Our hotspot form still works, but the generic `FormDriver`, `RenderingContext`, and `Observer` can now also create forms for any type of state we want. Since these components, including `TargetAction`, are no longer specific to our app, we move them into our separate library file.

## Refactoring the Detail Form

10:08 We should now be able to implement the password form very easily using our form library. As with the master form, we pull out a free function to create the password form:

```swift
func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> ([Section], Observer<Hotspot>) {
    // ...
}
```

10:59 We could've used `String` as the state type here, but it'll be easier to incorporate this detail form into the main driver by using the same type, `Hotspot`.

11:12 We move the code from the old password driver's build function and make it work as a free function. For this, we also need the driver's text field property to become a local variable, and we need an update method to set the text field's text:

```swift
func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> ([Section], Observer<Hotspot>) {
    // ...
    let textField = UITextField()
    let update: (Hotspot) -> () = { state in
        textField.text = state.password
    }
    // ...
}
```

12:42 We also need to create two target actions for the text field. These replace the driver methods `editingEnded` and `editingDidEnter`:

```swift
func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> ([Section], Observer<Hotspot>) {
    // ...

    let ta1 = TargetAction {
        context.change { $0.password = textField.text ?? "" }
    }
    let ta2 = TargetAction {
        context.change { $0.password = textField.text ?? "" }
        // TODO: pop
    }

    textField.addTarget(ta1, action: #selector(TargetAction.action(_:)), for: .editingDidEnd)
    textField.addTarget(ta2, action: #selector(TargetAction.action(_:)), for: .editingDidEndOnExit)

    // ...
}
```

14:21 Finally, we need to fix the return statement:

```swift
func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> ([Section], Observer<Hotspot>) {
    // ...

    return ([
        Section(cells: [cell], footerTitle: nil)
    ], Observer(strongReferences: [ta1, ta2], update: update))
}
```

14:39 We get rid of the `PasswordDriver` completely, and we update the master form function to use a `FormDriver` instead:

```swift
class FormDriver<State> {
    // ...
    let passwordDriver = FormDriver(initial: context.state, build: buildPasswordForm)
    // ...
}
```

16:07 If we run the app, open the password form, change the password, and go back, the password isn't updated in the main state. This happens because we're unintentionally creating a new copy of the state struct when we initialize the password driver. Instead, we should be working with the same state instance and using the same driver instance to drive the password form as well.

16:49 We remove the password driver again and this time call `buildPasswordForm` with the current context:

```swift
class FormDriver<State> {
    // ...
    let (sections, observer) = buildPasswordForm(context)
    // ...
}
```

17:25 This gives us the sections with which we create the nested form:

```swift
class FormDriver<State> {
    // ...
    let (sections, observer) = buildPasswordForm(context)
    let nested = FormViewController(sections: sections, title: "Personal Hotspot Password")
    passwordCell.didSelect = {
        context.pushViewController(nested)
    }
    // ...
}
```

17:56 The tricky part is handling the returned observer correctly — we need to merge it into the main observer by calling its update method and passing on its strong references:

```swift
func hotspotForm(context: RenderingContext) -> ([Section], Observer) {
    // ...
    return ([
        toggleSection,
        Section(cells: [passwordCell], footerTitle: nil)
    ], Observer(strongReferences: strongReferences + observer.strongReferences) { state in
        observer.update(state)
        for u in updates {
            u(state)
        }
    })
}
```

18:53 Before, we had the issue that the state, being a value type, was copied to a separate driver, and changes never made it back to the main driver. Now we're operating on a single state value, no matter how deeply nested our form gets.

19:16 There's one more thing to fix before we call it a day: we need a way to pop the view controller when the user is done editing the password. This can be done relatively easily; we just add a property to `RenderingContext`:

```swift
struct RenderingContext<State> {
    let state: State
    let change: ((inout State) -> ()) -> ()
    let pushViewController: (UIViewController) -> ()
    let popViewController: () -> ()
}
```

```swift
func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> ([Section], Observer<Hotspot>) {
    // ...
    let ta2 = TargetAction {
        context.change { $0.password = textField.text ?? "" }
        context.popViewController()
    }
    // ...
}
```

```swift
class FormDriver {
    // ...
    init(initial state: Hotspot, build: (RenderingContext) -> ([Section], Observer]) {
        // ...
        let context = RenderingContext(state: state, change: { [unowned self] f in
            f(&self.state)
        }, pushViewController: { [unowned self] vc in
                self.formViewController.navigationController?.pushViewController(vc, animated: true)
        }, popViewController: { [unowned self] in
            self.formViewController.navigationController?.popViewController(animated: true)
        })
        // ... 
    }
}
```

20:04 Now we can edit the password, and when we hit the return key, we go back to the master form.

## Further Improvements

20:17 We've improved our library a lot, but the form function still has some pretty intricate code. There's a lot of repetition as well — for example, to add all the subviews and their constraints.

20:52 It's cool that we were able to abstract out generic components like `FormDriver`, but we can still improve the way we define forms. It was tricky to piece together observers and not forget any strong references. Next time, we'll write helper methods that create, for example, a toggle cell or a detail cell, which will make the form function much more declarative.
