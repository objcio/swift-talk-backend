00:06 In the previous episode about our structural programming library, we did the hard work of writing a macro that can generate a structural representation of a model struct. Today, we'll reap the rewards of having done so and write another generic function on top of that representation.

00:26 In the very first episode of this series, we hand-typed the `from` and `to` conversions for our struct, and we used them to generate SwiftUI views to show the model's structure and its values. Now we can go a bit further and generate a form so that we can edit the model.

## Edit

01:09 We write our new algorithm as a protocol. The `Edit` protocol specifies an `edit` function that takes a binding to the conforming type and returns a view to edit the value:

```swift
public protocol Edit {
    associatedtype E: View

    @ViewBuilder
    func edit(_ binding: Binding<Self>) -> E
}
```

01:48 Earlier, we tried naming the generic type parameter of the returned view `V`, but this caused a problem for types conforming to both `Edit` and `ToView`, because the `V` type clashed with the associated type of the same name of the `ToView` protocol. That's why we switched to `E`, short for editor.

02:03 We can make our `Struct` type conditionally conform to `Edit` if its `Properties` type is also editable. For some reason, we have to restart Xcode to get the autocompletion back:

```swift
extension Struct: Edit where Properties: Edit {
    public func edit(_ binding: Binding<Struct<Properties>>) -> some View {
        properties.edit(binding.properties)
    }
}
```

02:42 Defining an editor for an `Empty` field is also pretty easy:

```swift
extension Empty: Edit {
    public func edit(_ binding: Binding<Empty>) -> some View {
        EmptyView()
    }
}
```

02:55 For a linked `List`, we want to edit the head and the tail. That means both type parameters need to conform to `Edit` as well:

```swift
extension List: Edit where Head: Edit, Tail: Edit {
    public func edit(_ binding: Binding<List<Head, Tail>>) -> some View {
        head.edit(binding.head)
        tail.edit(binding.tail)
    }
}
```

03:37 And a `Property` type can conform to `Edit` as long as its `Value` type conforms:

```swift
extension Property: Edit where Value: Edit {
    public func edit(_ binding: Binding<Property<Value>>) -> some View {
        value.edit(binding.value)
    }
}
```

04:07 At this level — in the `Property` extension — we have access to the name of the property, so we could also construct an `HStack` containing the name and the editor. But rather than hardcoding this layout, we'd prefer to make use of the title parameter offered by most editor views of primitive values. For a string property, for example, we'll pass the property's title to a `TextField`. And for a `Date`, we'll pass the title to a `DatePicker`. So, perhaps it makes sense to use a more specific kind of `edit` method for primitive types.

05:04 We write another protocol — `EditPrimitive` — with the same requirements as `Edit`, except for the `edit` method, which takes an additional parameter for the title:

```swift
public protocol EditPrimitive {
    associatedtype E: View

    func edit(title: LocalizedStringKey, _ binding: Binding<Self>) -> E
}
```

06:06 Now we can conform `String`, `Bool`, and `Date` to `EditPrimitive`, and return a `TextField`, a `Toggle`, and a `DatePicker` as the respective editor views:

```swift
extension String: EditPrimitive {
    public func edit(title: LocalizedStringKey, _ binding: Binding<String>) -> some View {
        TextField(title, text: binding)
    }
}

extension Bool: EditPrimitive {
    public func edit(title: LocalizedStringKey, _ binding: Binding<Bool>) -> some View {
        Toggle(title, isOn: binding)
    }
}

extension Date: EditPrimitive {
    public func edit(title: LocalizedStringKey, _ binding: Binding<Date>) -> some View {
        DatePicker(title, selection: binding)
    }
}
```

07:07 We change the `Edit` conformance of `Property` to depend on the underlying `Value` type conforming to `EditPrimitive`, and we pass the property's `name` on as the title for the editor:

```swift
extension Property: Edit where Value: EditPrimitive {
    public func edit(_ binding: Binding<Property<Value>>) -> some View {
        value.edit(title: .init(name), binding.value)
    }
}
```

## Editing Book

07:59 Let's see how we can use all of the above. In `ContentView`, we want to call `edit` on the structural representation of `book`, but we need a binding to that representation. We can't construct a binding by calling `$book.to`, since `to` is a read-only computed property:

```swift
import SwiftUI
import Structural

var initial = Book(title: "Thinking in SwiftUI", published: .now, authors: "Florian and Chris", updated: true)

struct ContentView: View {
    @State private var book = initial

    var body: some View {
        book.to.edit(...)
            .padding()
    }
}
```

10:04 As an intermediate solution, we can write a computed property with both a getter and a setter. This isn't very pretty, and we can fix it later, but now we can derive a binding from the `structure` property:

```swift
extension Book {
    var structure: Structure {
        get { to }
        set { self = .from(newValue) }
    }
}

struct ContentView: View {
    @State private var book = initial

    var body: some View {
        book.to.edit($book.structure)
            .padding()
    }
}
```

10:38 When we wrap the editor view in a `VStack` together with the `book.to.view` debug view from before, we instantly see our edits of the model:

![](https://d2sazdeahkz1yk.cloudfront.net/images/380-1.png)

11:06 And thanks to the macro, everything keeps working when we add more properties to `Book`. However, we can only add properties of the types we already conformed to `EditPrimitive`, so if we wanted to add an `Int` property, we'd also have to add a new conformance.

## Structural Protocol

11:41 But let's first clean up our code a bit, because we don't like having to add the `structure` property to create a binding, nor do we like having to write `book.to` everywhere. We can get rid of both these things by creating a protocol that describes the `from` and `to` properties:

```swift
public protocol Structural {
    associatedtype Structure
    var to: Structure { get }
    static func from(_ s: Structure) -> Self
}
```

12:24 `Book` conforms to this protocol:

```swift
extension Book: Structural { }
```

13:06 Now we can move the `structure` property into the library and create a public method that constructs an editor for any structure conforming to `Edit`:

```swift
extension Structural {
    var structure: Structure {
        get { to }
        set { self = .from(newValue) }
    }
}

extension Structural where Structure: Edit {
    public func edit(_ binding: Binding<Self>) -> some View {
        to.edit(binding.structure)
    }
}
```

14:14 In our app code, we can now simply call `book.edit`:

```swift
struct ContentView: View {
    @State private var book = initial

    var body: some View {
        VStack {
            book.to.view
            book.edit($book)
        }
        .padding()
    }
}
```

14:21 We can do the same for the read-only view by extending `Structural` with a `view` property if the structural representation conforms to `ToView`:

```swift
extension Structural where Structure: ToView {
    public var view: some View {
        to.view
    }
}
```

14:46 Now we get the conformance to `ToView` for free if the model type conforms to `Structural`. And to improve the look, we can wrap the editor in a `Form`:

```swift
struct ContentView: View {
    @State private var book = initial

    var body: some View {
        VStack {
            book.view
            Form {
                book.edit($book)
            }
        }
        .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/380-2.png)

16:26 Since the macro already does everything to meet the requirements of the `Structural` protocol, it makes sense to have the conformance extension generated as well. So, in addition to being a `MemberMacro`, our macro should also become an `ExtensionMacro`:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    public static func expansion(of node: AttributeSyntax, attachedTo declaration: some DeclGroupSyntax, providingExtensionsOf type: some TypeSyntaxProtocol, conformingTo protocols: [TypeSyntax], in context: some MacroExpansionContext) throws -> [ExtensionDeclSyntax] {
        

    }

    // ...
}
```

17:15 To implement the `expansion` method for extensions, we create a `DeclSyntax` with the code for the extension, and we cast it to `ExtensionDeclSyntax`, which is the type we're expected to return. For the name of the type, we call `trimmed` to remove any trivia, e.g. whitespace, that may appear around the type in the source code:

```swift
public struct StructuralMacro: MemberMacro, ExtensionMacro {
    public static func expansion(of node: AttributeSyntax, attachedTo declaration: some DeclGroupSyntax, providingExtensionsOf type: some TypeSyntaxProtocol, conformingTo protocols: [TypeSyntax], in context: some MacroExpansionContext) throws -> [ExtensionDeclSyntax] {
        let decl: DeclSyntax = "extension \(type.trimmed): Structural {}"
        return [
            decl.as(ExtensionDeclSyntax.self)!
        ]
    }

    // ...
}
```

18:51 The reason we can't immediately construct an `ExtensionDeclSyntax` value is that that type doesn't support the interpolation we need to insert the trimmed type name into the code.

19:13 To make the extension macro work, we need to tell the compiler about the conformances added by the macro, similar to how we've specified the names of the inserted members:

```swift
@attached(member, names: named(Structure), named(to), named(from))
@attached(extension, conformances: Structural)
public macro Structural() = #externalMacro(module: "StructuralMacros", type: "StructuralMacro")
```

20:11 If we want to write a new struct, let's say to describe a book update, we can now generate a form for this type in less than a minute. First, we write the struct and we attach the macro to it:

```swift
@Structural
struct BookUpdate {
    var description: String
    var date: Date
}
```

20:44 And then, in `ContentView`, we store a value of the struct in a state property, and we add an editor to the view in one line:

```swift
struct ContentView: View {
    @State private var book = initial
    @State private var update = BookUpdate(description: "foo", date: .now)

    var body: some View {
        VStack {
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

21:20 What's not so nice about this code is that we have to call `book.edit` and `update.edit` and also pass in a binding to `book` and `update`. It feels redundant to use the same property twice, but we need to do it this way because we need both the structure and the value of each struct. We know we can't avoid using the `$book` binding, because we need to edit the value, but it could be interesting to find a way to call `edit` on the `Book` type instead of on the `book` value.
