00:06 Today we'll build support for additional data types into our XML decoder. We want to be able to parse URLs, dates, and arrays. By adding these types, we can replace some fatal errors we put in the code as placeholders with actual implementations of the decoder's methods.

## Decoding URLs

00:29 We've been decoding an `Account` struct from a sample XML response of Recurly, a backend we use for subscriptions. This XML sample has a URL that points to an endpoint with an account's subscriptions. We add this property to our `Account` struct so that we can try decoding a URL:

```swift
struct Account: Codable {
    enum State: String, Codable {
        case active, canceled
    }
    var state: State
    var email: String
    var company_name: String?
    var subscriptions: URL?
}
```

01:20 Now if we run the code, we expect a crash because we haven't implemented the decoding of URLs. However, instead of a crash, we get an error from the decoder saying it can't find a string property called `"relative"`. The default `Decodable` implementation of `URL` looks for this property, which obviously doesn't work because our XML sample represents a URL differently:

```
<subscriptions href="https://domain.recurly.com/v2/accounts/06a5313b-7972-48a9-a0a9-3d7d741afe44/subscriptions"/>
```

02:15 We have to customize the way our decoder decodes URLs, deviating from the `Decodable` implementation provided by the `URL` type.

02:55 The generic method `decode<T>(_:forKey:)` of the decoder's keyed container is called for any type, with the exception of the primitive types for which explicit decoding methods exist. Inside this generic method, we can check for special cases like whether we're trying to decode a `URL`:

```swift
final class RecurlyXMLDecoder: Decoder {
    // ...

    struct KDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
        // ...

        func decode<T>(_ type: T.Type, forKey key: Key) throws -> T where T : Decodable {
            let el = try child(for: key)
            if type == URL.self {
                 // ...
            } else {
                let decoder = RecurlyXMLDecoder(el)
                return try T(from: decoder)
            }
        }

        // ...
    }

    // ...
}
```

03:46 Here we can decode the `URL` following the specifics of the XML format: we verify that the element in question has an `href` attribute and that we can construct a valid URL from that attribute's string value. To return the `URL`, we cast it to the generic type `T` that the method needs to return — and we know that this cast succeeds because we already checked that `type == URL.self`:

```swift
func decode<T>(_ type: T.Type, forKey key: Key) throws -> T where T : Decodable {
    let el = try child(for: key)
    if type == URL.self {
        guard let href = el.attribute(forName: "href")?.stringValue else {
            throw DecodingError.dataCorruptedError(forKey: key, in: self, debugDescription: "Expected href attribute")
        }
        guard let url = URL(string: href) else {
            throw DecodingError.dataCorruptedError(forKey: key, in: self, debugDescription: "Malformed url: \(href)")
        }
        return url as! T
    } else {
        let decoder = RecurlyXMLDecoder(el)
        return try T(from: decoder)
    }
}
```

05:12 Running the code, we see that the `Account`, including its new URL property, is decoded successfully:

```swift
struct Account: Codable {
    enum State: String, Codable {
        case active, canceled
    }
    var state: State
    var email: String
    var company_name: String?
    var subscriptions: URL?
}

// ...

let document = try XMLDocument(xmlString: xml, options: [])
let root = document.rootElement()!
let decoder = RecurlyXMLDecoder(root)
let account = try Account(from: decoder)
print(account)

// Account(state: XMLDecoder.Account.State.active, email: "mail@floriankugler.com", company_name: nil, subscriptions: Optional(https://domain.recurly.com/v2/accounts/06a5313b-7972-48a9-a0a9-3d7d741afe44/subscriptions))
```

## Decoding Arrays

05:28 Up next, we want to start decoding arrays. We'll use a different XML sample — the response of the subscriptions endpoint, which has an array of subscription objects:

```
<?xml version="1.0" encoding="UTF-8"?>
<subscriptions type="array">
  <subscription href="https://domain.recurly.com/v2/subscriptions/46c6159c8780403c304b5b40f7b4cc7f">
    <state>active</state>
    <currency>USD</currency>
    <expires_at nil="nil"></expires_at>
    <updated_at type="datetime">2018-08-20T12:23:36Z</updated_at>
    <!-- ... -->
  </subscription>
  <subscription href="https://domain.recurly.com/v2/subscriptions/3a6866d2362f3a3ae47d404c5f98c674">
    <state>expired</state>
    <currency>USD</currency>
    <expires_at type="datetime">2018-08-20T12:23:13Z</expires_at>
    <updated_at type="datetime">2018-08-20T12:23:13Z</updated_at>
    <!-- ... -->
  </subscription>
</subscriptions>
```

06:24 We're not entirely sure if there's a standard way to encode arrays in XML, but this is how Recurly does it. 

Our first step to try decoding a subscription is to create a decodable struct:

```swift
struct Subscription: Codable {
    enum State: String, Codable {
        case active, expired
    }
    var state: State
    var currency: String
}
```

07:27 We wrap our test code in a function so that we can easily decode various XML samples:

```swift
func decodeXML<T: Codable>(_ str: String) throws -> T {
    let document = try XMLDocument(xmlString: str, options: [])
    let root = document.rootElement()!
    let decoder = RecurlyXMLDecoder(root)
    return try T(from: decoder)
}

let subs: [Subscription] = try decodeXML(subXml)
print(subs)
```

09:13 Running this, we crash right away because the `Array` type asks the decoder for an unkeyed decoding container in order to decode a list of elements, but we haven't yet implemented the method that provides this type of container.

09:49 We write a new struct that conforms to the `UnkeyedDecodingContainer` protocol, and we let the compiler generate its boilerplate code. The struct will hold an array of XML elements, and we implement the required `count`, `isAtEnd`, and `currentIndex` properties that are used to iterate through the array. For now, we put fatal errors in all other methods so that we can compile and run the code:

```swift
final class RecurlyXMLDecoder: Decoder {
    // ...

    struct UDC: UnkeyedDecodingContainer {
        let elements: [XMLElement]
        init(_ elements: [XMLElement]) {
            self.elements = elements
        }
        var codingPath: [CodingKey] = []
        
        var count: Int? {
            return elements.count
        }
        
        var isAtEnd: Bool {
            return currentIndex >= elements.count
        }
        
        var currentIndex: Int = 0

        
        mutating func decodeNil() throws -> Bool {
            fatalError("TODO")
        }

        // ...
    }

    // ...
}
```

11:49 Now we can create an unkeyed container when it's being asked for. For the list of elements, we pass in the decoder's element's child nodes — but just the ones that are of type `XMLElement`:

```swift
final class RecurlyXMLDecoder: Decoder {
    // ...

    func unkeyedContainer() throws -> UnkeyedDecodingContainer {
        let children = (element.children ?? []).compactMap { $0 as? XMLElement }
        return UDC(children)
    }

    
    struct UDC: UnkeyedDecodingContainer {
        let elements: [XMLElement]
        init(_ elements: [XMLElement]) {
            self.elements = elements
        }
        // ...
    }

    // ...
}
```

12:47 We run the code and we hit our next crash in the generic decoding method of the unkeyed container, `UDC`. We end up in this method because we're trying to decode the first `Subscription` of the array. 

Here we can forward the decoding to the decodable type itself. For this, we create a new decoder with the current element from the list, which we can find with `currentIndex`. This is also the place where we have to make sure to advance `currentIndex` by one:

```swift
struct UDC: UnkeyedDecodingContainer {
    // ...

    mutating func decode<T>(_ type: T.Type) throws -> T where T : Decodable {
        let element = elements[currentIndex]
        let decoder = RecurlyXMLDecoder(element)
        currentIndex += 1
        return try T(from: decoder)
    }

    // ...
}
```

14:35 Now when we run, we get a decoded array of subscriptions, so it works. That means we can move on to the next item on our to-do list: dates.

## Decoding Dates

15:01 In the sample XML, each subscription has some date properties, which are marked with the type `datetime`. The date value is formatted with the year, month, and day, then the letter T, followed by hours, minutes, and seconds, and finally the letter Z. The time follows the 24-hour format:

```
<subscription href="https://domain.recurly.com/v2/subscriptions/46c6159c8780403c304b5b40f7b4cc7f">
  <!-- ... -->
  <expires_at type="datetime">2018-08-20T12:23:13Z</expires_at>
  <!-- ... -->
</subscription>
```

15:25 If we add a date property to the `Subscription` struct and naively run the code, we crash because `Date` tries to decode a `Double` value by default, and we haven't implemented that method:

```swift
struct Subscription: Codable {
    enum State: String, Codable {
        case active, expired
    }
    var state: State
    var currency: String
    var expires_at: Date?
}
```

16:22 We don't want to decode a double, but rather parse a string, so we go back to the generic decoding method where we catch `URL`s, and we add a special decoding implementation for `Date`s:

```swift
final class RecurlyXMLDecoder: Decoder {
    // ...

    struct KDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
        // ...

       func decode<T>(_ type: T.Type, forKey key: Key) throws -> T where T : Decodable {
            let el = try child(for: key)
            if type == URL.self {
                // ...
            } else if type == Date.self {
                // todo
            } else {
                let decoder = RecurlyXMLDecoder(el)
                return try T(from: decoder)
            }
        }

        // ...
    }
    // ...
}
```

16:44 We decode a date by using a `DateFormatter` that's set up with the date format used by Recurly. If the date formatter can't create a date from element's string, it means the string is malformed and we have to throw an error:

```swift
func decode<T>(_ type: T.Type, forKey key: Key) throws -> T where T : Decodable {
    let el = try child(for: key)
    if type == URL.self {
        // ...
    } else if type == Date.self {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd'T'HH:mm:ss'Z'"
        guard let date = formatter.date(from: el.stringValue!) else { // TODO verify assumption
            throw DecodingError.dataCorruptedError(forKey: key, in: self, debugDescription: "Malformed date: \(el.stringValue!)")
        }
        return date as! T
    } else {
        let decoder = RecurlyXMLDecoder(el)
        return try T(from: decoder)
    }
}
```

19:29 With this in place, we can look for another date property in the XML and add it to the `Subscription` struct, and the decoding automatically works for that property as well:

```swift
struct Subscription: Codable {
    enum State: String, Codable {
        case active, expired
    }
    var state: State
    var currency: String
    var expires_at: Date?
    var current_period_started_at: Date?
}

let subs: [Subscription] = try decodeXML(subXml)
print(subs)

// [XMLDecoder.Subscription(state: XMLDecoder.Subscription.State.active, currency: "USD", expires_at: nil, current_period_started_at: Optional(2018-08-20 10:23:35 +0000)), XMLDecoder.Subscription(state: XMLDecoder.Subscription.State.expired, currency: "USD", expires_at: Optional(2018-08-20 10:23:13 +0000), current_period_started_at: Optional(2018-08-13 17:14:32 +0000))]
```

19:56 There's one thing we can still optimize. We're currently creating a date formatter for each date, but it's better to pull this formatter out and reuse it for each date:

```swift
extension DateFormatter {
    fileprivate static let isoDate: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd'T'HH:mm:ss'Z'"
        return formatter
    }()
}
```

```swift
func decode<T>(_ type: T.Type, forKey key: Key) throws -> T where T : Decodable {
    let el = try child(for: key)
    if type == URL.self {
        // ...
    } else if type == Date.self {
        guard let date = DateFormatter.isoDate.date(from: el.stringValue!) else { // TODO verify assumption
            throw DecodingError.dataCorruptedError(forKey: key, in: self, debugDescription: "Malformed date: \(el.stringValue)")
        }
        return date as! T
    } else {
        // ...
    }
}
```

## Conclusion

21:14 There are many more aspects of our decoder still left to implement, but it's a matter of repeating the same pattern we saw in these past couple of episodes. It's a lot of work to add support for all the value types we may encounter, but it's easy.

21:28 When we managed to run this code on Linux, we encountered an error because of problems with Foundation's XML implementation. But luckily this could be solved just by swapping out the XML library, which took very little work. The rest of the decoder kept working correctly because its usage of Foundation's `XMLDocument` API is just an implementation detail.
