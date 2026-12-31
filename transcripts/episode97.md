00:06 In the [previous episode](https://talk.objc.io/episodes/S01E96-building-a-form-library-extracting-a-reusable-form-view-controller), we ended up with two form drivers: one for the master form, and one for the detail form. Both drivers generate an array of sections and manage the target actions. Today, we want to see if we can pull this logic out and create a reusable driver for both forms. The process of making the class reusable will look slightly different compared to how we did it last time with `FormViewController`, and it should be more interesting as well. 

01:02 The first step we take is to pull out a free function that builds the sections for a specific form. Along with the sections, this function should give us a way to update the sections with new states. We also need an alternative for the custom target actions of the drivers.

## Converting BuildSections to a Free Function

01:37 We start by taking the `buildSections` method from the `HotspotDriver` and turning it into a free function:

```swift
func hotspotForm() -> [Section] {
    let toggleCell = FormCell(style: .value1, reuseIdentifier: nil)
    toggleCell.textLabel?.text = "Personal Hotspot"
    toggleCell.contentView.addSubview(toggle)
    toggle.isOn = state.isEnabled
    toggle.translatesAutoresizingMaskIntoConstraints = false
    toggle.addTarget(self, action: #selector(toggleChanged(_:)), for: .valueChanged)
    toggleCell.contentView.addConstraints([
        toggle.centerYAnchor.constraint(equalTo: toggleCell.contentView.centerYAnchor),
        toggle.trailingAnchor.constraint(equalTo: toggleCell.contentView.layoutMarginsGuide.trailingAnchor)
        ])
    
    let passwordCell = FormCell(style: .value1, reuseIdentifier: nil)
    passwordCell.textLabel?.text = "Password"
    passwordCell.detailTextLabel?.text = state.password
    passwordCell.accessoryType = .disclosureIndicator
    passwordCell.shouldHighlight = true
    
    let passwordDriver = PasswordDriver(password: state.password) { [unowned self] in
        self.state.password = $0
    }
    
    passwordCell.didSelect = { [unowned self] in
        self.formViewController.navigationController?.pushViewController(passwordDriver.formViewController, animated: true)
    }
    
    return [
        Section(cells: [
            toggleCell
            ], footerTitle: state.enabledSectionTitle),
        Section(cells: [
            passwordCell
            ], footerTitle: nil),
    ]
}
```

02:26 By simply moving the code out of the driver, we get a lot of compiler errors, but we'll fix them one by one. To fix the first error, we pull out the toggle switch property and move it into the function as a local variable:

```swift
func hotspotForm() -> [Section] {
    let toggleCell = FormCell(style: .value1, reuseIdentifier: nil)
    let toggle = UISwitch()
    // ...
}
```

02:57 We need a `state` to assign to the toggle, so we pass it into the function as the first parameter:

```swift
func hotspotForm(state: Hotspot) -> [Section] {
    // ...
}
```

03:18 The next error is caused by trying to add a target to the toggle. Since we're in a free function and not in an object, we can't add `self` as the target. Instead, we have to create another dedicated object to serve as the target. We've used a `TargetAction` class a lot in the past, and we can do so again:

```swift
final class TargetAction {
    let execute: () -> ()
    init(_ execute: @escaping () -> ()) {
        self.execute = execute
    }
    @objc func action(_ sender: Any) {
        execute()
    }
}
```

05:14 We create a `TargetAction` for the toggle, but we can't complete the action yet, because `state` is immutable. For now, we comment out the line from the old target action and print something to verify that the action works:

```swift
func hotspotForm(state: Hotspot) -> [Section] {
    // ...
    let toggleTarget = TargetAction {
        print("todo: change!")
        // state.isEnabled = toggle.isOn
    }
    toggle.addTarget(toggleTarget, action: #selector(TargetAction.action(_:)), for: .valueChanged)
    // ...
}
```

06:12 The problem with `toggleTarget` is that it will deinitialize as soon as we leave the scope because we're not holding on to it. We'll fix that later.

06:30 Before we move on to the password form, we want to get the master form to work, so we comment out the password driver and the password cell's `didSelect` callback. That fixes the compiler errors thus far, so now we can move on to writing a reusable form driver.

## Reusable FormDriver

07:02 We initialize a `FormDriver` by giving an initial state and the form function. With these components, the driver can construct the form sections:

```swift
class FormDriver {
    var formViewController: FormViewController!
    var sections: [Section] = []

    init(initial state: Hotspot, build: (Hotspot) -> [Section]) {
        self.state = state
        sections = build(state)
        formViewController = FormViewController(sections: sections, title: "Personal Hotspot Settings")
    }

    var state = Hotspot() {
        didSet {
            formViewController.reloadSectionFooters()
        }
    }
}
```

08:23 When the driver's `state` changes, we keep the call to the view controller to reload the footers, but the specific section updates have to move to the function that declares the form.

09:16 The form function currently returns just an array of sections, but it also needs to provide a way to update those sections. So, in addition to the sections, we could return an array of strong references that we need to hold on to, along with an update function that needs to be called with a new state:

```swift
func hotspotForm(state: Hotspot) -> ([Section], strongReferences: [Any], update: (Hotspot) -> ()) {
    var strongReferences: [Any] = []
    var updates: [(Hotspot) -> ()] = []

    // ...
}
```

10:58 At the top of the function, we add two arrays to collect strong references and update functions we create along the way. In the end, we'll return a tuple containing three elements: the array of sections, the array of references, and an aggregate of the update functions.

11:29 Whenever the state changes, we want to update the toggle cell, so this is our first update function — appended to `updates` with trailing closure syntax:

```swift
func hotspotForm(state: Hotspot) -> ([Section], strongReferences: [Any], update: (Hotspot) -> ()) {
    // ...
    updates.append { state in
        toggle.isOn = state.isEnabled
    }
    // ...
```

12:03 The second update function sets the toggle section footer if the state's toggle setting changes. We have to pull the toggle section out of the return value in order to reference it — this can work because `Section` is a class:

```swift
func hotspotForm(state: Hotspot) -> ([Section], strongReferences: [Any], update: (Hotspot) -> ()) {
    // ...
    let toggleSection = Section(cells: [toggleCell], footerTitle: state.enabledSectionTitle)
    updates.append { state in
        toggleSection.footerTitle = state.enabledSectionTitle
    }
    // ...
}
```

13:16 The third and last update function sets the password in the detail label, for which we can simply use the reference to the cell that we already have:

```swift
func hotspotForm(state: Hotspot) -> ([Section], strongReferences: [Any], update: (Hotspot) -> ()) {
    // ...
    updates.append { state in
        passwordCell.detailTextLabel?.text = state.password
    }
    // ...
}
```

13:37 Finally, we include the array of strong references and an aggregate of the update functions in the return statement:

```swift
func hotspotForm(state: Hotspot) -> ([Section], strongReferences: [Any], update: (Hotspot) -> ()) {
    // ...
    return ([
        toggleSection,
        Section(cells: [passwordCell], footerTitle: nil)
    ], strongReferences, { state in
        for u in updates {
            u(state)
        }
    })
}
```

14:19 We're returning the `strongReferences` array, but that's still empty at this point. We have one strong reference to add to the array — the target action of the toggle:

```swift
func hotspotForm(state: Hotspot) -> ([Section], strongReferences: [Any], update: (Hotspot) -> ()) {
    // ...
    let toggleTarget = TargetAction {
        print("todo: change!")
        // state.isEnabled = toggle.isOn
    }
    strongReferences.append(toggleTarget)
    // ...
}
```

## Using FormDriver

15:09 In the app delegate, we create a `FormDriver` instance, passing in the initial state and our new form function:

```swift
let driver = FormDriver(initial: Hotspot(), build: hotspotForm)
```

15:44 By passing `hotspotForm` into the `FormDriver`, the compiler complains about the fact that the form's signature doesn't correspond with the driver's initializer. We fix the initializer, and we let `FormDriver` hold on to the returned strong references and update function. Finally, we call the update function when the state changes:

```swift
class FormDriver {
    var formViewController: FormViewController!
    var sections: [Section] = []
    var strongReferences: [Any]
    var update: (Hotspot) -> ()
    
    init(initial state: Hotspot, build: (Hotspot) -> ([Section], [Any], (Hotspot) -> ())) {
        self.state = state
        (sections, strongReferences, update) = build(state)
        formViewController = FormViewController(sections: sections, title: "Personal Hotspot Settings")
    }
    
    var state = Hotspot() {
        didSet {
            update(state)
            formViewController.reloadSectionFooters()
        }
    }
}
```

17:06 That was a big refactoring! When we run the app now, we still see the master form, but nothing seems to be working anymore. So let's first clean up our code and then put the missing pieces back in.

## Cleaning Up

17:36 We don't like the tuple with three elements that the form function returns, because it makes the code messy. The function becomes much easier to read if we wrap the last two elements — the references and the update function — in a struct called `Observer`:

```swift
struct Observer {
    var strongReferences: [Any]
    var update: (Hotspot) -> ()
}

func hotspotForm(state: Hotspot) -> ([Section], Observer) {
    // ...

    return ([
        toggleSection,
        Section(cells: [passwordCell], footerTitle: nil)
    ], Observer(strongReferences: strongReferences) { state in
        for u in updates {
            u(state)
        }
    })
}
```

19:49 In order to make this work in the driver, we fix the build function's signature, store the returned observer, and call the observer when the state changes:

```swift
class FormDriver {
    var formViewController: FormViewController!
    var sections: [Section] = []
    var observer: Observer
    
    init(initial state: Hotspot, build: (Hotspot) -> ([Section], Observer)) {
        self.state = state
        (sections, observer) = build(state)
        formViewController = FormViewController(sections: sections, title: "Personal Hotspot Settings")
    }
    
    var state = Hotspot() {
        didSet {
            observer.update(state)
            formViewController.reloadSectionFooters()
        }
    }
}
```

## Mutating the State

20:40 That improves the code slightly, but we're still missing a vital piece of functionality: the ability to change the state. More specifically, the state should change when the user switches the toggle:

```swift
func hotspotForm(state: Hotspot) -> ([Section], strongReferences: [Any], update: (Hotspot) -> ()) {
    // ...
    let toggleTarget = TargetAction {
        print("todo: change!")
        // state.isEnabled = toggle.isOn
    }
    // ...
}
```

21:01 The state is a struct passed into the form function, so we can't directly mutate it. What we can do is call a function that performs the change on the original struct. This function, `change`, is passed in alongside the state struct:

```swift
func hotspotForm(state: Hotspot, change: @escaping ((inout Hotspot) -> ()) -> ()) -> ([Section], Observer) {
    // ...
    let toggleTarget = TargetAction {
        change { $0.isEnabled = toggle.isOn }
    }
}
```

22:49 From the driver, we now have to pass in a `change` function that mutates the driver's state:

```swift
class FormDriver {
    // ...
    var sections: [Section] = []
    var observer: Observer!
    
    init(initial state: Hotspot, build: (Hotspot, @escaping ((inout Hotspot) -> ()) -> ()) -> ([Section], Observer)) {
        self.state = state
        let (sections, observer) = build(state, { f in
            f(&self.state)        
        })
        self.sections = sections
        self.observer = observer
        // ...
    }
    
    // ...
}
```

In order to satisfy the compiler, we have to switch up the syntax here a bit. In the `change` closure, we reference `self` before the observer property is initialized, so the `observer` property has to be turned into an implicitly unwrapped optional. Consequently, we have to create the sections and observer and assign them to `self` in two separate steps.

25:48 This builds and it works: when we switch the toggle, the section footer appears and disappears again. We've mostly made the code more complicated, but don't worry, because everything will become simple again soon.

## Adding the Detail Form

26:06 The final missing piece is the detail form; when the user selects the password cell, we want to push the second form view controller. So we uncomment the `didSelect` callback from before, but at this point, we don't have access to a navigation controller for pushing the second form. Instead, we call a `pushViewController` function that we pass in:

```swift
func hotspotForm(state: Hotspot, change: @escaping ((inout Hotspot) -> ()) -> (), pushViewController: @escaping (UIViewController) -> ()) -> ([Section], Observer) {
    // ...
    let passwordDriver = PasswordDriver(password: state.password) { newPassword in
        change { $0.password = newPassword }
    }
    passwordCell.didSelect = {
        pushViewController(passwordDriver.formViewController)
    }
    // ...
}
```

27:28 In the driver, we define the `pushViewController` parameter — here we can call the form view controller's navigation controller:

```swift
class FormDriver {
    // ...
    init(initial state: Hotspot, build: (Hotspot, @escaping ((inout Hotspot) -> ()) -> (), _ pushViewController: @escaping (UIViewController) -> ()) -> ([Section], Observer)) {
        self.state = state
        let (sections, observer) = build(state, { [unowned self] f in
            f(&self.state)
        }, { [unowned self] vc in
            self.formViewController.navigationController?.pushViewController(vc, animated: true)
        })
        // ...
    }
    // ...
}
```

28:47 Having all those functions as parameters makes the code difficult to read, but at least the form works again; the password form is pushed when we select the password cell.

29:51 In the next episode, we'll clean up the code and use the `FormDriver` for the detail form as well so that it works the same way as the master form.
