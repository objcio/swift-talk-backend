00:06 In this episode, we'll continue working on our version of the `State` property wrapper. In [the previous episode](https://talk.objc.io/episodes/S01E266-state-properties), we already implemented its memory management. What's still missing is the automatic invalidation of views that depend on a `State`.

## Testing View Invalidation

00:53 From our test, we delete the lines where we manually mark the updated nodes as needing a rebuild. We also comment out the last assertions so that we're only testing that the nested button changes its title when we click it:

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
        node.rebuildIfNeeded()
        
        XCTAssertEqual(button.title, "0")
        XCTAssertEqual(nestedButton.title, "1")
        
        // button.action()
        // node.rebuildIfNeeded()
        //
        // XCTAssertEqual(button.title, "1")
        // XCTAssertEqual(nestedButton.title, "1")
    }
}
```

01:25 We focus our attention on the `Nested` view and its `counter` state. If this state changes, the view's `body` should be rebuilt:

```swift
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
```

## Storing Dependent Views

02:11 `State` behaves a little bit differently than `ObservedObject`. When an `ObservedObject` changes, it always triggers a rebuild of the view in which it's declared. But `State` tracks which views actually use its value in order to invalidate only those views when the value changes.

03:03 This means `State` needs to store references to the views accessing its value through the getter. So, the moment the value from a `State` is read, we need to figure out which view we're currently executing and add that view as a dependent of the `State`.

03:32 We can't mutate the `State` struct in the getter of its `wrappedValue` property. Instead, we need to use a class for storing the dependencies. So we replace the wrapper's inner box with a special `StateBox`:

```swift
@propertyWrapper
struct State<Value>: StateProperty {
    private var box: Box<StateBox<Value>>
    
    init(wrappedValue: Value) {
        self.box = Box(StateBox(wrappedValue))
    }
    
    var wrappedValue: Value {
        get { box.value.value }
        nonmutating set { box.value.value = newValue }
    }
    
    var value: Any {
        get { box.value }
        nonmutating set { box.value = newValue as! StateBox<Value> }
    }
}

// ...

final class StateBox<Value> {
    var value: Value
    
    init(_ value: Value) {
        self.value = value
    }
}
```

04:21 Now we can store a dependent view when it gets the value of `StateBox`. The dependent we want to store is the view's `Node`, so that we can update its `needsRebuild` flag:

```swift
final class StateBox<Value> {
    private var _value: Value
    private var dependencies: [Node] = []
    
    init(_ value: Value) {
        self._value = value
    }
    
    var value: Value {
        get {
            // ...
            return _value
        }
        set {
            _value = newValue
        }
    }
}
```

05:41 But we don't want to strongly reference these nodes. If a node goes away, we should simply stop rebuilding it. So we add another type of box — `Weak` — which stores a weak reference. Since we can't weakly reference value types, we have to constrain the box's wrapped type, `A`, to be an object:

```swift
final class Weak<A: AnyObject> {
    weak var value: A?

    init(_ value: A) {
        self.value = value
    }
}
```

06:49 Now we can append a new `Weak<Node>` to the dependencies of `StateBox`. The simplest way to get access to the node that's being built is by using a global variable:

```swift
var currentGlobalBodyNode: Node? = nil

final class StateBox<Value> {
    private var _value: Value
    private var dependencies: [Weak<Node>] = []
    
    init(_ value: Value) {
        self._value = value
    }
    
    var value: Value {
        get {
            dependencies.append(Weak(currentGlobalBodyNode!))
            return _value
        }
        set {
            _value = newValue
        }
    }
}
```

08:14 In `buildNodeTree` on `View`, we assign the current node to this global variable. We do this after we check that we're not dealing with a built-in view, as these views don't have a `body`:

```swift
extension View {
    // ...
    func buildNodeTree(_ node: Node) {
        if let b = self as? BuiltinView {
            node.view = b
            b._buildNodeTree(node)
            return
        }
        
        currentGlobalBodyNode = node
        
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
    // ...
}
```

09:54 Finally, we invalidate the dependents of a `StateBox` from its value's setter:

```swift
final class StateBox<Value> {
    private var _value: Value
    private var dependencies: [Weak<Node>] = []
    
    init(_ value: Value) {
        self._value = value
    }
    
    var value: Value {
        get {
            dependencies.append(Weak(currentGlobalBodyNode!))
            // skip duplicates and remove nil entries?
            return _value
        }
        set {
            _value = newValue
            for d in dependencies {
                d.value?.needsRebuild = true
            }
        }
    }
}
```

10:11 This implementation has a couple caveats. Every time we rebuild the node tree, we add nodes to the `dependencies` array of each `StateBox`. This means that the same node can be in the array multiple times. Also, we aren't cleaning up the nodes that have gone away, so there can be empty `Weak` boxes in the array.

10:51 But the test succeeds. We uncomment the test's last assertions, in which we check the store restoration, and this also works.

## Binding to State

11:34 Next, we can try having a `Binding` in the nested view, bound to the `Sample` view's state. The parent view now owns the state, but `Nested` is the only view that uses it: 

```swift
final class StateTests: XCTestCase {
    // ...

    func testBindings() {
        struct Nested: View {
            @Binding var counter: Int
            var body: some View {
                Button("\(counter)") {
                    counter += 1
                }
            }
        }
        
        struct Sample: View {
            @State var counter = 0
            var body: some View {
                Nested(counter: $counter)
            }
        }
        
        // ...
    }
}
```

12:14 To create a `Binding` from our `State` implementation using the dollar-sign syntax, we need to add `projectedValue` to `State`:

```swift
@propertyWrapper
struct State<Value>: StateProperty {
    private var box: Box<StateBox<Value>>
    
    init(wrappedValue: Value) {
        self.box = Box(StateBox(wrappedValue))
    }
    
    var wrappedValue: Value {
        get { box.value.value }
        nonmutating set { box.value.value = newValue }
    }
    
    var projectedValue: Binding<Value> {
        Binding(get: { wrappedValue }, set: { wrappedValue = $0 })
    }
    
    // ...
}
```

12:55 We test that the nested button's title starts out as `"0"`, and when we click it, it changes to `"1"`:

```swift
final class StateTests: XCTestCase {
    // ...

    func testBindings() {
        // ...
        
        let s = Sample()
        let node = Node()
        s.buildNodeTree(node)
        var nestedNode: Node {
            node.children[0]
        }
        var nestedButton: Button {
            nestedNode.children[0].view as! Button
        }
        XCTAssertEqual(nestedButton.title, "0")
        
        nestedButton.action()
        node.rebuildIfNeeded()
        
        XCTAssertEqual(nestedButton.title, "1")
    }
}
```

13:38 And it works. However, we're only checking that the button's title gets updated correctly, and we should also check which views are being rebuilt. If a view doesn't read the `State` value, but only mutates it through a binding, it shouldn't get rerendered, because state changes don't affect this view. We'll look at this next time.
