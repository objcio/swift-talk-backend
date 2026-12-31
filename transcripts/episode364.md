00:06 Today we'll continue our `@Observable` reimplementation by adding some macros to our framework. The observation mechanism is already working in a basic form, and we aren't adding any new functionality for now. Instead, we'll look at how we can take all the extra code needed to make a model class observable and package it up in a macro.

00:43 Looking at our `Person` model, we'd like to go back to just having the two plain properties:

```swift
@MyObservable final class Person {
    var name = "Tom"
    var age = 25
}
```

Based on this definition, the macro should automatically generate the properties needed for observation:

```swift
@MyObservable final class Person {
    var name: String {
        get {
            _registrar.access(self, \.name)
            return _name
        }
        set {
            _registrar.willSet(self, \.name)
            _name = newValue
        }
    }

    var age: Int {
        get {
            _registrar.access(self, \.age)
            return _age
        }
        set {
            _registrar.willSet(self, \.age)
            _age = newValue
        }
    }

    var _name = "Tom"
    var _age = 25

    var _registrar = Registrar()
}
```

## Macro Dependencies

01:02 Adding the registrar property should be an easy, first step. But for this, we need to be able to write macros. We'll write these compiler plugins in a new target, which allows them to run separately from our actual code.

01:40 After importing CompilerPluginSupport, we can create a `.macro` target in our package definition. We also add the macro target as a dependency to our main target so that we can use the macros in there:

```swift
// swift-tools-version: 5.9

import PackageDescription
import CompilerPluginSupport

let package = Package(
    // ...
    targets: [
        .macro(name: "MyObservationMacros", dependencies: [
        ]),
        .target(
            name: "MyObservation", 
            dependencies: ["MyObservationMacros"]),
        .testTarget(
            name: "MyObservationTests",
            dependencies: ["MyObservation"]),
    ]
)
```

02:19 [SwiftSyntax](https://github.com/apple/swift-syntax) is needed as a package dependency. And to use SwiftSyntax, we need to require a minimum deployment target of macOS 10.15. After adding the package, we can add the following three products from SwiftSyntax to our macro target:

```swift
let package = Package(
    name: "MyObservation",
    platforms: [
        .macOS(.v13),
    ],
    // ...
    dependencies: [
        .package(url: "https://github.com/apple/swift-syntax.git", branch: "main"),
    ],
    targets: [
        .macro(name: "MyObservationMacros", dependencies: [
            .product(name: "SwiftSyntax", package: "swift-syntax"),
            .product(name: "SwiftSyntaxMacros", package: "swift-syntax"),
            .product(name: "SwiftCompilerPlugin", package: "swift-syntax"),
        ]),
        // ...
    ]
)
```

04:11 In the macro target, we can now import SwiftSyntax and SwiftSyntaxMacros:

```swift
import SwiftSyntax
import SwiftSyntaxMacros
```

## Writing a Macro

04:28 Defining a macro is a two-step process. First, we implement the macro's behavior in a struct that's exposed via an `@main` declaration. Then, in the main target, we create the macro's attribute, specifying what kind of macro it is and how it can be used.

05:08 The implementation of our macro is done in a struct that conforms to `MemberMacro`. This protocol conformance tells the compiler this is a macro that can add members — i.e. properties — to classes or structs. The macro won't be able to change any existing parts of a class or struct, but it can add, for example, the `_registrar` member to our model class. It can also loop over the internals of our class and add backing storage for all of its properties.

06:29 Using autocomplete, we add in a stub of the `expansion` method we need to implement:

```swift
struct MyObservableMacro: MemberMacro {
    static func expansion(
        of node: AttributeSyntax,
        providingMembersOf declaration: some DeclGroupSyntax,
        in context: some MacroExpansionContext) throws -> [DeclSyntax]
    {

    }
}
```

06:41 The `node` parameter contains the node used to apply the macro, e.g. `@MyObservable`. The `declaration` parameter contains the class the macro is applied to. The `context` can be used to throw errors or warnings for diagnostics. In our case, we can just return the property we want to add to our class:

```swift
struct MyObservableMacro: MemberMacro {
    static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        return [
            "var _registrar = Registrar()"
        ]
    }
}
```

07:53 We add a new file, `plugin.swift`, to our `MyObservationMacros` target. This is where we can declare the plugin that exposes our macros:

```swift
import Foundation
import SwiftCompilerPlugin
import SwiftSyntaxMacros

@main struct Plugin: CompilerPlugin {
    let providingMacros: [Macro.Type] = [
        MyObservableMacro.self,
    ]
}
```

09:09 We now want to apply our macro to the `Person` class and let it generate the `_registrar` property:

```swift
@MyObservable final class Person {
    var name: String {
        // ...
    }

    var age: Int {
        // ...
    }
    
    var _name = "Tom"
    var _age = 25
}
```

09:36 For this, we need to define the `@MyObservable` attribute in our main target. This starts with `@member` and a specification of the properties that may be added by the macro. If we don't include the `_registrar` name here, nothing will happen. After the `@attached` attribute, we declare the macro, and we import its implementation from our macro target:

```swift
import SwiftSyntaxMacros

@attached(member, names: named(_registrar))
macro MyObservable() = #externalMacro(module: "MyObservationMacros", type: "MyObservableMacro")
```

14:02 The macro now adds the `_registrar` property to our model class, making our tests pass again.

## Inserting Storage Properties

14:17 Next, we want to insert an underscored version of each property of our model class. This should be similar to inserting the `_registrar` property, because we don't have to change the original declaration yet.

14:46 We comment out the code we wrote manually so that the class only has two regular properties:

```swift
@MyObservable final class Person {
    //var name: String {
    //    get {
    //        _registrar.access(self, \.name)
    //        return _name
    //    }
    //    set {
    //        _registrar.willSet(self, \.name)
    //        _name = newValue
    //    }
    //}
    //
    //var age: Int {
    //    get {
    //        _registrar.access(self, \.age)
    //        return _age
    //    }
    //    set {
    //        _registrar.willSet(self, \.age)
    //        _age = newValue
    //    }
    //}
    
    var name: String = "Tom"
    var age: Int = 25
}
```

15:18 We add a small test checking that the macro adds the backing storage properties:

```swift
final class MyObservationTests: XCTestCase {
    func testBackingStorage() throws {
        let _ = sample._name
    }
    // ...
}
```

15:45 To add those properties, we need to loop over the original members of the declaration, filter out the properties that aren't storage-backed, and prefix each member's name with an underscore:

```swift
struct MyObservableMacro: MemberMacro {
    static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        let storedProperties: [DeclSyntax] = declaration.memberBlock.members.compactMap {
            guard let name = $0.decl.storedProperty else { return nil }
            return "var _\(name) = 100"
        }
        return [
            "var _registrar = Registrar()"
        ] + storedProperties
    }
}
```

17:18 The `storedProperty` helper doesn't exist yet, so we'll need to write it in an extension of `DeclSyntax`. The first thing we do is check if we're in a variable declaration. This filters out other types of declaration, like methods:

```swift
extension DeclSyntax {
    var storedProperty: String? {
        guard let v = self.as(VariableDeclSyntax.self) else { return nil }

    }
}
```

18:04 Then we check that we have an identifier and that its text doesn't start with an underscore before we return the text:

```swift
extension DeclSyntax {
    var storedProperty: String? {
        guard let v = self.as(VariableDeclSyntax.self) else { return nil }
        let binding = v.bindings.first!
        guard let id = binding.pattern.as(IdentifierPatternSyntax.self) else { return nil }
        guard !id.identifier.text.hasPrefix("_") else {
            return nil
        }
        return id.identifier.text
    }
}
```

19:37 We want to use this text for the name of the underscored property, but we can't just insert any string into the syntax. A custom string interpolation syntax on the `DeclSyntax` type prevents this to avoid invalid names. When we change our helper to return the `TokenSyntax` identifier itself, rather than its `text` string, we can insert it directly into the name:

```swift
extension DeclSyntax {
    var storedProperty: TokenSyntax? {
        guard let v = self.as(VariableDeclSyntax.self) else { return nil }
        let binding = v.bindings.first!
        guard let id = binding.pattern.as(IdentifierPatternSyntax.self) else { return nil }
        guard !id.identifier.text.hasPrefix("_") else {
            return nil
        }
        return id.identifier
    }
}
```

20:07 We get a warning saying the generated `_name` and `_age` properties aren't covered by the list specified in the `@attached` declaration. To allow properties other than `_registrar` to be added, we need to give our macro the ability to insert arbitrary properties:

```swift
@attached(member, names: named(_registrar), arbitrary)
macro MyObservable() = #externalMacro(module: "MyObservationMacros", type: "MyObservableMacro")
```

## Member Types and Values

20:38 There are two things missing in the generated properties: the correct types, and the initial values. We need to take those from the original members, but first, we update our quick test to check the values of the properties:

```swift
final class MyObservationTests: XCTestCase {
    func testBackingStorage() throws {
        XCTAssertEqual(sample._name, "Tom")
        XCTAssertEqual(sample._age, 25)
    }
    // ...
}
```

22:09 To give each generated property its correct type, we want to initialize it with the original member's value. We can update the `storedProperty` helper to return an optional tuple of the name and the value. That way, we only have to perform the validation checks of the property once:

```swift
struct MyObservableMacro: MemberMacro {
    static func expansion(of node: AttributeSyntax, providingMembersOf declaration: some DeclGroupSyntax, in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        let storedProperties: [DeclSyntax] = declaration.memberBlock.members.compactMap {
            guard let (name, value) = $0.decl.storedProperty else { return nil }
            return "var _\(name) = \(value)"
        }
        return [
            "var _registrar = Registrar()"
        ] + storedProperties
    }
}
```

23:51 The type of the member's value is `ExprSyntax`. We get this value from the optional `initializer` property of the `binding` we extracted earlier. If `initializer` is `nil`, we also return `nil`. This would be a good place to also show a diagnostic warning to let the user of our macro know they need to provide an initial value for the property:

```swift
extension DeclSyntax {
    var storedProperty: (TokenSyntax, ExprSyntax)? {
        guard let v = self.as(VariableDeclSyntax.self) else { return nil }
        let binding = v.bindings.first!
        guard let id = binding.pattern.as(IdentifierPatternSyntax.self) else { return nil }
        guard !id.identifier.text.hasPrefix("_") else {
            return nil
        }
        guard let value = binding.initializer?.value else {
            // TODO show diagnostics
            return nil
        }
        return (id.identifier, value)
    }
}
```

25:45 The `testBackingStorage` test is now passing, but we expect the other tests to fail because we haven't implemented the observation part of the properties yet. 

26:08 However, we can peek at what our macro does by letting Xcode expand:

![](https://d2sazdeahkz1yk.cloudfront.net/images/364-1.png)

26:23 And if we add another property — `var foo = 42` — and we expand the macro again, we'll also see an underscored version of that new property:

![](https://d2sazdeahkz1yk.cloudfront.net/images/364-2.png)

26:49 The next challenge is to change the original `name` and `age` properties and give them getters and setters. We can't do that with a member macro, so we'll need to use another trick next week.
