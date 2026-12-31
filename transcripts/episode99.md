00:06 Today we'll improve our forms library by making more code reusable. We're currently creating a switch control and a text field in our app and incorporating them into our form. But ideally, the form library should provide us with easy ways to do these things. By adding some helper functions, we can drastically reduce the amount of code a library user needs to write in order to set up a form.

## Switch Helper

00:39 The first piece of code we'll pull into a function is the creation and configuration of the toggle switch. We won't touch the toggle's layout code, but we'll abstract out the control logic that binds the toggle switch to the form's state.

01:20 We write a function called `uiSwitch` — because `switch` is a reserved keyword — which returns the switch as a `UIView`, and the `Observer`, which contains strong references and the update method:

```swift
func uiSwitch() -> (UIView, Observer<Hotspot>)
```

01:51 We collect and paste in the code that creates and configures the toggle switch, and it quickly becomes obvious that we need to pass in a context parameter in order to make the target action work:

```swift
func uiSwitch(context: RenderingContext<Hotspot>) -> (UIView, Observer<Hotspot>)
    let toggle = UISwitch()
    toggle.translatesAutoresizingMaskIntoConstraints = false
    let toggleTarget = TargetAction {
        context.change { $0.isEnabled = toggle.isOn }
    }
    strongReferences.append(toggleTarget)
    updates.append { state in
        toggle.isOn = state.isEnabled
    }
    toggle.addTarget(toggleTarget, action: #selector(TargetAction.action(_:)), for: .valueChanged)
    // ...
}
```

03:09 Next, we need to return the created strong references and updates wrapped in an observer:

```swift
func uiSwitch(context: RenderingContext<Hotspot>) -> (UIView, Observer<Hotspot>) {
    let toggle = UISwitch()
    toggle.translatesAutoresizingMaskIntoConstraints = false
    let toggleTarget = TargetAction {
        context.change { $0.isEnabled = toggle.isOn }
    }
    toggle.addTarget(toggleTarget, action: #selector(TargetAction.action(_:)), for: .valueChanged)
    return (toggle, Observer(strongReferences: [toggleTarget], update: { state in
        toggle.isOn = state.isEnabled
    })
}
```

04:09 This completes the helper function, so now we can use it. We call the function to create a toggle and its observer, and we pass the observer's strong references and update method on to the main form's observer:

```swift
func hotspotForm(context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    
    let (toggle, toggleObserver) = uiSwitch(context: context)
    strongReferences.append(contentsOf: toggleObserver.strongReferences)
    updates.append(toggleObserver.update)

    // ...
}
```

## Making the Helper Generic

05:23 We've separated the switch logic from the form function, but the switch still uses our form's specific state type, `Hotspot`. We want to move the switch helper function into our library, so it has to use a generic state type instead:

```swift
func uiSwitch<State>(context: RenderingContext<State>) -> (UIView, Observer<State>) {
    let toggle = UISwitch()
    toggle.translatesAutoresizingMaskIntoConstraints = false
    let toggleTarget = TargetAction {
        // context.change { $0.isEnabled = toggle.isOn }
    }
    toggle.addTarget(toggleTarget, action: #selector(TargetAction.action(_:)), for: .valueChanged)
    return (toggle, Observer(strongReferences: [toggleTarget], update: { state in
        // toggle.isOn = state.isEnabled
    })
}
```

06:16 Now that the switch function is parameterized with a generic `State`, we can no longer use the `isEnabled` property to update the toggle from the state or to update the state with the toggle's value. 

A writable key path allows us to read and write to any Boolean property of the generic type `State`:

```swift
func uiSwitch<State>(context: RenderingContext<State>, keyPath: WritableKeyPath<State, Bool>) -> RenderedElement<UIView, State> {
    // ...
    let toggleTarget = TargetAction {
        context.change { $0[keyPath: keyPath] = toggle.isOn }
    }
    // ...
    return RenderedElement(element: toggle, strongReferences: [toggleTarget], update: { state in
        toggle.isOn = state[keyPath: keyPath]
    })
}
```

08:04 We provide this specific key path in the hotspot form function:

```swift
func hotspotForm(context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    let (toggle, toggleObserver) = uiSwitch(context: context, keyPath: \Hotspot.isEnabled)
    // ...
}
```

08:25 We move the `uiSwitch` helper into our library, since it no longer contains any specific code. With this helper in place, it's really easy to add another switch to our form.

09:05 We really like the use of the key path, because it lets us succinctly express how we want to bind the form element to the state.

## Text Field Helper

09:29 Next, we do the same thing for the text field in the nested password form: we pull out the logic that creates and configures the text field, and we move it into a generic helper function. Along the way, we give the two target actions slightly more descriptive names:

```swift
func textField<State>(context: RenderingContext<State>, keyPath: WritableKeyPath<State, String>) -> (UIView, Observer<State>) {
    let textField = UITextField()
    textField.translatesAutoresizingMaskIntoConstraints = false
    let didEnd = TargetAction {
        context.change { $0[keyPath: keyPath] = textField.text ?? "" }
    }
    let didExit = TargetAction {
        context.change { $0[keyPath: keyPath] = textField.text ?? "" }
        context.popViewController()
    }
    
    textField.addTarget(didEnd, action: #selector(TargetAction.action(_:)), for: .editingDidEnd)
    textField.addTarget(didExit, action: #selector(TargetAction.action(_:)), for: .editingDidEndOnExit)
    return (textField, Observer(strongReferences: [didEnd, didExit], update: { state in
        textField.text = state[keyPath: keyPath]
    }))
}
```

13:22 In the function that builds the password form, we call the new helper to create the text field. And because the text field's observer is the only observer of this form, we can return it directly:

```swift
func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    let (passwordField, observer) = textField(context: context, keyPath: \.password)
    // ...
    return ([
        Section(cells: [cell], footerTitle: nil)
    ], observer)
}
```

14:26 The code builds, and we confirm that the app still works the same way, so we move the second helper into the form library.

## Grouping Elements and Observers

15:13 Looking at the two helper functions, we see that their signatures are not only very similar to each other — each taking a context and a key path and returning a view and an observer — but they're also somewhat similar to the function the driver takes to build the form, which goes from a context to an array of sections and an observer.

15:51 By grouping together an element and an observer, we can simplify the return type of these functions. Since we never return an observer without the view it's observing, we may as well put the view inside the observer type and rename it `RenderedElement`. This way, we have a single type that contains a generic element — in our case, `UIView` or `[Section]` — as well as any strong references and the update function:

```swift
struct RenderedElement<Element, State> {
    var element: Element
    var strongReferences: [Any]
    var update: (State) -> ()
}
```

18:17 We make the helper functions return a `RenderedElement` instead of a tuple:

```swift
func uiSwitch<State>(context: RenderingContext<State>, keyPath: WritableKeyPath<State, Bool>) -> RenderedElement<UIView, State> {
    // ...
    return RenderedElement(element: toggle, strongReferences: [toggleTarget], update: { state in
        toggle.isOn = state[keyPath: keyPath]
    })
}

func textField<State>(context: RenderingContext<State>, keyPath: WritableKeyPath<State, String>) -> RenderedElement<UIView, State> {
    // ...
    return RenderedElement(element: textField, strongReferences: [didEnd, didExit], update: { state in
        textField.text = state[keyPath: keyPath]
    })
}
```

19:37 In the form driver, we now store a single rendered element instead of separately storing the sections and the observer:

```swift
class FormDriver<State> {
    var formViewController: FormViewController!
    var rendered: RenderedElement<[Section], State>!
    
    var state: State {
        didSet {
            rendered.update(state)
            formViewController.reloadSectionFooters()
        }
    }
    
    init(initial state: State, build: (RenderingContext<State>) -> RenderedElement<[Section], State>) {
        self.state = state
        let context = RenderingContext(state: state, change: { [unowned self] f in
            f(&self.state)
        }, pushViewController: { [unowned self] vc in
                self.formViewController.navigationController?.pushViewController(vc, animated: true)
        }, popViewController: {
                self.formViewController.navigationController?.popViewController(animated: true)
        })
        self.rendered = build(context)
        rendered.update(state)
        formViewController = FormViewController(sections: rendered.element, title: "Personal Hotspot Settings")
    }
}
```

21:37 The library code is updated, but there's still some work to do in the specific form building functions. More specifically, we have to update their usage of the helper methods and return a `RenderedElement` instead of a tuple:

```swift
func hotspotForm(context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    let renderedToggle = uiSwitch(context: context, keyPath: \Hotspot.isEnabled)
    strongReferences.append(contentsOf: renderedToggle.strongReferences)
    updates.append(renderedToggle.update)
    // ...
    let renderedPasswordForm = buildPasswordForm(context)
    let nested = FormViewController(sections: renderedPasswordForm.element, title: "Personal Hotspot Password")
    // ...
    return RenderedElement(element: [
        toggleSection,
        Section(cells: [
            passwordCell
            ], footerTitle: nil),
    ], strongReferences: strongReferences + renderedPasswordForm.strongReferences) { state in
        renderedPasswordForm.update(state)
        for u in updates {
            u(state)
        }
    }
}

func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    let renderedPasswordField = textField(context: context, keyPath: \.password)
    cell.contentView.addSubview(renderedPasswordField.element)
    let passwordField = renderedPasswordField.element
    // ...
    return RenderedElement(element: [
        Section(cells: [cell], footerTitle: nil)
    ], strongReferences: renderedPasswordField.strongReferences, update: renderedPasswordField.update)
}
```

28:10 We do a final check and see that everything still works, but there's a lot more cleaning up left to do. Writing the return statement of a form building function — making sure all the correct references and update methods are forwarded — is tricky. We actually want the library to do this work for us so that we don't have to worry about it where we create the form. We'll pick this up in an upcoming episode.
