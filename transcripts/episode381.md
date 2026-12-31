00:06 So far, we've made our structural programming library work for structs, we wrote a couple of algorithms — one to display values and one to edit values — and we wrote a macro to generate all the boilerplate. Today, we want to add support for enums. 

00:29 If we try to attach our macro to an enum, we get an error saying it only works on structs:

```swift
@Structural
enum BookType {
    case paperback
    case hardcover
}
```

00:49 We can try manually conforming the enum to the `Structural` protocol, but we lack the types needed for its structural representation. We have the `Struct` type that stores an array of properties, but for an enum, we need a type that represents a choice between values. Let's start by writing this by hand at first, and then we can look at how to integrate it into our macro.

## Enum Structure

01:28 To satisfy the `Structural` protocol, we need three things: the `Structure` type alias, the computed `to` property, and the static `from` function. For the `Structure` type, we'll use an `Enum` type that's similar to the `Struct` struct in that it stores both a name and a generic collection:

```swift
public struct Enum<Cases> {
    public init(name: String, cases: Cases) {
        self.name = name
        self.cases = cases
    }

    public var name: String
    public var cases: Cases
}
```

02:25 Apart from the labels, `Enum` is identical to `Struct`, but by writing them as two separate types, we'll still have the opportunity to differentiate between them later on. We could, for example, do different things if we wanted to encode `Struct`s and `Enum`s to JSON.

02:58 Next, we need an alternative to `List`, which is the linked list we use to store the properties of a struct. For `Enum`, we need a data structure that doesn't store a list of multiple things, but rather a choice between two things. This structure is sometimes called `Either`, but we'll call it `Choice`:

```swift
public enum Choice<First, Second> {
    case first(First)
    case second(Second)
}
```

03:34 Now we should be able to write a structural representation of `BookType`, i.e. an `Enum` with a `Choice` for its `Cases` parameter. `Choice` has two generic parameters: one for the first case, and one for the remaining cases. Since both cases of `BookType` have no associated values, we can use `Empty` for both. So the first generic parameter of `Choice` will be `Empty`, and the second parameter is another `Choice`, whose first parameter is `Empty` and whose second parameter should represent "no choice":

```swift
enum BookType: Structural {
    case paperback
    case hardcover
    
    typealias Structure = Enum<Choice<Empty, Choice<Empty, Nothing>>>
}
```

05:03 This is analogous to how `List` works: we store the first element in the head of the list and the remainder in the tail. The innermost list has an `Empty` type for its tail to indicate it's the end of the list. Here, we need another kind of empty type — let's call it `Nothing` — which, when we switch over it, has no cases to consider:

```swift
public enum Nothing {}
```

## Conversions

06:18 The next step is to write a `to` property, which converts a `BookType` value into its structural representation. Since we're in an enum, the only thing we can do in this property is switch over `self` and construct an `Enum` for either case. For the `.paperback` case, we construct an `Enum` struct whose `cases` parameter is a `Choice.first`. For the `.hardcover` case, the `cases` parameter is a `Choice.second` containing a nested `Choice.first`:

```swift
enum BookType: Structural {
    case paperback
    case hardcover
    
    typealias Structure = Enum<Choice<Empty, Choice<Empty, Nothing>>>

    var to: Structure {
        switch self {
        case .paperback:
            Enum(name: "BookType", cases: Choice.first(Empty()))
        case let .hardcover:
            Enum(name: "BookType", cases: Choice.second(Choice.first(Empty())))
        }
    }
}
```

07:43 In the static `from` method, we receive a structural representation, and we have to convert it into a `BookType` by switching over the `cases` property. The `.first` case represents the `.paperback` case. In the `.second` case, we extract the nested `Choice` and we switch over it. If it's a `.first`, we return the `.hardcover` case, and if it's a `.second`, we extract the `Nothing` value and switch over it. Since the compiler knows that `Nothing` has no cases, our switch can be empty:

```swift
enum BookType: Structural {
    // ...
    
    static func from(_ s: Structure) -> Self {
        switch s.cases {
        case .first(_):
            return .paperback
        case .second(let s):
            switch s {
            case .first(_):
                return .hardcover
            case .second(let s):
                switch s {}
            }
        }
    }
}
```

09:55 `BookType` now conforms to `Structural`. Before we look into generating this code in our macro, let's have a look at how we could use the structural representation and how we can modify it.

## Adding an Associated Value

10:16 We'd like to display a sample `BookType` in our `ContentView`, but the structural representation doesn't hold much actual information — both cases are represented by an `Empty` list. So to have something to look at, we add an associated value to the `.hardcover` case.

10:57 This means we have to replace the `Empty` parameter of the nested `Choice` with a `List` containing a `String`:

```swift
enum BookType: Structural {
    case paperback
    case hardcover(title: String)
    
    typealias Structure = Enum<Choice<Empty, Choice<List<String, Empty>, Nothing>>>

    // ...
}
```

11:17 This encodes the associated value's type, but not its label. We decide we want to include the label, so we replace the `String` with a `Property<String>`, which is basically a name-value pair:

```swift
enum BookType: Structural {
    case paperback
    case hardcover(title: String)
    
    typealias Structure = Enum<Choice<Empty, Choice<List<Property<String>, Empty>, Nothing>>>

    // ...
}
```

11:41 The compiler points us to the other places where we need to update our code. In the `to` property, we need to encode the associated value into the structural representation:

```swift
enum BookType: Structural {
    case paperback
    case hardcover(title: String)
    
    typealias Structure = Enum<Choice<Empty, Choice<List<Property<String>, Empty>, Nothing>>>
    
    var to: Structure {
        switch self {    
        case .paperback:
            Enum(name: "BookType", cases: Choice.first(Empty()))
        case let .hardcover(title):
            Enum(name: "BookType", cases: Choice.second(Choice.first(List(head: Property(name: "title", value: title), tail: Empty()))))
        }
    }
    
    // ...
}
```

12:21 In the `from` method, we now have to extract a `List` from the nested `Choice` and use its contained `String` for the `title` value:

```swift
enum BookType: Structural {
    // ...
    
    static func from(_ s: Structure) -> Self {
        switch s.cases {
        case .first(_):
            return .paperback
        case .second(let s):
            switch s {
            case .first(let list):
                return .hardcover(title: list.head.value)
            case .second(let s):
                switch s {}
            }
        }
    }
}
```

12:38 If we add an associated value, the linked list grows with another element. And if we had unnamed associated values, we'd omit the `Property` wrapper and use their types directly.

## Using BookType's Structure

12:57 Now we can try to display a sample `BookType`:

```swift
struct ContentView: View {
    let sampleBT = BookType.hardcover(title: "Test")

    @State private var book = initial
    @State private var update = BookUpdate(description: "foo", date: .now)

    var body: some View {
        VStack {
            sampleBT.view
            book.view
            Form {
                book.edit($book)
                update.edit($update)
            }
        }
        .padding()
    }
}
```

13:19 The compiler complains that the `Enum` struct doesn't conform to the `ToView` protocol. We can fix that by writing an extension that returns an `HStack`:

```swift
extension Enum: ToView where Cases: ToView {
    public var view: some View {
        HStack {
            Text(name).bold()
            cases.view
        }
    }
}
```

13:52 This means that `Choice` also needs to conform to `ToView`. Like with `List`, we don't provide a special container view for the collection, but we defer to the contained types:

```swift
extension Choice: ToView where First: ToView, Second: ToView {
    public var view: some View {
        switch self {
        case .first(let l): l.view
        case .second(let r): r.view
        }
    }
}
```

14:38 And `Nothing` must conform as well. Here, we return an `EmptyView`, but we could also throw a fatal error because the `Nothing` type has no possible values:

```swift
extension Nothing: ToView {
    public var view: some View {
        EmptyView()
    }
}
```

15:15 The `BookType` value is now added to the view, displaying the `title` associated value:

![](https://d2sazdeahkz1yk.cloudfront.net/images/381-1.png)

## Generating Structure for Enums

15:31 Next, let's take a look at how we can make the macro generate the code above automatically. The macro has multiple parts to it. We have the `ExtensionMacro` part that generates the conformance to `Structural`, but we don't need to touch this. Then we have the `MemberMacro` part with the `expansion` method that adds the `Structure` type alias and the `to` and `from` members. We'll modify this method to not just work for structs but also for enums. And since we don't want to write it all in one method, we split it into two steps. First, we check if the given declaration is a struct or an enum, and then we forward the call to one of two other methods:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        if let structDecl = declaration.as(StructDeclSyntax.self) {
            try structExpansion(of: node, providingMembersOf: structDecl, in: context)
        } else if let enumDecl = declaration.as(EnumDeclSyntax.self) {
            try enumExpansion(of: node, providingMembersOf: enumDecl, in: context)
        } else {
            throw StructuralError(message: "Only works on structs and enums")
        }
    }
    
    public static func structExpansion(of node: AttributeSyntax, providingMembersOf declaration: StructDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
    }
    
    public static func enumExpansion(of node: AttributeSyntax, providingMembersOf declaration: EnumDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {


    }
}
```

18:50 Now we can focus on generating the `Structure` type alias for an enum. Like in the struct method, we loop over the members and we make a selection. Instead of looking for stored properties, we're now interested in enum cases:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    
    public static func enumExpansion(of node: AttributeSyntax, providingMembersOf declaration: EnumDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        let cases = try declaration.memberBlock.members.compactMap { item in
            try item.decl.asEnumCase
        }


    }
}
```

19:56 The `asEnumCase` helper returns an optional value. If the member on which we call it is an enum case, it returns a tuple containing the case's identifier and an array of tuples containing the identifiers and types of the associated values. The identifiers of the associated values are optional, since they can be unnamed:

```swift
extension DeclSyntax {
    var asStoredProperty: (TokenSyntax, TypeSyntax)? {
        // ...
    }

    var asEnumCase: (identifier: TokenSyntax, parameters: [(identifier: TokenSyntax?, type: TypeSyntax)])? {
        get throws {


        }
    }
}
```

20:46 We check if the syntax casts to `EnumCaseDeclSyntax`. We know to look for this type because we used the Swift AST Explorer tool to see how an enum appears in the syntax tree. An enum case declaration can have multiple elements — because we can write something like `case foo, bar` — but we just want to support case declarations with a single element:

```swift
extension DeclSyntax {
    var asStoredProperty: (TokenSyntax, TypeSyntax)? {
        // ...
    }

    var asEnumCase: (identifier: TokenSyntax, parameters: [(identifier: TokenSyntax?, type: TypeSyntax)])? {
        get throws {
            guard let v = self.as(EnumCaseDeclSyntax.self) else { return nil }
            guard v.elements.count == 1 else { throw StructuralError(message: "Multiple cases not supported.") }
            let case_ = v.elements.first!


        }
    }
}
```

As a side note, when we write macros, we operate at the syntax level of the Swift language. There's a massive surface area to cover there, but we just want to operate on the structure of values. This is very limited, and that's why we can eliminate so many scenarios by throwing errors or returning `nil`. 

21:58 Now that we have a case, we can return its name and an empty array. Later, we'll have to add associated values to this array, but we can see how far this gets us already:

```swift
extension DeclSyntax {
    var asStoredProperty: (TokenSyntax, TypeSyntax)? {
        // ...
    }

    var asEnumCase: (identifier: TokenSyntax, parameters: [(identifier: TokenSyntax?, type: TypeSyntax)])? {
        get throws {
            guard let v = self.as(EnumCaseDeclSyntax.self) else { return nil }
            guard v.elements.count == 1 else { throw StructuralError(message: "Multiple cases not supported.") }
            let case_ = v.elements.first!
            return (case_.name, []) // todo
        }
    }
}
```

22:31 In the enum expansion method, we now have an array of tuples describing the enum cases. We need to loop over these cases and wrap them in `Choice` values. We reverse the array and reduce it to build up the type alias from the inside out. Starting with the `Nothing` parameter for the end of the nested `Choice` values, we wrap the result in another `Choice` for each case:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    
    public static func enumExpansion(of node: AttributeSyntax, providingMembersOf declaration: EnumDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        let cases = try declaration.memberBlock.members.compactMap { item in
            try item.decl.asEnumCase
        }
        let typeDecl: DeclSyntax = cases.reversed().reduce("Nothing") { result, case_ in
            "Choice<Empty, \(result)>"
        }
        return [
            "typealias Structure = Enum<\(typeDecl)>"
        ]
    }
}
```

23:46 We've hardcoded the `Empty` list for all cases, but this should work for enums with cases without any associated values. We can quickly test this by writing another enum and adding the macro to it:

```swift
@Structural
enum Test {
    case one
    case two
}
```

24:14 If we expand the macro, we can see that it generates the `Enum` type we expect:

![](https://d2sazdeahkz1yk.cloudfront.net/images/381-2.png)

24:34 If we add another case to the enum and expand the macro again, we see an additional nested `Choice` layer added to the `Enum`'s cases parameter:

![](https://d2sazdeahkz1yk.cloudfront.net/images/381-3.png)

## Associated Values

25:04 Let's also make the `Structure` type alias work for enums with cases with associated values. For this, we need to go back to the `asEnumCase` helper. Instead of returning an empty array, we have to build up an array of tuples to describe the associated values of the case. So we map over the `parameters` list of the case, pulling out each parameter's optional `firstName` and its `type`. And if the case's `parameterClause` is `nil`, we substitute an empty array:

```swift
extension DeclSyntax {
    var asStoredProperty: (TokenSyntax, TypeSyntax)? {
        // ...
    }

    var asEnumCase: EnumCase? {
        get throws {
            guard let v = self.as(EnumCaseDeclSyntax.self) else { return nil }
            guard v.elements.count == 1 else { throw StructuralError(message: "Multiple cases not supported.") }
            let case_ = v.elements.first!
            let params = case_.parameterClause?.parameters.map { param in
                (param.firstName, param.type)
            }
            return (case_.name, params ?? [])
        }
    }
}
```

27:16 In the `enumExpansion` method, we can now use the array of parameters of each case tuple to insert the correct type parameters into the type alias. If a parameter's identifier is `nil`, we want to insert the parameter's type. If the parameter has an identifier, we wrap the type in a `Property`:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    
    public static func enumExpansion(of node: AttributeSyntax, providingMembersOf declaration: EnumDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        let cases = try declaration.memberBlock.members.compactMap { item in
            try item.decl.asEnumCase
        }
        let typeDecl: DeclSyntax = cases.reversed().reduce("Nothing") { result, case_ in
            let paramList: DeclSyntax = case_.parameters.reversed().reduce("Empty", { result, param in
                let paramType: DeclSyntax = param.identifier == nil ? "\(param.type)" : "Property<\(param.type)>"
                return "List<\(paramType), \(result)>"
            })
            return "Choice<\(paramList), \(result)>"
        }
        return [
            "typealias Structure = Enum<\(typeDecl)>"
        ]
    }
}
```

30:42 We can test this by expanding the macro for the `Test` enum:

![](https://d2sazdeahkz1yk.cloudfront.net/images/381-4.png)

31:06 That looks good. Now let's try adding an associated value:

![](https://d2sazdeahkz1yk.cloudfront.net/images/381-5.png)

31:28 The second `Choice` now has a `List<String, Empty>` as its first generic type parameter. And when we add another associated value to the same case, the macro produces a nested list:

![](https://d2sazdeahkz1yk.cloudfront.net/images/381-6.png)

## Finishing the Macro

31:50 It should be clear that writing a macro can be very tedious, because we're operating on the human-readable interface that is the Swift syntax. It takes a lot of typing to work our way through all the possible scenarios, and this was the easy part; the `from` and `to` members are much more work. And because we've already seen how this works, we want to paste the code in and quickly scan it.

32:58 To construct the `casesDecl`, we loop over the cases, reducing each case's parameters into a list, building up a nested `Choice`, and returning case statements for a switch:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    
    public static func enumExpansion(of node: AttributeSyntax, providingMembersOf declaration: EnumDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        let cases = try declaration.memberBlock.members.compactMap { item in
            try item.decl.asEnumCase
        }
        let typeDecl: DeclSyntax = cases.reversed().reduce("Nothing") { result, case_ in
            // ...
        }

        let casesDecl: [DeclSyntax] = zip(cases.indices, cases).map { idx, case_ in
            let bindings = (0..<case_.parameters.count).map { "x\($0)" }
            let list: DeclSyntax = zip(bindings, case_.parameters).reversed().reduce("Empty()") { result, bindingAndParam in
                let binding = bindingAndParam.0
                let param = bindingAndParam.1
                let paramType: DeclSyntax = param.identifier.map { "Property(name: \(literal: $0.text), value: \(raw: binding))"} ?? "\(raw: binding)"
                return "List(head: \(paramType), tail: \(result))"
            }
            let choice: DeclSyntax = Array(repeating: (), count: idx).reduce("Choice.first(\(list))") { result, _ in
                "Choice.second(\(result))"
            }
            let commaSeparatedBindings: DeclSyntax = bindings.isEmpty ? "" : "(\(raw: bindings.joined(separator: ", ")))"
            return """
                    case let .\(case_.identifier)\(commaSeparatedBindings):
                        \(choice)
                    """
        }
        let joinedCasesDecl: DeclSyntax = casesDecl.reduce("") { result, cd in
            "\(result)\n\(cd)"
        }
        
        // ...
    }
}
```

33:15 We also wrote a `from` helper that generates the body for the `from` method. And we pulled out an `EnumCase` type alias for the tuple returned by the `asEnumCase` helper:

```swift
typealias EnumCase = (identifier: TokenSyntax, parameters: [(identifier: TokenSyntax?, type: TypeSyntax)])

extension DeclSyntax {
    var asStoredProperty: (TokenSyntax, TypeSyntax)? {
        // ...
    }

    var asEnumCase: EnumCase? {
        // ...
    }
}

public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    
    public static func enumExpansion(of node: AttributeSyntax, providingMembersOf declaration: EnumDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
        
        func fromDecl(id: String, remainder: [EnumCase]) -> DeclSyntax {
            guard let f = remainder.first else {
                return """
                        switch \(raw: id) {
                        }
                        """
            }
            let paramList = f.parameters.enumerated().map { idx, param in
                let prefix = "f" + Array(repeating: ".tail", count: idx).joined() + ".head"
                return param.identifier.map { "\($0): \(prefix).value" } ?? prefix
            }.joined(separator: ", ")
            return """
                    switch \(raw: id) {
                    case .first(let f):
                        return .\(raw: f.identifier)\(raw: paramList.isEmpty ? "" : "(\(paramList))")
                    case .second(let s):
                        \(fromDecl(id: "s", remainder: Array(remainder.dropFirst())))
                    }
                    """
        }
        // ...
    }
}
```

33:47 Finally, we paste in the syntax for the `to` and `from` members:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    
    public static func enumExpansion(of node: AttributeSyntax, providingMembersOf declaration: EnumDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
        return [
            "typealias Structure = Enum<\(typeDecl)>",
            """
            var to: Structure {
                let cases: \(typeDecl) = switch self {
                \(joinedCasesDecl)
                }
                return Enum(name: \(literal: declaration.name.text), cases: cases)
            }
            """,
            """
            static func from(_ s: Structure) -> Self {
                let a0 = s.cases
                \(fromDecl(id: "a0", remainder: cases))
            }
            """
        ]
    }
}
```

34:21 The code builds, which suggests the `Test` enum now conforms to `Structural`. We take a look at our model, and we expand the macro to see the generated code. The generated code of the `to` property has a few warnings because we wrote `let` without binding any associated values to variables, but we can ignore those for now:

![](https://d2sazdeahkz1yk.cloudfront.net/images/381-7.png)

34:56 The same happens in the generated `from` method:

![](https://d2sazdeahkz1yk.cloudfront.net/images/381-8.png)

35:03 We should now be able to remove the handwritten boilerplate code for `BookType`:

```swift
@Structural
enum BookType {
    case paperback
    case hardcover(title: String)
}
```

35:17 We can also modify the enum by adding a `Date` parameter, and we automatically see it displayed in the view:

```swift
@Structural
enum BookType {
    case paperback
    case hardcover(title: String, published: Date)
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/381-9.png)

## Discussion

35:37 We spent most of this episode writing the macros. But once that work is done, we get the functionality written on top of the structural representations for free. We just had to write a few more protocol conformances.

35:55 We should probably spend some more time polishing our macro to get rid of the warnings in our generated code. Plus, the macro code could be prettier. But in the end, the result is very cool: we just write `@Structural`, and we unlock all kinds of ways of working with the structure of our types. Of course, it's possible to build features other than `ToView` and `Edit`. We're not even restricted to SwiftUI; we could also explore generating binary data or JSON from our structures.

36:39 Another improvement could still be made by separating a type's structure and its values in our library. Operating on a structure alone could be useful for generating an empty value or a random value, because we wouldn't need an initial value for this operation. And if we wanted to generate a random enum value, we'd actually need to have access to the enum's structure, because a value doesn't contain information about the other cases in the enum. We'll see if we can continue this series with some of these explorations in the future.
