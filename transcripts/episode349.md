00:06 Today, we'll work on the counterpart to encoding routes — namely, decoding routes. As a first step, we copy the first assertion about encoding, and we tweak it to test decoding the `"/home"` path back into the `.home` route:

```swift
final class CodableRoutingTests: XCTestCase {
    func testExample() throws {
        XCTAssertEqual(try encode(Route.home), "/home")
        XCTAssertEqual(try encode(Route.profile(5)), "/profile/5")
        XCTAssertEqual(try encode(Route.nested(.foo)), "/nested/foo")
        XCTAssertEqual(try encode(Route.nested(nil)), "/nested")

        XCTAssertEqual(try decode("/home"), Route.home)
    }
}
```

## RouteDecoder

00:40 We create a new file for our decoding code, and we write the signature of a throwing `decode` function, which takes a path and returns some `Decodable` type, `R`:

```swift
public func decode<R: Decodable>(_ path: String) throws -> R {

}
```

01:03 We also create an error type so that we can throw meaningful errors in some places rather than crashing with fatal errors:

```swift
struct RouteDecodingError: Error { }
```

01:17 In `decode`, we receive a path, like `"/home"`, and we want to split it into components. We expect this path to start with a slash, so we can start by checking that it does, and by throwing a `RouteDecodingError` if it doesn't:

```swift
public func decode<R: Decodable>(_ path: String) throws -> R {
    guard path.first == "/" else {
        throw RouteDecodingError()
    }

}
```

01:43 We then remove the leading slash, and we split the remainder into substrings separated by slashes. We map over the substrings to convert them into strings:

```swift
public func decode<R: Decodable>(_ path: String) throws -> R {
    guard path.first == "/" else {
        throw RouteDecodingError()
    }
    let components = path.dropFirst().split(separator: "/", omittingEmptySubsequences: false).map { String($0) }

}
```

02:18 Finally, we want to initialize an `R` value using a decoder:

```swift
public func decode<R: Decodable>(_ path: String) throws -> R {
    guard path.first == "/" else {
        throw RouteDecodingError()
    }
    let components = path.dropFirst().split(separator: "/", omittingEmptySubsequences: false).map { String($0) }
    let decoder = RouteDecoder()
    return try R.init(from: decoder)
}
```

02:48 Just like last time, we let the compiler fill in the stubs required by the `Decoder` protocol. We initialize the properties, and we add fatal errors in the methods:

```swift
struct RouteDecoder: Decoder {
    var codingPath: [CodingKey] = []
    var userInfo: [CodingUserInfoKey : Any] = [:]

    func container<Key>(keyedBy type: Key.Type) throws -> KeyedDecodingContainer<Key> where Key: CodingKey {
        fatalError()
    }

    func unkeyedContainer() throws -> UnkeyedDecodingContainer {
        fatalError()
    }

    func singleValueContainer() throws -> SingleValueDecodingContainer {
        fatalError()
    }
}
```

## Keyed Decoding Container

03:24 When we run the test, we hit the fatal error in the `container(keyedBy:)` method. The decoder calls this method when it wants a `KeyedDecodingContainer` for a given type. We construct a `KeyedDecodingContainer` by passing in a container of some type conforming to `KeyedDecodingContainerProtocol`. For this container type, we write a new struct called `RouteKDC`, and we give it a generic parameter for the coding key received in the `container(keyedBy:)` method:

```swift
struct RouteDecoder: Decoder {
    // ...

    func container<Key>(keyedBy type: Key.Type) throws -> KeyedDecodingContainer<Key> where Key: CodingKey {
        KeyedDecodingContainer(RouteKDC())
    }

    // ...
}

struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {

}
```

04:46 We let the compiler fill in the missing requirements again:

```swift
struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    var codingPath: [CodingKey] = []
    var allKeys: [Key] = []

    func contains(_ key: Key) -> Bool {
        fatalError()
    }

    func decodeNil(forKey key: Key) throws -> Bool {
        fatalError()
    }

    func decode(_ type: Bool.Type, forKey key: Key) throws -> Bool {
        fatalError()
    }

    func decode(_ type: String.Type, forKey key: Key) throws -> String {
        fatalError()
    }

    func decode(_ type: Double.Type, forKey key: Key) throws -> Double {
        fatalError()
    }

    func decode(_ type: Float.Type, forKey key: Key) throws -> Float {
        fatalError()
    }

    func decode(_ type: Int.Type, forKey key: Key) throws -> Int {
        fatalError()
    }

    func decode(_ type: Int8.Type, forKey key: Key) throws -> Int8 {
        fatalError()
    }

    func decode(_ type: Int16.Type, forKey key: Key) throws -> Int16 {
        fatalError()
    }

    func decode(_ type: Int32.Type, forKey key: Key) throws -> Int32 {
        fatalError()
    }

    func decode(_ type: Int64.Type, forKey key: Key) throws -> Int64 {
        fatalError()
    }

    func decode(_ type: UInt.Type, forKey key: Key) throws -> UInt {
        fatalError()
    }

    func decode(_ type: UInt8.Type, forKey key: Key) throws -> UInt8 {
        fatalError()
    }

    func decode(_ type: UInt16.Type, forKey key: Key) throws -> UInt16 {
        fatalError()
    }

    func decode(_ type: UInt32.Type, forKey key: Key) throws -> UInt32 {
        fatalError()
    }

    func decode(_ type: UInt64.Type, forKey key: Key) throws -> UInt64 {
        fatalError()
    }

    func decode<T>(_ type: T.Type, forKey key: Key) throws -> T where T : Decodable {
        fatalError()
    }

    func nestedContainer<NestedKey>(keyedBy type: NestedKey.Type, forKey key: Key) throws -> KeyedDecodingContainer<NestedKey> where NestedKey: CodingKey {
        fatalError()
    }

    func nestedUnkeyedContainer(forKey key: Key) throws -> UnkeyedDecodingContainer {
        fatalError()
    }

    func superDecoder() throws -> Decoder {
        fatalError()
    }

    func superDecoder(forKey key: Key) throws -> Decoder {
        fatalError()
    }
}
```

05:26 When we run the test, we don't crash on a fatal error. Instead, the test fails because it caught a type mismatch error: "Invalid number of keys found, expected one." This has something to do with the `allKeys` array being empty.

05:55 To start fixing this, we need to pass the components array from before into the `RouteDecoder`. And just like we did in the encoder, we wrap the array in a box to have a mutable piece of state that can be passed around:

```swift
public func decode<R: Decodable>(_ path: String) throws -> R {
    guard path.first == "/" else {
        throw RouteDecodingError()
    }
    let components = path.dropFirst().split(separator: "/", omittingEmptySubsequences: false).map { String($0) }
    let decoder = RouteDecoder(components: Box(components))
    return try R.init(from: decoder)
}

struct RouteDecoder: Decoder {
    var components: Box<[String]>
    // ...
}
```

07:03 We also need the components in the `RouteKDC` container, so we pass the box on when we construct the container:

```swift
struct RouteDecoder: Decoder {
    // ...
    func container<Key>(keyedBy type: Key.Type) throws -> KeyedDecodingContainer<Key> where Key: CodingKey {
        KeyedDecodingContainer(RouteKDC(components: components))
    }
    // ...
}

struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    var components: Box<[String]>
    // ...
}
```

07:30 And rather than just storing the components in `RouteKDC`, we should also add the first component to the `allKeys` array, because that's the key we're expecting to decode. So, we write an initializer in which we try turning the first component into a key. If this succeeds, we store it in `allKeys`, and we remove the first component:

```swift
struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    var components: Box<[String]>
    var codingPath: [CodingKey] = []
    var allKeys: [Key] = []

    init(components: Box<[String]>) {
        self.components = components
        if let c = components.value.first, let k = Key(stringValue: c) {
            self.components.value.removeFirst()
            allKeys = [k]
        }
    }

    // ...
}
```

10:42 If we can't construct a key from the first path component, `allKeys` will be empty, and that'll throw an error, as we saw before. This would be the case if our server gets a request for an unsupported path.

11:04 Let's rerun the test. We hit a new fatal error, this time in the `nestedContainer` method of `RouteKDC`. Here, we should create another `KeyedDecodingContainer` with a `RouteKDC`, specifying the requested `NestedKey` as the generic parameter of the `RouteKDC`:

```swift
struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    // ...

    func nestedContainer<NestedKey>(keyedBy type: NestedKey.Type, forKey key: Key) throws -> KeyedDecodingContainer<NestedKey> where NestedKey: CodingKey {
        KeyedDecodingContainer(RouteKDC<NestedKey>(components: components))
    }

    // ...
}
```

## Decoding Primitives

11:40 We give the test another try, and now it succeeds. So we can add a second assertion:

```swift
final class CodableRoutingTests: XCTestCase {
    func testExample() throws {
        XCTAssertEqual(try encode(Route.home), "/home")
        XCTAssertEqual(try encode(Route.profile(5)), "/profile/5")
        XCTAssertEqual(try encode(Route.nested(.foo)), "/nested/foo")
        XCTAssertEqual(try encode(Route.nested(nil)), "/nested")

        XCTAssertEqual(try decode("/home"), Route.home)
        XCTAssertEqual(try decode("/profile/5"), Route.profile(5))
    }
}
```

12:22 The decoding halts at the fatal error in the method that decodes an integer. We implement this method by taking the next component out of `components` and parsing an integer from it. If this succeeds, we return the integer. If it fails, we throw a `RouteDecodingError`:

```swift
struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    // ...

    func decode(_ type: Int.Type, forKey key: Key) throws -> Int {
        guard let f = components.value.first, let i = Int(f) else {
            throw RouteDecodingError()
        }
        return i
    }

    // ...
}
```

## Decoding Nested Routes

12:54 Next, we want to decode the nested route:

```swift
final class CodableRoutingTests: XCTestCase {
    func testExample() throws {
        XCTAssertEqual(try encode(Route.home), "/home")
        XCTAssertEqual(try encode(Route.profile(5)), "/profile/5")
        XCTAssertEqual(try encode(Route.nested(.foo)), "/nested/foo")
        XCTAssertEqual(try encode(Route.nested(nil)), "/nested")

        XCTAssertEqual(try decode("/home"), Route.home)
        XCTAssertEqual(try decode("/profile/5"), Route.profile(5))
        XCTAssertEqual(try decode("/nested/foo"), Route.nested(.foo))
//        XCTAssertEqual(try decode("/nested"), Route.nested(nil))
    }
}
```

13:13 We hit the fatal error in the method that's called to check whether or not a given key exists. When we print the key, we see a numbered placeholder for an associated value without a label — `_0`:

```swift
struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    // ...

    func contains(_ key: Key) -> Bool {
        fatalError()
    }

    // ...
}
```

13:24 The decoding container contains keys for all associated values, even if we don't explicitly specify labels for those values. And we probably didn't run into this error before because we've only tried decoding primitive values.

14:03 In the previous episode, we decided not to encode these auto-generated numbered keys. So here, we can check if the given key starts with an underscore and return `true` if it does. Perhaps there's more we need to do in this method, but this should be a good start:

```swift
struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    // ...

    func contains(_ key: Key) -> Bool {
        if key.stringValue.hasPrefix("_") {
            return true
        }
        return false
    }

    // ...
}
```

14:38 Next, the decoder asks whether or not it should decode a `nil` value. This is the case if the array of path components is empty:

```swift
struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    var components: Box<[String]>
    // ...

    func decodeNil(forKey key: Key) throws -> Bool {
        return components.value.isEmpty
    }

    // ...
}
```

15:08 The next fatal error is in the method that should decode a `Decodable` value — i.e. the recursive case. We get into this method because of the `.nested` route, which contains another `Decodable` value as its associated value — i.e. `NestedRoute`. We create a new `RouteDecoder` to decode this value:

```swift
struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    // ...

    func decode<T>(_ type: T.Type, forKey key: Key) throws -> T where T: Decodable {
        let decoder = RouteDecoder(components: components)
        return try T(from: decoder)
    }

    // ...
}
```

15:49 The test now succeeds — also when we add the final assertion, which tests the `.nested` route with a `nil` value:

```swift
final class CodableRoutingTests: XCTestCase {
    func testExample() throws {
        XCTAssertEqual(try encode(Route.home), "/home")
        XCTAssertEqual(try encode(Route.profile(5)), "/profile/5")
        XCTAssertEqual(try encode(Route.nested(.foo)), "/nested/foo")
        XCTAssertEqual(try encode(Route.nested(nil)), "/nested")

        XCTAssertEqual(try decode("/home"), Route.home)
        XCTAssertEqual(try decode("/profile/5"), Route.profile(5))
        XCTAssertEqual(try decode("/nested/foo"), Route.nested(.foo))
        XCTAssertEqual(try decode("/nested"), Route.nested(nil))
    }
}
```

16:12 Using the `decodeNil` method, the decoder probes the input to figure out whether it should try decoding a nested value. If we return `true`, it knows there's no nested value, but if we return `false`, it proceeds to ask us to decode a `NestedRoute`.

## Conclusion

16:52 We can now build almost any route we want. We still need to support string routes, UUID routes, and other primitives, but those should be very simple to add. 

17:05 If we want to decode a user route with a UUID as the associated value, we can either rely on UUID's own `Codable` implementation, or — and this is what `JSONDecoder` does — add a specialized branch in the recursive `decode` method, something like the following:

```swift
struct RouteKDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    // ...

    func decode<T>(_ type: T.Type, forKey key: Key) throws -> T where T: Decodable {
        if type == UUID.self {
            // Parse UUID from components
        }
        let decoder = RouteDecoder(components: components)
        return try T(from: decoder)
    }

    // ...
}
```

17:57 If needed, we could also build options into our encoder and decoder. `JSONEncoder` and `JSONDecoder`, for example, provide an option to work with snake-cased keys instead of the default camel-cased style.

18:39 Another option could determine whether or not to encode labels we add to associated values, e.g. `case profile(id: Int)`.

18:52 To summarize, the basic principle of encoding and decoding routes works. It's now just a matter of filling in the missing pieces.
