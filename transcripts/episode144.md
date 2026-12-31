00:06 In the [previous episode](https://talk.objc.io/episodes/S01E143-string-interpolation-in-swift-5), we built a variant of `Query` that, using string interpolation, collects the parameters we insert into the query and replaces them with the placeholders we need for PostgreSQL. String interpolation makes it very easy for us to write our queries.

00:27 But we're still missing a feature of `Query`: in our backend codebase, we often write a base query — for example, one that retrieves users — and then we create another query by appending an extra part, such as a `WHERE` or `ORDER BY` clause, to that base query. By appending to a query, we can quickly define various specific queries without having to write the same base part over and over again.

## Appending to Query

01:07 Let's see how we can make appending work for the Swift 5 version of `Query`. We'll be appending to this sample base query, which selects a user from the database by their ID and email:

```swift
let id = "1234"
let email = "mail@objc.io"
let tableName = "users"
let sample = Query<String>("SELECT * FROM \(raw: tableName) WHERE id=\(param: id) AND email=\(param: email)", parse: { $0[0] })
```

01:17 Now we want to append another condition, like so:

```swift
let city = "Berlin"
let sample2 = sample.appending(" AND city=\(param: city)")
```

02:01 We add the `appending` method on `Query`, which doesn't do more than forward the call to `QueryPart`, which is the string interpolation type we use to build up query strings:

```swift
extension Query {
    func appending(_ other: QueryPart) -> Query<A> {
        return Query<A>(query.appending(other), parse: parse)
    }
}
```

If the original base query selects a user, then the more specific, appended-to query's result is also a user, so the `parse` function of the new query is the same as the one of the base query.

## Appending to QueryPart

02:57 Now we have to append to `QueryPart`. It's easier to write a mutating `append` method, so the non-mutating one can simply make a copy and call `append` on that copy:

```swift
extension QueryPart {
    func appending(_ other: QueryPart) -> QueryPart {
        var copy = self
        copy.append(other)
        return copy
    }
}
```

03:22 Finally, the mutating `append` method is where we have to actually do some work. Let's try simply appending to both the query and the values array, and we'll see if the compiler is happy:

```swift
extension QueryPart {
    mutating func append(_ other: QueryPart) {
        sql += other.sql
        values.append(contentsOf: other.values
    }
}
```

04:13 This does compile, but the result is incorrect:

```swift
dump(sample2)

/*
Query<String>:
    - query: QueryPart
        - sql: "SELECT * FROM users WHERE id=$1 AND email=$2 AND city=$1
        - values: 3 elements
            - "1234"
            - "mail@objc.io"
            - "Berlin"
    - parse: (Function)
*/
```

04:33 The problem is that the placeholder numbering starts over in the last appended `QueryPart`. That's because our implementation of string interpolation immediately creates and inserts a placeholder in the query string:

```swift
extension QueryPart: StringInterpolationProtocol {
    // ...
    mutating func appendInterpolation(param value: SQLValue) {
        sql += "$\(values.count + 1)"
        values.append(value)
    }
    // ...
}
```

05:00 Each `QueryPart` holds hardcoded placeholder numbers, and when we combine multiple `QueryParts`, the same placeholder can appear more than once in the resulting query string.

## Refactoring QueryPart

05:15 Instead of immediately inserting placeholders into the query string, we need to store a sequence of string literals and values and only convert this sequence into a query string with value placeholders at the very end, before we execute the query.

05:42 We replace the two properties of `QueryPart` with a single array of fragments. Each fragment can be either a string literal or a value:

```swift
enum Fragment {
    case literal(String)
    case value(SQLValue)
}

struct QueryPart {
    var parts: [Fragment]
}
```

06:44 We could also use a more generic enum, `Either<A,B>`, but we choose to write a custom one in order to get specific names for the cases.

07:09 The compiler now guides us to all the pieces of code we broke when changing the properties of `QueryPart`. To fix them, we need to update various initializers:

```swift
extension QueryPart: ExpressibleByStringLiteral {
    init(stringLiteral value: String) {
        parts = [.literal(value)]
    }
}

extension QueryPart: ExpressibleByStringInterpolation {
    typealias StringInterpolation = QueryPart
    
    init(stringInterpolation: QueryPart) {
        parts = stringInterpolation.parts
    }
}

extension QueryPart: StringInterpolationProtocol {
    init(literalCapacity: Int, interpolationCount: Int) {
        parts = []
    }
    // ...
}
```

08:03 The string interpolation's appending methods are also easily fixed:

```swift
extension QueryPart: StringInterpolationProtocol {
    // ...
    mutating func appendLiteral(_ literal: String) {
        parts.append(.literal(literal))
    }
    
    mutating func appendInterpolation(param value: SQLValue) {
        parts.append(.value(value))
    }
    
    mutating func appendInterpolation(raw value: String) {
        parts.append(.literal(value))
    }
}
```

08:50 In the `append` method of `Query`, we simply concatenate the two fragment arrays:

```swift
extension QueryPart {
    mutating func append(_ other: QueryPart) {
        parts.append(contentsOf: other.parts)
    }
    // ...
}
```

## Outputting a Query String and Values

09:21 When we dump the `sample2` query, we see that it's broken down into a sequence of literals and values. From this sequence, we can recreate an SQL query with placeholders and an array of values. We do so by adding two computed properties. In the first one, we reduce the array of fragments into a query string, turning values into placeholders:

```swift
extension QueryPart {
    var sql: String {
        var counter = 1
        return parts.reduce(into: "", { str, part in
            switch part {
            case let .literal(s):
                str.append(s)
            case .value:
                str.append("$\(counter)")
                counter += 1
            }
        })
    }
}

// ...

print(sample2.query.sql)
// SELECT * FROM users WHERE id=$1 AND email=$2 AND city=$3
```

12:11 We could also construct the `sql` string by first mapping over the fragment array to create an intermediate array with literals and placeholders and then joining the elements together. That feels slightly less efficient, but the result is the same.

12:57 In order to collect the values in the second computed property, we `compactMap` over the fragments and ignore the string literals:

```swift
extension QueryPart {
    // ...

    var values: [SQLValue] {
        return parts.compactMap { part in
            guard case let .value(v) = part else { return nil }
            return v
        }
    }
}

// ...

print(sample2.query.values)
// ["1234", "mail@objc.io", "Berlin"]
```

## Conclusion

13:55 This episode wasn't so much about string interpolation directly, but rather about what we can do with string interpolation. It's a powerful new API, and people are already using it in many different ways, including to write new template languages. 

Our updated version of `Query` isn't that different from how we started out, but it lets us write queries in a way that feels much more native to Swift.

14:30 At the time of recording this episode, Swift 5 is still in beta, and we don't know exactly when it will be released, but we'd like to cover more new features of the language and, as always, we're open to suggestions and questions.
