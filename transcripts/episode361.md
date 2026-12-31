00:06 There are a few more things we want to do with our Git implementation. [Last time](https://talk.objc.io/episodes/S01E360-git-under-the-hood-writing-blobs), we implemented writing blobs to a repository. Next, we want to add the possibility to write commit and tree objects.

00:27 Writing these objects is basically the reverse of parsing them: we need to transform a Swift type back into a binary data format and write it to disk. This shouldn't be too difficult, since we've already tackled the parsing, so we know what the data should look like. And we only need to generate this data, because we already figured out how to zip the data and add the required checksum when we implemented the writing of blobs.

## Writing Trees

01:02 Let's start with trees. We copy the test for reading a tree, and we rename it to `testWriteTree`. We assert that calling the `writeObject` method on the repository with the sample tree object returns the expected hash:

```swift
func testWriteTree() throws {
    let obj = Object.tree([
        TreeItem(mode: "100644", name: "my-file", hash: "a5c19667710254f835085b99726e523457150e03"),
        TreeItem(mode: "40000", name: "nested", hash: "75b335a08dfaa6fe96127d63e514a1ea488ec5be")
    ])
    let hash = try repo.writeObject(obj)
    XCTAssertEqual(hash, "c1be61088247955e5bda5984cbc675b7bd2751db")
    // todo test that git understands this
}
```

01:54 This tests that the calculated hash is correct, but not that Git actually understands what we write, so there could still be an issue. However, for now, we'll assume it works if the hash is correct.

02:12 We update our blob-writing test to also verify the returned hash, rather than failing:

```swift
func testWriteBlob() throws {
    let content = "Sample blob content\n"
    let obj = Object.blob(content.data(using: .utf8)!)
    let hash = try repo.writeObject(obj)
    XCTAssertEqual(hash, "fe1827d8d0aebb7e7f4f4705492587bc3b0123b7")
}
```

02:44 Running the tests, we hit the fatal error in the `data` property on `Object`, because we haven't implement it for the `.tree` case. Just like blobs, a tree's data lists the object type, the size of the content, a zero byte, and the actual content. We construct the content data by mapping over the array of tree items:

```swift
extension Object {
    var data: Data {
        switch self {
        case .blob(let data):
            return "blob \(data.count)".data(using: .utf8)! + [0] + data
        case .commit(let commit):
            fatalError("TODO")
        case .tree(let array):
            let data = Data(array.map { $0.data }.joined())
            return "tree \(data.count)".data(using: .utf8)! + [0] + data
        }
    }
}
```

03:14 For this to work, we need to write a `data` property on `TreeItem`. We just return an empty `Data` value for now so that the code compiles:

```swift
public struct TreeItem: Hashable {
    var mode: String
    var name: String
    var hash: String

    var data: Data {
        return .init()
    }
}
```

03:38 But to make our test pass, we need to return some actual bytes. For this, we create a string of the tree item's file `mode` and `name`, and we convert the string into data. Then we append the zero-byte separator, followed by a byte representation of the item's `hash` string. On a side note, if we wanted to take this to production, there are many optimizations to make, and one of them would be to store hashes in a more optimal way than as strings:

```swift
public struct TreeItem: Hashable {
    var mode: String
    var name: String
    var hash: String

    var data: Data {
        "\(mode) \(name)".data(using: .utf8)! + [0] + hash.hexBytes
    }
}
```

05:05 Next, we write the `hexBytes` property in an extension of `String`. To construct the bytes, we have to go through the string two characters at a time and transform those characters into bytes. We need to have an even number of characters for this to work, but more specifically, we expect the hash string to have 40 characters, so we add an assertion to check this. Then we create a substring from `self` so that we can efficiently pop pairs of characters off the beginning of the string and turn them into a `UInt8` using the initializer that takes a string and a radix of 16:

```swift
extension String {
    var hexBytes: Data {
        assert(count == 40)
        var result = Data()
        var remainder = self[...]
        while !remainder.isEmpty {
            let digits = remainder.prefix(2)
            remainder.removeFirst(2)
            let byte = UInt8(digits, radix: 16)!
            result.append(byte)
        }
        return result
    }
}
```

07:37 The tree-writing test now passes. It writes a tree that already existed in our repository, so we can use the command line to see if Git can still read it or if we corrupted it by doing something wrong. And it seems to work just fine:

![](https://d2sazdeahkz1yk.cloudfront.net/images/361-1.png)

08:30 To be sure that we aren't looking at an old version of the object, we can also remove the tree object and let the test write it again.

## Writing Commits

09:07 The only thing missing now is the writing of commits. So, we add a new test that compares the result of calling `writeObject` with a `.commit` object to the expected hash:

```swift
func testWriteCommit() throws {
    let obj = Object.commit(Commit(metadata: [
        .init(key: "tree", value: "c1be61088247955e5bda5984cbc675b7bd2751db"),
        .init(key: "parent", value: "c8ac29c05793b566593c308bee71c2428f505f7c"),
        .init(key: "author", value: "Chris Eidhof <chris@example.com> 1684850271 +0200"),
        .init(key: "committer", value: "Chris Eidhof <chris@example.com> 1684850271 +0200")
    ], message: "Second commit\n"))
    let hash = try repo.writeObject(obj)
    XCTAssertEqual(hash, "bdf09c59915a4eaa51fe72639a875aeeb0994427")
}
```

09:55 Then, we have to implement the `.commit` branch of the `Object.data` property, largely following the same structure as the `.tree` branch, except the content data now comes from the `Commit` value:

```swift
extension Object {
    var data: Data {
        switch self {
        case .blob(let data):
            return "blob \(data.count)".data(using: .utf8)! + [0] + data
        case .commit(let commit):
            let data = commit.data
            return "commit \(data.count)".data(using: .utf8)! + [0] + data
        case .tree(let array):
            let data = Data(array.map { $0.data }.joined())
            return "tree \(data.count)".data(using: .utf8)! + [0] + data
        }
    }
}
```

10:26 So, we need to transform a value of the `Commit` struct into data. The shape of this data is reminiscent of an email message; it starts with a list of metadata, where each line consists of a key, then a space, and then the value. After the metadata, there are two newlines, followed by the commit message:

```swift
public struct Commit: Hashable {
    var metadata: [KeyValue]
    var message: String

    var data: Data {
        string.data(using: .utf8)!
    }

    var string: String {
        metadata.map { kv in
            "\(kv.key) \(kv.value)"
        }.joined(separator: "\n")
        + "\n\n"
        + message
    }
}
```

12:01 A metadata value can contain multiple lines, and in the final output, each additional line should start with a space character. We could, for example, add a newline inside the author value:

```swift
func testWriteCommit() throws {
    let obj = Object.commit(Commit(metadata: [
        .init(key: "tree", value: "c1be61088247955e5bda5984cbc675b7bd2751db"),
        .init(key: "parent", value: "c8ac29c05793b566593c308bee71c2428f505f7c"),
        .init(key: "author", value: "Chris\nEidhof <chris@example.com> 1684850271 +0200"),
        .init(key: "committer", value: "Chris Eidhof <chris@example.com> 1684850271 +0200")
    ], message: "Second commit\n"))
    let hash = try repo.writeObject(obj)
    XCTAssertEqual(hash, "633db0bc7a53edbd823da59479069750440d2975")
}
```

If we write this object to disk, Git will interpret the word `Eidhof` as the key of a new metadata field, because it's on a line that doesn't start with a space:

![](https://d2sazdeahkz1yk.cloudfront.net/images/361-2.png)

13:02 To fix this, we need to replace every occurrence of a newline inside a value with a newline and a space:

```swift
public struct Commit: Hashable {
    // ...

    var string: String {
        metadata.map { kv in
            "\(kv.key) \(kv.value.replacingOccurrences(of: "\n", with: "\n "))"
        }.joined(separator: "\n")
        + "\n\n"
        + message
    }
}
```

13:22 Now the written object gets parsed correctly, and after we update the expected hash, the test succeeds:

![](https://d2sazdeahkz1yk.cloudfront.net/images/361-3.png)

## Conclusion

13:54 There are a few extra concepts to consider if we want to read an actual Git repository: branches, pack files, and the index file. Branches are easy: they're just files that point to other branches or commits. The head of a Git repository is related to this; it's nothing more than a reference to a commit in a branch. 

14:28 The index and pack files are a lot harder to read. Pack files are used by Git to efficiently serialize multiple commits. To efficiently store and transport these files, they're compressed using a more complicated binary format than what we've seen so far.

15:01 But we've gotten some insight into the basic data structures of Git. Everything we do with Git translates into these types. And then there are things like pack files, which exist mainly for efficiency.

15:20 Perhaps the most surprising fact to learn is the concept of diffing doesn't exist in Git internally, even though we strongly associate Git with diffing between versions. Under the hood, there are only commits and file trees. Git clients with a graphical interface compute the diffs for commits and pull requests from these trees.

15:50 For now, we'll take a break from this series, but we might revisit it later, because there are more things we could do.
