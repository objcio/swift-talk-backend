00:06 Today we'll work on making our implementation of the state system resemble SwiftUI more. Specifically, we want to make sure the `State` property wrapper only invalidates the views that depend on the state for their bodies. In other words: as long as a view only uses a binding to mutate the state — e.g. in a button action — and doesn't read the state while its body is being constructed, then this view shouldn't be rerendered when the state changes.

00:40 In theory, we've already tried to achieve this by tracking the dependents of a `State` value. Nevertheless, there's still a problem with our implementation, which we'll demonstrate by writing a failing test.

## Counting View Builds

01:11 We duplicate a test from the previous episode and we modify the sample views for today's test. In the `Sample` view, we construct a binding, and we pass it to the `Nested` view. In `Nested`, we don't use the binding's getter to read `Sample`'s state. We only use the setter in the button action. 

Thus, setting the counter happens outside the view's body itself, which means `Nested` doesn't depend on the state, or: it doesn't need to be rerendered when the state changes. We include the counter state in the body of `Sample` to make sure it does get rerendered when the state changes:

```swift
final class StateTests: XCTestCase {
    // ...

    func testUnusedBinding() {
        struct Nested: View {
            @Binding var counter: Int
            var body: some View {
                Button("") {
                    counter += 1
                }
            }
        }
        
        struct Sample: View {
            @State var counter = 0
            var body: some View {
                Button("\(counter)") {}
                Nested(counter: $counter)
            }
        }
        
        // ...
    }
}
```

02:46 Next, we need to track how many times the `Sample` and `Nested` views are rendered during the test. We create two variables to store these render counts, and we assert that the nested view is rendered just once, even after we press the button to update the state:

```swift
final class StateTests: XCTestCase {
    override func setUp() {
        sampleBodyCount = 0
        nestedBodyCount = 0
    }
    
    // ...

    func testUnusedBinding() {
        struct Nested: View {
            @Binding var counter: Int
            var body: some View {
                Button("") {
                    counter += 1
                }
                .debug { nestedBodyCount += 1 }
            }
        }
        
        struct Sample: View {
            @State var counter = 0
            var body: some View {
                Button("\(counter)") {}
                Nested(counter: $counter)
                    .debug { sampleBodyCount += 1 }
            }
        }
        
        let s = Sample()
        let node = Node()
        s.buildNodeTree(node)
        var nestedNode: Node {
            node.children[0].children[1]
        }
        var nestedButton: Button {
            nestedNode.children[0].view as! Button
        }
        XCTAssertEqual(sampleBodyCount, 1)
        XCTAssertEqual(nestedBodyCount, 1)

        nestedButton.action()
        node.rebuildIfNeeded()

        XCTAssertEqual(sampleBodyCount, 2)
        XCTAssertEqual(nestedBodyCount, 1)
    }
}
```

05:21 The test fails because the nested view's body is executed twice. The question is: why does this happen? Is the view invalidated by `State`?

05:52 We set a breakpoint just before the button action so that we can look up the nested view's `needsRebuild` flag. It turns out to be set to `false` before the button action runs, and it changes to `true` after the action. For some reason, the view is indeed marked as needing a rebuild.

06:43 Considering we only set `needsRebuild` to `true` in the state's setter, the nested view must have been added to the state's dependencies even though the body never accesses the state.

07:25 By setting a breakpoint in the state's getter, we can find the code path leading there. Apart from hitting the breakpoint during the initial build of the view tree, we also hit it when the button action is executed. This is a bug.

08:05 In implementing dependency tracking, we introduced a global variable set to the body view currently being built, so that in a `State`'s getter, we could store that view as one of the views depending on the `State`. What we forgot to do is reset the variable to `nil` after we're done building the view tree. When the `State` value is read due to the button action being executed, the node of the `Nested` view's body happens to still be stored in the global variable, and it gets added to the `State`'s dependent views.

08:51 Rather than assigning the current node to a variable and figuring out when to reset the variable, it's easier and safer to keep track of a stack of nodes, push the current node to the stack, and pop that node from the stack in a defer statement. That way, we know the view at the top of the stack is the one being built and the stack will be empty when the building is done:

```swift
var currentBodies: [Node] = []
var currentGlobalBodyNode: Node? { currentBodies.last }

extension View {
    // ...
    func buildNodeTree(_ node: Node) {
        if let b = self as? BuiltinView {
            node.view = b
            b._buildNodeTree(node)
            return
        }
        
        currentBodies.append(node)
        defer { currentBodies.removeLast() }
        
        // ...
    }
    // ...
}
```

09:55 Now we get a crash in the state's getter where we access `currentGlobalBodyNode`. Instead of force-unwrapping the global variable, we should now check if it's non-`nil`, because we only want to track dependencies while we're building the node tree:

```swift
final class StateBox<Value> {
    private var _value: Value
    private var dependencies: [Weak<Node>] = []
    
    init(_ value: Value) {
        self._value = value
    }
    
    var value: Value {
        get {
            if let node = currentGlobalBodyNode {
                dependencies.append(Weak(node))
            }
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

10:55 That fixes the crash, but the test still doesn't succeed. By setting a breakpoint and looking up the nested view's `needsRebuild` flag, we see that it's now correctly set to `false`. So, if the nested view is no longer being invalidated by `State`, the rebuild must happen for another reason.

## Comparing Bindings

11:22 We rebuild a view if its `needsRebuild` flag is set to `true`, or if it's unequal to its previous value:

```swift
let shouldRunBody = node.needsRebuild || !self.equalToPrevious(node)
```

11:53 In `View.equalToPrevious`, we loop over a view's properties to compare old and new view values. If any property is different from before, we rerender the view. We skip `@State` properties in this comparison, because they explicitly invalidate a view when needed:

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

12:30 But we can't make the same exception for `@Binding` properties. Different bindings can be passed into a view over time, so if we'd completely ignore binding properties when rebuilding the node tree, views wouldn't be updated correctly.

12:45 We want to know if a binding is the same one as before. This means that `State`, instead of constructing a new `Binding` with every render pass, should always produce the same `Binding` value, and it means we have to somehow check the equality of `Binding`s when comparing views. 

13:11 In `State`, we currently construct a new `Binding` whenever `projectedValue` is read:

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
    
    var value: Any {
        get { box.value }
        nonmutating set { box.value = newValue as! StateBox<Value> }
    }
}
```

13:34 We want to create a `Binding` once in the initializer, store it in the `StateBox`, and always return that same binding from `projectedValue`:

```swift
@propertyWrapper
struct State<Value>: StateProperty {
    // ...
    
    var projectedValue: Binding<Value> {
        box.value.binding
    }
    
    // ...
}
```

14:19 In constructing the `Binding` in the initializer, we need to reference `self`. This is only allowed after the `StateBox` value is fully initialized, so we need to first assign a placeholder value to the `binding` property. We also have to make sure to not create a reference cycle by marking `self` as `unowned` in the binding's closures:

```swift
final class StateBox<Value> {
    private var _value: Value
    private var dependencies: [Weak<Node>] = []
    var binding: Binding<Value> = Binding(get: { fatalError() }, set: { _ in fatalError() })
    
    init(_ value: Value) {
        self._value = value
        self.binding = Binding(get: { [unowned self] in
            self.value
        }, set: { [unowned self] in
            self.value = $0
        })
    }
    
    var value: Value {
        get {
            if let node = currentGlobalBodyNode {
                dependencies.append(Weak(node))
            }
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

16:02 The test still fails. Although the view holds on to the same `Binding`, the `isEqual` function still returns `false` because `Binding` isn't `Equatable`. And it's impossible to make it `Equatable`, because it stores two functions, and functions can't be `Equatable` in Swift.

17:38 If `Binding` had identity, we'd be able to tell if one `Binding` is the same as another. There are a few ways we can achieve this. 

19:03 Objects have implicit identity, so we could consider turning `Binding` into a class, but that would make our implementation deviate from SwiftUI. We could also make the `Binding` struct wrap a `Box` and use its identity as the binding's identity. 

19:27 We go a different way and give `Binding` explicit identity by defining an `id` property:

```swift
@propertyWrapper
public struct Binding<Value>: Equatable {
    var get: () -> Value
    var set: (Value) -> ()
    private let id = UUID()
    
    public var wrappedValue: Value {
        get { get() }
        nonmutating set { set(newValue) }
    }
    
    public static func ==(lhs: Self, rhs: Self) -> Bool {
        lhs.id == rhs.id
    }
}
```

19:56 Now that we equate bindings by their `id`s, the test passes. But we're not done yet. We need to go back to SwiftUI and see what's still missing in our implementation.
