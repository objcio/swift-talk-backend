00:06 In the previous episode, we built the `ObservedObject` property wrapper, but we only tested our implementation using a simple setup: a single view holding an `@ObservedObject` property. Today, we want to look at how SwiftUI deals with nested views that may or may not depend on a value from an `ObservedObject`, and specifically, which `body` is executed and when. We then want to mimic that behavior in our own implementation.

## Nested Views in SwiftUI

00:41 We start with an empty SwiftUI project, and we copy our `ContentView` and `Model` into it:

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
```

01:13 We then create a `Nested` view, and we add print statements to each of the views' `body` properties and to the initializer of the nested view to see which parts get executed:

```swift
struct Nested: View {
    init() {
        print("Nested init")
    }

    var body: some View {
        print("Nested body")
        return Test("TODO")
    }
}

struct ContentView: View {
    @ObservedObject var model = Model()
    var body: some View {
        print("ContentView body")
        Button("\(model.counter)") {
            model.counter += 1
        }
    }
}
```

02:15 Finally, we add `Nested` to `ContentView`:

```swift
struct ContentView: View {
    @ObservedObject var model = Model()
    var body: some View {
        print("ContentView body")
        VStack {
            Button("\(model.counter)") {
                model.counter += 1
            }
            Nested()
        }
    }
}
```

02:34 When we run the app, we can see that the `ContentView` is initialized and its `body` is executed. This automatically initializes the `Nested` view, and its `body` is also executed:

```
ContentView body
Nested init
Nested body
```

03:00 When we press the button, SwiftUI executes the `body` of `ContentView` again, and it creates a new value of `Nested`, but it doesn't execute the nested view's `body`:

```
ContentView body
Nested init
```

03:27 Next, we want to see what happens if we pass the model's `counter` value to `Nested`:

```swift
struct Nested: View {
    var counter: Int
    init(counter: Int) {
        self.counter = counter
        print("Nested init")
    }
    var body: some View {
        print("Nested body")
        return Text("TODO")
    }
}

struct ContentView: View {
    @ObservedObject var model = Model()
    var body: some View {
        print("ContentView body")
        VStack {
            Button("\(model.counter)") {
                model.counter += 1
            }
            Nested(counter: model.counter)
        }
    }
}
```

04:08 This time, the nested view's `body` also gets executed when we press the button, even though the `body` doesn't use the counter. Because `counter` is a plain property — and not an `@State` or `@Binding` property — SwiftUI can't track whether or not the property is used. Therefore, it needs to account for the worst-case scenario and rerender the view.

05:00 In conclusion, we need to examine the `View` value after an update, and if it's somehow different from its previous version, we need to rerender it. We'll get started with this idea in mind, and later on, we'll take a closer look at what it means for a view to "be different."

## TupleView

05:31 If we want to write a similar test setup in our non-SwiftUI project, the first challenge we face is adding a nested view to `ContentView`. For this, we need to define a `TupleView`, which is a `BuiltinView` that stores two (or more) child views.

By wrapping the child views in `AnyBuiltinView`s and storing them in an array, it'll be easy to later on write additional initializers that accept more than two views:

```swift
struct TupleView: BuiltinView, View {
    var children: [AnyBuiltinView]
    
    init<V1: View, V2: View>(_ v1: V1, _ v2: V2) {
        self.children = [AnyBuiltinView(v1), AnyBuiltinView(v2)]
    }
    
    func _buildNodeTree(_ node: Node) {
        
    }
}
```

07:40 In `_buildNodeTree`, we have to iterate over `children` and recursively call `_buildNodeTree` on each child view. For each of these calls, we check if the passed-in node already contains a child node for the child view in question, and if it doesn't, we create a new one:

```swift
struct TupleView: BuiltinView, View {
    var children: [AnyBuiltinView]
    
    // ...
    
    func _buildNodeTree(_ node: Node) {
        for idx in children.indices {
            if node.children.count <= idx {
                node.children.append(Node())
            }
            let child = children[idx]
            child._buildNodeTree(node.children[idx])
        }
    }
}

```

09:54 Then, we have to be able to wrap views in a `TupleView`. In SwiftUI, we use a view builder to define a view's content. We'll also write a view builder later on, but for now, we can create the `TupleView` manually:

```swift
struct Nested: View {
    var body: some View {
        Button("Nested Button", action: {})
    }
}

struct ContentView: View {
    @ObservedObject var model = Model()
    var body: some View {
        let button = Button("\(model.counter)") {
            model.counter += 1
        }
        let nested = Nested()
        return TupleView(button, nested)
    }
}
```

## Writing a Test

10:50 To test the number of times a `body` property is executed, we define a couple of global counter variables:

```swift
var nestedBodyCount = 0
var contentViewBodyCount = 0
```

```swift
struct Nested: View {
    var body: some View {
        nestedBodyCount += 1
        Button("Nested Button", action: {})
    }
}

struct ContentView: View {
    @ObservedObject var model = Model()
    var body: some View {
        contentViewBodyCount += 1
        let button = Button("\(model.counter)") {
            model.counter += 1
        }
        let nested = Nested()
        return TupleView(button, nested)
    }
}
```

12:11 We reset the counters to zero in the test case's `setUp` method, which gets called before each test:

```swift
final class NotSwiftUIStateTests: XCTestCase {
    override func setUp() {
        nestedBodyCount = 0
        contentViewBodyCount = 0
    }

    // ...
}
```

12:39 In a new test method, we assert that `contentViewBodyCount` and `nestedBodyCount` are both equal to `1` when we first build the node tree, and that only `contentViewBodyCount` is incremented to `2` after we run the button action and rebuild the node tree:

```swift
final class NotSwiftUIStateTests: XCTestCase {
    // ...
    
    func testConstantNested() {
        // ...
        
        let v = ContentView()
        let node = Node()
        v.buildNodeTree(node)
        XCTAssertEqual(contentViewBodyCount, 1)
        XCTAssertEqual(nestedBodyCount, 1)
        var button: Button {
            node.children[0].children[0].view as! Button
        }
        button.action()
        node.rebuildIfNeeded()
        XCTAssertEqual(contentViewBodyCount, 2)
        XCTAssertEqual(nestedBodyCount, 1)
    }
}
```

13:56 The test fails because the nested view's `body` is also executed when the button is pressed. Let's figure out why this happens and how we can avoid it.

## Fixing the Test

14:09 At some point when we rebuild the node tree after the button press, we end up in `buildNodeTree` on the `ContentView`. Since that view needs a rebuild and it's not a `BuiltinView`, the view's `body` gets executed, and we call `buildNodeTree` on the body view, which includes the nested view. Then, `Nested` executes its `body` view, but it doesn't check `needsRebuild` in this process.

14:50 We only call `rebuildIfNeeded` once, at the start of the build. That's wrong; we need to move this check into the recursion.

15:03 After processing `BuiltinView`s, we check if a node doesn't need a rebuild to see if we can skip it. However, we still want to forward the call to the view's children so that they have a chance to rebuild if they need to:

```swift
extension View {
    func buildNodeTree(_ node: Node) {
        if let b = self as? BuiltinView {
            node.view = b
            b._buildNodeTree(node)
            return
        }
        
        if !node.needsRebuild {
            for child in node.children {
                child.rebuildIfNeeded()
            }
            return
        }
        
        node.view = AnyBuiltinView(self)
        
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

SwiftUI probably keeps a list of nodes that need a rebuild and only rebuilds those nodes directly. Our approach — going through the entire tree and skipping the nodes that don't need to be rebuilt — is simpler but less efficient.

16:06 We no longer need to check `needsRebuild` in the `rebuildIfNeeded` method, because we perform that check in `_buildNodeTree`:

```swift
final class Node {
    var children: [Node] = []
    var needsRebuild = true
    var view: BuiltinView!
    
    func rebuildIfNeeded() {
        view._buildNodeTree(self)
    }
}
```

16:18 The test now succeeds, but we aren't yet passing the model's `counter` into `Nested` like we did in the SwiftUI example at the beginning of the episode. When we add the property to `Nested` — even without using it in the `body` — the view should rebuild itself every time the value of the property changes. But it doesn't, because we don't set its `needsRebuild` flag to `true`:

```swift
final class NotSwiftUIStateTests: XCTestCase {
    // ...
    
    func testChangedNested() {
        struct Nested: View {
            var counter: Int
            var body: some View {
                nestedBodyCount += 1
                return Button("Nested Button", action: {})
            }
        }
        
        struct ContentView: View {
            @ObservedObject var model = Model()
            var body: some View {
                contentViewBodyCount += 1
                let button = Button("\(model.counter)") {
                    model.counter += 1
                }
                let nested = Nested(counter: model.counter)
                return TupleView(button, nested)
            }
        }
        
        let v = ContentView()
        let node = Node()
        v.buildNodeTree(node)
        XCTAssertEqual(contentViewBodyCount, 1)
        XCTAssertEqual(nestedBodyCount, 1)
        var button: Button {
            node.children[0].children[0].view as! Button
        }
        button.action()
        node.rebuildIfNeeded()
        XCTAssertEqual(contentViewBodyCount, 2)
        XCTAssertEqual(nestedBodyCount, 2)
    }
    
}
```

## View Builder

18:15 We'll work on fixing that, but we first want to clean up our code by implementing `ViewBuilder` and using it to construct the `TupleView`.

18:42 `ViewBuilder` is what's called a result builder (previously function builder). To implement this result builder, we first need a static method called `buildBlock`, which takes a single view and returns it:

```swift
@resultBuilder
struct ViewBuilder {
    static func buildBlock<V: View>(_ content: V) -> V {
        content
    }
    
}
```

19:52 Then we add an overload that accepts two views and returns a `TupleView`:

```swift
@resultBuilder
struct ViewBuilder {
    static func buildBlock<V: View>(_ content: V) -> V {
        content
    }
    
    static func buildBlock<V1: View, V2: View>(_ v1: V1, _ v2: V2) -> TupleView {
        TupleView(v1, v2)
    }
}
```

20:35 Now we can decorate the `body` property with `@ViewBuilder` to implicitly wrap the two subviews in a `TupleView`:

```swift
struct ContentView: View {
    @ObservedObject var model = Model()
    @ViewBuilder var body: some View {
        //contentViewBodyCount += 1
        Button("\(model.counter)") {
            model.counter += 1
        }
        Nested()
    }
}
```

20:58 The line incrementing `contentViewBodyCount` can no longer be written directly inside `body`, because our view builder only supports statements that return a `View`. Instead, we can define a helper method that executes a closure to `View` and do the incrementing in a call to that helper:

```swift
struct ContentView: View {
    @ObservedObject var model = Model()
    @ViewBuilder var body: some View {
        Button("\(model.counter)") {
            model.counter += 1
        }
        Nested()
            .debug {
                contentViewBodyCount += 1
            }
    }
}
```

22:04 If we add the `@ViewBuilder` attribute to the `body` property of the `View` protocol itself, we don't have to add it to every implementation separately:

```swift
protocol View {
    associatedtype Body: View
    @ViewBuilder var body: Body { get }
}
```

22:30 Next time, we'll look into how we can detect if a view changes without it being marked by some property wrapper as needing a rebuild.