00:06 Today we'll look at a new problem introduced by Swift, and it's all about polymorphism. Using angle brackets in Objective-C, we could express that a property is an instance of a certain class and that it conforms to a certain protocol, all in one statement. But Swift doesn't have this option (yet), so we need other ways to express it.

## Expressing Polymorphism

00:50 To introduce the problem, we write a class called `ParallaxView`, which has a property for a header view. The header view should be a subclass of `UIView` and conform to a protocol called `HeaderView`. Ideally, we'd want to write this the following way:

```swift
protocol HeaderView {
    func setTitle(_ string: String)
}

class ParallaxView: UIView {
    let headerView: UIView & HeaderView
}
```

01:43 Currently, we can't write this in Swift. It looks like the above syntax will be supported by Swift 4, but that won't be released any time soon.

02:02 Although you can already use this syntax to combine two protocols, it's not possible to combine a superclass and a protocol the same way. Instead, we'll explore a few alternative approaches. Some are workarounds, and some are useful techniques to have in our developer toolbox anyway.

## Superclass Instead of Protocol

02:33 The first approach is to remove the protocol and use a superclass instead. We could change the protocol `HeaderView` into a class:

```swift
class HeaderView: UIView {
    func setTitle(_ string: String) {

    }
}

class ParallaxView: UIView {
    let headerView: HeaderView
}
```

03:05 Since a class can only have one superclass, we can now only assign a subclass of `HeaderView`, and not a subclass of `UILabel`, for example. This could be fine for situations where our code is meant for a single use case. However, in the case where our code is to be exposed to API consumers, this approach might be too limiting.

## Superclass and Protocol in Separate Properties

03:46 Before we refactor, we'll need a basic initializer:

```swift
class ParallaxView: UIView {
    let headerView: HeaderView
    
    init(frame: CGRect, headerView: HeaderView) {
        self.headerView = headerView
        super.init(frame: frame)
    }
    
    required init(coder aDecoder: NSCoder) {
        fatalError()
    }
}
```

04:37 If we want to bring back the protocol, we could store the header view object in two separate properties with different types — one for the view, and one for the protocol. To do so, we change `HeaderView` back to being a protocol and add a second property of type `UIView` to `ParallaxView`:

```swift
protocol HeaderView {
    func setTitle(_ string: String)
}

class ParallaxView: UIView {
    let headerView: HeaderView
    let headerViewView: UIView
    
    init<V: UIView>(frame: CGRect, headerView: V) where V: HeaderView {
        self.headerView = headerView
        self.headerViewView = headerView
        super.init(frame: frame)
    }
    
    // ...
}
```

05:42 The two properties can be used internally to access different functionalities of the same object. This works, but it doesn't feel like the most elegant solution.

## Replacing the Protocol with a Wrapper

06:09 We can try to abstract away the `UIView` class in order to get to a more general pattern. We move the two properties into a wrapper around the `UIView`:

```swift
final class Header {
    let proto: HeaderView
    let view: UIView

    init<V: UIView>(headerView: V) where V: HeaderView {
        self.proto = headerView
        self.view = headerView
    }
}

class ParallaxView: UIView {
    let headerView: Header
    
    init(frame: CGRect, headerView: Header) {
        self.headerView = headerView
        super.init(frame: frame)
    }
    
    // ...
}
```

07:54 This is basically the same approach we had before — we just hide some of the ugliness in one place.

08:00 Putting this to use, we make `UILabel` conform to `HeaderView`:

```swift
extension UILabel: HeaderView {
    func setTitle(_ string: String) {
        text = string
    }
}
```

08:25 Next we can create a `Header` with a `UILabel` wrapped inside it:

```swift
let header = Header(headerView: UILabel())
let p = ParallaxView(frame: .zero, headerView: header)
```

09:14 We chose to use a class for `Header` instead of a struct, because it stores a reference to a `UIView`. If the wrapper were a struct, one could falsely assume to be working with value semantics. To be more transparent about this, we let the wrapper be a class.

10:04 `ParallaxView` can now work with `Header`. We use the wrapper's view and its protocol to do some setting up in the initializer:

```swift
class ParallaxView: UIView {
    let headerView: Header
    
    init(frame: CGRect, headerView: Header) {
        self.headerView = headerView
        super.init(frame: frame)
        
        addSubview(headerView.view)
        headerView.proto.setTitle("Hello")
    }
    
    // ...
}
```

10:36 We can move some functionality of the protocol directly into the wrapper, which allows us to get rid of the generic constraints. We store the `setTitle` method as a closure in the wrapper. The protocol can be removed entirely:

```swift
final class Header {
    let setTitle: (String) -> ()
    let view: UIView

    init(view: UIView, setTitle: @escaping (String) -> ()) {
        self.setTitle = setTitle
        self.view = view
    }
}

class ParallaxView: UIView {
    let headerView: Header
    
    init(frame: CGRect, headerView: Header) {
        self.headerView = headerView
        super.init(frame: frame)
        
        addSubview(headerView.view)
        headerView.setTitle("Hello")
    }
    
    // ...
}
```

12:03 When creating a `Header`, we now have to define the `setTitle` method inline:

```swift
let label = UILabel()
let header = Header(view: label, setTitle: { label.text = $0 })
let p = ParallaxView(frame: .zero, headerView: header)
```

12:32 For convenience, we can do the creation of a header in a method. This makes it easier if we have to create many of these label headers:

```swift
func simpleHeader() -> Header {
    let label = UILabel()
    return Header(view: label, setTitle: { label.text = $0 })
}

let header = simpleHeader()
let p = ParallaxView(frame: .zero, headerView: header)
```

13:21 It would be a good idea to take the `simpleHeader` method out of the top-level namespace. For example, we could put it in an extension of `Header` or `UILabel` — wherever it makes the most sense.

## Discussion

13:35 With the wrapper approach, we can write multiple functions that create different kinds of headers based on `UILabel`. Had we used a protocol, there would be only one implementation. If we later on want to make a header view with a `UIView` instead of a label, we'll have to figure out how to deal with `setTitle` to satisfy the protocol, even though that method may not make sense for this header view type. With the wrapper, we can define its behavior for each specific header type as we construct it, and without the need for subclassing.

14:29 Using a wrapper type can also be more explicit: here we're dealing with a value of type `Header`. The type describes its purpose. If we were to use some other type that conforms to a protocol, the functionality gained from the protocol would be passed on more implicitly.

15:00 So that's it. We looked at three workarounds for the polymorphism problem, but we also found a useful technique for general practice: refactoring a protocol to a wrapper type that implements the functionality of that protocol.
