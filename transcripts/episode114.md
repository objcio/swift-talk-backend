00:06 Today we'll look at reflection in Swift. We're currently rewriting our Swift Talk backend — changing it from Ruby to Swift — both for practical reasons and because it's fun. In the process, we've found we can use reflection to automatically generate database queries based on our structs.

00:54 For example, we have a `User` value we want to insert into the database. In order to do so, we provide a query for the `Connection` class to execute. The query takes a format with placeholders, along with an array of values — the values are represented as `NodeRepresentable,` and all our properties conform to this protocol:

```swift
struct User: Codable {
    var name: String
    var createdAt: Date
    var updatedAt: Date
    var githubId: Int
}

let c = Connection()

extension User {
    func insert(_ conn: Connection) -> () {
        conn.execute(query: "INSERT INTO users (name, created_at, updated_at, github_id) VALUES ($1, $2, $3, $4)", values: [name, createdAt, updatedAt, githubId])
    }
}
```

02:14 It's easy to write a query for small structs like `User`. We just have to make sure the field names are correctly formatted for the database and the sequence of values matches up with the sequence of field names.

02:49 In practice, it's likely that we have more than four properties on a struct, and as our queries get bigger, the risk of making mistakes increases. It would be safer if we could generate queries from structs automatically.

## Generating Queries from Values

03:07 Ideally, we want to generate a combined list of field names and values so that we know for sure that a value is always matched up with a name. We'll write a method that returns tuples of field names and `NodeRepresentable` values:

```swift
func fieldsAndValues(_ value: Any) -> [(String, NodeRepresentable)] {
    // ...
}
```

03:48 The easiest way to implement this method is to use Swift's `Mirror` API. We can then map over the mirror's children, which are key-value pairs. The children's keys are optional because we could be reflecting a tuple that doesn't have keys. In this case, we force-unwrap the keys, because it's a programming error to call the method with the wrong type. The children's values are of type `Any`, and we force cast them to `NodeRepresentable`, which is the type we expect and need:

```swift
func fieldsAndValues(_ value: Any) -> [(String, NodeRepresentable)] {
    let m = Mirror(reflecting: value)
    return m.children.map { child in
        (child.label!, child.value as! NodeRepresentable)
    }
}
```

05:29 We test the method out with a `User` value:

```swift
let user = User(name: "name", createdAt: Date(), updatedAt: Date(), githubId: 123)
print(fieldsAndValues(user))

// [("name", "name"), ("createdAt", 2018-08-14 12:46:09 +0000), ("updatedAt", 2018-08-14 12:46:09 +0000), ("githubId", 123)]
```

05:54 That looks good, and it's now very easy to rewrite the `User.insert` method to generate a query from these tuples. But we'll move on to more interesting stuff.

## Queries from Types

06:14 We have to think of a different way to generate a query if we want to select a user from the database. In this scenario, we don't yet have a `User` value, so we can't use the `Mirror` API since it doesn't work on types. A somewhat hacky workaround would be to create an "empty" user value and feed it to the `Mirror` API, but we're taking a different approach.

07:07 We'll use `Decodable` with a custom decoder to collect the struct's keys. Our `User` struct already conforms to `Codable` — the protocol that composes `Decodable & Encodable` — and the compiler can generate the conformance because all of the struct's members are themselves `Codable`.

07:43 The `Decodable` protocol defines an initializer that takes a decoder. We can implement this initializer ourselves to see how the decoding works. We ask the decoder for a container keyed by the automatically generated `CodingKeys` enum. Now we can ask the container to decode each of our properties:

```swift
extension User {
    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.name = try container.decode(String.self, forKey: .name)
        self.createdAt = try container.decode(Date.self, forKey: .createdAt)
        // ...
    }
}
```

10:00 We see that for each of the properties, the decoder is called with the key representing the property's name. Since we are interested in a way to collect field names, we can create a custom decoder that collects these keys as it decodes all of the struct's properties. This is also a little bit of a hack, since we're discarding any actual values that are decoded and only keeping the keys we encounter along the way.

## Writing a Fields Decoder

11:02 We create a new decoder class, state its conformance to the `Decoder` protocol, and let Xcode add the required protocol stubs. We call `fatalError()` in each of the methods so we can figure out which one is called when we try to use the decoder:

```swift
class FieldsDecoder: Decoder {
    var codingPath: [CodingKey] = []

    var userInfo: [CodingUserInfoKey : Any] = [:]
    
    func container<Key>(keyedBy type: Key.Type) throws -> KeyedDecodingContainer<Key> where Key : CodingKey {
        fatalError()
    }

    func unkeyedContainer() throws -> UnkeyedDecodingContainer {
        fatalError()
    }
    
    func singleValueContainer() throws -> SingleValueDecodingContainer {
        fatalError()
    }
}

let decoder = FieldsDecoder()
let u = try User(from: decoder)
print(u)
```

12:19 We run into a crash in the `container(keyedBy:)` method. To implement this method, we have to return a `KeyedDecodingContainer`, which can be constructed by passing in a value of `KeyedDecodingContainerProtocol`. We create a custom type for the latter:

```swift
class FieldsDecoder: Decoder {
    // ...
    
    func container<Key>(keyedBy type: Key.Type) throws -> KeyedDecodingContainer<Key> where Key : CodingKey {
        return KeyedDecodingContainer(KDC())
    }

    struct KDC<Key: CodingKey>: KeyedDecodingContainerProtocol {

    }

    // ...
}
```

13:17 Again, we let Xcode fill in the stubs for `KeyedDecodingContainerProtocol`, which results in a very long list of methods. As before, we ignore the properties like `codingPath` and `allKeys`, and we let all methods that decode a primitive return a default zero value:

```swift
struct KDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    var codingPath: [CodingKey] = []
    var allKeys: [Key] = []
    let decoder: FieldsDecoder
    
    init(_ decoder: FieldsDecoder) {
        self.decoder = decoder
    }
    
    func contains(_ key: Key) -> Bool {
        return true
    }
    
    func decodeNil(forKey key: Key) throws -> Bool {
        return true
    }
    
    func decode(_ type: Bool.Type, forKey key: Key) throws -> Bool {
        return false
    }
    
    func decode(_ type: String.Type, forKey key: Key) throws -> String {
        return ""
    }
    
    func decode(_ type: Double.Type, forKey key: Key) throws -> Double {
        return 0
    }

    // ...
}
```

14:19 A bit further down on the list of methods, there's a generic method that decodes some other type that's not a primitive, along with a few other special methods. We add a fatal error in each of the methods so we can see which of them we should implement first:

```swift
struct KDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    // ...

    func decode<T>(_ type: T.Type, forKey key: Key) throws -> T where T : Decodable {
        fatalError()
    }
    
    func nestedContainer<NestedKey>(keyedBy type: NestedKey.Type, forKey key: Key) throws -> KeyedDecodingContainer<NestedKey> where NestedKey : CodingKey {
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

14:52 We run the code and it fails at the generic `decode` method of our container struct. This method is called because the `User` struct has two `Date` properties, which aren't handled by any of the other primitive decoding methods. To speed things up, we comment out the `Date` properties and see that the decoder works for the other two remaining properties:

```
let decoder = FieldsDecoder()
let u = try User(from: decoder)
print(u)

// User(name: "", githubId: 0)
```

## Collecting Keys

15:27 We now have a decoder that creates an empty `User` value. We're not interested in a value, but rather in a list of field names. In the `FieldsDecoder`, we add a property in which we can collect the field names we try to decode. And in the `KDC` struct, we store the decoder so that each of the decoding methods can add its key to the decoder's array of field names:

```swift
class FieldsDecoder: Decoder {
    // ...
    var keys: [String] = []

    // ...

    func container<Key>(keyedBy type: Key.Type) throws -> KeyedDecodingContainer<Key> where Key : CodingKey {
        return KeyedDecodingContainer(KDC(self))
    }

    struct KDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
        // ...
        let decoder: FieldsDecoder

        init(_ decoder: FieldsDecoder) {
            self.decoder = decoder
        }

        // ...

        func decodeNil(forKey key: Key) throws -> Bool {
            decoder.keys.append(key.stringValue)
            return true
        }
        
        func decode(_ type: Bool.Type, forKey key: Key) throws -> Bool {
            decoder.keys.append(key.stringValue)
            return false
        }
        
        func decode(_ type: String.Type, forKey key: Key) throws -> String {
            decoder.keys.append(key.stringValue)
            return ""
        }

        // ...
    }
```

17:17 After using the decoder, we can now print the keys it collected:

```swift
let decoder = FieldsDecoder()
let u = try User(from: decoder)
print(decoder.keys)

// ["name", "githubId"]
```

17:43 That's the result we want, but we have yet to deal with the `Date` properties that made our decoder crash because of the unimplemented generic `decode(_:forKey:)` method.

## Supporting Date Fields

18:11 The generic `decode(_:forKey:)` method has to decode a type that's not one of the primitives. In this case, the type is `Date`, which itself conforms to `Decodable` by using a single value container and decoding a `Double` from it. 

19:02 The problem here is that we have to construct and return a value of type `T`. One approach would be to catch special cases, like `Date`, in order to construct the appropriate zero values. But a more robust method, since we know that `T` is `Decodable`, is to call the type's initializer — and we also log the key of course:

```swift
struct KDC<Key: CodingKey>: KeyedDecodingContainerProtocol {
    // ...

    func decode<T>(_ type: T.Type, forKey key: Key) throws -> T where T : Decodable {
        decoder.keys.append(key.stringValue)
        return try T(from: decoder)
    }

    // ...
}
```

19:49 When we run this, we now crash in the decoder's `singleValueContainer` method. We can implement this method by returning a custom `SingleValueDecodingContainer`, much like we did with the `KDC` struct from before:

```swift
class FieldsDecoder: Decoder {
    // ...

    func singleValueContainer() throws -> SingleValueDecodingContainer {
        return SVDC(self)
    }
    
    struct SVDC: SingleValueDecodingContainer {
        let decoder: FieldsDecoder
        init(_ decoder: FieldsDecoder) {
            self.decoder = decoder
        }
    }
}
```

20:44 The compiler adds in the protocol stubs, and again we return zero values from all methods that decode a primitive. This time, we don't have to collect keys, since the container decodes a single value and therefore doesn't receive any keys:

```swift
struct SVDC: SingleValueDecodingContainer {
    var codingPath: [CodingKey] = []
    
    func decodeNil() -> Bool {
        return true
    }
    
    func decode(_ type: Bool.Type) throws -> Bool {
        return false
    }
    
    func decode(_ type: String.Type) throws -> String {
        return ""
    }
    
    func decode(_ type: Double.Type) throws -> Double {
        return 0
    }
    
    // ...
    
    func decode<T>(_ type: T.Type) throws -> T where T : Decodable {
        return try T(from: decoder)
    }
    
    let decoder: FieldsDecoder
    init(_ decoder: FieldsDecoder) {
        self.decoder = decoder
    }
}
```

21:38 Running the code, we now get all the field names, including the date properties:

```swift
let decoder = FieldsDecoder()
let u = try User(from: decoder)
print(decoder.keys)

// ["name", "createdAt", "updatedAt", "githubId"]
```

21:48 Finally, we use a helper to make the field names match the database's formatting:

```swift
print(decoder.keys.map { $0.snakeCased })

// ["name", "created_at", "updated_at", "github_id"]
```

22:05 It still feels weird to have a decoder that doesn't actually decode any values, but we can use it to generate a select query for our database. And what's even cooler is that we could now also write a decoder that creates a `User` from the query result and relies on the same `Decodable` implementation.

22:45 Writing the custom decoder seems like an overkill right now, but in our backend project, we'll have quite a few structs from which we'll want to generate queries, so it'll pay off at some point; generating a new query will just be a matter of writing a new struct.

23:09 At first, the entire `Codable` machinery felt difficult to understand, but once we got the hang of it, we found it can be used in many different ways. We can look at another use case next time!
