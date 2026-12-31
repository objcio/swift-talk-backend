00:06 Today we'll add a database to our app. There's a plethora of frameworks to choose from. First, there are the built-in frameworks Core Data and Swift Data. We could also choose a wrapper for SQLite like [GRDB](https://github.com/groue/GRDB.swift) or [Lighter.swift](https://github.com/Lighter-swift). And finally, there's the option of using SQLite directly. For this series, we don't care too much about the database itself; we just want a place to store data and see how it involves working with an actor. So we're just going to work with SQLite directly, but that shouldn't be taken as a recommendation for other projects.

01:02 SQLite gets shipped with the system, so we only need to import it to use the C library:

```swift
import SQLite3
```

01:14 The idea is to enhance our `Store` with the capability to persist its data to disk, and we'll do so by writing a separate database model for the store to use.

## Database Actor

01:48 The SQLite library comes with thread safety features, but for this project, it would make sense to write an actor wrapper that we can call and be sure that everything is executed by the same actor. This is akin to how we used to organize our database usage in the past to perform all the work on a specific queue.

02:32 We create our `Database` actor with a `URL` of a file in which the data will be persisted. In the initializer, we call the `sqlite3_open` function, which takes the file path as a pointer to a C string, as well as an `inout` pointer to which the database connection will be written. We can create a C string from the `URL` by passing its absolute path to  `withCString` and opening up a closure in which we receive a C string of the URL. As long as we're in the scope of the closure, the string pointer will be valid, so we wrap the open function call in the closure:

```swift
actor Database {
    init(url: URL) {
        url.absoluteString.withCString { str in
            sqlite3_open(str, /*...*/)
        }
    }
```

04:21 For the second argument, we add a pointer property to the actor. To create an `UnsafeMutablePointer` to the property, we use an `&`:

```swift
actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        url.absoluteString.withCString { str in
            sqlite3_open(str, &connection)
        }
    }
```

05:02 This results in our first concurrency error, saying: "Actor-isolated property 'connection' cannot be used 'inout' from a non-isolated context." In other words, the `connection` property is isolated to the actor, and we're not allowed to pass a reference to the property into the non-isolated `withCString` closure, where it might be mutated.

05:29 Instead, we can create a local variable in the initializer, pass that into the closure, and assign it to the property afterward:

```swift
actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) {
        var connection: OpaquePointer?
        url.absoluteString.withCString { str in
            sqlite3_open(str, &connection)
        }
        self.connection = connection
    }
}
```

06:01 We now get a warning reminding us that the result of calling `withCString` is unused. The result in question is the code returned by the `sqlite3_open` function, and we should check if it's an error code. We make the initializer throwing, and we throw an error if the code doesn't equal the `SQLITE_OK` code. To get a message for the error, we can call `sqlite3_errstr` with the code and convert the resulting C string to a Swift string:

```swift
struct DatabaseError: Error {
    var code: Int32
    var message: String
}

actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        var connection: OpaquePointer?
        let code = url.absoluteString.withCString { str in
            sqlite3_open(str, &connection)
        }
        guard code == SQLITE_OK else {
            let str = String(cString: sqlite3_errstr(code))
            throw DatabaseError(code: code, message: str)
        }
        self.connection = connection
    }
```

08:27 Before further implementing the database actor, we just want to test that we're correctly establishing a connection to the database, so we write a free test function in which we create a database file in the downloads directory:

```swift
func test() {
    Task {
        do {
            let url = URL.downloadsDirectory.appending(path: "db.sqlite")
            let db = try Database(url: url)
        } catch {
            print("Error", error)
        }
    }
}

```

09:09 Our app needs permission to access the downloads directory, but before granting it, we can check if we're correctly throwing an error when the database can't be initialized. To do so, we wrap the creation of the `Database` actor in a try-catch block, and we print any error thrown in the process.

09:38 We call the test function in an `onAppear` block on `ContentView`:

```swift
struct ContentView: View {
    // ...

    var body: some View {
        WebViewReader { proxy in
            NavigationSplitView(sidebar: {
                // ...
            }, detail: {
                // ...
            })
            // ...
            .onAppear {
                test()
            }
        }
    }
}
```

09:51 We get the error, and if we run it again after allowing access to the download folder, the function runs without errors. To keep things organized, we move the database code into a separate file, `Model.swift`.

## Creating a Table

10:49 Next, we can try creating a table. This works in a few different steps. First, we prepare a query, which gives us a statement object. Then, we "step" or execute the statement. And lastly, we finalize. Let's see what this looks like in code.

11:39 To prepare, we'll call `sqlite3_prepare_v3`. Like most functions, its first parameter is the connection pointer. The second parameter is the query we want to run, for which we need another C string:

```swift
actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        // ...
        
        let query = """
        CREATE TABLE PageData;
        """
        query.withCString { cStr in
            sqlite3_prepare_v3(connection, cStr, /*...*/)
        }
        
    }
}
```

12:53 Next, the function takes the number of bytes in the query string, but we can pass in `-1` to have the size be automatically computed from the zero-termination of the C string we pass in. For the flags parameter, we can pass in zero.

13:12 The next parameter is an `inout` pointer to which the statement will be written:

```swift
actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        // ...
        
        let query = """
        CREATE TABLE PageData;
        """
        var statement: OpaquePointer?
        query.withCString { cStr in
            sqlite3_prepare_v3(connection, cStr, -1, 0, &statement, nil)
        }
        
    }
}
```

13:26 The last argument is an optional pointer for a remainder of the query that didn't get processed, which would happen if we didn't pass in `-1` for the byte size. For now, we can pass in `nil` for this pointer, because we're executing the entire query.

13:42 We again have to check the returned code to see if the preparation was successful:

```swift
actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        // ...
        
        let query = """
        CREATE TABLE PageData;
        """
        var statement: OpaquePointer?
        let code2 = query.withCString { cStr in
            sqlite3_prepare_v3(connection, cStr, -1, 0, &statement, nil)
        }
        guard code2 == SQLITE_OK else {
            let str = String(cString: sqlite3_errstr(code2))
            throw DatabaseError(code: code2, message: str)
        }
    }
}
```

14:13 We finish the query, which was just a placeholder up to now, so that we add columns to our table for an ID, a date when the record was last updated (which we'll store as an integer because SQLite doesn't provide a native value type for dates), the URL, the page title, the full text of the scraped page, and a binary blob for the snapshot image. The full text and the snapshot can both be null, because we might not have values for those columns from the start:

```swift
// ...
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
// ...
```

15:05 After preparing the query, the `statement` pointer should be valid, and we can execute the query. This means we'll call a third function that returns an error code we have to check, so perhaps this is a good time to write a helper function. This helper takes a function that returns an error code, and it throws an error if the code denotes an error:

```swift
actor _Database {
    // ...

    func checkError(_ fn: () -> Int32) throws {
        let code = fn()
        guard code == SQLITE_OK else {
            let str = String(cString: sqlite3_errstr(code))
            throw DatabaseError(code: code, message: str)
        }
    }
}
```

16:15 Now we can call `checkError` every time we call an SQLite function that returns a code:

```swift
actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        // ...
        
        let query = """
        CREATE TABLE PageData;
        """
        var statement: OpaquePointer?
        try checkError {
            query.withCString { cStr in
                sqlite3_prepare_v3(connection, cStr, -1, 0, &statement, nil)
            }
        }

        // ...
    }
}
```

16:27 But now we have a problem. The compiler shows an error saying "Call to actor-isolated method 'checkError' in a synchronous nonisolated context." In the initializer, we're still non-isolated, but we're calling a method on the actor, which is isolated. An easy solution is making the `checkError` method non-isolated as well:

```swift
actor _Database {
    // ...

    nonisolated func checkError(_ fn: () -> Int32) throws {
        let code = fn()
        guard code == SQLITE_OK else {
            let str = String(cString: sqlite3_errstr(code))
            throw DatabaseError(code: code, message: str)
        }
    }
}
```

17:01 We can also call `checkError` in the first part of the initializer where we create the database connection:

```swift
actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        var connection: OpaquePointer?
        try checkError {
            url.absoluteString.withCString { str in
                sqlite3_open(str, &connection)
            }
        }
        self.connection = connection
        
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
                sqlite3_prepare_v3(connection, cStr, -1, 0, &statement, nil)
            }
        }

    }
}
```

17:19 This gives us the next error, where we assign the `connection` variable to the actor's property: "Cannot access property 'connection' here in non-isolated initializer." And the compiler elaborates with: "After calling instance method 'checkError', only nonisolated properties of 'self' can be accessed from this init." Because `checkError` is marked as non-isolated, we're only allowed to access non-isolated properties after calling it. We can't fix this by making `connection` non-isolated as well, because its isolation to the actor is the point of using an actor in the first place.

18:23 But we can go for a different approach and pull `checkError` out of the actor. It doesn't have to be a method; it can just be a free function instead. After doing so, the code compiles again:

```swift
actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        var connection: OpaquePointer?
        try checkError {
            url.absoluteString.withCString { str in
                sqlite3_open(str, &connection)
            }
        }
        self.connection = connection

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
                sqlite3_prepare_v3(connection, cStr, -1, 0, &statement, nil)
            }
        }


    }
}

func checkError(_ fn: () -> Int32) throws {
    let code = fn()
    guard code == SQLITE_OK else {
        let str = String(cString: sqlite3_errstr(code))
        throw DatabaseError(code: code, message: str)
    }
}
```

18:35 Then, we execute the query statement. This returns another code, but we can't use `checkError` to verify it, because this function should return `SQLITE_DONE` instead of `SQLITE_OK`:

```swift
actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        var connection: OpaquePointer?
        try checkError {
            url.absoluteString.withCString { str in
                sqlite3_open(str, &connection)
            }
        }
        self.connection = connection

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
                sqlite3_prepare_v3(connection, cStr, -1, 0, &statement, nil)
            }
        }
        let code = sqlite3_step(statement)
        guard code == SQLITE_DONE else {
            try checkError { code }
            return // todo throw an error as well?
        }

    }
}
```

19:52 The last step is to call `sqlite3_finalize` with the `statement` pointer:

```swift
actor Database {
    var connection: OpaquePointer?
    
    init(url: URL) throws {
        // ...
        try checkError { sqlite3_finalize(statement) }
        print("DONE")
    }
}
```

20:13 Running this, the system asks if we want to allow the app to access our downloads folder, and then it prints "DONE." If we run it again, it fails, because the table already exists, which proves we created it.

## Setup Function

20:36 We now have some basic things working, but we wrote all of it in the initializer of `Database`. Let's try to pull the setup logic out to a method, because we might run into some more isolation errors then:

```swift
actor Database {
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
                sqlite3_prepare_v3(connection, cStr, -1, 0, &statement, nil)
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

21:23 Now we get a new error on the line where we call `sqlite3_prepare_v3`: "Sending 'statement' risks causing data races." The mutable `statement` pointer is captured by the closure we pass to `checkError`. This closure is actor-isolated due to being written inside the actor-isolated method `setup`. The compiler can't prove that `statement` won't be accessed concurrently when we hand it off to the prepare function, so it throws an error.

22:38 In this case, we believe that this is the correct way to do it, but we have no way of telling the compiler that it's fine, e.g. by marking the local `statement` variable as non-isolated. So, we have to rethink the way we organize our `Database` actor to avoid constantly running into this specific error. Let's have a look at that next time.
