00:06 So far in our structural programming library, we've been mixing the structure and the values of the types for which we create structural representations. This makes for easy code to write, but it makes it hard to do certain things. For example, let's say we want to extend our form with an editable array of items. To add a new item to this array, we need to construct an empty value. But because of how the library works now, we need an existing value, any value, to inspect its structure.

01:09 This is rather unintuitive and, if we want to construct an enum value, problematic even. Since we can only inspect the structure of a value, we don't have any information about the other cases of the enum type. If we want to generate API documentation for a specific enum, we can't generate all the cases, because we only know the case of the value we inspect. 

01:22 By separating the structure of a type from its values, we'll make the library slightly more complicated, but also more powerful, so let's give it a try. While we work on this change, we want to be able to compile our code, so we have to comment out a lot and slowly add parts back as we go.

## Separating Structure and Value

02:28 To separate structure and value, each `Structural` type needs to define an associated type for the value. It also needs to provide a static property, `structure`, that gives access to the structural representation of the type, while the `to` and `from` members keep working on values:

```swift
public protocol Structural {
    associatedtype Structure: Representation
    static var structure: Structure { get }
    var to: Structure.Value { get }
    static func from(_ s: Structure.Value) -> Self
}
```

03:19 To write `Structure.Value`, we need to make the `Structure` type parameter conform to another protocol — let's call it `Representation`:

```swift
public protocol Representation {
    associatedtype Value
}
```

## Conforming Structural Types

03:48 Now we can look at each of the library's types that are used to construct a structural representation and figure out how they should conform to `Representation`. We start with `Struct`. Before, this type described both the structure and the value of a struct, but now it'll only be a description of the structure:

```swift
public struct Struct<Properties> {
    public init(name: String, properties: Properties) {
        self.name = name
        self.properties = properties
    }

    public var name: String
    public var properties: Properties
}
```

The main definition doesn't need to change at all. In an extension, we can conform to `Representation` as long as the `Properties` type conforms. For its associated `Value` type, we simply return the `Value` parameter of the `Properties` type:

```swift
extension Struct: Representation where Properties: Representation {
    public typealias Value = Properties.Value
}
```

05:05 `Enum` has cases instead of properties, but for its `Value` type, it's the same story as it is for `Struct` — since we can drop the name and other structural elements for the value, we can just refer to the `Value` parameter of the type that represents the cases:

```swift
public struct Enum<Cases> {
    public init(name: String, cases: Cases) {
        self.name = name
        self.cases = cases
    }

    public var name: String
    public var cases: Cases
}

extension Enum: Representation where Cases: Representation {
    public typealias Value = Cases.Value
}
```

06:13 Next, we have `Property`. This is basically the canonical example of mixing structure and value, because it bundles up a property name and the property's value. We now remove the `value` property, but we keep the generic parameter `Value`, because we need the type information:

```swift
public struct Property<Value> {
    public init(name: String) {
        self.name = name
    }

    public var name: String
}
```

07:03 The structural representation of a value of `Property` is its `Value` type, so we don't have to do anything else to conform to `Structural`, since it already defines the generic type parameter:

```swift
extension Property: Representation { }
```

07:57 The value of a `List` can be represented with a tuple of the values of the list's head and tail types. This means that a linked list will use nested tuples for its value representation:

```swift
public struct List<Head, Tail> {
    public init(head: Head, tail: Tail) {
        self.head = head
        self.tail = tail
    }

    public var head: Head
    public var tail: Tail
}

extension List: Representation where Head: Representation, Tail: Representation {
    public typealias Value = (Head.Value, Tail.Value)
}
```

08:41 Next up is `Choice`, which up to now has represented a single enum case. We've also used nested `Choice`s to represent multiple enum cases. We now want to change `Choice` into a struct so that it can describe all cases of an enum:

```swift
public struct Choice<First, Second> {
    let first: First
    let second: Second
}
```

10:07 The associated `Value` type should be an enum to represent exactly one of the cases. That way, we could use the structure representation to construct any of the cases of an enum or to generate documentation of the enum, for example:

```swift
extension Choice: Representation where First: Representation, Second: Representation {
    public typealias Value = Either<First.Value, Second.Value>
}

public enum Either<First, Second> {
    case first(First)
    case second(Second)
}
```

11:16 We use `Empty` for the final tail of a nested `List`. As a type, `Empty` is basically the same as `Void` in that it's inhabited by a single value. And in fact, we can use the void value, i.e. `()`, to represent the value of `Empty` as well:

```swift
public struct Empty {
    public init() { }
}

extension Empty: Representation {
    public typealias Value = ()
}
```

11:42 `Nothing` is an enum without cases, so it's a type with zero inhabitants. Its value can be represented by itself:

```swift
public enum Nothing {}

extension Nothing: Representation {
    public typealias Value = Nothing
}
```

## Generating a View

12:02 That's everything we need to change for the building blocks of the library. The next step is making `ToView` work again. This protocol describes the ability of a type to provide a SwiftUI view. Nothing needs to change about the protocol or the various conformances of primitive types:

```swift
public protocol ToView {
    associatedtype V: View
    @ViewBuilder var view: V { get }
}

// ...

extension String: ToView {
    public var view: some View {
        Text(self)
    }
}

extension Date: ToView {
    public var view: some View {
        Text(self, format: .dateTime)
    }
}

extension Bool: ToView {
    public var view: some View {
        Text(self ? "yes" : "no")
    }
}
```

12:42 The conformance of the new version of `Struct` is a bit trickier. This is what we had before, and it still compiles, but it isn't what we want:

```swift
extension Struct: ToView where Properties: ToView {
    public var view: some View {
        VStack {
            Text(name).bold()
            properties.view
        }
    }
}
```

12:52 To display a `Struct` in a view, we need to receive a `Value` of the `Struct`. So, we have to turn the computed property into a function that takes a `Value` and returns a `View`.

13:29 We can create a second protocol specifically for this function. We make the protocol inherit from `Representable` so that we know the conforming type provides a `Value`:

```swift
public protocol RepresentationToView: Representation {
    associatedtype V: View
    @ViewBuilder func view(_ value: Value) -> V
}
```

14:26 `Struct` can now conform to this new protocol by creating a view from a `Value`. This view uses the `name` from the structural representation, and it asks the `Properties` parameter to produce a view for the value:

```swift
extension Struct: RepresentationToView where Properties: RepresentationToView {
    public func view(_ value: Properties.Value) -> some View {
        VStack {
            Text(name).bold()
            properties.view(value)
        }
    }
}
```

15:04 The conformance of `Enum` is very similar:

```swift
extension Enum: RepresentationToView where Cases: RepresentationToView {
    public func view(_ value: Cases.Value) -> some View {
        HStack {
            Text(name).bold()
            cases.view(value)
        }
    }
}
```

15:21 Changing `List` to the new protocol is also quite simple; we replace the `view` property with a function. It receives the structural value — a tuple of head and tail values — and it passes the members of the tuple on to the head and the tail of the list:

```swift
extension List: RepresentationToView where Head: RepresentationToView, Tail: RepresentationToView {
    public func view(_ value: (Head.Value, Tail.Value)) -> some View {
        head.view(value.0)
        tail.view(value.1)
    }
}
```

15:51 The conformance of `Property` is slightly different. Its value type is one of the primitive types that don't conform to `Representation` themselves. Instead, the `Value` type should conform to `ToView`, and we can return its view as the view of the `Property`:

```swift
extension Property: RepresentationToView where Value: ToView {
    public func view(_ value: Value) -> some View {
        LabeledContent(name) {
            value.view
        }
    }
}
```

16:31 `Empty` still returns an `EmptyView`:

```swift
extension Empty: RepresentationToView {
    public func view(_ value: ()) -> some View {
        EmptyView()
    }
}
```

16:55 In `Choice`, we can no longer switch over `self`, because it's no longer an enum. Instead, we switch over the received value, and we use one of the two properties of `Choice` to construct a view from the associated value of each case:

```swift
extension Choice: RepresentationToView where First: RepresentationToView, Second: RepresentationToView {
    public func view(_ value: Either<First.Value, Second.Value>) -> some View {
        switch value {
        case .first(let l): first.view(l)
        case .second(let r): second.view(r)
        }
    }
}
```

17:41 The last type to conform is `Nothing`. Its `value` function doesn't need to do anything because Swift knows it can't be called:

```swift
extension Nothing: RepresentationToView {
    public func view(_ value: Nothing) -> some View { }
}
```

## A Simple Example

18:05 Next, we can create a simple example and try to write its structural representation in the new style. After that, we can update our the macro to generate the code for us.

18:40 As an example, we write a struct with two properties:

```swift
struct Simple: Structural {
    var foo: String
    var bar: Date
}
```

Its `Structure` type alias is a `Struct` whose `Properties` parameter is a nested list of two `Property` types:

```swift
struct Simple: Structural {
    var foo: String
    var bar: Date

    typealias Structure = Struct<List<Property<String>, List<Property<Date>, Empty>>>
}
```

20:09 The static property `structure` returns a value of the `Structure` type. It contains the names of the struct itself and the names of its properties:

```swift
struct Simple: Structural {
    // ...

    static var structure: Structure {
        Struct(name: "Simple", properties: List(head: Property(name: "foo"), tail: List(head: Property(name: "bar"), tail: Empty())))
    }
}
```

21:09 The `to` property returns a `Structure.Value`, which in this case is a nested tuple containing the values of the two properties. The nested structure of the tuples mirrors the nested `List`s in the structural representation:

```swift
struct Simple: Structural {
    // ...

    var to: Structure.Value {
        (foo, (bar, ()))
    }
```

21:37 The static `from` method does the opposite conversion. It receives a `Structure.Value` — i.e. the value returned from `to` — and it converts it back into a `Simple` value:

```swift
struct Simple: Structural {
    // ...

    static func from(_ s: Structure.Value) -> Self {
        .init(foo: s.0, bar: s.1.0)
    }
}
```

22:51 In `ContentView`, we should be able to create a view from a `Simple` value:

```swift
struct ContentView: View {
    let simple = Simple(foo: "Hello", bar: Date())

    var body: some View {
        VStack {
            simple.view
        }
        .padding()
    }
}
```

23:26 To make the `.view` helper work, we have to update the extension of the `Structural` protocol. We change the constraint to types whose structural representation conforms to `RepresentationToView`, meaning they produce something like a `Struct` or `Enum` from their `structure` property. Then, we use the static `structure` property of the conforming type, and we call `view` on it, passing in a value produced by the `to` property:

```swift
extension Structural where Structure: RepresentationToView {
    public var view: some View {
        Self.structure.view(to)
    }
}
```

24:35 When we run this, we see the struct name and the two properties displayed in the view:

![](https://d2sazdeahkz1yk.cloudfront.net/images/382-1.png)

## Next Steps

24:54 The next step is updating the macro to generate the conformance to the new version of `Structural`. After we do that hard work, we can write even more functionalities — like the `ToView` function — on top of structural representations.
