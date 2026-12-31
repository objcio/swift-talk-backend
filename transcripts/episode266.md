00:06 Today we'll start our reimplementation of the `State` property wrapper. Although it's a basic building block of SwiftUI, it's one of the most complicated components to implement.

00:34 Let's set up a simple test. We define a view with a `counter` state property and a button that shows the counter's current value and whose action increments the counter:

```swift
final class StateTests: XCTestCase {
    func testSimple() {
        struct Sample: View {
            @State var counter = 0
            var body: some View {
                Button("\(counter)") {
                    counter += 1
                }
                Nested(parentValue: counter)
            }
        }

        // button.title == "0"
        // button.action()
        // button.title == "1"
    }
}
```

01:10 Using this view, we want to assert that the button title updates when we execute the button action. For this to work, `State` needs to do a couple of things. It needs to invalidate the view to trigger a rerender when the state changes — we won't get around to this today, so we'll invalidate the view manually for the time being.

01:55 Another job of `State` is to restore the view state during rerenders. When a new view value is created, its state properties have the initial value we define in the view. It's up to `State` to store its value from the previous view and restore this value in the new view.

## State

02:28 We set up the `State` property wrapper:

```swift
@propertyWrapper
struct State<Value> {
    var wrappedValue: Value
}
```

02:59 Then we finish writing the test code. For now, we need to manually rebuild the node after we execute the button action:

```swift
final class StateTests: XCTestCase {
    func testSimple() {
        struct Sample: View {
            @State var counter = 0
            var body: some View {
                Button("\(counter)") {
                    counter += 1
                }
                Nested(parentValue: counter)
            }
        }

        let s = Sample()
        let node = Node()
        s.buildNodeTree(node)
        var button: Button {
            node.children[0].view as! Button
        }

        XCTAssertEqual(button.title, "0")

        button.action()
        node.needsRebuild = true // todo this should be automatic
        node.rebuildIfNeeded()

        XCTAssertEqual(button.title, "1")
    }
}
```

04:44 The compiler tells us we can't mutate `counter` from the button action. This makes sense because `counter` is stored in a struct — a value type — and we aren't in a mutating method.

05:55 SwiftUI manages `State`'s storage outside of the struct to enable us to mutate it from anywhere (e.g. via a button action or `onAppear`). We can achieve this by wrapping `State`'s value in a `Box`:

```swift
final class Box<Value> {
    var value: Value
    init(_ value: Value) {
        self.value = value
    }
}
```

06:33 We convert `wrappedValue` into a computed property that gets and sets the value in the box. Now we don't mutate the struct when we assign to `wrappedValue` because `Box` is a class (i.e. a reference type), so we can mark the setter of `wrappedValue` as `nonmutating`:

```swift
@propertyWrapper
struct State<Value> {
    private var box: Box<Value>
    
    init(wrappedValue: Value) {
        self.box = Box(wrappedValue)
    }
    
    var wrappedValue: Value {
        get { box.value }
        nonmutating set { box.value = newValue }
    }
}
```

07:36 Our simple test now compiles and passes. We're calling this a simple test because we aren't using any nested views. To rerender the sample view, we only have to reexecute its `body`. And without nested views being created, we don't have to worry about state restoration.

## Nested View with State

08:16 For a more complex example, we create a nested view with its own `@State` property: 

```swift
final class StateTests: XCTestCase {
    func testSimple() {
        struct Nested: View {
            @State var counter = 0
            var body: some View {
                Button("\(counter)") {
                    counter += 1
                }
            }
        }
        
        struct Sample: View {
            @State var counter = 0
            var body: some View {
                Button("\(counter)") {
                    counter += 1
                }
                Nested()
            }
        }
        
        // ...
    }
}
```

09:26 When this `Sample` view is rebuilt, a new `Nested` view gets created with — by default — the same initial state. This is why we need to restore the state from the view's previous value.

09:26 We refine our test to check the nested view's state. Both buttons should start with the title `"0"`. When we execute the nested button's action and rebuild the view, we expect the nested button's title to change to `"1"`:

```swift
final class StateTests: XCTestCase {
    func testSimple() {
        // ...
        
        let s = Sample()
        let node = Node()
        s.buildNodeTree(node)
        var button: Button {
            node.children[0].children[0].view as! Button
        }
        var nestedNode: Node {
            node.children[0].children[1]
        }
        var nestedButton: Button {
            nestedNode.children[0].view as! Button
        }
        XCTAssertEqual(button.title, "0")
        XCTAssertEqual(nestedButton.title, "0")
        
        nestedButton.action()
        nestedNode.needsRebuild = true // todo this should be automatic
        node.rebuildIfNeeded()
        
        XCTAssertEqual(button.title, "0")
        XCTAssertEqual(nestedButton.title, "1")
    }
}
```

11:57 The test fails; the nested button's title is still `"0"` after the rebuild. Let's think about how we compare old and new views to determine if we have to rerender a view, because we probably have to do something special for `@State` properties. 

12:40 We're comparing values of the `State` property wrapper like any other property. But later on, we'll make `State` explicitly invalidate the view if its value changes, so we can actually skip these properties when comparing views.

13:46 Due to `State` being generic, we can't literally check whether a property `is State`. Instead, we add a protocol to which we conform only `State`, and we check whether a property conforms to that protocol:

```swift
protocol StateProperty {}

@propertyWrapper
struct State<Value>: StateProperty {
    // ...
}
```

```swift
extension View {
    func equalToPrevious(_ node: Node) -> Bool {
        guard let previous = node.previousView as? Self else { return false }
        let m1 = Mirror(reflecting: self)
        let m2 = Mirror(reflecting: previous)
        for pair in zip(m1.children, m2.children) {
            guard pair.0.label == pair.1.label else { return false }
            let p1 = pair.0.value
            let p2 = pair.1.value
            if p1 is StateProperty { continue }
            if !isEqual(p1, p2) { return false }
        }
        return true
    }
}
```

14:40 This makes the test pass, but we still aren't reconstructing the nested view.

15:00 If we press the outer view's button, a new `body` and a new `Nested` view are created. We should see a test failure if we assert that the new nested view holds the same state as it did before the button action was executed:

```swift
final class StateTests: XCTestCase {
    func testSimple() {
        // ...
        
        let s = Sample()
        let node = Node()
        s.buildNodeTree(node)
        var button: Button {
            node.children[0].children[0].view as! Button
        }
        var nestedNode: Node {
            node.children[0].children[1]
        }
        var nestedButton: Button {
            nestedNode.children[0].view as! Button
        }
        XCTAssertEqual(button.title, "0")
        XCTAssertEqual(nestedButton.title, "0")
        
        nestedButton.action()
        nestedNode.needsRebuild = true // todo this should be automatic
        node.rebuildIfNeeded()
        
        XCTAssertEqual(button.title, "0")
        XCTAssertEqual(nestedButton.title, "1")
        
        button.action()
        node.needsRebuild = true // todo automatic
        node.rebuildIfNeeded()

        XCTAssertEqual(button.title, "1")
        XCTAssertEqual(nestedButton.title, "1")
    }
}
```

15:49 To our surprise, the test succeeds even though we haven't implemented state restoration. But it makes sense: the nested view isn't rebuilt because the outer button's action doesn't change the nested view. If we pass the state of the outer view into the nested view, we force a rerender of the nested view:

```swift
final class StateTests: XCTestCase {
    func testSimple() {
        struct Nested: View {
            var parentValue: Int
            @State var counter = 0
            var body: some View {
                Button("\(counter)") {
                    counter += 1
                }
            }
        }
        
        struct Sample: View {
            @State var counter = 0
            var body: some View {
                Button("\(counter)") {
                    counter += 1
                }
                Nested(parentValue: counter)
            }
        }

        // ...
    }
}
```

Now we do get the test failure we expect: the newly created nested view has its initial state instead of restoring the state from before the last rerender.

## State Restoration

17:40 There are two parts to state restoration: storing and restoring. After we build a view, we need to store its state in the node. Then, just before we rebuild the view, we need to restore its state from the node. We add a property to `Node` in which we can store the values of all state properties:

```swift
final class Node {
    var children: [Node] = []
    var needsRebuild = true
    var view: BuiltinView!
    var previousView: Any?
    var stateProperties: [String: Any] = [:]
    
    func rebuildIfNeeded() {
        view._buildNodeTree(self)
    }
}
```

18:24 In `buildNodeTree`, we restore the state properties before we execute `body`, and we store the state properties afterward:

```swift
extension View {
    // ...
    
    func buildNodeTree(_ node: Node) {
        if let b = self as? BuiltinView {
            node.view = b
            b._buildNodeTree(node)
            return
        }
        
        let shouldRunBody = node.needsRebuild || !self.equalToPrevious(node)
        if !shouldRunBody {
            for child in node.children {
                child.rebuildIfNeeded()
            }
            return
        }
        
        node.view = AnyBuiltinView(self)
        
        self.observeObjects(node)
        self.restoreStateProperties(node)
        
        let b = body
        if node.children.isEmpty {
            node.children = [Node()]
        }
        b.buildNodeTree(node.children[0])
        
        self.storeStateProperties(node)
        node.previousView = self
        node.needsRebuild = false
    }
    
    func restoreStateProperties(_ node: Node) {
        
    }

    func storeStateProperties(_ node: Node) {
        
    }
}
```

19:23 In `storeStateProperties`, we loop over the properties that conform to `StateProperty`, and we store their values in the node:

```swift
extension View {
    // ...
    func storeStateProperties(_ node: Node) {
        let m = Mirror(reflecting: self)
        for (label, value) in m.children {
            guard let prop = value as? StateProperty else { continue }
            node.stateProperties[label!] = prop.value
        }
    }
}
```

20:35 To access the value of a `StateProperty`, we need to add a `value` property to the protocol. We then implement `value` in `State` as a computed property that gets and sets the `wrappedValue`:

```swift
protocol StateProperty {
    var value: Any { get set }
}

@propertyWrapper
struct State<Value>: StateProperty {
    private var box: Box<Value>
    
    init(wrappedValue: Value) {
        self.box = Box(wrappedValue)
    }
    
    var wrappedValue: Value {
        get { box.value }
        nonmutating set { box.value = newValue }
    }
    
    var value: Any {
        get { wrappedValue }
        set { wrappedValue = newValue as! Value }
    }
}
```

21:36 In `restoreStateProperties`, we again loop over the properties to pick out the ones conforming to `StateProperty`. For each property, we try to get a stored value from the node to assign back to it:

```swift
extension View {
    // ...
    func restoreStateProperties(_ node: Node) {
        let m = Mirror(reflecting: self)
        for (label, value) in m.children {
            guard let prop = value as? StateProperty else { continue }
            guard let propValue = node.stateProperties[label!] else { continue }
            prop.value = propValue
        }
    }
    // ...
}
```

22:22 To assign to `value`, we also need to mark its setter as `nonmutating` in both the `StateProperty` protocol and the implementation of `State`:

```swift
protocol StateProperty {
    var value: Any { get nonmutating set }
}

@propertyWrapper
struct State<Value>: StateProperty {
    private var box: Box<Value>
    
    init(wrappedValue: Value) {
        self.box = Box(wrappedValue)
    }
    
    var wrappedValue: Value {
        get { box.value }
        nonmutating set { box.value = newValue }
    }
    
    var value: Any {
        get { wrappedValue }
        nonmutating set { wrappedValue = newValue as! Value }
    }
}
```

## Captured References

23:00 The test still fails, and this time with multiple issues. It looks like we're unable to mutate any state; each `@State` property keeps its initial value throughout the test. 

23:33 The problem is caused by the button's action closure capturing the `State` values, including their `box`es. Each time a view rebuilds, the box of a state property is replaced by a new one, yet the button action still holds a reference to the initial box of that state property. Instead of restoring values into a box, we need to restore the box itself:

```swift
@propertyWrapper
struct State<Value>: StateProperty {
    private var box: Box<Value>
    
    init(wrappedValue: Value) {
        self.box = Box(wrappedValue)
    }
    
    var wrappedValue: Value {
        get { box.value }
        nonmutating set { box.value = newValue }
    }
    
    var value: Any {
        get { box }
        nonmutating set { box = newValue as! Box<Value> }
    }
}
```

25:34 But we can't reassign to the `box` property, since `self` is immutable. One way around this is to wrap the box in another box. The inner box holds the state property's mutable value, and it gets restored between view rebuilds, so button actions may capture a reference to this box to mutate that value. The outer box allows us to mark the `value` setter as `nonmutating` so that the inner box can be replaced for state restoration:

```swift
@propertyWrapper
struct State<Value>: StateProperty {
    private var box: Box<Box<Value>>
    
    init(wrappedValue: Value) {
        self.box = Box(Box(wrappedValue))
    }
    
    var wrappedValue: Value {
        get { box.value.value }
        nonmutating set { box.value.value = newValue }
    }
    
    var value: Any {
        get { box.value }
        nonmutating set { box.value = newValue as! Box<Value> }
    }
}
```

26:55 Now the test succeeds.

27:19 Next, we have to figure out how `State` invalidates the view upon state changes. This seems to be more complicated than `ObservedObject`. Let's look at this in another episode.
