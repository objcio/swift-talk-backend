00:06 We're excited about WWDC happening next week, especially since we already know what's likely to change in Swift. Drawing inspiration from [Ole](https://oleb.net)'s [playground](https://github.com/ole/whats-new-in-swift-4), we'll discuss some new features of Swift 4 that'll allow us to delete some code we wrote in past episodes.

## Dictionary's Default Subscript

01:34 In the [Growing Trees with Classes and Structs](https://talk.objc.io/episodes/S01E14-growing-trees-with-classes-and-structs) episode, we wrote a dictionary subscript that returns a default value in case the requested key isn't found. Here we'll recreate that example (making use of the fact that `String` will be a `Collection` of characters again):

```swift
var str = "hello"

var frequencies: [Character:Int] = [:]
for c in str {
    let existing = frequencies[c] ?? 0
    frequencies[c] = existing + 1
}
print(frequencies) // ["e": 1, "o": 1, "l": 2, "h": 1]
```

03:34 We incremented the character's count in two lines there. If we were to try to assign directly using the optional operator, it would never happen because the starting value is always `nil`:

```swift
for c in str {
    frequencies[c]? += 1
}
```

04:06 For this reason, we wrote an extra subscript that takes a key, along with an alternative value that's returned if the key isn't present:

```swift
extension Dictionary {
    subscript(key: Key, or other: Value) -> Value {
        get {
            return self[key] ?? other
        }
        set {
            self[key] = newValue
        }
    }
}

var frequencies: [Character:Int] = [:]
for c in str {
    frequencies[c, or: 0] += 1
}
```

05:31 This custom subscript felt a bit awkward when we wrote it, but as it turns out, we can delete our extension and use Swift 4's subscript with a `default` value:

```swift
var frequencies: [Character:Int] = [:]
for c in str {
    frequencies[c, default: 0] += 1
}
```

## Class and Subtypes

05:59 In the [Combined Class and Protocol Requirements](https://talk.objc.io/episodes/S01E46-combined-class-and-protocol-requirements) episode, we wanted to declare a property as a `UIView` conforming to a `HeaderView` protocol. We ended up writing a wrapper that stored the same object in two properties, making the functionality of the two interfaces accessible separately:

```swift
protocol HeaderView {
    func setTitle(_ string: String)
}

final class Header {
    let proto: HeaderView
    let view: UIView

    init<V: UIView>(headerView: V) where V: HeaderView {
        self.proto = headerView
        self.view = headerView
    }
}

class ParallaxView: UIView {
    let headerView: Header

    init(frame: CGRect, headerView: Header) {
        // ...
        addSubview(headerView.view)
        headerView.proto.setTitle("Hello")
    }
    
    // ...
}
```

06:46 Here we can delete some code again. We get rid of the wrapper, because in Swift 4 it's possible to declare a property with both a class and a protocol using a single ampersand:

```swift
let headerView: UIView & HeaderView
```

07:11 This allows us to use both aspects of the property directly:

```swift
addSubview(headerView)
headerView.setTitle("Hello")
```

07:52 We think the option to combine classes and protocols in this way is really cool and it'll be very useful.

## Generic Subscripts

08:07 We've also talked about [accessing untyped JSON dictionaries](https://talk.objc.io/episodes/S01E31-mutating-untyped-dictionaries) and our [PostgreSQL implementation](https://talk.objc.io/episodes/S01E50-server-side-swift-interfacing-with-postgresql-part-2). In both cases, we could've really used generic subscripts. Let's look at the latter example again.

08:26 All results from PostgreSQL are returned as strings. We use a protocol, `PostgresType`, to declare that we can parse a PostgreSQL string into another type, like an `Int` or a `Bool`:

```swift
protocol PostgresType {
    init(postgresString: String)
}

extension Int: PostgresType {
    init(postgresString: String) {
        self = Int(postgresString)!
    }
}

extension Bool: PostgresType {
    init(postgresString: String) {
        switch postgresString {
        case "t": self = true
        case "f": self = false
        default: fatalError()
        }
    }
}
```

08:49 In `PostgresResult`, which is a wrapper around an array of strings, we use a different subscript for each type we want to get out of the result:

```swift
struct PostgresResult {
    let result: [String]
    
    subscript(index: Int) -> String {
        return result[index]
    }
    
    subscript(index: Int) -> Int {
        return Int(postgresString: result[index])
    }
    
    subscript(index: Int) -> Bool {
        return Bool(postgresString: result[index])
    }
}
```

09:11 We have to write a subscript per type, even though the bodies of the subscripts are nearly the same as one another.

09:38 In Swift 4, we can use generic subscripts:

```swift
subscript<T: PostgresType>(index: Int) -> T {
    return T(postgresString: result[index])
}
```

10:22 After we make `String` conform to `PostgresType` as well, we only need the generic subscript in `PostgresResult`:

```swift
extension String: PostgresType {
    init(postgresString: String) {
        self = postgresString
    }
}

struct PostgresResult {
    let result: [String]
    
    subscript<T: PostgresType>(index: Int) -> T {
        return T(postgresString: result[index])
    }
}
```

10:52 We didn't just delete code here; we also added some to make the subscript work with strings. However, it's still a clear win, because there are many other types in PostgreSQL for which we can now use our generic subscript instead of writing a dedicated subscript for each type.

11:15 A lot more exciting new features are coming, which we'll probably dive into in other episodes. We wish everyone fun with WWDC and we'll see you next week.