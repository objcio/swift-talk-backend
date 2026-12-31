00:06 We ended the [previous episode](https://talk.objc.io/episodes/S01E263-tuple-views-and-view-builders) with a failing test. This test asserts — if we have a view nested inside a view that's invalidated by an `ObservedObject` — that the nested view also gets rebuilt if it has changed, regardless of whether it's explicitly invalidated itself.

00:54 To make this work, we need to find out if a view has changed compared to its previous state. Views don't conform to `Equatable` by default, so we need some other way to check for equality.

01:30 And we can't get around this by simply rebuilding every child of an invalidated view, because then we'd be doing too much work; we don't want to rebuild a view that hasn't changed.

## Checking for Changes

02:02 Let's first look at `buildNodeTree`. In this function, we execute a view's `body` if the view's node is flagged with `needsRebuild`. We broaden this condition to also rebuild the view if it isn't equal to its previous iteration:

```swift
extension View {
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
        
        let b = body
        if node.children.isEmpty {
            node.children = [Node()]
        }
        b.buildNodeTree(node.children[0])
        node.previousView = self
        node.needsRebuild = false
    }
}
```

03:56 That means we have to store the view's previous value in the node so that we can compare the current view to it:

```swift
final class Node {
    var children: [Node] = []
    var needsRebuild = true
    var view: BuiltinView!
    var previousView: Any?
    
    func rebuildIfNeeded() {
        view._buildNodeTree(self)
    }
}
```

04:50 In the `equalToPrevious` method, we first check if the previous view is non-`nil` and if it can be cast to the same type as the current view. If either of these checks fails, we return `false`:

```swift
extension View {
    func equalToPrevious(_ node: Node) -> Bool {
        guard let previous = node.previousView as? Self else { return false }
        
    }
}
```

05:49 Now we can use reflection to pair up and compare the properties of the two view values. If the labels of a pair of properties don't match — which would be the case for different enum values — we also return `false`:

```swift
extension View {
    func equalToPrevious(_ node: Node) -> Bool {
        guard let previous = node.previousView as? Self else { return false }
        let m1 = Mirror(reflecting: self)
        let m2 = Mirror(reflecting: previous)
        for pair in zip(m1.children, m2.children) {
            guard pair.0.label == pair.1.label else { return false }
            
        }
        
    }
}
```

07:38 Then we have to compare the two values of a pair of properties. We'll implement this comparison in a separate function, but if that function returns `false` for any pair of properties, we also return `false` from `equalToPrevious`. Finally, if we make it past all the above checks, we consider the views to be equal, so we return `true`:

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
            if !isEqual(p1, p2) { return false }
        }
        return true
    }
}
```

## Comparing Two Any Values

08:03 In the `isEqual` function, we receive two `Any` values, and we want to find out whether or not these values are `Equatable` and equal. Because the `Equatable` protocol has a `Self` requirement, we're unable to cast to it — the compiler wouldn't know what type `Self` is and therefore which implementation of `==` to use:

```swift
func isEqual(_ lhs: Any, _ rhs: Any) -> Bool {
    guard let l = lhs as? Equatable else { // error

    }
}
```

09:16 We could try to ask for the value's type using `type(of:)`. At runtime, this might tell us that `lhs` is an `Int`, for example. However, we can't use this information to turn the `Any` value into a typed variable:

```swift
func isEqual(_ lhs: Any, _ rhs: Any) -> Bool {
    print(type(of: lhs)) // prints "Int"

    lhs as! type(of: lhs) // this doesn't work    

}
```

10:02 But there's something else we can do using a trick we learned from Matthew Johnson — [his code](https://gist.github.com/anandabits/d9494d14fef221983ff4f1cafa318d47) is more complex and more generic than what we need, so we'll implement a simpler version.

The (public but hidden) function `_openExistential` can take a value of type `Any` and pass it into a generic closure. Inside the closure, we receive the actual type of `lhs`:

```swift
func isEqual(_ lhs: Any, _ rhs: Any) -> Bool {
    func f<LHS>(lhs: LHS) -> Bool {
        // ...
    }
    return _openExistential(lhs, do: f)
}
```

Note: The underscore prefix of `_openExistential` means we should consider it to be private and subject to change; we don't want to use this kind of API in real projects.

11:10 We create a non-generic version of `Equatable`: `AnyEquatable`. This also defines an `isEqual` function, but this one takes two values of type `Any` instead of a generic type. This makes it possible to cast to this protocol, since it has no `Self` requirement:

```swift
protocol AnyEquatable {
    static func isEqual(lhs: Any, rhs: Any) -> Bool
}
```

11:41 Now we need something to conform to this protocol — we define an empty enum with a generic parameter, `T`. We use an empty enum because we don't want to create instances of it, but rather only use its type declaration:

```swift
enum Wrapped<T> { }
```

We conditionally conform `Wrapped` to `AnyEquatable` if its type parameter, `T`, conforms to `Equatable`:

```swift
extension Wrapped: AnyEquatable where T: Equatable {
    static func isEqual(lhs: Any, rhs: Any) -> Bool {
        
    }
}
```

We're using dynamic casting to implement the conformance: if we can cast `lhs` and `rhs` to the `Equatable` type `T`, then we can compare the values using the equality operator `==`:

```swift
enum Wrapped<T> { }

extension Wrapped: AnyEquatable where T: Equatable {
    static func isEqual(lhs: Any, rhs: Any) -> Bool {
        guard let l = lhs as? T, let r = rhs as? T else {
            return false
        }
        return l == r
    }
}
```

12:57 Now we can try casting `Wrapped<LHS>` to the `AnyEquatable` type. If this succeeds, we know `LHS` must conform to `Equatable`. If it fails, it means we aren't dealing with an `Equatable` value, so we return `false`:

```swift
func isEqual(_ lhs: Any, _ rhs: Any) -> Bool {
    func f<LHS>(lhs: LHS) -> Bool {
        if let typeInfo = Wrapped<LHS>.self as? AnyEquatable.Type {
            
        }
        return false
    }
    return _openExistential(lhs, do: f)
}
```

14:18 If the cast succeeds, then `typeInfo` holds an `AnyEquatable` type, and we can call its static method, `isEqual`, with the two `Any` values:

```swift
func isEqual(_ lhs: Any, _ rhs: Any) -> Bool {
    func f<LHS>(lhs: LHS) -> Bool {
        if let typeInfo = Wrapped<LHS>.self as? AnyEquatable.Type {
            return typeInfo.isEqual(lhs: lhs, rhs: rhs)
        }
        return false
    }
    return _openExistential(lhs, do: f)
}
```

14:42 This way of comparing `Any` values is a bit of a hack, but it's the best solution we found to mimic SwiftUI's runtime behavior without losing its declarative nature.

## Unchanged Nested Views

15:30 The two tests now pass, which means we're rerendering nested views with changed state, and we're not rerendering nested views with constant parameters.

15:37 We can add a third test with a nested view that depends on the parent view's state, but whose properties don't actually change — for example, a view that only changes when a passed-in `counter` parameter exceeds 10. This test shows that the view doesn't get rerendered when we increment the `counter` only once:

```swift
final class NotSwiftUIStateTests: XCTestCase {
    override func setUp() {
        nestedBodyCount = 0
        contentViewBodyCount = 0
    }

    // ...
    
    func testUnchangedNested() {
        struct Nested: View {
            var isLarge: Bool = false
            var body: some View {
                nestedBodyCount += 1
                return Button("Nested Button", action: {})
            }
        }

        struct ContentView: View {
            @ObservedObject var model = Model()
            var body: some View {
                Button("\(model.counter)") {
                    model.counter += 1
                }
                Nested(isLarge: model.counter > 10)
                    .debug {
                        contentViewBodyCount += 1
                    }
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
        XCTAssertEqual(nestedBodyCount, 1)
    }
}
```

17:14 We're now correctly rebuilding views based on their `Equatable` properties. But at some point, we'll need to see how to deal with special properties like `@Binding` and `@State` properties.
