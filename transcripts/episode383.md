00:06 In the [previous episode](https://talk.objc.io/episodes/S01E382-structural-programming-separating-structure-and-values), we reworked our structural programming library to separate a type's structural representation from its values. We prototyped these changes by manually writing the needed model code, but now it's time to go back to our macro and update the code it generates.

00:29 When we initially wrote the macro, we tested it out by running it, but that wasn't very convenient because we kept having to remove and expand the code generated for our model. Today, we'll see how a more test-driven approach works for us.

## Setting Up a Test

00:44 Our library project uses the macro template, which comes with some boilerplate code for testing a macro. We remove the specification of the sample macro, `stringify`, and we replace it with our own macro, `Structural`:

```swift
import SwiftSyntaxMacros
import SwiftSyntaxMacrosTestSupport
import XCTest
import Structural
import StructuralMacros

let testMacros: [String: Macro.Type] = [
    "Structural": StructuralMacro.self,
]

final class StructuralTests: XCTestCase {
    func testMacro() throws {
        // ...
    }
}
```

01:38 In the test function, we provide source code with a `Test` struct and the expanded code we expect after the macro runs. To start, we expect an extension that conforms our struct to `Structural` and a `Structure` type alias that describes the structure of `Test`:

```swift
final class StructuralTests: XCTestCase {
    func testMacro() throws {
        assertMacroExpansion(
            """
            @Structural
            struct Test {
                var foo: String
                var bar: Int
            }
            """,
            expandedSource: """
            struct Test {
                var foo: String
                var bar: Int

                typealias Structure = Struct<List<Property<String>, List<Property<Int>, Empty>>>
            }

            extension Test: Structural {
            }
            """,
            macros: testMacros
        )
    }
}
```

03:24 When we run the test, Xcode shows the exact difference between our expectation and the macro's actual output. We see the `Test` struct with the `Structure` type alias and its extension, but also the old `to` and `from` members that aren't part of the test's expectation:

![](https://d2sazdeahkz1yk.cloudfront.net/images/383-1.png)

## Generating structure, to, and from

03:52 We type out what the static `structure` property should look like:

```swift
final class StructuralTests: XCTestCase {
    func testMacro() throws {
        assertMacroExpansion(
            """
            @Structural
            struct Test {
                var foo: String
                var bar: Int
            }
            """,
            expandedSource: """
            struct Test {
                var foo: String
                var bar: Int

                typealias Structure = Struct<List<Property<String>, List<Property<Int>, Empty>>>

                static var structure: Structure {
                    Struct(name: "Test", properties: List(head: Property(name: "foo"), tail: List(head: Property(name: "bar"), tail: Empty())))
                }
            }

            extension Test: Structural {
            }
            """,
            macros: testMacros
        )
    }
}
```

05:06 And then we can go to our implementation, comment out the generation of the old `from` and `to` members, and start working on `structure`. Luckily, we don't have to type a lot of new macro code, because we can work with a lot of code we already had.

05:46 The `structure` property looks a lot like the old `to` property:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    public static func structExpansion(of node: AttributeSyntax, providingMembersOf declaration: StructDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        let storedProperties = try declaration.memberBlock.members.compactMap { item in
            try item.decl.asStoredProperty
        }
        let typeDecl: DeclSyntax = storedProperties.reversed().reduce("Empty", { result, prop in
            "List<Property<\(prop.1)>, \(result)>"
        })
        // ...
        return [
            "typealias Structure = Struct<\(typeDecl)>",
            """
            static var structure: Structure {
                Struct(name: \(literal: declaration.name.text), properties: \(propsStructDecl))
            }
            """,
            // ...
        ]
    }
    // ...
}
```

07:05 We'll use the `propsDecl` variable later for the new `to` property, but we can copy it and rename the copy to `propsStructDecl` so that we can change it to work for the `properties` parameter of the structural representation. And the only change needed is removing the `value` parameter from the `Property` initializer:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    public static func structExpansion(of node: AttributeSyntax, providingMembersOf declaration: StructDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
        let propsStructDecl: DeclSyntax = storedProperties.reversed().reduce("Empty()", { result, prop in
            "List(head: Property(name: \(literal: prop.0.text)), tail: \(result))"
        })
        // ...
    }
    // ...
}
```

08:01 The test succeeds, which means we're correctly generating the `Structure` type alias, the `structure` property, and the protocol extension.

08:14 Next, we want to generate the `to` property, which is much simpler than before. We update our expectation with how `to` should look — i.e. it returns nested tuples containing the values for the structural representation:

```swift
final class StructuralTests: XCTestCase {
    func testMacro() throws {
        assertMacroExpansion(
            """
            @Structural
            struct Test {
                var foo: String
                var bar: Int
            }
            """,
            expandedSource: """
            struct Test {
                var foo: String
                var bar: Int

                typealias Structure = Struct<List<Property<String>, List<Property<Int>, Empty>>>

                static var structure: Structure {
                    Struct(name: "Test", properties: List(head: Property(name: "foo"), tail: List(head: Property(name: "bar"), tail: Empty())))
                }

                var to: Structure.Value {
                    (foo, (bar, ()))
                }
            }

            extension Test: Structural {
            }
            """,
            macros: testMacros
        )
    }
}
```

08:58 To output this code, we tweak the old `propsDecl` variable so that it constructs the nested tuples instead of the nested `List` values from before:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    public static func structExpansion(of node: AttributeSyntax, providingMembersOf declaration: StructDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
        let propsDecl: DeclSyntax = storedProperties.reversed().reduce("()", { result, prop in
            "(\(prop.0), \(result))"
        })
        // ...
        return [
            // ...
            """
            var to: Structure.Value {
                \(propsDecl)
            }
            """,
            // ...
        ]
    }
    // ...
}
```

10:37 We run the test again and it succeeds. It's much easier to check our code this way than it is to switch back and forth to the main module and expand the macro to try and see what's wrong.

10:51 The last missing part is the static `from` method, so we add it to the expected expansion:

```swift
final class StructuralTests: XCTestCase {
    func testMacro() throws {
        assertMacroExpansion(
            """
            @Structural
            struct Test {
                var foo: String
                var bar: Int
            }
            """,
            expandedSource: """
            struct Test {
                var foo: String
                var bar: Int

                typealias Structure = Struct<List<Property<String>, List<Property<Int>, Empty>>>

                static var structure: Structure {
                    Struct(name: "Test", properties: List(head: Property(name: "foo"), tail: List(head: Property(name: "bar"), tail: Empty())))
                }

                var to: Structure.Value {
                    (foo, (bar, ()))
                }

                static func from(_ s: Structure.Value) -> Self {
                    .init(foo: s.0, bar: s.1.0)
                }
            }

            extension Test: Structural {
            }
            """,
            macros: testMacros
        )
    }
}
```

11:26 Apart from the `fromDecl` variable, the generated code snippet for the `from` method is almost correct; we just have to update the parameter's type to `Structure.Value`:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    public static func structExpansion(of node: AttributeSyntax, providingMembersOf declaration: StructDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
        return [
            // ...
            """
            static func from(_ s: Structure.Value) -> Self {
                .init(\(raw: fromDecl))
            }
            """
        ]
    }
    // ...
}
```

11:50 In `fromDecl`, we zip the stored properties and their indices, and then we build up the code needed to call the memberwise initializer. Each property's index is used to determine how deep we dive into the nested tuples, where we previously got values from a nested `List`. So, instead of `".tail"`, we now concatenate a series of `".1"` strings. Likewise, we now use `".0"` instead of `".head"`:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    // ...
    public static func structExpansion(of node: AttributeSyntax, providingMembersOf declaration: StructDeclSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        // ...
        let fromDecl = zip(storedProperties.indices, storedProperties).map { (idx, prop) in
            let tails = Array(repeating: ".1", count: idx).joined()
            return "\(prop.0): s\(tails).0"
        }.joined(separator: ", ")
        return [
            "typealias Structure = Struct<\(typeDecl)>",
            """
            static var structure: Structure {
                Struct(name: \(literal: declaration.name.text), properties: \(propsStructDecl))
            }
            """,
            """
            var to: Structure.Value {
                \(propsDecl)
            }
            """,
            """
            static func from(_ s: Structure.Value) -> Self {
                .init(\(raw: fromDecl))
            }
            """
        ]
    }
    // ...
}
```

12:36 With that in place, the test passes, so we should now be able to use our macro. We'll remove the code we manually wrote for our `Simple` test struct and see if we can use the generated code to display a `Simple` value in our view.

## Using the Generated Code

12:57 Back in our model, we remove the structural code from `Simple` again:

```swift
@Structural
struct Simple {
    var foo: String
    var bar: Date
}
```

13:12 Before we can use the macro, we have to add the `structure` member to the list of members covered by the macro. We didn't get this error before, because we've only used it in the test case so far:

```swift
@attached(member, names: named(Structure), named(to), named(from), named(structure))
@attached(extension, conformances: Structural)
public macro Structural() = #externalMacro(module: "StructuralMacros", type: "StructuralMacro")
```

13:38 Now it works: we see the `Simple` struct's name and properties displayed in our view. Let's also give the `Book` and `BookUpdate` models a try:

```swift
@Structural
struct Book {
    var title: String
    var published: Date
    var authors: String
    var updated: Bool
    var description: String = "My book description"
    var lastUpdate: Date = .distantPast
}

@Structural
struct BookUpdate {
    var description: String
    var date: Date
}
```

13:57 The `Book` value can be displayed as well:

```swift
var initial = Book(title: "Thinking in SwiftUI", published: .now, authors: "Florian and Chris", updated: true)

struct ContentView: View {
    // ...
    let simple = Simple(foo: "Hello", bar: Date())
    var body: some View {
        VStack {
            simple.view
            initial.view
        }
        .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/383-2.png)

## Discussion

14:23 Separating structure and values has made our generated code a bit simpler. Parts of it are still quite complicated though, which we can see when we expand the macro for the `Book` type:

```swift
@Structural
struct Book {
    var title: String
    var published: Date
    var authors: String
    var updated: Bool
    var description: String = "My book description"
    var lastUpdate: Date = .distantPast
    
    typealias Structure = Struct<List<Property<String>, List<Property<Date>, List<Property<String>, List<Property<Bool>, List<Property<String>, List<Property<Date>, Empty>>>>>>>
    
    static var structure: Structure {
        Struct(name: "Book", properties: List(head: Property(name: "title"), tail: List(head: Property(name: "published"), tail: List(head: Property(name: "authors"), tail: List(head: Property(name: "updated"), tail: List(head: Property(name: "description"), tail: List(head: Property(name: "lastUpdate"), tail: Empty())))))))
    }
    
    var to: Structure.Value {
        (title, (published, (authors, (updated, (description, (lastUpdate, ()))))))
    }
    
    static func from(_ s: Structure.Value) -> Self {
        .init(title: s.0, published: s.1.0, authors: s.1.1.0, updated: s.1.1.1.0, description: s.1.1.1.1.0, lastUpdate: s.1.1.1.1.1.0)
    }
}

extension Book: Structural {
}
```

14:48 The structural representation itself is the hardest part to read. A lot of the complexity comes from the fact that we chose to represent the struct's properties with a nested list. This also determines that the `to` and `from` members have to work with nested tuples. An alternative could be that we generate one big, flat tuple containing all the values. This has the downside that for any function we write, e.g. the `view` function, we'd have to write variants that accept a tuple of 2 elements, a tuple of 3 elements, a tuple of 4 elements, etc. By nesting our structures, we only need to a write a single variant for `List`.

15:53 The next step for our library is to make the macro work again for enums, and then we can see if there are any other algorithms we want to write.
