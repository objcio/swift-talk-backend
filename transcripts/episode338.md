00:06 Today, we'll take another look at our attributed string builder. We've defined the `AttributedStringCovertible` protocol with a method that returns an attributed string, which means we have to decide how to concatenate components into a single string within the builder. However, we want to do this in different ways, depending on the context. 

We could create a builder for each type of separator, but we think it's better to pull the concatenating logic out and keep working with a single builder type.

## Returning an Array

01:06 So basically, we have to change the return type of the `attributedString` method to an array of attributed strings. After that, we'll let the compiler guide us in updating the rest of the code:

```swift
protocol AttributedStringConvertible {
    func attributedString(environment: Environment) -> [NSAttributedString]
}
```

01:35 The conformances of `String` and `AttributedString` are easy to fix — we just wrap the result in an array:

```swift
extension String: AttributedStringConvertible {
    func attributedString(environment: Environment) -> [NSAttributedString] {
        [NSAttributedString(string: self, attributes: environment.attributes)]
    }
}

extension AttributedString: AttributedStringConvertible {
    func attributedString(environment: Environment) -> [NSAttributedString] {
        [NSAttributedString(self)]
    }
}
```

02:01 We update the `Build` struct's closure to also return an array of strings:

```swift
struct Build: AttributedStringConvertible {
    var build: (Environment) -> [NSAttributedString]

    func attributedString(environment: Environment) -> [NSAttributedString] {
        build(environment)
    }
}
```

02:24 In the `buildBlock` method of `AttributedStringBuilder`, we no longer want to concatenate components into a single string. Instead, we want to `flatMap` the components into attributed strings. We return the resulting flattened array:

```swift
@resultBuilder
struct AttributedStringBuilder {
    static func buildBlock(_ components: AttributedStringConvertible...) -> some AttributedStringConvertible {
        Build { environment in
            components.flatMap { 
                $0.attributedString(environment: environment)
            }
        }
    }

    // ...
}
```

03:28 In the `buildOptional` method, we now return an empty array — instead of an empty string — if the optional component is `nil`:

```swift
@resultBuilder
struct AttributedStringBuilder {
    // ...

    static func buildOptional<C: AttributedStringConvertible>(_ component: C?) -> some AttributedStringConvertible {
        Build { environment in
            component?.attributedString(environment: environment) ?? []
        }
    }
}
```

## Joining Elements

04:07 We get an array of attributed strings from running the `example` variable, and we need to join these strings. The question is, where do we want to define the logic of how the strings should be joined? We ultimately want to call something like `.joined()` on an `AttributedStringConvertible`, which would construct a wrapper, like a `Joined` or `Lines` struct. In turn, this struct would conform to `AttributedStringConvertible` as well.

05:19 So let's write the `Lines` struct, which is a wrapper around another `AttributedStringConvertible`. It takes the array of attributed strings from this wrapped value and joins them together by appending the strings to an `NSMutableAttributedString`. After the first string, we append a newline separator before each subsequent string. We make sure to use the attributes from the environment for the separators as well:

```swift
struct Lines<Content: AttributedStringConvertible>: AttributedStringConvertible {
    var content: Content
    
    func attributedString(environment: Environment) -> [NSAttributedString] {
        let pieces = content.attributedString(environment: environment)
        guard let f = pieces.first else { return [] }
        let result = NSMutableAttributedString(attributedString: f)
        for piece in pieces.dropFirst() {
            result.append(.init(string: "\n", attributes: environment.attributes))
            result.append(piece)
        }
        return [result]
    }
}
```

08:23 We wrap the `example` value in a `Lines` struct, and we call `attributedString` on it. We know the returned array contains a single, joined string, so we subscript to take the first element out of the array:

```swift
struct DebugPreview: PreviewProvider {
    static var previews: some View {
        let attStr = Lines(content: example)
            .attributedString(environment: .init(attributes: sampleAttributes))[0]
        Text(AttributedString(attStr))
    }
}
```

09:38 The subscripting isn't very pretty though. Let's improve the interface of `Lines` to get rid of it. We add a method, `single`, which performs the joining logic. We then use the result from this method in the implementation of `attributedString`:

```swift
struct Lines<Content: AttributedStringConvertible>: AttributedStringConvertible {
    var content: Content
    
    func attributedString(environment: Environment) -> [NSAttributedString] {
        [single(environment: environment)]
    }
    
    func single(environment: Environment) -> NSAttributedString {
        let pieces = content.attributedString(environment: environment)
        guard let f = pieces.first else { return .init() }
        let result = NSMutableAttributedString(attributedString: f)
        for piece in pieces.dropFirst() {
            result.append(.init(string: "\n", attributes: environment.attributes))
            result.append(piece)
        }
        return result
    }
}

// ...

struct DebugPreview: PreviewProvider {
    static var previews: some View {
        let attStr = Lines(content: example)
            .single(environment: .init(attributes: sampleAttributes))
        Text(AttributedString(attStr))
    }
}
```

10:33 Another improvement is marking the `content` property with `@AttributedStringBuilder`. Turning the property into a builder allows us to use a SwiftUI-like syntax to construct a `Lines` value:

```swift
struct Lines<Content: AttributedStringConvertible>: AttributedStringConvertible {
    @AttributedStringBuilder var content: Content
    
    // ...
}

// ...

struct DebugPreview: PreviewProvider {
    static var previews: some View {
        let attStr = Lines {
            example
        }
        .single(environment: .init(attributes: sampleAttributes))
        Text(AttributedString(attStr))
    }
}
```

## Improved API

10:59 In the end, we want to call `.joined()` on an `AttributedStringConvertible` to abstract away the `Lines` wrapper. But `joined` will again return an `AttributedStringConvertible`, so we'll also need a `run` method to end up with a single attributed string:

```swift
struct DebugPreview: PreviewProvider {
    static var previews: some View {
        let attStr = example
            .joined()
            .run(environment: .init(attributes: sampleAttributes))
        Text(AttributedString(attStr))
    }
}
```

12:21 We can make the `Lines` wrapper more general-purpose by renaming it to `Joined`, and by adding a separator property so that we can decide from the outside how strings are joined. The default separator can still be a newline character:

```swift
struct Joined<Content: AttributedStringConvertible>: AttributedStringConvertible {
    @AttributedStringBuilder var content: Content
    var separator: AttributedStringConvertible = "\n"

    // ...
}
```

12:57 Because the separator is defined as an `AttributedStringConvertible`, it'll pick up any custom attributes defined on the environment. But this also means it returns an array of strings, so when appending the separator, we need to loop over its components and append each of them:

```swift
struct Joined<Content: AttributedStringConvertible>: AttributedStringConvertible {
    @AttributedStringBuilder var content: Content
    var separator: AttributedStringConvertible = "\n"

    func attributedString(environment: Environment) -> [NSAttributedString] {
        [single(environment: environment)]
    }

    func single(environment: Environment) -> NSAttributedString {
        let pieces = content.attributedString(environment: environment)
        guard let f = pieces.first else { return .init() }
        let result = NSMutableAttributedString(attributedString: f)
        let sep = separator.attributedString(environment: environment)
        for piece in pieces.dropFirst() {
            for sepPiece in sep {
                result.append(sepPiece)
            }
            result.append(piece)
        }
        return result
    }
}
```

14:15 We extend `AttributedStringConvertible` with a `joined` method, which wraps it in a `Joined`:

```swift
extension AttributedStringConvertible {
    func joined(separator: AttributedStringConvertible = "\n") -> some AttributedStringConvertible {
        Joined(content: {
            self
        }, separator: separator)
    }
}
```

15:40 It makes sense to swap the order of the properties so that the builder closure becomes the last argument, allowing it to be written as a trailing closure:

```swift
struct Joined<Content: AttributedStringConvertible>: AttributedStringConvertible {
    var separator: AttributedStringConvertible = "\n"
    @AttributedStringBuilder var content: Content

    // ...
}

extension AttributedStringConvertible {
    func joined(separator: AttributedStringConvertible = "\n") -> some AttributedStringConvertible {
        Joined(separator: separator, content: {
            self
        })
    }
}
```

16:16 Finally, we need to implement the `run` method, which converts the `AttributedStringConvertible` into an `NSAttributedString`. We reuse the `Joined` wrapper, and we call its `single` method to get a single string out:

```swift
extension AttributedStringConvertible {
    func run(environment: Environment) -> NSAttributedString {
        Joined(separator: "", content: {
            self
        }).single(environment: environment)
    }
}
```

17:36 The example now works again, and we have the flexibility of choosing any separator. Instead of using a newline character as the separator, we can also use a Markdown string, an image, or anything else conforming to `AttributedStringConvertible`.

18:53 Next, we want to be able to call `bold()` on a string and have similar methods for all attributes. It'd also be nice to add Swift syntax highlighting. Let's take a look at these things next time.
