00:06 In this series, we've been writing various `AsyncSequence`s using an `AsyncIterator`. This requires a lot of boilerplate code, as demonstrated by the following example, where the only logic specific to this sequence is the single line inside the iterator's `next` method:

```swift
struct Pages<Base: AsyncSequence>: AsyncSequence where Base.Element == XMLEvent {
    var base: Base
    typealias Element = Page
    
    struct AsyncIterator: AsyncIteratorProtocol {
        var base: Base.AsyncIterator
        
        mutating func next() async throws -> Element? {
            try await base.parsePage()
        }
    }
    
    func makeAsyncIterator() -> AsyncIterator {
        AsyncIterator(base: base.makeAsyncIterator())
    }
}
```

00:43 Today we'll explore another API for creating an asynchronous sequence: `AsyncStream`. It comes in two versions. One is initialized with `init(_:build:)`, which takes a build function. In this function, we receive a continuation. This closure isn't marked `async`, because this version is meant to interface with non-async APIs.

01:15 The other version is initialized with `init(unfolding:onCancel:)`, which takes a producing function that's asynchronous. This function is analogous to the `next` function of an async iterator.

## AsyncStream of Pages

01:25 We update the `pages` helper to produce an `AsyncStream` instead of a `Pages` sequence. For the producing function, we create an iterator of `XMLEvent`s, and we call `parsePage` on it. Because `parsePage` is throwing, we need to return an `AsyncThrowingStream`:

```swift
extension AsyncSequence where Element == XMLEvent {
    var pages: AsyncThrowingStream<Page, Error> {
        var it = makeAsyncIterator()
        return AsyncThrowingStream(unfolding: {
            try await it.parsePage()
        })
    }
}
```

02:17 When we use this to load pages from our local file of compressed XML, we see the same results as we did with the `Pages` sequence: memory usage is constant — around 60 MB.

03:14 Even though it's easier to write an `AsyncStream`, the Swift standard library provides custom implementations — mostly of `AsyncSequence`, and not of `AsyncStream`. We suspect this has something to do with optimization.

## Push-Based Stream

03:28 The other `AsyncSteam` API — the one that takes a build function — allows us to output values without worrying about the demand for those values. If we yield more values than are requested, the `AsyncStream` will handle the buffering of those values. This means we push data into the pipeline as soon as it's available, even if nobody has asked for that data yet.

04:50 This is the opposite of how the `unfolding` API works; it only produces a next value when it's requested, thus avoiding the need for buffering. We'll experiment with both versions of `AsyncStream` to see how each of them works.

05:23 In our sample app, we read data from a file using `fileHandle.bytes`, after which we chunk the bytes for decompression. This is inefficient because the asynchronous bytes sequence also reads chunks of data, and it outputs individual bytes. It'd be better to directly read chunks of the correct size from the file, but there's no system API for that yet.

06:14 So let's build our own. We write a function that creates an `AsyncStream` for a file at a given URL. We create this stream with a build function, which receives a continuation. Inside the function, we have to read chunks from the file and pass them into the continuation. Unfortunately, we can't use `fileHandle.read` for this, because it currently has a memory issue. So we have to instead use lower-level functions like `fopen` and `fread`.

07:22 We open the file by calling `fopen` and then passing in the file path and, as the mode, `"r"` for reading. Then we call `fread` to read bytes, specifying a size of `1` to read single bytes and `Compressor.bufferSize` as the number of bytes to read. We also have to pass in a buffer pointer for the bytes to be written to:

```swift
func stream(at url: URL) -> AsyncStream<Data> {
    AsyncStream { continuation in
        let file = fopen(url.path, "r")
        let buffer = UnsafeMutableRawPointer.allocate(byteCount: Compressor.bufferSize, alignment: 1)
        let count = fread(buffer, 1, Compressor.bufferSize, file)
    }
}
```

09:21 We move the `fread` call into a loop to read the entire file, pushing the data chunks into the continuation:

```swift
func stream(at url: URL) -> AsyncStream<Data> {
    AsyncStream { continuation in
        let file = fopen(url.path, "r")
        let buffer = UnsafeMutableRawPointer.allocate(byteCount: Compressor.bufferSize, alignment: 1)
        while true {
            let count = fread(buffer, 1, Compressor.bufferSize, file)
            continuation.yield(Data(bytes: buffer, count: count))
        }
    }
}
```

10:49 When the read bytes `count` is zero, we break out of the while loop. After, we close the file, we deallocate the buffer, and we call `finish` on the continuation:

```swift
func stream(at url: URL) -> AsyncStream<Data> {
    AsyncStream { continuation in
        let file = fopen(url.path, "r")
        let buffer = UnsafeMutableRawPointer.allocate(byteCount: Compressor.bufferSize, alignment: 1)
        while true {
            let count = fread(buffer, 1, Compressor.bufferSize, file)
            guard count > 0 else { break }
            continuation.yield(Data(bytes: buffer, count: count))
        }
        fclose(file)
        buffer.deallocate()
        continuation.finish()
    }
}
```

11:32 Now we can use this data stream to read the file in chunks, passing the data chunks on to the next step:

```swift
func sample() async throws {
    let start = Date.now
    let url = URL(string: "/Users/chris/Downloads/enwik9.xml")!
    let bytes = stream(at: url)
    for try await page in bytes.xmlEvents.pages {
        print(page)
    }
    print("Duration: \(Date.now.timeIntervalSince(start))")
}
```

11:58 By using a larger, uncompressed file, we'll better see how this works. When we use an uncompressed XML file of 1 GB, we see that the memory quickly goes up to 1 GB, and it diminishes slowly over time. This makes sense: the file is read in as quickly as possible, and the data chunks get buffered by the `AsyncStream`. As the for loop iterates over the results, the amount of data in the buffer goes down:

![](https://d2sazdeahkz1yk.cloudfront.net/images/272-1.png)

13:28 This isn't how we want our app to work, but sometimes it's the only option. Apple uses the example of a location manager that sends out location updates. There, the buffer isn't an issue. But for our use case, the other `AsyncStream` API is better suited.

## Pull-Based Stream

14:20 By using `AsyncStream.init(unfolding:onCancel)` instead, we take the buffer out of the chain, and we convert the file reading back to a pull-based operation. This means chunks of data are read from the file on demand — i.e. when the for loop asks for the next `Page`. The asynchronous producing closure — with which we define the stream — doesn't receive a continuation for yielding results. Instead, it returns `Data?`.

14:40 Before creating the stream, we open the file and create the buffer pointer. We move the cleanup steps into a `close` function that can be captured by the closure. We call `close` when the read bytes count is zero:

```swift
func stream(at url: URL) -> AsyncStream<Data>{
    let file = fopen(url.path, "r")
    let buffer = UnsafeMutableRawPointer.allocate(byteCount: Compressor.bufferSize, alignment: 1)
    
    func close() {
        fclose(file)
        buffer.deallocate()
    }

    return AsyncStream {
        let count = fread(buffer, 1, Compressor.bufferSize, file)
        guard count > 0 else {
            close()
            return nil
        }
        return Data(bytes: buffer, count: count)
    }
}
```

16:00 When we create the stream, the file is opened. For each iteration, the stream's closure gets executed. This continues until the closure returns `nil`, at which point the file gets closed.

16:20 When we try using this stream, we see that the memory usage is back at a steady ~60 MB, even while processing the 1 GB file.

## Discussion

16:40 It's good to know the difference between both `AsyncStream` APIs. Each one is useful in its own right. The `build` API, with the buffering, is there for cases where we don't control how data is delivered.

We use the `unfolding` API in cases where we prefer a demand-driven data flow. This is also sometimes referred to as *back pressure* — when we close a faucet, the water stops flowing through the pipe.

18:24 There's still more to be done. We haven't yet looked at cancelation of the stream, nor do we provide any feedback about how much data is being processed. We'll look at these things in a future episode.
