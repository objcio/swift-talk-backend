00:06 Today we'll look at the `Binding` property wrapper and creating bindings from an `ObservedObject`. But first, we have to take care of a subtle issue from [last week](https://talk.objc.io/episodes/S01E264-comparing-views), when we started to compare view values to avoid unnecessary renders.

## Fixing the Issue

00:34 We can demonstrate that issue in a normal SwiftUI project. Let's say we have a view with an `@ObservedObject` property that we assign a global model object to:

```swift
import SwiftUI

class Model: ObservableObject {
    @Published var counter: Int = 0
}

let nestedModel = Model()

struct Nested: View {
    @ObservedObject var model = nestedModel
    var body: some View {
        print("Nested body")
        return Text("TODO")
    }
}
```

01:40 We nest this view in the main `ContentView`, where we use an `@State` property to trigger view updates. We also add print statements so we can see when a view gets rendered:

```swift
struct ContentView: View {
    @State var counter = 0
    var body: some View {
        print("ContentView body")
        return VStack {
            Button("Increment") { counter += 1 }
            Nested()
        }
        .padding()
    }
}
```

02:37 When we press the button, the `body` of `ContentView` needs to be reexecuted because it depends on the `counter` state. But the button action doesn't change anything for the nested view, so that view's `body` isn't reexecuted:

```
ContentView body
Nested body
...
ContentView body
ContentView body
ContentView body
```

03:19 Back in our implementation, we add a test that asserts we follow the same logic as SwiftUI — if the parameters of a nested view, which contains an `ObservedObject`, don't change, the view shouldn't get rerendered:

```swift
let nestedModel = Model()

final class NotSwiftUIStateTests: XCTestCase {
    override func setUp() {
        nestedBodyCount = 0
        contentViewBodyCount = 0
        nestedModel.counter = 0
    }

    // ...

    func testUnchangedNestedWithObservedObject() {
        struct Nested: View {
            @ObservedObject var model = nestedModel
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
                Nested()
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

05:10 We run the test and we see that it fails; the nested view's `body` is executed not once but twice. This has to do with the way we compare old and new view values. 

When `ContentView` gets rerendered, a new value of `Nested` is constructed, and we compare this value to the previous iteration to determine whether we have to reexecute its `body`. This comparison is done by looping over the view's properties and checking if they're `Equatable` and equal. If we find a property that's not `Equatable`, we always rerender the view — and this is the case in our test setup, as the `ObservedObject` property wrapper is not `Equatable`.

05:57 Since `ObservedObject` already keeps track of changes to the object it observes, we just need to check if the view holds the same object as before. Only if it holds a different object than the previous view value do we have to rerender the view.

06:25 So we conform `ObservedObject` to `Equatable` and do a pointer comparison of the wrapped objects:

```swift
extension ObservedObject: Equatable {
    static func ==(l: ObservedObject, r: ObservedObject) -> Bool {
        l.wrappedValue === r.wrappedValue
    }
}
```

07:23 With that in place, the test succeeds, and we can move on to `Binding`.

## Binding

07:28 Let's first look at how a binding is treated by SwiftUI's state system. Say we have a view that takes a binding:

```swift
struct Nested: View {
    @Binding var counter: Int
    var body: some View {
        print("Nested body")
        return Text("\(counter)")
    }
}
```

07:58 For this view, we can create a binding from an observed object by using the dollar-sign prefix:

```swift
struct ContentView: View {
    @ObservedObject var model = Model()
    var body: some View {
        print("ContentView body")
        return VStack {
            Button("\(model.counter)") { model.counter += 1 }
            Nested(counter: $model.counter)
        }
        .padding()
    }
}
```

08:30 When we click the button, the model observed by `ContentView` is changed, causing the view to be rerendered. This causes a new `Nested` value to be created, for which a new `Binding` is also created. This even happens if the nested view doesn't actually use the binding in its `body`:

```swift
struct Nested: View {
    @Binding var counter: Int
    var body: some View {
        print("Nested body")
        return Text("Hello")
    }
}
```

09:38 In short, if a view has an `@Binding` property, its `body` always gets reexecuted. SwiftUI must do so because a binding stores getter and setter functions, and functions can't be compared to each other.

10:11 We can also demonstrate this if we call the model's `objectWillChange` instead of writing to the binding:

```swift
struct ContentView: View {
    @ObservedObject var model = Model()
    var body: some View {
        print("ContentView body")
        return VStack {
            Button("\(model.counter)") { model.objectWillChange.send() }
            Nested(counter: $model.counter)
        }
        .padding()
    }
}
```

10:33 The binding simply always invalidates the nested view.

## Implementing Binding

10:52 Let's see how we can recreate this. We begin by writing a test in which we assert that a nested view with a binding gets rerendered with every state change:

```swift
final class NotSwiftUIStateTests: XCTestCase {
    // ...
    func testBinding1() {
        struct Nested: View {
            @Binding var counter: Int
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
                Nested(counter: $model.counter)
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
        XCTAssertEqual(nestedBodyCount, 2)
    }
}
```

To make this test compile, we have to implement both `Binding` and its `ObservedObject.projectedValue`.

11:58 The `Binding` property wrapper stores a getter and a setter function. We implement its `wrappedValue` as a computed property that calls these two functions:

```swift
@propertyWrapper
public struct Binding<Value> {
    var get: () -> Value
    var set: (Value) -> ()
    
    public var wrappedValue: Value {
        get { get() }
        set { set(newValue) }
    }
}
```

## Bindings from ObservedObject

12:59 To make the dollar-sign syntax work, we need to implement `projectedValue` on the `ObservedObject` property wrapper. As the projected value, SwiftUI returns a wrapper around the observable object. This wrapper uses dynamic member lookup of the observed object's properties to construct the key path needed for the binding. This is how the wrapper type is declared in the headers:

```swift
/// A property wrapper type that subscribes to an observable object and
/// invalidates a view whenever the observable object changes.
@available(iOS 13.0, macOS 10.15, tvOS 13.0, watchOS 6.0, *)
@propertyWrapper @frozen public struct ObservedObject<ObjectType> : DynamicProperty where ObjectType : ObservableObject {

    /// A wrapper of the underlying observable object that can create bindings to
    /// its properties using dynamic member lookup.
    @dynamicMemberLookup @frozen public struct Wrapper {

        /// Returns a binding to the resulting value of a given key path.
        ///
        /// - Parameter keyPath  : A key path to a specific resulting value.
        ///
        /// - Returns: A new binding.
        public subscript<Subject>(dynamicMember keyPath: ReferenceWritableKeyPath<ObjectType, Subject>) -> Binding<Subject> { get }
    }

    // ...
}
```

15:03 We add a wrapper type to our implementation, and we return a value of this type from `projectedValue`:

```swift
@propertyWrapper
struct ObservedObject<ObjectType: ObservableObject>: AnyObservedObject {
    private var box: ObservedObjectBox<ObjectType>
    
    struct Wrapper {
        private var observedObject: ObservedObject<ObjectType>
        fileprivate init(_ o: ObservedObject<ObjectType>) {
            observedObject = o
        }
        
    }
    
    // ...
    
    var projectedValue: Wrapper {
        Wrapper(self)
    }
    
    // ...
}
```

16:00 We add the `@dynamicMemberLookup` attribute to the wrapper, which means we have to implement `subscript(dynamicMember:)`. When we access a property on the wrapper, Swift calls this subscript method after converting our dot syntax into a key path. In the subscript method, we create a binding using the given key path:

```swift
@propertyWrapper
struct ObservedObject<ObjectType: ObservableObject>: AnyObservedObject {
    private var box: ObservedObjectBox<ObjectType>
    
    @dynamicMemberLookup
    struct Wrapper {
        private var observedObject: ObservedObject<ObjectType>
        fileprivate init(_ o: ObservedObject<ObjectType>) {
            observedObject = o
        }
        
        subscript<Value>(dynamicMember keyPath: ReferenceWritableKeyPath<ObjectType, Value>) -> Binding<Value> {
            Binding(get: {
                observedObject.wrappedValue[keyPath: keyPath]
            }, set: {
                observedObject.wrappedValue[keyPath: keyPath] = $0
            })
        }
    }

    // ...

    var wrappedValue: ObjectType {
        box.object
    }

    // ...
}
```

17:31 So what happens when we call `$model.counter`? The projected value accessed with `$model` returns a `Wrapper` struct. Because that struct implements dynamic member lookup, we can use normal dot syntax — `.counter` — to access a property on the observable object. This looks like we're directly accessing a property on the observable object, but we're actually creating a wrapper and passing in a key path, which returns a `Binding` to that property.

## Testing Binding

18:43 The test now passes, which means the views get invalidated correctly. But we should also test that `Binding` actually works in terms of getting and setting values.

19:04 When we try setting a value to the binding, we get a compiler error that the binding is immutable:

```swift
final class NotSwiftUIStateTests: XCTestCase {
    // ...
    func testBinding2() {
        struct Nested: View {
            @Binding var counter: Int
            var body: some View {
                nestedBodyCount += 1
                return Button("\(counter)", action: { counter += 1 }) // error
            }
        }

    }
}
```

19:48 If we assign to a property of a struct, we mutate the struct. But in this case, we aren't actually mutating the `Binding` itself; we're only calling the `set` function. So we can mark the wrapped value's setter as `nonmutating`:

```swift
@propertyWrapper
public struct Binding<Value> {
    var get: () -> Value
    var set: (Value) -> ()
    
    public var wrappedValue: Value {
        get { get() }
        nonmutating set { set(newValue) }
    }
}
```

20:23 Now we can update the model's `counter` from the nested view. We remove the button from `ContentView`, and we add assertions about the button's title going from `"0"` to `"1"`:

```swift
final class NotSwiftUIStateTests: XCTestCase {
    // ...
    func testBinding2() {
        struct Nested: View {
            @Binding var counter: Int
            var body: some View {
                nestedBodyCount += 1
                return Button("\(counter)", action: { counter += 1 })
            }
        }

        struct ContentView: View {
            @ObservedObject var model = Model()
            var body: some View {
                Nested(counter: $model.counter)
                    .debug {
                        contentViewBodyCount += 1
                    }
            }
        }
        
        let v = ContentView()
        let node = Node()
        v.buildNodeTree(node)
        var button: Button {
            node.children[0].children[0].view as! Button
        }
        XCTAssertEqual(contentViewBodyCount, 1)
        XCTAssertEqual(nestedBodyCount, 1)
        XCTAssertEqual(button.title, "0")
        button.action()
        node.rebuildIfNeeded()
        XCTAssertEqual(contentViewBodyCount, 2)
        XCTAssertEqual(nestedBodyCount, 2)
        XCTAssertEqual(button.title, "1")
    }
}
```

## Conclusions

20:58 This test passes, which means that tapping the button in the nested view mutates the model of `ContentView` through the binding. This state change causes the `ContentView` to be rerendered, creating a new value for the nested view. And since the nested view holds a binding, it's also rerendered.

21:26 As we've seen, if a view has an `@Binding` property, it always gets rerendered after a state change, even if the binding's underlying value doesn't change and if the view doesn't use the binding.

22:02 And it's nice to see how simple `Binding` itself is — a wrapper around a getter and a setter.

22:19 We're finally ready to look into `State` in the next episode.
