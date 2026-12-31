00:06 Today we're going to revisit code we wrote in [episode #7: StackViews with Enums](https://talk.objc.io/episodes/S01E07-stack-views-with-enums). In that episode, we created a `StackViewController`, which takes an array of elements that describe views. The elements aren't views themselves, but they're declarative abstractions of the views we want. This makes it easy to mock up an interface without needing to write repeated boilerplate code, such as `addArrangedSubview`:

```swift
let elements: [ContentElement] = [
    .label("Please login"),
    .textField(placeholder: "Name"),
    .textField(placeholder: "Password"),
    .button("Login", {
        print("Button tapped")
    })
]

let vc = StackViewController(elements: elements)
```

01:05 One of the elements is a button that prints a line to the console when tapped. For this, we had to create a wrapper, `CallbackButton`, to store the callback that gets called when the button is tapped:

```swift
enum ContentElement {
    case label(String)
    case button(String, () -> ())
    case image(UIImage)
    case textField(placeholder: String?)
}


extension ContentElement {
    var view: UIView {
        switch self {
        // ...
        case .button(let title, let callback):
            return CallbackButton(title: title, onTap: callback)
        // ...
        }
    }
}
```

01:35 We couldn't simply return a `UIButton`, because that class works with a target action and not a callback closure — hence the wrapper view, which retains the callback and adds a button as a subview. Another way to store the callback would be to subclass `UIButton`, but that's quite tricky and it's not recommended. It's unfortunate that we need a solution in which we're no longer dealing with a `UIButton` directly, but rather a subclass or a wrapper.

02:48 But there's a third approach to bridging the gap between the callback-based API we're building and the non-callback API of UIKit.

## Target Action

03:14 We set up our refactoring by creating a `UIButton` without yet adding the callback functionality:

```swift
extension ContentElement {
    var view -> UIView {
        switch self {
        // ...
        case .button(let title, let callback):
            let button = UIButton(type: .system)
            button.setTitle(title, for: .normal)
            return button
        // ...
        }
    }
}
```

04:17 Now we want to add a target to the button for `.touchUpInside` events, so we create a simple class that serves as this target. In order to use a selector on this class, it needs to be an `NSObject`:

```swift
final class TargetAction: NSObject {
    let callback: () -> ()
    init(_ callback: @escaping () -> ()) {
        self.callback = callback
    }

    func action(sender: Any) {
        callback()
    }
}
```

06:22 We create an instance of `TargetAction` and add it as a target to the button:

```swift
extension ContentElement {
    var view -> UIView {
        switch self {
        // ...
        case .button(let title, let callback):
            let button = UIButton(type: .system)
            button.setTitle(title, for: .normal)
            let target = TargetAction(callback)
            button.addTarget(target, action: #selector(TargetAction.action(sender:)), for: .touchUpInside)
            return button
        // ...
        }
    }
}
```

07:02 Still, nothing happens when we tap the button, because we're not retaining the target object. We need to keep a strong reference to the `TargetAction` instance.

07:12 We change `ContentElement.view` to a `render` function that can return an opaque object, `Any?`, alongside the returned view in a tuple. This technique reminds us of dispose bags in reactive programming. We return `nil` for the second tuple element in most cases, but for `.button`, we return the `TargetAction` instance:

```swift
extension ContentElement {
    var render() -> (UIView, Any?) {
        switch self {
        case .label(let text):
            let label = UILabel()
            // ...
            return (label, nil)
        case .button(let title, let callback):
            let button = UIButton(type: .system)
            button.setTitle(title, for: .normal)
            let target = TargetAction(callback)
            button.addTarget(target, action: #selector(TargetAction.action(sender:)), for: .touchUpInside)
            return (button, target)
        case .image(let image):
            return (UIImageView(image: image), nil)
        case let .textField(placeholder: placeholder, callback):
            let field = UITextField()
            // ...
            return (field, nil)
        }
    }
}
```

08:35 In our `StackViewController`, we need to maintain a reference to the objects returned by `render`:

```swift
final class StackViewController: UIViewController {
    // ...
    var strongReferences: [Any] = []
    // ...
    override func viewDidLoad() {
        // ...
        for element in elements {
            let (view, obj) = element.render()
            stack.addArrangedSubview(view)
            if let o = obj {
                strongReferences.append(o)
            }
        }
    }
}
```

09:27 If we tap the button it works again. But this time, we're dealing with a "clean" `UIButton`, without subclassing or wrapping it. The only drawback of this implementation is that we have to hold on to some extra target objects.

## Text Field Delegate

10:04 We'd like to know when the user has changed a text field's text. We can apply the same principle from above to achieve this by assigning a delegate to the text field and returning it for retention by the view controller.

10:56 We update the `ContentElement.textfield` case to use a closure that can be called by a text field delegate with a new value:

```swift
enum ContentElement {
    // ...
    case textField(placeholder: String?, didEnd: (String?) -> ())
}
```

11:20 For both text fields, we pass in a closure that prints new values:

```swift
let elements: [ContentElement] = [
    .label("Please login"),
    .textField(placeholder: "Name", didEnd: { str in
        print(str)
    }),
    .textField(placeholder: "Password", didEnd: { str in
        print(str)
    }),
    .button("Login", {
        print("Button tapped")
    })
]
```

11:48 We write a `TextFieldDelegate` class that looks a lot like `TargetAction`:

```swift
final class TextFieldDelegate: NSObject, UITextFieldDelegate {
    let didEnd: (String?) -> ()
    init(didEnd: @escaping (String?) -> ()) {
        self.didEnd = didEnd
    }
    
    func textFieldDidEndEditing(_ textField: UITextField) {
        didEnd(textField.text)
    }
}
```

13:19 Because there are so many delegate methods, we could also add optional properties that can store closures for all methods instead of setting them all at once in an initializer.

13:37 Finally, we create and return a delegate in the `render` method:

```swift
extension ContentElement {
    func render() -> (UIView, Any?) {
        switch self {
        // ...
        case let .textField(placeholder: placeholder, didEnd: didEnd):
            let field = UITextField()
            field.borderStyle = .roundedRect
            field.placeholder = placeholder
            let delegate = TextFieldDelegate(didEnd: callback)
            field.delegate = delegate
            return (field, delegate)
        }
    }
}
```

14:28 After this, the `StackViewController` stores a strong reference to the returned delegate, just like it did with the `TargetAction`. When we edit the text field, the delegate gets called, which in turn calls the callback that prints the new text.

## Discussion

15:02 We think this technique can scale up well. Take, for example, a nested stack view, which puts a horizontal stack inside the vertical one. The child stack views can also return objects that are held on to by the view controller.

15:30 Looking beyond our specific use case, the discussed technique can be applied in many other places. It's a way to set up views from code with support for callbacks for interactive UI elements.

15:56 Alternatively, instead of callbacks, we could use specific delegate classes that do exactly what we want as a way to pull more code out of the view controller.
