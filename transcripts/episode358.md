00:06 Let's continue with our Git implementation. [Last time](https://talk.objc.io/episodes/S01E357-git-under-the-hood-blobs), we were able to read a blob of the single file we committed into our repository. But we also want to read trees and commits. A commit points to a tree, and a tree contains pointers to blobs. As we work our way up, let's implement reading trees next.

## Reading a Tree Object

00:36 In our sample repository, we run `find .git/objects` to list the stored objects. Using the `cat-file` command, we can inspect the commit object:

```
100644 blob a5c19667710254f835085b99726e523457150e03 my-file
```

01:16 A commit object lists the files it contains, with one file per line. This commit includes a single file, so there's just one line. It starts with a number for the Unix file mode describing read/write permissions. The file mode is followed by the word `blob`, but this type description is inferred by the program; it isn't actually stored in the object as such. After the type description, we see the blob's hash and the file name.

02:12 We add a test to describe how reading a tree object should work:

```swift
let fileURL = URL(fileURLWithPath: #file)
let repoURL = fileURL.deletingLastPathComponent().appendingPathComponent("../../Fixtures/sample-repo")
let repo = Repository(repoURL)

final class PureSwiftGitTests: XCTestCase {
    func testReadBlob() throws {
        let obj = try repo.readObject("a5c19667710254f835085b99726e523457150e03")
        let expected = Object.blob("Hello, world\n".data(using: .utf8)!)
        XCTAssertEqual(obj, expected)
    }

    func testReadTree() throws {
        let obj = try repo.readObject("c1be61088247955e5bda5984cbc675b7bd2751db")
        let expected = Object.tree([
            TreeItem(mode: "100644", name: "my-file", hash: "a5c19667710254f835085b99726e523457150e03")
        ])
        XCTAssertEqual(obj, expected)
    }
}
```

03:18 We define a `TreeItem` struct, and we add an array of `TreeItem`s to the `Object.tree` case as an associated value:

```swift
public struct TreeItem: Hashable {
    var mode: String
    var name: String
    var hash: String
}

public enum Object: Hashable {
    case blob(Data)
    case commit
    case tree([TreeItem])
}
```

03:47 A tree object only describes a single level of items. To encode additional levels, a tree can contain tree items whose hashes point to other tree objects.

## Parsing Tree Objects

04:01 Let's first print out a decompressed tree object to see what it looks like in its raw form, and then we can start parsing it. In the `readObject` method, we add a case for objects with a `"tree"` type string:

```swift
public struct Repository {
    // ...

    func readObject(_ hash: String) throws -> Object {
        // todo verify that this is an actual hash
        let objectPath = "\(hash.prefix(2))/\(hash.dropFirst(2))"
        let data = try Data(contentsOf: gitURL.appendingPathComponent("objects/\(objectPath)")).decompressed
        var remainder = data
        let typeStr = String(decoding: remainder.remove(upTo: 0x20), as: UTF8.self)
        remainder.remove(upTo: 0)
        switch typeStr {
        case "blob": return .blob(remainder)
        case "tree": print(String(decoding: remainder, as: UTF8.self)); fatalError()
        default: fatalError()
        }
    }
}
```

05:15 When we run the test and look at the console, we see the file mode, the zero-terminated file name, and a hash. The 20 bytes of this hash aren't formatted as a hexadecimal string; instead, they're encoded in binary, so we'll need to convert these bytes back into a human-readable form.

06:17 Since we need to parse an array of tree items from the data, we can write a mutating parse method in an extension of `Data`. This method — `parseTreeItems` — can call another mutating method to parse a single tree item and repeat that until the data is empty:

```swift
extension Data {
    mutating func parseTreeItems() throws -> [TreeItem] {
        var result: [TreeItem] = []
        while !isEmpty {
            try result.append(parseTreeItem())
        }
        return result
    }

    mutating func parseTreeItem() throws -> TreeItem {


    }
}
```

08:05 In `parseTreeItem`, we use our helper method to read and remove the file mode from the start of the data up to the space character byte, i.e. `0x20`. Next, we read the file name, which is everything up to the zero byte. We decode both pieces into strings. Finally, to read the hash data, we read and remove everything up to the newline character:

```swift
extension Data {
    // ...

    mutating func parseTreeItem() throws -> TreeItem {
        let mode = String(decoding: remove(upTo: 0x20), as: UTF8.self)
        let name = String(decoding: remove(upTo: 0), as: UTF8.self)
        let hashData = remove(upTo: "\n".utf8.first!)
        print(mode, name, hashData.count)
    }
}
```

10:13 We need to convert the hash data into a string, but let's first print what we already have so that we can check that the file mode and file name get parsed correctly. To get this to print, we still need to call the parse method from `readObject`:

```swift
public struct Repository {
    // ...

    func readObject(_ hash: String) throws -> Object {
        // todo verify that this is an actual hash
        let objectPath = "\(hash.prefix(2))/\(hash.dropFirst(2))"
        let data = try Data(contentsOf: gitURL.appendingPathComponent("objects/\(objectPath)")).decompressed
        var remainder = data
        let typeStr = String(decoding: remainder.remove(upTo: 0x20), as: UTF8.self)
        remainder.remove(upTo: 0)
        switch typeStr {
        case "blob": return .blob(remainder)
        case "tree": return try .tree(remainder.parseTreeItems())
        default: fatalError()
        }
    }
}
```

11:19 The console shows the file mode, the file name, and the number of bytes in the hash data, 20. So things are looking good so far.

11:36 There are multiple ways to convert the hash data into a hexadecimal string. There's probably a smart low-level way to do it, but we'll keep it simple and map over each byte, converting each one into a two-digit hex value. This conversion is done with the `String` initializer that takes the byte as a value and a radix of 16:

```swift
extension Data {
    // ...

    mutating func parseTreeItem() throws -> TreeItem {
        let mode = String(decoding: remove(upTo: 0x20), as: UTF8.self)
        let name = String(decoding: remove(upTo: 0), as: UTF8.self)
        let hashData = prefix(20)
        removeFirst(20)
        let hash = hashData.map { byte in
            String(byte, radix: 16)
        }
        print(hash)
        fatalError()
    }
}

// prints: ["a5", "c1", "96", "67", "71", "2", "54", "f8", "35", "8", "5b", "99", "72", "6e", "52", "34", "57", "15", "e", "3"]
```

13:37 Printing out the hash, we can see that we have an array of hexadecimal representations, but some of them are single digits. As a quick fix, we prepend a zero character if a byte's string is a single character in length. There are more optimized ways of doing this, but it does the job for now. After joining the byte strings together, we can return the parsed `TreeItem`:

```swift
extension Data {
    // ...

    mutating func parseTreeItem() throws -> TreeItem {
        let mode = String(decoding: remove(upTo: 0x20), as: UTF8.self)
        let name = String(decoding: remove(upTo: 0), as: UTF8.self)
        let hashData = remove(upTo: "\n".utf8.first!)
        let hash = hashData.map { byte in
            let result = String(byte, radix: 16)
            return result.count == 1 ? "0\(result)" : result
        }.joined()
        return TreeItem(mode: mode, name: name, hash: hash)
    }
}
```

## Multiple Tree Items

15:03 The tests are passing, but let's create another commit with a tree that has more than one item and make sure our code keeps working. We create a second file in a subdirectory called `nested`, and we commit it to the repository:

![](https://d2sazdeahkz1yk.cloudfront.net/images/358-1.png)

15:46 The repository now contains four more objects. There's a new commit object with a pointer to the old commit and pointer to a new tree object. There's another new tree object for the nested directory and a blob object for the file in that directory:

![](https://d2sazdeahkz1yk.cloudfront.net/images/358-2.png)

16:16 When we inspect the new commit object, we can see the hash of its tree. We also see the commit's parent, i.e. the first commit of the repository:

![](https://d2sazdeahkz1yk.cloudfront.net/images/358-3.png)

16:33 Looking at the new commit's tree, we see it contains two items — our first file, and the tree of the new, nested directory:

![](https://d2sazdeahkz1yk.cloudfront.net/images/358-4.png)

16:59 Printing the nested tree, we see it contains a pointer to `my-second-file`, which contains the text `Another test`:

![](https://d2sazdeahkz1yk.cloudfront.net/images/358-5.png)

17:10 We expand our first test to also check that the second file can be read:

```swift
final class PureSwiftGitTests: XCTestCase {
    func testReadBlob() throws {
        let obj = try repo.readObject("a5c19667710254f835085b99726e523457150e03")
        let expected = Object.blob("Hello, world\n".data(using: .utf8)!)
        XCTAssertEqual(obj, expected)
        
        let obj2 = try repo.readObject("9b4acc503d46e9fda88c9701b37f9d96e33ceb84")
        let expected2 = Object.blob("Another test\n".data(using: .utf8)!)
        XCTAssertEqual(obj2, expected2)
    }

    // ...
}
```

17:42 We also want to parse the new commit, which contains two tree items:

```swift
final class PureSwiftGitTests: XCTestCase {
    // ...

    func testReadTree() throws {
        let obj = try repo.readObject("c1be61088247955e5bda5984cbc675b7bd2751db")
        let expected = Object.tree([
            TreeItem(mode: "100644", name: "my-file", hash: "a5c19667710254f835085b99726e523457150e03"),
            TreeItem(mode: "040000", name: "nested", hash: "75b335a08dfaa6fe96127d63e514a1ea488ec5be")
        ])
        XCTAssertEqual(obj, expected)
    }
}
```

18:23 This doesn't pass. It looks like we made a mistake assuming there are newline characters between the tree items; these might just be inserted to format the output of `cat-file`. So, perhaps we should just read the first 20 bytes to parse a tree item's hash instead of expecting a newline:

```swift
extension Data {
    // ...

    mutating func parseTreeItem() throws -> TreeItem {
        let mode = String(decoding: remove(upTo: 0x20), as: UTF8.self)
        let name = String(decoding: remove(upTo: 0), as: UTF8.self)
        let hashData = prefix(20)
        removeFirst(20)
        let hash = hashData.map { byte in
            let result = String(byte, radix: 16)
            return result.count == 1 ? "0\(result)" : result
        }.joined()
        return TreeItem(mode: mode, name: name, hash: hash)
    }
}
```

19:47 The test still fails, but this time there's a difference in the file modes of what we read and what we expect. The nested directory's file mode is actually `40000`, and not the `040000` we expected. Once we adjust this in our test, it passes:

```swift
final class PureSwiftGitTests: XCTestCase {
    // ...

    func testReadTree() throws {
        let obj = try repo.readObject("c1be61088247955e5bda5984cbc675b7bd2751db")
        let expected = Object.tree([
            TreeItem(mode: "100644", name: "my-file", hash: "a5c19667710254f835085b99726e523457150e03"),
            TreeItem(mode: "40000", name: "nested", hash: "75b335a08dfaa6fe96127d63e514a1ea488ec5be")
        ])
        XCTAssertEqual(obj, expected)
    }
}
```

## Next Up: Commits

20:35 That's it for tree objects in Git. We can now read a tree and the items it contains all the way down to get all the contents of the tree. What's left is the reading of commit objects. This will be a bit more work because commits follow a format that's similar to email headers, including the author, a parent commit, a value, and so on. Let's take a look at this next time.
