00:06 The compiler threw a concurrency error at the end of the previous episode, and we postponed dealing with it until today. The error — in the `setup` method of our `Database` actor — happens due to the `statement` variable being captured in an actor-isolated closure:

```swift
actor Database {
    // ...
    func setup() throws {
        let query = """
        CREATE TABLE PageData (
            id TEXT PRIMARY KEY NOT NULL,
            lastUpdated INTEGER NOT NULL,
            url TEXT NOT NULL,
            title TEXT NOT NULL,
            fullText TEXT,
            snapshot BLOB
        );
        """
        var statement: OpaquePointer?
        try checkError {
            query.withCString { cStr in
                sqlite3_prepare_v3(connection, cStr, -1, 0, &statement, nil) // error
            }
        }
        let code = sqlite3_step(statement)
        guard code == SQLITE_DONE else {
            try checkError { code }
            return // todo throw an error as well?
        }
        try checkError { sqlite3_finalize(statement) }
        print("DONE")
    }
}
```

01:09 It's not just that the variable is captured in the closure, though — the compiler tells us that usage of the variable inside the closure may race against later, non-isolated uses. So, this has to do with the rest of the code in the method. If we comment out the lines where we use `statement` *after* the closure, there can't be any data races, and the error goes away:

```swift
actor Database {
    // ...
    func setup() throws {
        // ...
        var statement: OpaquePointer?
        try checkError {
            query.withCString { cStr in
                sqlite3_prepare_v3(connection, cStr, -1, 0, &statement, nil)
            }
        }
//        let code = sqlite3_step(statement)
//        guard code == SQLITE_DONE else {
//            try checkError { code }
//            return // todo throw an error as well?
//        }
//        try checkError { sqlite3_finalize(statement) }
        print("DONE")
    }
}
```

02:14 We know that `setup` and the closures all run on the `Database` actor, while `checkError` and `withCString` are non-isolated functions. We also know that the functions take non-escaping closures, so it's not like the closures are kept around after the functions return, but we're still crossing an execution boundary — i.e. we're switching from the actor context to the non-isolated context — and the compiler doesn't allow it.

03:48 If we comment out the function calls, it works just fine:

```swift
actor Database {
    // ...
    func setup() throws {
        // ...
        var statement: OpaquePointer?
//        try checkError {
//            query.withCString { cStr in
                sqlite3_prepare_v3(connection, nil, -1, 0, &statement, nil)
//            }
//        }
        let code = sqlite3_step(statement)
        guard code == SQLITE_DONE else {
            try checkError { code }
            return // todo throw an error as well?
        }
        try checkError { sqlite3_finalize(statement) }
        print("DONE")
    }
}
```

04:00 It's interesting that we're allowed to hand the mutable `statement` variable off to the `sqlite3_prepare_v3` function, which is also non-isolated, although the compiler can't prove that the function doesn't do anything fishy with it behind the scenes. The compiler only starts to complain when we capture the variable in an actor-isolated closure before passing it to a non-isolated function.

04:51 We could mark the local variable as `nonisolated(unsafe)` to tell the compiler we take full responsibility for the context switch. This gets rid of the error, but it also removes the compiler's safeguards:

```swift
nonisolated(unsafe) var statement: OpaquePointer?
```

05:23 Another idea is to split our actor into two parts. We can move the `setup` function into a non-isolated `DatabaseImpl` class. We wrap an instance of that class in `Database` to make sure the code always runs on a single actor off the main thread. This hides all unsafe SQLite code in the implementation class behind a safe, actor-isolated interface.

## DatabaseImpl

06:47 Let's give it a try. We move the code from the actor into a new class:

```swift
final class DatabaseImpl {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        var connection: OpaquePointer?
        try checkError {
            url.absoluteString.withCString { str in
                sqlite3_open(str, &connection)
            }
        }
        self.connection = connection
    }
    
    func setup() throws {
        let query = """
        CREATE TABLE PageData (
            id TEXT PRIMARY KEY NOT NULL,
            lastUpdated INTEGER NOT NULL,
            url TEXT NOT NULL,
            title TEXT NOT NULL,
            fullText TEXT,
            snapshot BLOB
        );
        """
        var statement: OpaquePointer?
        try checkError {
            query.withCString { cStr in
                sqlite3_prepare_v3(connection, nil, -1, 0, &statement, nil)
            }
        }
        let code = sqlite3_step(statement)
        guard code == SQLITE_DONE else {
            try checkError { code }
            return // todo throw an error as well?
        }
        try checkError { sqlite3_finalize(statement) }
        print("DONE")
    }
}
```

07:06 We store an instance of the class in the `Database` actor, and we forward the `setup` call to the instance:

```swift
actor Database {
    var impl: DatabaseImpl
    
    init(url: URL) throws {
        impl = try DatabaseImpl(url: url)
    }
    
    func setup() throws {
        try impl.setup()
    }
}
```

07:33 We can see that it works if we call `setup` again in our test function — and this should throw an error because the table already exists. Note that we have to use `await`, because calling `setup` involves a switch from the main actor to the `Database` actor:

```swift
func test() {
    Task {
        do {
            let url = URL.downloadsDirectory.appending(path: "db.sqlite")
            let db = try Database(url: url)
            try await db.setup()
        } catch {
            print("Error", error)
        }
    }
}
```

08:03 This looks like a workable approach. All our thread-unsafe code is inside the `DatabaseImpl` class, and the class itself isn't thread-safe at all, but by only using an actor-isolated instance, we've created a basic level of thread safety.

## Inserting Data

09:30 To insert data into our table, we write a method on `DatabaseImpl` that can be called to execute a query. The method takes a query string and a variadic list of parameters. We separate the parameters from the query string because we want to let the API insert the parameters for us. Not only does this prevent SQL injection, but the API also escapes any special characters, like quotes and semicolons, which will surely be contained in the HTML we're going to store:

```swift
final class DatabaseImpl {
    // ...
    
    func execute(query: String, params: Any...) {


    }
}
```

11:13 Just like when we created the table, we execute a query by going through a specific sequence of actions: we prepare a statement, we bind parameter values to it, we "step" to execute it, and then we finalize the statement.

11:32 But first, we expand our `Page` struct so that it has a property for each of the columns in our database table:

```swift
struct Page: Identifiable, Hashable {
    var id = UUID()
    var url: URL
    var title: String = "No title"
    var fullText: String?
    var lastUpdated: Date = .now
    var snapshot: Data?
}
```

13:31 In `Database`, we pass a query string, as well as the necessary parameter values from a `Page`, to the `execute` method to insert the page:

```swift
actor Database {
    var impl: DatabaseImpl
    
    // ...
    
    func insert(page: Page) throws {
        try impl.execute(query: "INSERT INTO PageData (id, title, url, lastUpdated, fullText, snapshot) VALUES (?, ?, ?, ?, ?, ?)", params: page.id, page.title, page.url, page.lastUpdated, page.fullText, page.snapshot)
    }
}
```

14:28 To execute the query, we first prepare a statement by creating a pointer for it and passing it to `sqlite3_prepare_v3`, along with the `connection` pointer, the query string, the `-1` integer value (to let the query string's size be detected from its zero-termination), and a `0` for the flags:

```swift
final class DatabaseImpl {
    var connection: OpaquePointer?
    
    // ...
    
    func execute(query: String, params: Bindable...) throws {
        var statement: OpaquePointer?
        try checkError {
            query.withCString {
                sqlite3_prepare_v3(connection, $0, -1, 0, &statement, nil)
            }
        }

    }
}
```

15:19 We check the result by wrapping the call in a `checkError` closure, which means we have to make both `execute` and `insert(page:)` throwing.

## Binding Parameters

15:26 The next step is to loop over the passed-in parameters and bind them to the statement. To prevent just any type from being passed in, we create a protocol to which we conform the types of values we'll accept.

15:44 The functions that bind values all need a pointer to a statement, as well as a column number (referring to a column's position in our query string), so we also add these requirements to our protocol:

```swift
protocol Bindable {
    func bind(statement: OpaquePointer?, column: Int32)
}
```

16:42 We can conform `Int64` by calling the `sqlite3_bind_int64` function:

```swift
extension Int64: Bindable {
    func bind(statement: OpaquePointer?, column: Int32) {
        sqlite3_bind_int64(statement, column, self)
    }
}
```

17:07 For `String`, we have to call `sqlite3_bind_text`. In addition to the statement, the column, and the value, this function also takes the size of the string and a function that tells SQLite how to handle the C string object; we'd like to pass in the `SQLITE_TRANSIENT` constant for this parameter to indicate that the string should be copied because we won't retain it. Unfortunately, this constant from the C library isn't exposed to Swift, but we can implement it ourselves using `unsafeBitCast`:

```swift
let SQLITE_TRANSIENT = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

extension String: Bindable {
    func bind(statement: OpaquePointer?, column: Int32) throws {
        try checkError {
            withCString {
                sqlite3_bind_text(statement, column, $0, -1, SQLITE_TRANSIENT)
            }
        }
    }
}
```

19:03 The binding functions also return a status code, which we can check with `checkError` if we make the protocol's `bind` method throwing:

```swift
protocol Bindable {
    func bind(statement: OpaquePointer?, column: Int32) throws
}
```

19:15 Now we can change the type of the parameter values to `Bindable` and loop over them, calling `bind` on each one. We generate a column number for each parameter by zipping the parameters with a partial range, `1...`. This number needs to be an `Int32`, so we explicitly type the range's starting bound with that type:

```swift
final class DatabaseImpl {
    // ...
    func execute(query: String, params: Bindable...) throws {
        var statement: OpaquePointer?
        try checkError {
            query.withCString {
                sqlite3_prepare_v3(connection, $0, -1, 0, &statement, nil)
            }
        }
        for (param, ix) in zip(params, (1 as Int32)...) {
            try param.bind(statement: statement, column: ix)
        }
        
    }
}
```

20:07 Then we have some missing `Bindable` conformances. We need `URL` to conform, and we can simply take the value's `absoluteString` and use the implementation for `String`:

```swift
extension URL: Bindable {
    func bind(statement: OpaquePointer?, column: Int32) throws {
        try absoluteString.bind(statement: statement, column: column)
    }
}
```

20:47 For a `Date` value, we cast its number of seconds since the 1970 epoch to an `Int64`:

```swift
extension Date: Bindable {
    func bind(statement: OpaquePointer?, column: Int32) {
        Int64(timeIntervalSince1970).bind(statement: statement, column: column)
    }
}
```

21:14 We can conform `UUID` by calling the `String` implementation: 

```swift
extension UUID: Bindable {
    func bind(statement: OpaquePointer?, column: Int32) throws {
        try uuidString.bind(statement: statement, column: column)
    }
}
```

21:36 To bind a `Data` value, or blob, we call `withUnsafeBytes` with a closure in which we receive a buffer pointer. We pass the base address of this pointer into `sqlite3_bind_blob`, and we pass in the data value's number of bytes as the blob's size. The final parameter needed is the `SQLITE_TRANSIENT` constant (again):

```swift
extension Data: Bindable {
    func bind(statement: OpaquePointer?, column: Int32) throws {
        try checkError {
            withUnsafeBytes {
                sqlite3_bind_blob(statement, column, $0.baseAddress, Int32($0.count), SQLITE_TRANSIENT)
            }
        }
    }
}
```

23:04 Last but not least, we have to conform `Optional`, which we can do if its wrapped type conforms to `Bindable`. In the `.none` case, we bind a null value. In the `.some` case, we call the wrapped value's `bind` implementation:

```swift
extension Optional: Bindable where Wrapped: Bindable {
    func bind(statement: OpaquePointer?, column: Int32) throws {
        switch self {
        case .none: sqlite3_bind_null(statement, column)
        case .some(let x): try x.bind(statement: statement, column: column)
        }
    }
}
```

## Finishing

24:25 Before seeing if our insertion query works, we print out the absolute path to the database file so that we can open and inspect the file:

```swift
actor Database {
    // ...
    
    init(url: URL) throws {
        print("sqlite3 \(url.path())")
        impl = try DatabaseImpl(url: url)
    }
    
    // ...
}
```

24:46 In the `test` function, we try inserting a page:

```swift
func test() {
    Task {
        do {
            let url = URL.downloadsDirectory.appending(path: "db.sqlite")
            let db = try Database(url: url)
            try await db.setup()
            try await db.insert(page: .init(url: .init(string: "https://www.objc.io")!))
        } catch {
            print("Error", error)
        }
    }
}
```

25:18 Running this, we see that we get a vague error about API misuse. By including a line number in our error struct, it should be easier to debug the error:

```swift
func checkError(line: UInt = #line, _ fn: () -> Int32) throws {
    let code = fn()
    guard code == SQLITE_OK else {
        let str = String(cString: sqlite3_errstr(code))
        throw DatabaseError(line: line, code: code, message: str)
    }
}
```

25:57 After that, we see that the error comes from line 59, which is in the `setup` method. Perhaps the problem is that our table already exists, so we comment out the setup call:

```swift
func test() {
    Task {
        do {
            let url = URL.downloadsDirectory.appending(path: "db.sqlite")
            let db = try Database(url: url)
//            try await db.setup()
            try await db.insert(page: .init(url: .init(string: "https://www.objc.io")!))
        } catch {
            print("Error", error)
        }
    }
}
```

26:35 Now the test function runs without errors, but if we connect to the database via the command line and query the `PageData` table, no rows are found. This makes sense, because we haven't finished implementing the `execute` method — we still need to call the step function and finalize the statement:

```swift
final class DatabaseImpl {
    // ...
    func execute(query: String, params: Bindable...) throws {
        var statement: OpaquePointer?
        try checkError {
            query.withCString {
                sqlite3_prepare_v3(connection, $0, -1, 0, &statement, nil)
            }
        }
        for (param, ix) in zip(params, (1 as Int32)...) {
            try param.bind(statement: statement, column: ix)
        }
        let code = sqlite3_step(statement)
        guard code == SQLITE_DONE else {
            try checkError { code }
            return // todo throw an error as well?
        }
        try checkError { sqlite3_finalize(statement) }
    }
}
```

27:27 Now we can see that our database has its first entry.

## Discussion

27:45 It took us quite a bit of work to get our database client up and running with the SQLite C library, and we haven't even talked about retrieving records yet. We'll finish laying some of the groundwork off-camera.

28:07 Playing nice with structured concurrency also wasn't smooth sailing. In the end, the combination of the `DatabaseImpl` class and the `Database` actor was a simple solution, once we got there. Our takeaway is that we should avoid switching contexts as much as possible; rather than going back and forth repeatedly, it's better to make a round trip once, by going from our actor to our non-isolated context to perform the work that needs to be done, and then going back with the results. This is reminiscent of how we worked with threads in the past; we wanted to minimize the number of times we jumped between threads or dispatch queues.

29:20 Going back to our specific use case, it'd be interesting to see how we can add observation to a query. That'll require us to think about context switches again, because we'll probably want to observe changes in the non-isolated context and trigger effects in an actor-isolated context. On top of that, we'll probably want to spin up parallel processes to crawl websites, and we're curious how this will tie in with our database actor.
