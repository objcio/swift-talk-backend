00:06 In this episode, we continue working on our backend Swift project. With the setup from [a previous episode](https://talk.objc.io/episodes/S01E44-setting-up-a-swift-server-side-project), we're running the PostgreSQL database server in a Docker container. Today we'll integrate with PostgreSQL to connect with the database.

00:45 We'll use the C library [libpq](https://www.postgresql.org/docs/current/static/libpq.html), for which we'll create a wrapper that takes care of memory management. In this part, we'll build the wrapper with some raw queries, and in an upcoming episode, we'll improve the Swift implementation.

01:47 In short, we'll look at working with PostgreSQL specifically, but we'll also learn about using a C library and creating a simple wrapper around it.

## Connecting to PostgreSQL

02:00 We already have the database server running and we've defined a string that libpq needs to connect with the database:

```swift
import libpq

let connectionString = "dbname=sample host=localhost user=postgres client_encoding='UTF8'"
```

02:22 To make the connection, we call a function that takes a parameter of type `UnsafePointer<Int8>!`. This type may sound intimidating, but in the C API, this is simply a string — defined as `const char*` — that translates in Swift to an `UnsafePointer<Int8>`. Because Swift knows about these types, we can use our string directly:

```swift
let connection = PQconnectdb(connectionString)
```

03:42 The documentation of libpq tells us we have to close the connection when we're done with it so that the memory is freed:

```swift
PQfinish(connection)
```

04:08 In looking at how we deal with a connection — we initialize it with some settings, we hold onto it for as long as we need it, and finally we discard it — it makes sense to wrap it in an object:

```swift
final class Connection {
    let connection: OpaquePointer
    init(connectionInfo: String) {
        connection = PQconnectdb(connectionInfo)
    }
}
```

05:01 The connect method returns an implicitly unwrapped `OpaquePointer!`. In Swift this seems like it could be `nil`, meaning we risk a crash by assigning the function's result to the local property. However, from the libpq documentation we can see that it won't be `nil` — except when `malloc()` fails, in which case we should probably crash anyway.

06:06 We can now let the object close the connection on `deinit`. This way, we can control a connection through the lifetime of a `Connection` instance:

```swift
final class Connection {
    // ...
    deinit {
        PQfinish(connection)
    }
}
```

06:47 The code builds and runs, but we don't yet receive any feedback, so we should check the result of the connect method to know whether the connection succeeded. There's an API for this: we can call the function `PQstatus` with the connection pointer. We also create an error type and make the initializer of `Connection` throw an error if the status isn't OK:

```swift
struct PostgresError: Error {
    let message: String
}

final class Connection {
    let connection: OpaquePointer

    init(connectionInfo: String) throws {
        connection = PQconnectdb(connectionInfo)
        guard PQstatus(connection) == CONNECTION_OK else {
            throw PostgresError(message: "Connection failed")
        }
    }
    
    deinit {
        PQfinish(connection)
    }
}
```

08:23 When we try to create a `Connection` with a bad host address, we get an error back, as expected:

```swift
let connectionString = "dbname=sample host=localhosttt user=postgres client_encoding='UTF8'"

do {
    let conn = try Connection(connectionInfo: connectionString)
} catch {
    print(error) // PostgresError(message: "Connection failed")
}
```

## Running a Query

08:58 Now that we can connect and handle the error case, it's time to make a query. To do so, we can use the function `PQexec`, which takes a connection pointer and a query string. For the time being, we hardcode a query, for which we've prepared a users table with IDs and names:

```swift
func query() {
    let result = PQexec(connection, "SELECT * FROM users;")!
}
```

10:02 Just like the connect function, `PQexec` returns an `OpaquePointer!`. We do the same procedure of force-unwrapping it and checking the result's status before we try to use it. If we get the status `PGRES_TUPLES_OK`, it means the query was understood and tuples were returned, which is what we expect from a `SELECT` query. Otherwise, we get the error message from PostgreSQL and wrap it in a `PostgresError`:

```swift
final class Connection {
    // ...

    func query() throws {
        let result = PQexec(connection, "SELECT * FROM users;")!
        guard PQresultStatus(result) == PGRES_TUPLES_OK else {
            let message = PQresultErrorMessage(result)!
            throw PostgresError(message: String(cString: message))
        }
    }
}


```

12:40 The tricky part about working with a raw C library like this one is that all the return types are implicitly unwrapped unsafe pointers. Normally we don't have to deal with implicitly unwrapped types, because Apple's APIs are all properly annotated for Swift. However, when working with a raw C library, we have to use the documentation to see whether values can actually be `nil` or if we can assume that they'll never be `nil`. Still, we're not completely sure if we got this right in all cases.

13:21 We can try running our select query, but we won't get any output yet:

```swift
try conn.query()
```

13:49 Before we move on to using the query's result, we should remember to free the result when we're done with it. The question is where, because if we free the result after the guard statement, the lines might not be reached and the memory is never freed. In this case, we use a defer block, which will get executed no matter how we exit the method's scope:

```swift
    func query() throws {
        let result = PQexec(connection, "SELECT * FROM users;")!
        defer { PQclear(result) }
        guard PQresultStatus(result) == PGRES_TUPLES_OK else {
            let message = PQresultErrorMessage(result)!
            throw PostgresError(message: String(cString: message))
        }
        
    }
```

14:34 We can try to get data out of the query result. We look up the number of rows and columns and loop over the values, which are all C strings by default:

```swift
func query() {
    let result = PQexec(connection, "SELECT * FROM users;")!
    guard PQresultStatus(result) == PGRES_TUPLES_OK else {
        let message = PQresultErrorMessage(result)!
        throw PostgresError(message: String(cString: message))
    }
    let rowCount = PQntuples(result)
    let columnCount = PQnfields(result)
    for row in 0..<rowCount {
        for column in 0..<columnCount {
            let value = PQgetvalue(result, row, column)!
            print(String(cString: value))
        }
    }
}
```

16:39 The console prints the ID and name of the users table's single row:

```
1
Chris
```

## Refactoring Query Results

16:45 Let's improve the code and create a better interface. We can do this in a number of ways. We could continue what we're doing and return an array of arrays of strings. But instead we'll write a light `Result` wrapper that we can use to get a certain column and row out.

17:24 We can use the same technique as before and let the `Result` type manage the lifetime of the result object pointer:

```swift
final class Result {
    let result: OpaquePointer
    
    init(result: OpaquePointer?) {
        self.result = result!
    }
    
    deinit {
        PQclear(result)
    }
}
```

18:32 We're force-unwrapping the `result` parameter for now, but we could later on decide to throw an error if it's `nil`, depending on the implementation of `Result`. 

18:43 We update the query method of `Connection` to use the `Result` type. By storing the result pointer in a `Result` instance, the pointer will be released when we leave the scope — even if we leave through the guard statement:

```swift
func query() {
    let pointer = PQexec(connection, "SELECT * FROM users;")!
    let result = Result(result: pointer)
    // ...
}
```

19:13 We move the status check of the query pointer into the `Result` initializer, which we have to mark as throwing:

```swift
final class Result {
    let result: OpaquePointer
    
    init(result: OpaquePointer?) throws {
        self.result = result!
        
        guard PQresultStatus(result) == PGRES_TUPLES_OK else {
            let message = PQresultErrorMessage(result)!
            throw PostgresError(message: String(cString: message))
        }
    }

    // ...
}
```

19:43 If we want to check that the code still works at this point, we have to update some variables in the query method to use `result.result`.

20:06 The next step is to move the tuples and fields counts into the `Result` class as well. We declare the row and column counts with type `Int32`, which is how they're returned by the libpq API:

```swift
final class Result {
    // ...
    
    var rowCount: Int32 {
        return PQntuples(result)
    }
    
    var columnCount: Int32 {
        return PQnfields(result)
    }

    // ...
}
```

20:39 The property names `rowCount` and `columnCount` don't feel right for Swift yet; PostgreSQL uses `ntuples` and `nfields`. In Swift, we'd normally use `count`, but we have to make it clear that we're talking about the number of rows and not columns. We could consider making `Result` a collection type that exposes a collection of rows, but we'll leave it for now.

21:36 We update the query method to use the two count properties:

```swift
final class Connection {
    func query() throws {
        let pointer = PQexec(connection, "SELECT * FROM users;")!
        let result = try Result(result: pointer)
        for row in 0..<result.rowCount {
            for column in 0..<result.columnCount {
                let value = PQgetvalue(result.result, row, column)!
                print(String(cString: value))
            }
        }
    }
}
```

21:47 The last bit of API we want to hide inside `Result` is `PQgetvalue`, for which we can use a subscript. We have to write double labels in the subscript method because we want to explicitly use them at the call site:

```swift
final class Result {
    // ...
    subscript(row row: Int32, column column: Int32) -> String {
        let value = PQgetvalue(result, row, column)!
        return String(cString: value)
    }
    // ...
}

final class Connection {
    // ...
    func query() throws {
        let pointer = PQexec(connection, "SELECT * FROM users;")!
        let result = try Result(result: pointer)
        for row in 0..<result.rowCount {
            for column in 0..<result.columnCount {
                print(result[row: row, column: column])
            }
        }
    }
    // ...
}
```

22:57 Instead of processing the result inside the query method, we'll just return the `Result`:

```swift
final class Connection {
    // ...
    func query() throws -> Result {
        let pointer = PQexec(connection, "SELECT * FROM users;")!
        return try Result(result: pointer)
    }
    // ...
}

do {
    let conn = try Connection(connectionInfo: connectionString)
    let result = try conn.query()
    for row in 0..<result.rowCount {
        for column in 0..<result.columnCount {
            print(result[row: row, column: column])
        }
    }
} catch {
    print(error)
}
```

## Insert Queries

23:44 Next, we add the possibility of running insert queries. We pull out the hardcoded query and move the query string to where we call the method:

```swift
final class Connection {
    func query(_ sql: String) throws -> Result {
        let pointer = PQexec(connection, sql)!
        // ...
    }
}

// ...

let result = try conn.query("SELECT * FROM users;")
```

24:14 Let's try to run an insert query:

```swift
let _ = try conn.query("INSERT INTO users (id, name) VALUES (2, 'Florian');")
```

24:40 Running this query throws an error, even though it worked. That's because we're checking the query result's status for `PGRES_TUPLES_OK` — in other words, we're checking whether we got data back from the query. Insert queries don't return data, so we should use the API to check for `PGRES_STATUS_OK`. 

25:14 We change the `Result` initializer to switch on the status and return `nil` in case the query worked fine, but no data is returned — and we're still throwing an error if the query didn't succeed:

```swift
final class Result {
    let result: OpaquePointer
    
    init?(result: OpaquePointer?) throws {
        switch PQresultStatus(result) {
        case PGRES_TUPLES_OK:
            self.result = result!
        case PGRES_COMMAND_OK:
            return nil
        default:
            let message = PQresultErrorMessage(result)!
            throw PostgresError(message: String(cString: message))
        }
    }

    // ...
}
```

25:54 We now have a failable initializer which can also throw. If it throws, something actually went wrong. If we get `nil` back, it means the query worked fine, but there just isn't any data — an empty result.

26:30 This gives us some compiler errors to fix. The query method of `Connection` should return an optional `Result?`, and at the call site, we should do an `if let` check.

27:05 After these fixes, we see that inserting new data works, and we get an error if we run the same insert query twice, because we're trying to insert another user with an already existing ID. That's not allowed, because we've defined the ID field as a primary key, meaning all ID values have to be unique. So getting the correct error is good news.

27:22 As a last tweak, we can mark the query method with `@discardableResult`. By default, if we don't use the result returned by a method, with `let _ = ...`, the compiler gives a warning. Because the query method can be run without needing a result — e.g. when inserting or updating — it makes sense to specify it as `@discardableResult`:

```swift
final class Connection {
    // ...
    
    @discardableResult
    func query(_ sql: String) throws -> Result? {
        // ...
    }
}

// ...

try conn.query("INSERT INTO users (id, name) VALUES (3, 'FlorianTest');") // No compiler warning
```

## To Be Continued

28:06 We made good progress, but we're far from done. In a future episode, we'll look at using another libpq API that sanitizes the input strings that we use in queries or that we insert into the database. Naturally, this will present new complications to deal with.
