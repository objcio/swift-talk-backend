00:06 Last week, we started implementing the `@MyObservable` macro for our observation mechanism. We managed to let it insert new properties into our model class: a `_registrar` property, and an underscored storage property for each of the object's original properties. But we're still missing getter and setter implementations to actually make the properties observable.

00:50 We used a member macro to insert the new properties, but this macro won't let us rewrite existing members. So we need to take a different approach today. However, what a member macro can do is add attributes to existing properties. This attribute can be another macro, which we could use to rewrite the implementation of the property it's applied to.

## Inserting Attributes

01:07 We extend `MyObservableMacro` to also conform to `MemberAttributeMacro`. This allows us to implement the `expansion` method overload that returns `[AttributeSyntax]`. Inside this method, we check that we're working with a stored property using the helper we wrote in the previous episode. For this to work, we need to slightly change the helper so that it works on `DeclSyntaxProtocol`:

```swift
extension MyObservableMacro: MemberAttributeMacro {
    static func expansion(of node: AttributeSyntax, attachedTo declaration: some DeclGroupSyntax, providingAttributesFor member: some DeclSyntaxProtocol, in context: some MacroExpansionContext) throws -> [AttributeSyntax] {
        guard let _ = member.storedProperty else { return [] }
    }
}
```

```swift
extension DeclSyntaxProtocol {
    var storedProperty: (TokenSyntax, ExprSyntax)? {
        // ...
    }
}
```

02:14 Our `storedProperty` helper also checks that the property's name starts with an underscore. Excluding properties without an underscore is specific to our use case — this is how we decided to distinguish between observed and unobserved properties in our implementation. The actual Observation framework offers a special attribute that can be used to exclude a property from observation, which might be useful for cached properties, for example.

02:45 When we know we're dealing with a stored property, we can return the attribute we want to add to it:

```swift
extension MyObservableMacro: MemberAttributeMacro {
    static func expansion(of node: AttributeSyntax, attachedTo declaration: some DeclGroupSyntax, providingAttributesFor member: some DeclSyntaxProtocol, in context: some MacroExpansionContext) throws -> [AttributeSyntax] {
        guard let _ = member.storedProperty else { return [] }
        return ["@MyObservedProperty"]
    }
}
```

02:58 Conforming `MyObservableMacro` to the new protocol isn't enough to make it work. We also have to update our definition of the macro so that it gets attached to all members of the declaration:

```swift
@attached(member, names: named(_registrar), arbitrary)
@attached(memberAttribute)
macro MyObservable() = #externalMacro(module: "MyObservationMacros", type: "MyObservableMacro")

```

03:35 Now, when we run our tests, we get an error saying "Unknown attribute 'MyObservedProperty'." This is to be expected — we've used our member attribute macro to attach a new macro to each member, but that macro doesn't yet exist.

## MyObservedProperty Macro

03:55 We write the `MyObservedProperty` macro, and we conform it to `AccessorMacro`. This allows us to add accessors like a getter and a setter. But we first check that we're dealing with a stored property. If not, we return an empty array:

```swift
struct MyObservedPropertyMacro: AccessorMacro {
    static func expansion(of node: AttributeSyntax, providingAccessorsOf declaration: some DeclSyntaxProtocol, in context: some MacroExpansionContext) throws -> [AccessorDeclSyntax] {
        guard let _ = declaration.storedProperty else { return [] }

    }
}
```

05:01 Otherwise, we return an array containing the code we want to add. For this, we need to know the name of the property, because we have to use it in the getter and in the setter. The `storedProperty` helper returns the property's name as the first element of the tuple, so we can take it from there:

```swift
struct MyObservedPropertyMacro: AccessorMacro {
    static func expansion(of node: AttributeSyntax, providingAccessorsOf declaration: some DeclSyntaxProtocol, in context: some MacroExpansionContext) throws -> [AccessorDeclSyntax] {
        guard let (id, _) = declaration.storedProperty else { return [] }
        return [
            """
            get {
                _registrar.access(self, \\.\(id))
                return _\(id)
            }
            set {
                _registrar.willSet(self, \\.\(id))
                _\(id) = newValue
            }
            """
        ]
    }
}
```

Note that we have to escape the key path's backslash character in the string literal.

06:53 Then, we have to expose the new macro in the `providingMacros` variable of our plugin:

```swift
@main struct Plugin: CompilerPlugin {
    let providingMacros: [Macro.Type] = [
        MyObservableMacro.self,
        MyObservedPropertyMacro.self
    ]
}
```

07:10 And back in the main library target, we have to import the macro and create an attribute for it:

```swift
@attached(accessor)
macro MyObservedProperty() = #externalMacro(module: "MyObservationMacros", type: "MyObservedPropertyMacro")
```

## Using Macros

07:46 Our tests are now passing, so the macros must be working. We can take a look at the code they generated by expanding the macro. Sometimes, this expansion doesn't work, but restarting Xcode can help:

![](https://d2sazdeahkz1yk.cloudfront.net/images/365-1.png)

08:32 With the `@MyObservable` macro expanded, we see the inserted members and attributes. When we also expand the `@MyObservedProperty` macro, we can see the inserted getter and setter:

![](https://d2sazdeahkz1yk.cloudfront.net/images/365-2.png)

08:49 Going back to the folded version of the code, we can see that we were able to hide a lot of infrastructure in our macros:

```swift
@MyObservable final class Person {
    var name: String = "Tom"
    var age: Int = 25
}
```

09:00 Obviously, it doesn't make much sense to write a macro for a single example or a single use case, but when a company like Apple does it and it maintains the code generated by the macro, then it can save us from writing lots of code.

09:16 On the other hand, we also feel macros have the potential to introduce a lot of complexity. They hide code, and we work on a meta level to write them. As with every tool, we should watch out for overusing macros, or even underusing them. It may take some time to find the sweet spot.

## Conclusion

09:51 We've now implemented the essential part of the Observation framework. One missing part is the integration with SwiftUI, and another part is thread safety, but a clean integration with SwiftUI can only be done by Apple. It's possible to give it a try, but we'll always have to rely on some wrappers for it. For those interested, we demonstrated how we'd integrate this very library into SwiftUI in our [Q&A for Thinking in SwiftUI](https://www.youtube.com/watch?v=H4sSC7scvRw&t=1534s).
