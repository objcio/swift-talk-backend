00:06 Up to this point, our Git reimplementation lets us read blobs, trees, and commits from a repository. It's now time to start writing these objects back to disk. And again, we'll start with blobs — because that's the simplest part — and work our way up from there. And after we write an object into our repository, we'll try to use Git to read the object to see if we got it right.

## Computing a Hash

00:41 One of the first things we'll need to do is compute an SHA-1 hash from an object, so we extend the `testReadBlob` test to also assert that the parsed object returns the same hash as the object on disk. This is important because we need to be able to serialize a parsed object back into its original format:

```swift
func testReadBlob() throws {
    let hash = "a5c19667710254f835085b99726e523457150e03"
    let obj = try repo.readObject(hash)
    let expected = Object.blob("Hello, world\n".data(using: .utf8)!)
    XCTAssertEqual(obj, expected)
    XCTAssertEqual(obj.data.sha1, hash)
}
```

01:46 In an extension of `Object`, we write a `data` property that returns the inverse of what we parse — i.e. the word `blob`, along with the blob's size encoded as data, then a zero byte, and then the blob's actual data:

```swift
extension Object {
    var data: Data {
        switch self {

        case .blob(let data):
            return "blob \(data.count)".data(using: .utf8)! + [0] + data

        case .commit(let commit):
            fatalError("TODO")

        case .tree(let array):
            fatalError("TODO")

        }
    }
}
```

02:22 We'll add the implementation of the other two cases at a later stage.

02:32 For the hashing part, we write an extension of `Data`. To construct the `sha1` string, we need to import CryptoKit and use its `SHA1` API. SHA-1 isn't considered to be cryptographically secure anymore, but the API is still available for backward compatibility; we just need to write it as `Insecure.SHA1`. Calling the `hash` method on this type returns a `Digest`, which is some kind of `Collection` of `UInt8` elements. This collection can be turned into a `Data`:

```swift
extension Data {
    var sha1: String {
        let digest = Insecure.SHA1.hash(data: self)

    }
}
```

03:37 We already wrote code to produce a hexadecimal string from a `UInt8` array, in which we also padded the single-digit hexadecimal numbers with leading zeros. We can pull that out to a computed property and reuse it here:

```swift
extension Data {
    var hexString: String {
        map { byte in
            let result = String(byte, radix: 16)
            return result.count == 1 ? "0\(result)" : result
        }.joined()
    }

    var sha1: String {
        let digest = Insecure.SHA1.hash(data: self)
        return Data(digest).hexString
    }
}
```

04:20 The `Insecure.SHA1` API requires macOS 10.15, so we add that to our package definition:

```swift
let package = Package(
    // ...
    platforms: [
        .macOS(.v10_15),
    ],
    // ...
)
```

04:36 Now the code builds and the test succeeds. So, we've successfully read the blob file, parsed it, and computed the same hash from it. That's a big step for the compression part of writing objects into the repository. The next part is actually writing this to disk.

## Writing to Disk

05:05 In a new test, we define some sample blob content, and we create an object with it:

```swift
func testWriteBlob() throws {
    let content = "Sample blob content"
    let obj = Object.blob(content.data(using: .utf8)!)
    // ...
}
```

05:52 Then, we tell the `Repository` to write this data to the Git directory. We write a `writeObject` method that takes an object and returns the hash string of the newly written object.

06:32 Inside this method, we have to turn our object into `Data`, and we have to zlib-compress the data. And just like in `readObject`, we construct the path for this particular object from its hash:

```swift
public struct Repository {
    var url: URL
    init(_ url: URL) {
        self.url = url
    }

    var gitURL: URL {
        url.appendingPathComponent(".git")
    }

    func readObject(_ hash: String) throws -> Object {
        // ...
    }

    func writeObject(_ obj: Object) throws -> String {
        let data = obj.data
        let hash = data.sha1
        let objectPath = "\(hash.prefix(2))/\(hash.dropFirst(2))"
        let url = gitURL.appendingPathComponent("objects").appendingPathComponent(objectPath)


    }
}
```

08:05 Before we can write the data to disk, we need to compress it. We duplicate our `decompressed` property on `Data` and rework it into a `compressed` property. We do this by replacing the buffer decoding function with its encoding counterpart:

```swift
extension Data {
    var decompressed: Data {
        let size = 8_000_000
        let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: size)
        defer { buffer.deallocate() }
        let result = dropFirst(2).withUnsafeBytes({
            let read = compression_decode_buffer(
                buffer,
                size,
                $0.baseAddress!.bindMemory(
                    to: UInt8.self,
                    capacity: 1
                ),
                $0.count,
                nil,
                COMPRESSION_ZLIB
            )
            return Data(bytes: buffer, count: read)
        })
        return result
    }

    var compressed: Data {
        let size = 8_000_000
        let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: size)
        defer { buffer.deallocate() }
        let result = withUnsafeBytes({
            let written = compression_encode_buffer(
                buffer,
                size,
                $0.baseAddress!.bindMemory(
                    to: UInt8.self,
                    capacity: 1
                ), 
                $0.count, 
                nil, 
                COMPRESSION_ZLIB
            )
            return Data(bytes: buffer, count: written)
        })
        return result
    }
}
```

09:22 This compresses the data, but we also need to add a header and a checksum to the file we write to disk. Having dropped the first two bytes read before decompressing, we now need to do the reverse and prepend the two header bytes to the resulting data. When we output the data as hexadecimal integers, we can see that this header should be the byte `0178`. And given how the print command used in the console formats the numbers, we should actually reverse these numbers:

```swift
extension Data {
    // ...
    var compressed: Data {
        // ...
        return [0x78, 0x01] + result
    }
}
```

10:20 We can verify this is correct after we finish our `writeObject` implementation. We tell the compressed object to write to the URL created from the object's hash, and since we'll probably be writing to a new directory (because of the hash prefix), we first tell the file manager to create the directory:

```swift
public struct Repository {
    // ...
    func writeObject(_ obj: Object) throws -> String {
        let data = obj.data
        let hash = data.sha1
        let objectPath = "\(hash.prefix(2))/\(hash.dropFirst(2))"
        let url = gitURL.appendingPathComponent("objects").appendingPathComponent(objectPath)
        let fm = FileManager.default
        try fm.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.compressed.write(to: url)
        return hash
    }
}
```

11:16 We print the returned hash in our test so that we can run `git cat-file` to see the written file:

```swift
func testWriteBlob() throws {
    let content = "Sample blob content"
    let obj = Object.blob(content.data(using: .utf8)!)
    let hash = try repo.writeObject(obj)
    print(hash)
    XCTFail()
}
```

11:42 We run this test and copy the hash from the console. When we run `git cat-file` with the hash, we get an "unable to stream" error. But when we run `od -h` with the file, we can see that the written header correctly shows up as "0178," so we got the order right:

![](https://d2sazdeahkz1yk.cloudfront.net/images/360-1.png)

12:16 So, we're writing the correct header as well as the zlib stream, but we're still missing the checksum at the end of the file.

## Checksum

12:38 We need to construct a so-called [Adler-32 checksum](https://en.wikipedia.org/wiki/Adler-32). Let's try to translate the example algorithm from the Wikipedia page, which is written in C, into Swift. This isn't the most efficient algorithm, but it's simple.

13:14 The first thing we see is that the checksum is a `UInt32`, so that's the type we give our property. We declare two variables, `a` and `b`, which are also both `UInt32`. The variable `a` starts out as `1`, and `b` starts out as `0`. Then we loop over the data to process the bytes in order. Finally, `b` is bit-shifted by 16 positions and combined with `a` using a bitwise OR:

```swift
extension Data {
    var adler32: UInt32 {
        var a: UInt32 = 1
        var b: UInt32 = 0
        for byte in self {
            a = (a + UInt32(byte)) % 65521
            b = (b + a) % 65521
        }
        return (b << 16) | a
    }
}
```

15:14 Back in the `compressed` property, we calculate the checksum from the uncompressed data, we convert it from `UInt32` to `Data`, and we append it to the result:

```swift
extension Data {
    // ...
    var compressed: Data {
        let size = 8_000_000
        let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: size)
        defer { buffer.deallocate() }
        let result = withUnsafeBytes({
            let written = compression_encode_buffer(
                buffer,
                size,
                $0.baseAddress!.bindMemory(
                    to: UInt8.self,
                    capacity: 1
                ), 
                $0.count, 
                nil, 
                COMPRESSION_ZLIB
            )
            return Data(bytes: buffer, count: written)
        })
        var checksum = self.adler32.bigEndian
        let checksumData = Data(bytes: &checksum, count: 4)
        return [0x78, 0x01] + result + checksumData
    }
}
```

16:31 We still get an error from running `git cat-file`:

![](https://d2sazdeahkz1yk.cloudfront.net/images/360-2.png)

16:51 We're almost there. The only thing we forgot is we need to convert the Adler-32 checksum and write it in [big-endian](https://en.wikipedia.org/wiki/Endianness) byte order. This has nothing to do with Git, but it's part of the zlib specification:

```swift
var checksum = self.adler32.bigEndian
```

17:27 Now it works. We also see that the terminal prints a return character after the blob's contents, because there's no trailing newline in our blob. Once we add that, we get a clean output:

```swift
func testWriteBlob() throws {
    let content = "Sample blob content\n"
    let obj = Object.blob(content.data(using: .utf8)!)
    let hash = try repo.writeObject(obj)
    print(hash)
    XCTFail()
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/360-3.png)

17:57 We could also check that if we read this object, we get back the correct result, but what's more important is that Git can parse the file we wrote. So, we can leave `XCTFail` in the test for now, and we'll integrate the test of Git reading our file at some point.

## Next: Writing Trees and Commits

18:20 Finally, we want to write commits, because that's what we do with Git. For that, we also need to write trees. That should be a lot easier now that we have `writeObject`. We basically only need to reverse our parsing to construct the data for the `.tree` and `.commit` cases of `Object`. Let's try that next time.
