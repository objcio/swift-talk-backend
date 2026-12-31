00:16 In this episode we originally wanted to talk about types and how they've helped us write better code. However, we soon realized we wanted to talk about more than just types. So instead, we're going to talk about interfaces.

00:36 Interfaces are a bit broader of a topic than types; they have to do with how you interact with code. For example, whether something is a value type or a reference type is also part of the interface.

00:49 In covering this, we'll review a number of things we've shown in previous episodes and look at them from the perspective of types and interfaces.

## Simple Code

00:59 Sometimes when people — especially non-programmers — ask us what we do, we tell them that the easy part of our job is making the computer do what we want. Once we know how to do that, the harder problem is writing the code in such a way that it's understandable later on. In order to do that, we have to write simple code and choose the right abstractions. This is where interfaces become very important.

01:36 Having understandable code is important in order to be able to write more powerful and complex software. If you can't understand your code from last week or last month, then you won't get very far.

01:59 Almost every programming community has a strong focus on interfaces. In the Ruby world, test-driven development (TDD) has been very important. People use TDD to tease out the right interface for their code; if it's easy to test the code, then the interface is probably simple. In the Clojure community, there's [clojure.spec](http://clojure.org/about/spec), which focuses on describing the interface of code. In Swift, types allow us to describe an interface very precisely. Not everything is describable using types or value types alone, but they can help a lot.

## Arrays

02:35 Let's say we decide to write our own array type with two methods: `append` and `removeLast`. In a language other than Swift, we might be using `Any` as the type of the elements — similar to `NSArray` — or arrays in languages such as Ruby and JavaScript:

```swift
class MyArray {
    func append(element: Any) {
      // ...
    }
    func removeLast() -> Any {
      // ...
    }
}
```

03:17 Now we could start writing the implementation. However, if we use generics instead of `Any`, the interface becomes a lot more precise. By making `MyArray` generic over `Element`, we can change `append` to only take `Element` values, and `removeLast` will always return a value of type `Element`. But although this interface is way more precise, it doesn't necessarily influence the implementation. You might have exactly the same implementation when using `Any`, but with generics, the type is a lot clearer; if you have an `Int` array, you know `append` will only take `Int`s, and `removeLast` will always return an `Int`:

```swift
class MyArray<Element> {
    func append(element: Element) {
      // ...
    }
    func removeLast() -> Element {
      // ...
    }
}
```

04:09 Without changing the implementation, we've made the interface more exact. We leverage the power of Swift's type checker as an additional tool, which helps us write more precise and less error-prone code. 

04:43 We still can make our interface more exact than what we wrote above: by using Swift's `Optional` type, we signal that `removeLast` might return `nil` if the array is empty. This is all checked by the compiler: if you call `removeLast`, you know that you have to deal with the `nil` case. In the end, the implementation might be the same if you rewrote this in Ruby, but being explicit about optionals is a lot more rigorous. For example, you can't append a `nil` value:

```swift
class MyArray<Element> {
    // ...
    func removeLast() -> Element? {
      // ...
    }
}
```

05:22 Making the return type optional not only makes the behavior clearer for the consumer of the API, but also for yourself when implementing this method. Once you have the signature defined precisely, you already have more information that guides your implementation with the help of the type checker. Because of the optional result type, you have to deal explicitly with the case of an empty array. Without the optional type, you might forget about the case where you're dealing with an empty array.

06:02 Another interesting possibility is that we could've created a `StringArray` without any generic code in there. However, this allows the `StringArray` to also know about `String`s, and you don't really know what's going to happen to your values because there might be some very smart implementation details in there. With a generic array, the implementation needs to be simple because it doesn't know anything about the type of the elements. A surprising side effect of writing generic code is that you often end up with simpler code.

## Generic Table View Controllers

07:05 A good example of generics guiding us toward a more simple implementation is the [generic table view controller](/episodes/S01E06-generic-table-view-controllers) we wrote in episode #6. There you can see that we had to simplify the implementation, compared to the non-generic controller, just because we don't know what kind of items we're working with specifically. For example, when implementing the `tableView(_:cellForRowAt:)` method, you can simply configure the cell with a non-generic table view controller. However, in the generic version, we don't know how to configure the cell anymore.

07:49 In order to solve that, we have to pass in the cell configuration from the outside. This is a nice side effect of making things generic: it separates code that's domain-specific from code that's not specific to the details of your application. This happens very naturally.

08:15 If we look at `tableView(_:didSelectRowAt:)`, traditionally we'd push another view controller onto a navigation controller. However, because the table view controller is generic, we don't really know what to do anymore, so we have to configure this behavior from the outside. By configuring a `didSelect` callback from the outside, we were forced to rethink our architecture. We realized that you can create these very "stupid" view controllers and have another object that connects them. The view controllers themselves don't need to know about their environment, e.g. whether they're in a navigation stack or not.

09:30 Introducing generics into your code often has the effect that it makes you rethink the boundaries of your types and the proper interfaces between them. This is similar to the promise that's often associated with test-driven development.

## Boundaries

09:50 Another example of boundary setting is the networking code from [episode #1](/episodes/S01E01-networking) and [episode #8](/episodes/S01E08-networking-post-requests), in which we have a `Resource` struct:

```swift
struct Resource<A> {
    let url: URL
    let parse: (Data) -> A?
}
```

10:09 We got to the `Resource` struct by taking the `load` method from the `Webservice` class, which took three parameters: the URL, a parse function, and a callback. We decided to bundle up the URL and the parse function and put them into the struct. It's a clear boundary: we don't put the callback in the struct because the callback contains domain-specific knowledge. This makes the `Resource` struct independent of the rest of the application.

If you imagine it visually, the `Resource` structs are very much at the outside of your application. They describe some server endpoints, and they don't have anything to do with the app itself. By including the callback, you'd move it more toward the center of your app. Suddenly, it would know about things that occur in your app.

## Wrapper Types

11:07 Another case where types really helped us is when we created the `rotated(by:)` method in the previous episode about [protocols and class hierarchies](/episodes/S01E29-protocols-class-hierarchies). Using a `CGFloat` for the angle parameter isn't very precise; you don't know if the parameter should be specified in radians, degrees, or something completely different. We'd have to provide documentation for that:

```swift
extension Shape {
    func rotated(by angle: CGFloat) -> Shape {
        return TransformedShape(original: self, transform: CGAffineTransform(rotationAngle: angle))
    }
}
```

11:55 We can make our interface more precise. For example, we can define a struct, `Radians`, with a single `value` property, and we can change the interface of `rotate(by:)` to take a value of type `Radians`. This way, you move something from the documentation to the signature of the method. If you call the method, you're forced to provide a value of type `Radians`. That doesn't make it impossible to provide a value of the wrong unit, but at least it makes the intent very explicit:

```swift
struct Radians {
    var value: CGFloat
}

extension Shape {
    func rotated(by angle: Radians) -> Shape {
        return TransformedShape(original: self, transform: CGAffineTransform(rotationAngle: angle.value))
    }
}
```

12:45 Alternatively, we could've solved this with the new [Measurements](https://developer.apple.com/reference/foundation/nsmeasurement) API. The effect would be similar: it makes the parameter unambiguous.

Creating more precise types is a powerful technique: the `Radians` struct is a zero-cost abstraction. Once it gets compiled, only the `CGFloat` gets passed on. However, the type checker does know the difference, and it will help us pass in the right type.

## Conclusion

13:42 Next to actually writing the implementation, there's an entirely separate world that's about describing your interfaces, and it has large consequences throughout your app. In a way, this doesn't really match up with a classical definition of what programming is: telling the computer what to do.

14:27 We find that designing the types first can really help us build things. Once we know more about a method's types, which parameters are optional, which parts are generic, and so on, it often helps us get the implementation right.

14:55 However, the type checker isn't always helpful for everybody. When transitioning from Objective-C to Swift, a lot of people had the experience of constantly fighting with the type checker, e.g. with optionals. It takes some time until you learn to deal with it, and then at some point, it becomes a very useful tool that helps you write better code.