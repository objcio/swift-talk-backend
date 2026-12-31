00:06 In the [previous part](/episodes/S01E48-server-side-swift-interfacing-with-postgresql) of this series, we started working on a PostgreSQL wrapper. Today we want to add parameters to our queries. In order to do that, we'll have to work with Swift's `UnsafePointer` APIs as well as some low-level C APIs.

00:23 We'd like to write a query with parameters in the form of placeholders that'll be replaced with values from an array of strings:

```swift
let result = try conn.query("SELECT * FROM users WHERE name = $1;", ["Chris"])
```

01:01 It's a very bad idea to just use string interpolation and put raw string values into the query ourselves, because this makes our database vulnerable to SQL injection. Instead, we should let PostgreSQL safely handle the parameters.

## Handling Parameters with libpq

01:21 It's not too difficult to add multiple types of parameters, but today we'll just handle string parameters and focus on the hard part of supporting parameters in the first place. To do so, we update the query method to take parameters:

```swift
@discardableResult
func query(_ sql: String, _ params: [String]) throws -> Result? {
    let pointer = // TODO
    return try Result(result: pointer)
}
```

01:43 We have to use a different libpq API in the query method, so we use `PQexecParams` — a function with a rather intimidating signature:

```swift
PQexecParams(conn: OpaquePointer!, command: UnsafePointer<Int8>!, nParams: Int32, paramTypes: UnsafePointer<Oid>!, paramValues: UnsafePointer<UnsafePointer<Int8>?>!, paramLenghts: UnsafePointer<Int32>!, paramFormats: UnsafePointer<Int32>!, resultFormat: Int32)
```

02:06 Let's look at each parameter. For `conn`, we pass in the local `connection` property and `command` is the given `sql` string. For `nParams`, we convert the number of parameters: `Int32(params.count)`.

02:34 For the function's last three parameters — `paramLengths`, `paramFormats`, and `resultFormat` — we can pass in `nil`, `nil`, and `0`, respectively. That's because we've set up our PostgreSQL connection to work with string values instead of binary data.

03:32 For `paramTypes`, we need to pass in pointers to `Oid`. PostgreSQL identifies each data type that it can store with `Oid`. There are a lot of different data types and we can look up their IDs. All of our parameters will be of type string, which is identified by `25`. We hardcode the parameters' types by mapping over the params array: `params.map { _ in 25 }`.

04:27 What's interesting is that we needed to supply an `UnsafePointer<Oid>` and we're passing in an `Array<Int>`. When a C function expects a pointer to some type, we can always pass in an array of the same type and Swift will automatically convert it.

04:55 The same thing doesn't happen with `paramValues`, which is an `UnsafePointer<UnsafePointer<Int8>?>!` — a nested pointer to optional pointers to `Int8`. Although the required type could be translated to Swift as an array of strings, the automatic bridging only works for the outer pointer to the array and not the inner pointers to the strings. We'd get a build error if we'd try to simply assign `params`, so we have to somehow transform the params array:

```swift
let values: [UnsafePointer<Int8>?] = params.map { param in
    // TODO
}
```

06:28 The param we get in the closure is a `String`, and we have to convert it to an `UnsafePointer<Int8>`. Up until now, we've always gotten this for free, because Swift did the bridging automatically. We might think we can just return `param` to achieve the same effect, but the automatic bridging only works in function and method calls. 

07:11 So we have to do the hard work ourselves now. We first convert `param` to a C string (a null-terminated UTF-8 representation of the `String`):

```swift
let cString = param.utf8CString
```

07:45 A C string is a `ContiguousArray<CChar>` — an array with contiguous layout in memory. `CChar` is basically an `Int8`, so we're close; we just have to manually convert the type into an `UnsafePointer`. That means we have to deal with memory management.

08:51 To begin we create an `UnsafeMutablePointer`. We make it mutable because we'll first allocate memory and then write to the pointer. To allocate memory, we need to specify a capacity. Since we're storing a C string, we can use its `count` as the capacity:

```swift
let pointer = UnsafeMutablePointer<Int8>.allocate(memory: cString.count)
```

09:07 That gives us a piece of memory into which we can now load some data, i.e. `cString` itself. To do this, we have to convert it from a `ContiguousArray` into a normal `Array`:

```swift
pointer.initialize(from: Array(cString), count: cString.count)
```

09:53 Then we convert the mutable pointer into the correct immutable type and return it:

```swift
return UnsafePointer(pointer)
```

10:13 We now have an array of `UnsafePointer<Int8>?`. But we've also introduced a memory leak, because we're allocating memory for pointers but never releasing the memory.

11:19 To deallocate the pointers after we use them, they have to be mutable again. So in the `map` we can directly return the `UnsafeMutablePointer` and only map the pointers to `UnsafePointer` where needed.

12:10 Now after using the pointers, we could call `deallocate` on each pointer, but we'd need to supply a capacity for that. To do so, we could map over the values and call deallocate using some kind of index to find the count of the right C string. But we can avoid all that work, because the standard library offers a more useful type called `BufferPointer`, which stores a pointer and a count — exactly what we need. We update the map closure once more to return an `UnsafeMutableBufferPointer`:

```swift
@discardableResult
func query(_ sql: String, _ params: [String]) throws -> Result? {
    let values: [UnsafeMutableBufferPointer<Int8>?] = params.map { param in
        let cString = param.utf8CString
        let pointer = UnsafeMutablePointer<Int8>.allocate(capacity: cString.count)
        pointer.initialize(from: Array(cString), count: cString.count)
        return UnsafeMutableBufferPointer(start: pointer, count: cString.count)
    }
    let pointer = PQexecParams(connection, sql, Int32(params.count), params.map { _ in 25 }, values.map { UnsafePointer($0)?.baseAddress }, nil, nil, 0)
    // TODO: deallocate
    return try Result(result: pointer)
}
```

13:58 Now we can deallocate the pointers after we use them in `PQexecParams`. Even though we know the pointers won't be nil, it's good to code defensively and use `for case let` so that we only get called with non-nil values:

```
for case let value? in values {
    value.baseAddress?.deallocate(capacity: value.count)
}
```

14:39 A final tweak is to move the deallocation into a defer block. That way, it's a bit closer to the allocation and it ensures the deallocation is executed no matter how we leave the method (which could turn out to be useful if we later decide to add a guard statement):

```swift
@discardableResult
func query(_ sql: String, _ params: [String]) throws -> Result? {
    let values: [UnsafeMutableBufferPointer<Int8>?] = params.map { param in
        let cString = param.utf8CString
        let pointer = UnsafeMutablePointer<Int8>.allocate(capacity: cString.count)
        pointer.initialize(from: Array(cString), count: cString.count)
        return UnsafeMutableBufferPointer(start: pointer, count: cString.count)
    }
    defer {
        for case let value? in values {
            value.baseAddress?.deallocate(capacity: value.count)
        }
    }
    let pointer = PQexecParams(connection, sql, Int32(params.count), params.map { _ in 25 }, values.map { UnsafePointer($0)?.baseAddress }, nil, nil, 0)
    return try Result(result: pointer)
}
```

## Helper Method

15:18 We ended up with a lot of code in our query method, and it doesn't really belong there, so it'd be better if we can make the method less clever. To do this, we could create a helper that takes care of creating the pointers we need.

15:40 Some types in the standard library (e.g. arrays and strings) have a method called something like `withUnsafePointers`. This allows you to pass in a closure that's given unsafe pointers for use during the lifetime of the closure. It'd be nice to have something similar for our string params array.

16:06 We'll write this helper in an extension of `Array`. Because we operate on an array of `String`, we constrain the extension to that type. The method `withCStrings` will take a closure that does something with pointers:

```swift
extension Array where Element == String {
    func withCStrings(_ f: ([UnsafeMutableBufferPointer<Int8>?]) -> ()) {
    // TODO: call f with pointers
}
```

16:56 We move the pointer code from the query method in here. We just have to replace `params.map` by mapping on `self` and help the compiler out by specifying the array type `Array<Int8>` where we initialize the pointer. In the end, we call the closure:

```swift
extension Array where Element == String {
    func withCStrings(_ f: ([UnsafeMutableBufferPointer<Int8>?]) -> ()) {
        let values: [UnsafeMutableBufferPointer<Int8>?] = map { param in
            let cString = param.utf8CString
            let pointer = UnsafeMutablePointer<Int8>.allocate(capacity: cString.count)
            pointer.initialize(from: Array<Int8>(cString), count: cString.count)
            return UnsafeMutableBufferPointer(start: pointer, count: cString.count)
        }
        defer {
            for case let value? in values {
                value.baseAddress?.deallocate(capacity: value.count)
            }
        }
        f(values)
    }
}
```

17:47 We can then call `withCStrings` with a closure from the query method, but we'll also need to get the query's `Result` out of the closure somehow. The standard library's `withUnsafePointers` methods follow the same pattern, in that we make `withCStrings` generic over the closure's return type and we funnel the closure's result to the outside:

```swift
extension Array where Element == String {
    func withCStrings<Result>(_ f: ([UnsafeMutableBufferPointer<Int8>?]) -> Result) -> Result {
        // ...
        return f(values)
    }
}
```

18:46 The `withCStrings` helper now encapsulates all the complexity. This makes the query method much simpler again:

```swift
@discardableResult
func query(_ sql: String, _ params: [String]) throws -> Result? {
    let result = params.withCStrings { pointers in
        return PQexecParams(connection, sql, Int32(params.count), params.map { _ in 25 }, pointers.map { UnsafePointer($0)?.baseAddress }, nil, nil, 0)
    }
    return try Result(result: result)
}
```

## Alternative Implementation

19:45 There's another way to write the helper — one where we don't have to worry about mutable pointers at all but instead can work with C APIs directly. 

20:09 The `strdup` function makes a copy of a string, allocating the memory for it automatically. The memory can be freed by simply calling `free` with the copied string. Inside an alternative `withCStringsAlt`, this would look like the following:

```swift
func withCStringsAlt(_ f: ([UnsafeMutableBufferPointer<Int8>]) -> ()) {
    let cStrings = map { strdup($0) }
    f(cStrings)
    cStrings.forEach { free($0) }
}
```

21:21 The function `f` still expects `UnsafeMutableBufferPointer`, but we have to adjust the method signature slightly so that it takes an array of `UnsafePointer`. That's a better API anyway, because the pointers only need to be mutable inside the helper's implementation. We'll also move the `free` calls into a `defer` block again and return the closure's result:

```swift
extension Array where Element == String {
    func withCStringsAlt<Result>(_ f: ([UnsafePointer<Int8>?]) -> Result) -> Result {
        let cStrings = map { strdup($0) }
        defer { cStrings.forEach { free($0) } }
        return f(cStrings)
    }
}
```

21:54 If we apply `withCStringsAlt` in the query method, we can use the returned pointers directly without mapping over them:

```swift
@discardableResult
func query(_ sql: String, _ params: [String]) throws -> Result? {
    let result = params.withCStringsAlt { pointers in
        return PQexecParams(connection, sql, Int32(params.count), params.map { _ in 25 }, pointers, nil, nil, 0)
    }
    return try Result(result: result)
}
```

22:16 We still have a mistake the compiler doesn't tell us about: the pointers we get from `strdup` are of type `UnsafeMutablePointer` instead of `UnsafePointer`. This is easily fixed by converting the pointers we pass into the closure:

```swift
extension Array where Element == String {
    func withCStringsAlt<Result>(_ f: ([UnsafePointer<Int8>?]) -> (Result)) -> Result {
        let cStrings = map { strdup($0) }
        defer { cStrings.forEach { free($0) } }
        return f(cStrings.map { UnsafePointer($0) })
    }
}
```

## Discussion

22:51 The last version works with just three lines. In the first version of `withCStrings`, we were working exclusively with the API from the standard library — pure Swift in other words. For this specific use case, the use of C functions turns out to provide a much shorter and easier solution.

23:18 If we use `strdup` to allocate memory for the string copy, we can free the memory again by using `free` — as per the documentation of `strdup`. However, if we want to use `UnsafePointer.allocate`, there's no equivalent of `free` in the `UnsafePointer` API. We can still use `free` and pass in the size of the allocated buffer, but only because `UnsafePointer.allocate` uses `malloc` (or one of its variants) under the hood, and this is an undocumented implementation detail that we actually shouldn't rely on. The C APIs are properly documented, so it's safer to use them.

23:58 The advantage of our Swift version, on the other hand, is that it can easily be used for parameter types other than strings. If we switched the PostgreSQL connection to work with binary data instead of strings, our code would still look very similar.

24:22 The implementation of supporting parameters was rather tricky, but we were able to wrap the complexity up and isolate it so that our query method stayed simple and readable.

24:35 Query parameters are still constrained to be strings. If we wanted to support other types, we could use an array of some `PGParameter` protocol instead of an array of `String`.

24:53 For each parameter type, we need the corresponding `Oid` to replace the hardcoded `25` for strings. We also need a way to convert the parameter type into a string to store in the database — or into data if we're going to use the binary API in our PostgreSQL connection.

25:07 Those should be enough pointers for today!
