00:06 Today we'll look at implementing the `ObservedObject` property wrapper. Its purpose turns out to be quite simple: it observes its wrapped object by subscribing to the `objectWillChange` publisher of that object. When that publisher emits, the `ObservedObject` invalidates the view it's in, regardless of whether the state actually changes.

01:04 In the previous episode, we manually set `needsRebuild` to `true`, but this is something `ObservedObject` should do for us:

```swift
final class NotSwiftUIStateTests: XCTestCase {
    func testUpdate() {
        let v = ContentView()
        let node = Node()
        v.buildNodeTree(node)
        var button: Button {
            node.children[0].view as! Button
        }
        XCTAssertEqual(button.title, "0")
        button.action()
        node.needsRebuild = true // TODO this should happen automatically
        node.rebuildIfNeeded()
        XCTAssertEqual(button.title, "1")
    }
}
```

## Implementing ObservedObject

01:27 So, let's start implementing the `ObservedObject` property wrapper, whose wrapped value is an `ObservableObject`:

```swift
import Combine

@propertyWrapper
struct ObservedObject<ObjectType: ObservableObject> {
    var wrappedValue: ObjectType
}
```

02:11 To get access to `ObservableObject`, we need to set our package's minimum system version to macOS 10.15:

```swift
let package = Package(
    name: "NotSwiftUIState",
    platforms: [.macOS(.v10_15)],
    // ...
)
```

02:33 We wrap our view's model in an `ObservedObject`, and we remove the line in which we manually set `needsRebuild` to `true`. This makes our test fail, but we'll work on making it succeed again by letting `ObservedObject` invalidate our view:

```swift
final class Model: ObservableObject {
    @Published var counter: Int = 0
}

struct ContentView: View {
    @ObservedObject var model = Model()
    var body: some View {
        Button("\(model.counter)") {
            model.counter += 1
        }
    }
}

final class NotSwiftUIStateTests: XCTestCase {
    func testUpdate() {
        let v = ContentView()
        let node = Node()
        v.buildNodeTree(node)
        var button: Button {
            node.children[0].view as! Button
        }
        XCTAssertEqual(button.title, "0")
        button.action()
        node.rebuildIfNeeded()
        XCTAssertEqual(button.title, "1")
    }
}
```

## Subscribing

02:43 When we first build a node, we need to find the `ObservedObject`s in the view and subscribe to the `ObservableObject`s they wrap. We only need to do this for (user-defined) `View`s, since our `BuiltinView`s won't have any observed objects.

03:44 In the `buildNodeTree` method, we want to inspect the view and find `ObservedObject`s in it. We call a new method — `observeObjects` — to start observing, and we pass the view's node in for storing the observations:

```swift
extension View {
    func buildNodeTree(_ node: Node) {
        if let b = self as? BuiltinView {
            node.view = b
            b._buildNodeTree(node)
            return
        }
        node.view = AnyBuiltinView(self)
        
        // check if we actually need to execute the body
        
        self.observeObjects(node)
        
        let b = body
        if node.children.isEmpty {
            node.children = [Node()]
        }
        b.buildNodeTree(node.children[0])
        node.needsRebuild = false
    }
}
```

04:52 In the `observeObjects` method, we create a `Mirror` of the view, and we loop over the mirror's children to check their types:

```swift
extension View {
    func observeObjects(_ node: Node) {
        let m = Mirror(reflecting: self)
        for child in m.children {
            guard let observedObject = child.value as? ObservedObject else { return } // error
            
        }
    }
}
```

06:20 Unfortunately, the above doesn't work due to the fact that we can't cast a child to `ObservedObject` because this type is generic over its wrapped object's type. Instead, we add a non-generic protocol declaring the subscription method, we conform `ObservedObject` to it, and we cast the child to that protocol:

```swift
protocol AnyObservedObject {
    func addDependency(_ node: Node)
}

@propertyWrapper
struct ObservedObject<ObjectType: ObservableObject>: AnyObservedObject {
    var wrappedValue: ObjectType
    
    func addDependency(_ node: Node) {
        
    }
}
```

```swift
extension View {
    func observeObjects(_ node: Node) {
        let m = Mirror(reflecting: self)
        for child in m.children {
            guard let observedObject = child.value as? AnyObservedObject else { return }
            observedObject.addDependency(node)
        }
    }
}
```

08:13 Now we can start the actual observation by subscribing to the observable object's `objectWillChange` publisher. In the subscription's callback, we set `needsRebuild` on the node:

```swift
@propertyWrapper
struct ObservedObject<ObjectType: ObservableObject>: AnyObservedObject {
    var wrappedValue: ObjectType
    
    func addDependency(_ node: Node) {
        wrappedValue.objectWillChange.sink { _ in
            node.needsRebuild = true
        }
    }
}
```

## Storing the Cancellable

09:07 We need a way to keep the observation alive by storing the cancellable returned from `sink`. For this, we write a private class, `ObservedObjectBox`, which can hold on to the object and the cancellable:

```swift
fileprivate final class ObservedObjectBox<ObjectType: ObservableObject> {
    var object: ObjectType
    var cancellable: AnyCancellable?
}
```

10:16 In `ObservedObject`, we create a box for the `ObservableObject`. And we return the object from the box as the `wrappedValue`:

```swift
@propertyWrapper
struct ObservedObject<ObjectType: ObservableObject>: AnyObservedObject {
    private var box: ObservedObjectBox<ObjectType>
    
    init(wrappedValue: ObjectType) {
        box = ObservedObjectBox(wrappedValue)
    }
    
    var wrappedValue: ObjectType {
        box.object
    }
    
    func addDependency(_ node: Node) {
        box.addDependency(node)
    }
}
```

11:23 We move the `addDependency` method to the box, and we let it store the cancellable:

```swift
fileprivate final class ObservedObjectBox<ObjectType: ObservableObject> {
    var object: ObjectType
    var cancellable: AnyCancellable?
    
    init(_ object: ObjectType) {
        self.object = object
    }
    
    func addDependency(_ node: Node) {
        cancellable = object.objectWillChange.sink { _ in
            node.needsRebuild = true
        }
    }
}
```

12:03 When `ContentView` is initialized for the first time, the `ObservedObject` and the `ObservedObjectBox` are constructed. Later on, when the view gets rebuilt, we call `addDependency` with the same node again. This overwrites the cancellable with a new one, causing the node's previous subscription to the `ObservedObject` to be canceled as a new subscription is created. But we don't want to resubscribe to the same object every time we update our `ContentView`. So we store the node, and we check if the node passed into `addDependency` is a different one before replacing the subscription:

```swift
fileprivate final class ObservedObjectBox<ObjectType: ObservableObject> {
    var object: ObjectType
    var cancellable: AnyCancellable?
    weak var node: Node?
    
    init(_ object: ObjectType) {
        self.object = object
    }
    
    func addDependency(_ node: Node) {
        if node === self.node { return }
        self.node = node
        cancellable = object.objectWillChange.sink { _ in
            node.needsRebuild = true
        }
    }
}
```

13:14 This is more efficient than unsubscribing and resubscribing with every view update, and we believe this is also how observation works in SwiftUI.

13:24 In the next episode, we want to see what happens if the `ContentView` has a nested view. We currently invalidate a view if its model changes, but we should probably check if the view has subviews that need to be invalidated as well.
