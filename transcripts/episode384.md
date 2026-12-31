00:06 In the [previous episode](https://talk.objc.io/episodes/S01E383-structural-programming-more-macros), we updated our macro to work with our new structural representation for structs. We didn't have the time to do so for enums, but we did that off-camera. 

00:21 Let's take a look at the macro expansion for an enum:

```swift
@Structural
enum Test {
    case one
    case two(String, label: Int)
    case three

    typealias Structure = Enum<Choice<Empty, Choice<List<AssociatedValue<String>, List<AssociatedValue<Int>, Empty>>, Choice<Empty, Nothing>>>>
    
    static var structure: Structure {
        Enum(name: "Test", cases: Choice(first: Empty(), second: Choice(first: List(head: AssociatedValue(name: nil), tail: List(head: AssociatedValue(name: "label"), tail: Empty())), second: Choice(first: Empty(), second: Nothing()))))
    }
    
    var to: Structure.Value {
        switch self {
            
        case let .one:
                .first(())
        case let .two(x0, x1):
                .second(.first((x0, (x1, ()))))
        case let .three:
                .second(.second(.first(())))
        }
    }
    
    static func from(_ s: Structure.Value) -> Self {
        switch s {
        case .first(let f):
            return .one
        case .second(let s):
            switch s {
            case .first(let f):
                return .two(f.0, label: f.1.0)
            case .second(let s):
                switch s {
                case .first(let f):
                    return .three
                case .second(let s):
                    switch s {
                    }
                }
            }
        }
    }
}
extension Test: Structural {
}
```

00:26 Where a struct's properties are represented by a `List` of a `List` of a `List`, the representation of an enum's cases has the same kind of nesting, but it's built up from `Choice`s. The first case has no associated values, which is represented by the `Empty` type. The second case has a `List` of two properties: one `String` and one `Int`.

00:57 For the fields of a struct, we used the `Property` type, but here we use `AssociatedValue`, which has an optional label:

```swift
public struct AssociatedValue<Value> {
    public init(name: String?) {
        self.name = name
    }

    public var name: String?
}

extension AssociatedValue: Representation { }
```

01:08 The `Choice` type was previously an enum, but it's now a struct, because it has to represent all cases:

```swift
public struct Choice<First, Second> {
    let first: First
    let second: Second
    public init(first: First, second: Second) {
        self.first = first
        self.second = second
    }
}

extension Choice: Representation where First: Representation, Second: Representation {
    public typealias Value = Either<First.Value, Second.Value>
}

public enum Either<First, Second> {
    case first(First)
    case second(Second)
}
```

01:36 But its `Value` parameter is an `Either` enum so that it can represent only one of the cases.

01:53 The `Nothing` type went through a similar change. It went from an empty enum to being a struct whose `Value` type is `Never`. This means we can't construct a value of `Nothing`, but we can include it in a type's structural representation:

```swift
public struct Nothing {
    public init() { }
}

extension Nothing: Representation {
    public typealias Value = Never
}
```

02:06 We've also conformed `Choice` and `Nothing` to our view protocol. In case of `Nothing`, we don't have to return anything because the compiler understands that the function can never be called:

```swift
extension Choice: RepresentationToView where First: RepresentationToView, Second: RepresentationToView {
    public func view(_ value: Either<First.Value, Second.Value>) -> some View {
        switch value {
        case .first(let l): first.view(l)
        case .second(let r): second.view(r)
        }
    }
}

extension Nothing: RepresentationToView {
    public func view(_ value: Never) -> some View { }
}
```

## Generating a Form

02:23 The last missing part is the form generator we had before, so let's make that work with the new structural representations.

02:56 The `edit` function of an editable type takes a binding. We called this function on a value, and then we also had to pass in a binding to that same value:

```swift
public protocol Edit: Representation {
    associatedtype E: View

    @ViewBuilder
    func edit(_ binding: Binding<Self>) -> E
}
```

In the current version of our library, we should make `edit` work on the structure of a type. By letting the protocol inherit from the `Representation` protocol, we can accept a binding to a `Value` as defined by the type we call `edit` on:

```swift
public protocol Edit: Representation {
    associatedtype E: View

    @ViewBuilder
    func edit(_ binding: Binding<Value>) -> E
}
```

04:11 We change the type of the `binding` parameter in the conformance of `Struct`, and we pass the binding on to the struct's `properties` value:

```swift
extension Struct: Edit where Properties: Edit {
    public func edit(_ binding: Binding<Value>) -> some View {
        properties.edit(binding)
    }
}
```

04:45 For `Empty`, we only have to correct the binding type:

```swift
extension Empty: Edit {
    public func edit(_ binding: Binding<Value>) -> some View {
        EmptyView()
    }
}
```

05:02 For `List`, we pass the appropriate tuple member on to the head and to the tail:

```swift
extension List: Edit where Head: Edit, Tail: Edit {
    public func edit(_ binding: Binding<Value>) -> some View {
        head.edit(binding.0)
        tail.edit(binding.1)
    }
}
```

05:24 It makes sense for the `edit` function of the `EditPrimitive` protocol to become static. That way, we can define how each primitive type can be edited without relying on a value:

```swift
public protocol EditPrimitive {
    associatedtype E: View

    static func edit(title: LocalizedStringKey, _ binding: Binding<Self>) -> E
}
```

05:49 Then, in `Property`, we call the static `edit` method on the `Value` type:

```swift
extension Property: Edit where Value: EditPrimitive {
    public func edit(_ binding: Binding<Value>) -> some View {
        Value.edit(title: .init(name), binding)
    }
}
```

06:08 We update our conformances of the primitive types to provide a static method:

```swift
extension String: EditPrimitive {
    public static func edit(title: LocalizedStringKey, _ binding: Binding<String>) -> some View {
        TextField(title, text: binding)
    }
}

extension Bool: EditPrimitive {
    public static func edit(title: LocalizedStringKey, _ binding: Binding<Bool>) -> some View {
        Toggle(title, isOn: binding)
    }
}

extension Date: EditPrimitive {
    public static func edit(title: LocalizedStringKey, _ binding: Binding<Date>) -> some View {
        DatePicker(title, selection: binding)
    }
}
```

06:22 We wrote a `structure` helper property to create an `edit` method on every `Structural` type. This doesn't clash with the `structure` property in our library, because that one is declared as a static property on the type, while this one exists on the type's values:

```swift
extension Structural {
    fileprivate var structure: Structure.Value {
        get { to }
        set { self = .from(newValue) }
    }
}
```

06:42 But we can still make it `fileprivate` because it's only used in the extension below it:

```swift
extension Structural where Structure: Edit {
    public static func edit(_ binding: Binding<Self>) -> some View {
        structure.edit(binding.structure)
    }
}
```

08:17 Our code now builds, so let's go to our `ContentView`, bring back the state properties, and call `edit` on the type level instead of on the values:

```swift
struct ContentView: View {
    @State private var book = initial
    @State private var update = BookUpdate(description: "foo", date: .now)

    let simple = Simple(foo: "Hello", bar: Date())
    var body: some View {
        VStack {
            simple.view
            book.view
            Form {
                Book.edit($book)
                BookUpdate.edit($update)
            }
        }
        .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/384-1.png)

09:15 On top, we see the views generated from the `Simple` value and from the `Book` value. Below that, we see a form with editors for each of the fields, and we can edit the text fields and toggle the Booleans.

## Generating Random Values

09:43 Having reworked our library, we can think of new functionalities to build on top of a type's structural representation. If we wanted to manage an array of items with a form, we could generate a new, empty value based on the structure of the type of that value. It'd also be fun to build a function that creates a random value. This could be handy for automated tests.

10:31 We create a new file in our library to generate random values. We'll need to generate both primitive values and random structural values. For the structural values, we write a protocol that inherits from `Representation`:

```swift
public protocol RandomValue: Representation {
    static func random() -> Value
}
```

11:14 To conform `List` to `RandomValue`, both the `Head` type and the `Tail` type need to conform:

```swift
extension List: RandomValue where Head: RandomValue, Tail: RandomValue {
    public static func random() -> Value {
        (Head.random(), Tail.random())
    }
}
```

11:41 We go over the various types in our library this way, adding the conformances one by one. Similarly to `List`, `Struct` forwards the call to its associated type:

```swift
extension Struct: RandomValue where Properties: RandomValue {
    public static func random() -> Value {
        Properties.random()
    }
}
```

12:03 The random value returned by `Nothing` is of type `Never`, so the `random` function can throw a fatal error:

```swift
extension Nothing: RandomValue {
    public static func random() -> Never {
        fatalError()
    }
}
```

12:27 `Empty` should return `Void`, so we don't have to do anything:

```swift
extension Empty: RandomValue {
    public static func random() -> () { }
}
```

12:40 `Property` conforms to `RandomValue` if we can generate a random value for the associated `Value` type. To describe this, we introduce another protocol — `RandomPrimitive` — for primitive types that can generate a random value:

```swift
extension Property: RandomValue where Value: RandomPrimitive {
    public static func random() -> Value {
        Value.random()
    }
}
```

13:00 We can see how our structural functions all have the same shape: we extend our building blocks with a protocol conformance, and each one defers the work to its underlying type parameter(s). This becomes clear when we compare `List`'s implementations:

```swift
extension List: RandomValue where Head: RandomValue, Tail: RandomValue {
    public static func random() -> Value {
        (Head.random(), Tail.random())
    }
}
```

```swift
extension List: Edit where Head: Edit, Tail: Edit {
    public func edit(_ binding: Binding<Value>) -> some View {
        head.edit(binding.0)
        tail.edit(binding.1)
    }
}
```

```swift
extension List: RepresentationToView where Head: RepresentationToView, Tail: RepresentationToView {
    public func view(_ value: (Head.Value, Tail.Value)) -> some View {
        head.view(value.0)
        tail.view(value.1)
    }
}
```

13:33 Next, the `RandomPrimitive` protocol defines a static `random` method that returns a value of the conforming type:

```swift
public protocol RandomPrimitive {
    static func random() -> Self
}
```

14:01 For sake of the demo, we can add a simplified implementation for `String` by first creating a random length and then picking random characters from a set:

```swift
extension String: RandomPrimitive {
    public static func random() -> String {
        let length = Int.random(in: 0..<20)
        return String((0..<length).map { _ in
            "abcdefgh".randomElement()!
        })
    }
}
```

14:47 We get the implementation of `Bool` for free, because it already provides a `random` method:

```swift
extension Bool: RandomPrimitive { }
```

14:56 For `Date`, we generate a random date between 1970 and the current time:

```swift
extension Date: RandomPrimitive {
    public static func random() -> Date {
        Date(timeIntervalSince1970: Double.random(in: 0..<Date.now.timeIntervalSince1970))
    }
}
```

15:21 These implementations are far from perfect, but our code compiles and we can try to generate a random structural value in our `ContentView`. We add a button to the `VStack` and let it assign a random `Book` value to the state property:

```swift
struct ContentView: View {
    @State private var book = initial
    @State private var update = BookUpdate(description: "foo", date: .now)
    let simple = Simple(foo: "Hello", bar: Date())

    var body: some View {
        VStack {
            simple.view
            book.view
            Form {
                Book.edit($book)
                BookUpdate.edit($update)
            }
            Button("Generate Random") {
                book = Book.random()
            }
        }
        .padding()
    }
}
```

16:05 To make that work, we still need to extend `Structural` with a `random` method. This method first generates a random structural value by calling `random` on the associated `Structure` type, and then it converts that into an actual value of the type, using the `from` method:

```swift
extension Structural where Structure: RandomValue {
    public static func random() -> Self {
        from(Structure.random())
    }
}
```

18:00 After we make the new protocols and their conformances public, we run the app and we press the random button:

![](https://d2sazdeahkz1yk.cloudfront.net/images/384-2.png)

18:34 Right now, this just generates nonsensical values, but if we wanted to use this in a more sophisticated way, we could constrain the random functions to produce more meaningful results for our types.

## Use Cases

18:54 Generating an empty value is very similar to generating a random value: we write a new protocol, conform our types, and decide what the empty value should be for the primitive types we use, such as an empty string, or a `Date` with a time interval of zero.

19:14 The structural representations could also be used to generate API documentation. We could automatically describe a type's fields as a reference for other programmers. 

19:36 A diffing algorithm could also be interesting to write. This would allow us to compare structural representations and see just the parts that are different — for example, it could report that two structs are identical except for their names. There are a lot of open source implementations that provide this functionality, so it could easily be added on top of the structural programming library without us having to write additional macro code.

We can see, as a community, if there are other things we want to build using this library.
