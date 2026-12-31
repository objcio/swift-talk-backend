00:06 Today, we'll continue our Git implementation in Swift, which was inspired by the online book [Write Yourself a Git](https://wyag.thb.lt/). So far, we've dealt with blobs and trees, and we need to parse commits next. After that, we'll have the basic building blocks of Git.

## Structure of a Commit

00:46 We'll write a small test for reading a commit object. By running `git log`, we can find the two commits in our repo. We copy the second commit's hash so that we can read its object:

```swift
func testCommit() throws {
    let obj = try repo.readObject("bdf09c59915a4eaa51fe72639a875aeeb0994427")
    print(obj)
    XCTFail()
}
```

01:29 We add a branch for commit objects to the `readObject` method, in which we print the `remainder` data decoded to a string:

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
        case "commit":
            print(String(decoding: remainder, as: UTF8.self))
            fatalError()
        default: fatalError()
        }
    }
}
```

02:06 Running this, we can see the structure of a commit object. It starts with a number of key-value pairs. Each key is followed by a space, and the rest of the line is the value. After the key-value pairs and an empty separator line, the remainder of the string is the message of the commit:

![](https://d2sazdeahkz1yk.cloudfront.net/images/359-1.png)

02:28 There are key-value pairs for the commit's file tree, a parent commit, the author, and the committer. In this case, there's a parent commit, but there can also be multiple parents if the commit is the result of merging two branches, or, if it's the first commit of the repository, no parent at all:

![](https://d2sazdeahkz1yk.cloudfront.net/images/359-2.png)

03:10 We create a `Commit` struct to store this information. We could add individual fields for the author, the committer, and so on, or we could store key-value pairs in an array. In the future, we'll want to be able to compute an SHA-1 hash from the commit, for which the key-value pairs need to be in a consistent order, so we choose to store them in an array. The message can be its own property, because this is always the last part of a commit object:

```swift
public struct Commit: Hashable {
    var metadata: [(String, String)]
    var message: String
}
```

05:01 As the compiler tells us, we can't conform tuples to `Hashable`, so we have to wrap each of them in another struct, `KeyValue`, and make that struct `Hashable`:

```swift
public struct KeyValue: Hashable {
    public var key: String
    public var value: String

    public init(key: String, value: String) {
        self.key = key
        self.value = value
    }
}

public struct Commit: Hashable {
    var metadata: [KeyValue]
    var message: String
}
```

06:05 Finally, we add a `Commit` to the `Object.commit` case as an associated value:

```swift
public enum Object: Hashable {
    case blob(Data)
    case commit(Commit)
    case tree([TreeItem])
}
```

## Parsing Commits

06:13 To start parsing commits, we write a method in an extension on `String`, since commits are stored in a string format, not a binary format. This method can throw, and it returns a `Commit`. The first thing we should do in this method is turn the string into a `Substring` and defer the parsing to that type — even though our aim isn't to write the most efficient code, a substring lets us pop characters off the beginning of the base string without having to copy the string over and over:

```swift
extension String {
    func parseCommit() throws -> Commit {
        var s = self[...]
        return try s.parseCommit()
    }
}

public struct ParseError: Error { }

extension Substring {
    mutating func parseCommit() throws -> Commit {
        throw ParseError()
    }
}
```

07:45 We immediately throw an error in `parseCommit`, because we want to write a simple test before implementing the method:

```swift
func testParseCommit() throws {
    let commit = """
    tree 123
    author 456 test

    The commit message
    """
    let expected = Commit(metadata: [
        .init(key: "tree", value: "123"),
        .init(key: "author", value: "456 test")
    ], message: "The commit message")
    try XCTAssertEqual(commit.parseCommit(), expected)
}
```

09:39 In `parseCommit`, we create a loop that continues until the substring is empty. Inside the loop, we parse and remove pieces off the beginning of the substring. First, we're looking for a key, a space, and a value. But, if there are no key-value pairs left, we might encounter a newline. So we need to remove everything until we see a space or a newline:

```swift
extension Substring {
    mutating func parseCommit() throws -> Commit {
        while !isEmpty {
            let key = remove(while: { $0 != " " && $0 != "\n" })

        }

    }
}
```

10:45 We don't have this `remove(while:)` method yet, but we wrote something very similar on `Data` — `remove(upTo:)` — so we can copy that and tweak it to work on `RangeReplaceableCollection`:

```swift
extension RangeReplaceableCollection {
    @discardableResult
    mutating func remove(while cond: (Element) -> Bool) -> SubSequence {
        let part = prefix(while: cond)
        removeFirst(part.count)
        return part
    }
}
```

11:27 Back in `parseCommit`, we check if the part we removed is empty. If it is, we need to start parsing the commit message. If it's not empty, we know that we've found a key, and we should remove the next character and check that it's a space. If there's no space character, we should throw a parse error as well:

```swift
extension Substring {
    mutating func parseCommit() throws -> Commit {
        while !isEmpty {
            let key = remove(while: { $0 != " " && $0 != "\n" })
            if key.isEmpty {
                // todo: parse message
            } else {
                guard popFirst() == " " else {
                    throw ParseError()
                }

            }
        }

    }
}
```

12:18 If we have a space, we can parse the rest of the line as the value for our key. So, we remove everything up to the newline, and we append a `KeyValue` to a result array:

```swift
extension Substring {
    mutating func parseCommit() throws -> Commit {
        var result: [KeyValue] = []
        while !isEmpty {
            let key = remove(while: { $0 != " " && $0 != "\n" })
            if key.isEmpty {
                // todo: parse message
            } else {
                guard popFirst() == " " else {
                    throw ParseError()
                }
                var value = remove(while: { $0 != "\n" })
                result.append(.init(key: String(key), value: String(value)))
            }
        }

    }
}
```

12:55 We still need to remove the newline after the value as well. But we could also be at the end of the string, in which case there's no newline, so we call `popFirst`, and we ignore the optional character it returns:

```swift
extension Substring {
    mutating func parseCommit() throws -> Commit {
        var result: [KeyValue] = []
        while !isEmpty {
            let key = remove(while: { $0 != " " && $0 != "\n" })
            if key.isEmpty {
                // todo: parse message
            } else {
                guard popFirst() == " " else {
                    throw ParseError()
                }
                let value = remove(while: { $0 != "\n" })
                _ = popFirst()
                result.append(.init(key: String(key), value: String(value)))
            }
        }

    }
}
```

14:03 Let's take a look at the message branch. We arrive there if we've encountered a space or a newline. If the next character is a space, something went wrong and we should throw an error. If it's a newline, we're looking at the empty separator line between the key-value pairs and the commit message. After that, the remainder of the string is the commit message, so we can break out of the `while` loop:

```swift
extension Substring {
    mutating func parseCommit() throws -> Commit {
        var result: [KeyValue] = []
        while !isEmpty {
            let key = remove(while: { $0 != " " && $0 != "\n" })
            if key.isEmpty {
                guard popFirst() == "\n" else { throw ParseError() }
                break
            } else {
                guard popFirst() == " " else {
                    throw ParseError()
                }
                let value = remove(while: { $0 != "\n" })
                _ = popFirst()
                result.append(.init(key: String(key), value: String(value)))
            }
        }

    }
}
```

15:32 After the `while` loop, we can construct a `Commit` value with the key-value pairs as the metadata and the rest of the substring as the commit message:

```swift
extension Substring {
    mutating func parseCommit() throws -> Commit {
        var result: [KeyValue] = []
        while !isEmpty {
            let key = remove(while: { $0 != " " && $0 != "\n" })
            if key.isEmpty {
                guard popFirst() == "\n" else { throw ParseError() }
                break
            } else {
                guard popFirst() == " " else {
                    throw ParseError()
                }
                let value = remove(while: { $0 != "\n" })
                _ = popFirst()
                result.append(.init(key: String(key), value: String(value)))
            }
        }
        return Commit(metadata: result, message: String(self))
    }
}
```

15:54 The parsing test succeeds. To also make the commit reading test pass, we need to finish `readObject` by converting the `remainder` of the commit object into a string and parsing a `Commit` from it:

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
        case "commit":
            let str = String(decoding: remainder, as: UTF8.self)
            return try .commit(str.parseCommit())
        default: fatalError()
        }
    }
}
```

17:21 The reading of the commit object should run without crashing, so we can move on to comparing the return value to an expected result. We run `git cat-file` to see the commit object, and we use that information to construct the `Commit` value we expect to parse:

![](https://d2sazdeahkz1yk.cloudfront.net/images/359-3.png)

```swift
func testCommit() throws {
    let obj = try repo.readObject("bdf09c59915a4eaa51fe72639a875aeeb0994427")
    let expected = Object.commit(Commit(metadata: [
        .init(key: "tree", value: "c1be61088247955e5bda5984cbc675b7bd2751db"),
        .init(key: "parent", value: "c8ac29c05793b566593c308bee71c2428f505f7c"),
        .init(key: "author", value: "Chris Eidhof <chris@example.com> 1684850271 +0200"),
        .init(key: "committer", value: "Chris Eidhof <chris@example.com> 1684850271 +0200")
    ], message: "Second commit\n"))
    XCTAssertEqual(obj, expected)
}
```

19:44 In theory, we now have the tools to analyze a simple repository, or maybe even a complicated one. We can find the latest commit by looking at the head of the repository. From there, we can read the entire commit tree. And we can read each commit's file tree.

## Supporting Multiline Fields

20:20 There's one caveat, which will make our code break on many real-world commits, and that's the lack of support for multiline fields in commits. These are specifically used for GPG signatures, which are long hexadecimal strings spread out over many lines. So let's write a quick test for this. According to the specification, a multiline value is constructed by starting each subsequent line with a space character:

```swift
func testParseMultilineCommit() throws {
    let commit = """
    multiline first
     second
     third

    The commit message
    """
    let expected = Commit(metadata: [
        .init(key: "multiline", value: "first\nsecond\nthird"),
    ], message: "The commit message")
    try XCTAssertEqual(commit.parseCommit(), expected)
}
```

21:18 Where we parse a value for a key-value pair in `parseCommit`, we can add a new loop that repeats as long as we see a space at the start of a line. Inside the loop, we remove the space, and then we take the continuation of the line and append it to the value. We also remove the newline at the end of the line:

```swift
extension Substring {
    mutating func parseCommit() throws -> Commit {
        var result: [KeyValue] = []
        while !isEmpty {
            let key = remove(while: { $0 != " " && $0 != "\n" })
            if key.isEmpty {
                guard popFirst() == "\n" else { throw ParseError() }
                break
            } else {
                guard popFirst() == " " else {
                    throw ParseError()
                }
                var value = String(remove(while: { $0 != "\n" }))
                _ = popFirst()
                while first == " " {
                    removeFirst()
                    let cont = remove(while: { $0 != "\n" })
                    _ = popFirst()
                    value.append(contentsOf: cont)
                }
                result.append(.init(key: String(key), value: value))
            }
        }
        return Commit(metadata: result, message: String(self))
    }
}
```

23:02 Running this, we see that we parse the value as `firstsecondthird`, because we forgot to add a newline before appending a new part to the multiline value:

```swift
extension Substring {
    mutating func parseCommit() throws -> Commit {
        var result: [KeyValue] = []
        while !isEmpty {
            let key = remove(while: { $0 != " " && $0 != "\n" })
            if key.isEmpty {
                guard popFirst() == "\n" else { throw ParseError() }
                break
            } else {
                guard popFirst() == " " else {
                    throw ParseError()
                }
                var value = String(remove(while: { $0 != "\n" }))
                _ = popFirst()
                while first == " " {
                    removeFirst()
                    let cont = remove(while: { $0 != "\n" })
                    _ = popFirst()
                    value.append("\n")
                    value.append(contentsOf: cont)
                }
                result.append(.init(key: String(key), value: value))
            }
        }
        return Commit(metadata: result, message: String(self))
    }
}
```

## Next: Writing Commits

23:39 These are all the basic building blocks of Git. Next, there are two things we can look into. One is to try our code with a real repository and visualize some of the details we can read. And the other thing is to write commits to the repository.
