00:06 Today we want to use a macro to generate the structural representation of our model. Currently, if we want to add a property to the `Book` model, we have to change our code in at least three places, but we can avoid this busy work if we let a macro generate the `Structure` type alias and the `to` and `from` transformations.

00:22 In preparing for this episode, we pulled the library code out to a separate package. We also used Xcode's macro template project as a starting point to write our own macros. 

## Structural Macro

01:07 We write a `StructuralMacro`, and we conform it to `MemberMacro` because we want to both iterate over the members of a struct and insert new members into the struct. The first new member we return from the `expansion` method is the type alias, `Structure`. For now, we'll just make the macro work for structs:

```swift
import SwiftCompilerPlugin
import SwiftSyntax
import SwiftSyntaxBuilder
import SwiftSyntaxMacros

public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        let typeDecl: DeclSyntax = "Empty"

        return [
            "typealias Structure = Struct<\(typeDecl)>"
        ]
    }
}
```

02:36 To expose the macro's implementation, we have to return it from the `providingMacros` array of our plugin:

```swift
@main
struct StructuralPlugin: CompilerPlugin {
    let providingMacros: [Macro.Type] = [
        StructuralMacro.self
    ]
}
```

02:51 In our library target, we can now define a `Structural` macro by importing the `StructuralMacro` implementation from the plugin module. By marking the macro with `@attached`, we define where the macro can be applied. We also need to list the names of the members that can be inserted by this macro:

```swift
@attached(member, names: named(Structure))
public macro Structural() = #externalMacro(module: "StructuralMacros", type: "StructuralMacro")
```

03:57 Now we can attach the macro to `Book`:

```swift
import Foundation
import Structural

@Structural
struct Book {
    var title: String
    var published: Date

    // ...
}
```

04:06 When we expand the macro, we see the `Structure` type alias inserted by the macro. Obviously, the `Struct<Empty>` definition is a placeholder, but we'll fix that next.

04:47 Writing this macro will be helpful in two ways. First of all, it'll be nice to not have to manually write and maintain the structural representation of our model. Secondly, it'll demonstrate why we're writing our structural programming library in the first place, because it can be very tedious to create a macro.

## Generating the Type Alias

05:22 To generate the `Structure` type alias, we have to build up the type signature of a linked list from the inside out — we start with an `Empty` tail, and for every property of the struct, we wrap the list in another list. But before we can get a list of stored properties, we need to make sure we're dealing with a struct.

06:07 We try casting the `declaration` parameter to a `StructDeclSyntax`. If that succeeds, we know we have a struct. Otherwise, we throw an error:

```swift
struct StructuralError: Error {
    var message: String
}

public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        guard let _ = declaration.as(StructDeclSyntax.self) else { throw StructuralError(message: "Only works on structs") }

        // ...
    }
}
```

07:30 To get to the declaration's members, we can access its `memberBlock` property, which provides a list of `members`. Looping over these members, we want to filter out the members that aren't stored properties and then get the names and types of the ones that are. We can do this with `compactMap` and a custom computed property that returns an optional tuple:

```swift
public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        guard let _ = declaration.as(StructDeclSyntax.self) else { throw StructuralError(message: "Only works on structs") }
        let storedProperties = declaration.memberBlock.members.compactMap { item in
            item.decl.asStoredProperty
        }
        // ...
    }
}
```

09:28 We'll write the computed property in an extension of `DeclSyntax`:

```swift
extension DeclSyntax {
    var asStoredProperty: (String, String)? {
        
    }
}
```

10:07 We have to do a number of checks to retrieve the name and the type of the property because we're operating on the Swift syntax tree. We can take a look at the syntax tree by pasting the `Book` struct into the [Swift AST Explorer](https://swift-ast-explorer.com/):

![](https://d2sazdeahkz1yk.cloudfront.net/images/379-1.png)

10:37 In the right-side column, we see that the `Book` struct is represented by a `StructDecl`. Inside this struct declaration, we see a `MemberBlockItemList` with a `MemberBlockItem` for each of the two properties. Both block items hold a `VariableDecl`, i.e. a variable declaration.

11:06 So, in our helper, we want to cast each member to `VariableDeclSyntax`, and we can skip the members for which this fails:

```swift
extension DeclSyntax {
    var asStoredProperty: (String, String)? {
        guard let v = self.as(VariableDeclSyntax.self) else { return nil }

    }
}
```

11:30 Next, we see that a variable declaration provides a pattern binding list. It's possible to bind multiple variables in one declaration, but we just want to support a single binding to an identifier, so we throw an error if the pattern binding list doesn't have one element. To throw an error, we need to mark the getter of our computed property as `throws`:

```swift
extension DeclSyntax {
    var asStoredProperty: (String, String)? {
        get throws {
            guard let v = self.as(VariableDeclSyntax.self) else { return nil }
            guard v.bindings.count == 1 else { throw StructuralError(message: "Multiple bindings not supported.") }
            let binding = v.bindings.first!

        }
    }
}
```

12:40 Now that we know we have a single binding, we want to get to its name and type. Looking at the syntax tree, we see that a binding has an `IdentifierPatternSyntax` for the identifier (or name):

```swift
extension DeclSyntax {
    var asStoredProperty: (String, String)? {
        get throws {
            guard let v = self.as(VariableDeclSyntax.self) else { return nil }
            guard v.bindings.count == 1 else { throw StructuralError(message: "Multiple bindings not supported.") }
            let binding = v.bindings.first!
            guard let id = binding.pattern.as(IdentifierPatternSyntax.self) else { throw StructuralError(message: "Only identifier patterns supported.")
            }

        }
    }
}
```

14:25 We also throw an error if the binding doesn't have a type annotation, and if it does, we can return the identifier and the type as a tuple. We now also know the types of these values, so we can replace the `(String, String)?` return type:

```swift
extension DeclSyntax {
    var asStoredProperty: (TokenSyntax, TypeSyntax)? {
        get throws {
            guard let v = self.as(VariableDeclSyntax.self) else { return nil }
            guard v.bindings.count == 1 else { throw StructuralError(message: "Multiple bindings not supported.") }
            let binding = v.bindings.first!
            guard let id = binding.pattern.as(IdentifierPatternSyntax.self) else { throw StructuralError(message: "Only identifier patterns supported.")
            }
            guard let type = binding.typeAnnotation?.type else { throw StructuralError(message: "Only properties with explicit types supported.")}
            return (id.identifier, type)
        }
    }
}
```

15:30 The `asStoredProperty` helper compiles, so now we should have an array of stored properties in our macro:

```swift
public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        guard let _ = declaration.as(StructDeclSyntax.self) else { throw StructuralError(message: "Only works on structs") }
        let storedProperties = try declaration.memberBlock.members.compactMap { item in
            try item.decl.asStoredProperty
        }
        // ...
    }
}
```

16:00 We'll iterate over this array to build up a type signature for the `Structure` type alias. If the array is empty, we want to return the `Empty` type. If it holds one property, we want to return a `List` consisting of a `Property` and `Empty`. If there are two properties, we'll return a `List` of a `List`, and so on. This sounds like we can perform a `reduce` operation, and we should reverse the array of properties so that we start with the innermost list:

```swift
public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        guard let _ = declaration.as(StructDeclSyntax.self) else { throw StructuralError(message: "Only works on structs") }
        let storedProperties = try declaration.memberBlock.members.compactMap { item in
            try item.decl.asStoredProperty
        }
        let typeDecl: DeclSyntax = storedProperties.reversed().reduce("Empty", { result, prop in
            "List<Property<\(prop.1)>, \(result)>"
        })
        return [
            "typealias Structure = Struct<\(typeDecl)>"
        ]
    }
}
```

17:39 When we expand the macro, we can see the generated type alias. It's pretty close to what we want, but the issue is that it includes the computed `to` property we wrote earlier, which we should ignore. Let's see what a computed property looks like in the Swift AST Explorer:

![](https://d2sazdeahkz1yk.cloudfront.net/images/379-2.png)

The syntax tree includes an `AccessorBlock` for computed properties, so we can throw out all members with accessor blocks:

```swift
extension DeclSyntax {
    var asStoredProperty: (TokenSyntax, TypeSyntax)? {
        get throws {
            guard let v = self.as(VariableDeclSyntax.self) else { return nil }
            guard v.bindings.count == 1 else { throw StructuralError(message: "Multiple bindings not supported.") }
            let binding = v.bindings.first!
            guard binding.accessorBlock == nil else { return nil }
            guard let id = binding.pattern.as(IdentifierPatternSyntax.self) else { throw StructuralError(message: "Only identifier patterns supported.")
            }
            guard let type = binding.typeAnnotation?.type else { throw StructuralError(message: "Only properties with explicit types supported.")}
            return (id.identifier, type)
        }
    }
}
```

18:43 Now we know the generated type alias is correct, because we don't get any compiler errors, which means it matches the structure of our `to` property we wrote manually.

## Generating to

19:24 Automatically generating the `to` property is very similar to generating the type alias, because we again have to use a list of properties and build up a linked list starting from the last property and working our way back to the first one:

```swift
public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
        let propsDecl: DeclSyntax = // ...
        return [
            "typealias Structure = Struct<\(typeDecl)>",
            """
            var to: Structure {
                Struct(name: "foo", properties: \(propsDecl))
            }
            """
        ]
    }
}
```

20:24 We can get the name of the struct from the `StructDeclSyntax` we extract in the first guard statement:

```swift
public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        guard let structDecl = declaration.as(StructDeclSyntax.self) else { throw StructuralError(message: "Only works on structs") }
        // ...
        let propsDecl: DeclSyntax = "Empty()"
        return [
            "typealias Structure = Struct<\(typeDecl)>",
            """
            var to: Structure {
                Struct(name: \(structDecl.name), properties: \(propsDecl))
            }
            """
        ]
    }
}
```

20:53 The newly inserted member should also be added to the list of names covered by the macro:

```swift
@attached(member, names: named(Structure), named(to))
public macro Structural() = #externalMacro(module: "StructuralMacros", type: "StructuralMacro")
```

21:10 Instead of outputting the struct name directly, we should interpolate its `text` property as a literal string so that it gets wrapped in quotes:

```swift
public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
        return [
            "typealias Structure = Struct<\(typeDecl)>",
            """
            var to: Structure {
                Struct(name: \(literal: structDecl.name.text), properties: \(propsDecl))
            }
            """
        ]
    }
}
```

21:43 To implement the `propsDecl` value, we can copy `typeDecl` and replace types with actual values — instead of the `Empty` type, we now insert an `Empty()` value. And for each property, we generate a `Property` value with the property's name and the actual value stored in the struct:

```swift
public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        guard let structDecl = declaration.as(StructDeclSyntax.self) else { throw StructuralError(message: "Only works on structs") }
        let storedProperties = try declaration.memberBlock.members.compactMap { item in
            try item.decl.asStoredProperty
        }
        let typeDecl: DeclSyntax = storedProperties.reversed().reduce("Empty", { result, prop in
            "List<Property<\(prop.1)>, \(result)>"
        })
        let propsDecl: DeclSyntax = storedProperties.reversed().reduce("Empty()", { result, prop in
            "List(head: Property(name: \(literal: prop.0.text), value: \(prop.0)), tail: \(result))"
        })
        return [
            "typealias Structure = Struct<\(typeDecl)>",
            """
            var to: Structure {
                Struct(name: \(literal: structDecl.name.text), properties: \(propsDecl))
            }
            """
        ]
    }
}
```

## Generating from

25:31 The last piece we need to generate is the `from` method that initializes the struct with a value of its structural representation:

```swift
@Structural
struct Book {
    var title: String
    var published: Date

    // ...

    static func from(_ s: Structure) -> Self {
        .init(
            title: s.properties.head.value,
            published: s.properties.tail.head.value
        )
    }
}
```

26:28 Instead of building up a nested list, we map the stored properties to parameters for the struct's memberwise initializer:

```swift
public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
        let fromDecl = storedProperties.map { (name, type) in
            "\(name): s.properties.head.value"
        }.joined(separator: ", ")
        return [
            "typealias Structure = Struct<\(typeDecl)>",
            """
            var to: Structure {
                Struct(name: \(literal: structDecl.name.text), properties: \(propsDecl))
            }
            """,
            """
            static func from(_ s: Structure) -> Self {
                .init(\(raw: fromDecl))
            }
            """
        ]
    }
}
```

27:32 To enable joining the strings after mapping the properties, the `fromDecl` result shouldn't be a `DeclSyntax`, but a regular `String`. We then insert it into the syntax as a raw string.

28:32 This isn't correct yet, because we have to insert a number of `.tail` snippets to find each property's value in the linked list. By mapping over the properties and their indices, we can use the index to build up a string with the correct number of repetitions of `.tail`:

```swift
public struct StructuralMacro: MemberMacro {
    public static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
        let fromDecl = zip(storedProperties.indices, storedProperties).map { (idx, prop) in
            let tails = Array(repeating: ".tail", count: idx).joined()
            return "\(prop.0): s.properties\(tails).head.value"
        }.joined(separator: ", ")
        return [
            "typealias Structure = Struct<\(typeDecl)>",
            """
            var to: Structure {
                Struct(name: \(literal: structDecl.name.text), properties: \(propsDecl))
            }
            """,
            """
            static func from(_ s: Structure) -> Self {
                .init(\(raw: fromDecl))
            }
            """
        ]
    }
}
```

29:33 We add `from` to the macro's list of member names:

```swift
@attached(member, names: named(Structure), named(to), named(from))
public macro Structural() = #externalMacro(module: "StructuralMacros", type: "StructuralMacro")
```

29:55 Now the code compiles, so we can remove our commented-out code and expand the macro to see all the code generated by our macro.

## Changing the Model

30:16 If we change our model, the SwiftUI view of our structure is automatically updated. For example, we can add a few more properties:

```swift
@Structural
struct Book {
    var title: String
    var published: Date
    var authors: String
    var update: Date
}
```

30:39 After we also update our sample value, the new properties are automatically displayed in our debug view:

```swift
struct ContentView: View {
    var book = Book(title: "Thinking in SwiftUI", published: .now, authors: "Florian and Chris", update: .distantPast)
    var body: some View {
        book.to.view
            .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/379-3.png)

30:59 If we change a property's type, the compiler will tell us what we need to do next:

```swift
@Structural
struct Book {
    var title: String
    var published: Date
    var authors: String
    var updated: Bool
}

struct ContentView: View {
    var book = Book(title: "Thinking in SwiftUI", published: .now, authors: "Florian and Chris", updated: true)
    var body: some View {
        book.to.view
            .padding()
    }
}
```

31:14 For this to work, we just need to conform `Bool` to `ToView`:

```swift
extension Bool: ToView {
    public var view: some View {
        Text(self ? "yes" : "no")
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/379-4.png)

31:57 The next step is to write a few more algorithms to make use of our generated code. Let's take a look at that next time.
