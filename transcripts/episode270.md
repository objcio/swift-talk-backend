00:06 In the previous episode, we took a large, compressed XML file, and we decompressed it on the fly using Swift's async/await. By reading the file in chunks, we were able to maintain constant memory.

00:25 We tried decoding the chunks into strings, but the way we chunked the data resulted in partial Unicode characters at the start or end of some chunks. We need to take the `AsyncSequence` of chunks and convert it into a data sequence with elements that can be properly decoded into strings — or even better, fed into an XML parser.

## Flattened Sequence

01:19 We write a new sequence, `Flattened`, which can take a base `AsyncSequence` of `Data` and produce a sequence of individual bytes. But rather than being limited to `Data` and bytes, we can make `Flattened` more generic by taking in an `AsyncSequence` of any `Sequence` and producing a sequence of elements of that `Sequence`:

```swift
struct Flattened<Base: AsyncSequence>: AsyncSequence where Base.Element: Sequence {
    var base: Base
    typealias Element = Base.Element.Element
    
    struct AsyncIterator: AsyncIteratorProtocol {
        var base: Base.AsyncIterator
        var buffer: Base.Element.Iterator?
        
        mutating func next() async throws -> Element? {
            

        }
    }
    
    func makeAsyncIterator() -> AsyncIterator {
        AsyncIterator(base: base.makeAsyncIterator())
    }
}
```

03:00 In the iterator's `next` method, we pop the next element off the base sequence. This element is a sequence itself, and we return the elements of that sequence one by one. When the sequence is empty, we take the next sequence from the base sequence and return its elements, and so on, until we reach the end of the base sequence.

03:58 We need to keep the current sequence around between calls to `next`, so we store its iterator in a `buffer` variable. If an iterator is assigned to `buffer` and it returns an element, we return that element. Otherwise — if we don't have a buffer or if the buffer is empty — we start processing the next sequence. Finally, if the base sequence doesn't have any sequences left, we return `nil`:

```swift
struct Flattened<Base: AsyncSequence>: AsyncSequence where Base.Element: Sequence {
    var base: Base
    typealias Element = Base.Element.Element
    
    struct AsyncIterator: AsyncIteratorProtocol {
        var base: Base.AsyncIterator
        var buffer: Base.Element.Iterator?
        
        mutating func next() async throws -> Element? {
            if let el = buffer?.next() {
                return el
            }
            buffer = try await base.next()?.makeIterator()
            guard buffer != nil else { return nil }
            return try await next()
        }
    }
    
    func makeAsyncIterator() -> AsyncIterator {
        AsyncIterator(base: base.makeAsyncIterator())
    }
}
```

05:53 We write a `flattened` property that wraps an `AsyncSequence` of `Sequence`s in a `Flattened` sequence:

```swift
extension AsyncSequence where Element: Sequence {
    var flattened: Flattened<Self> {
        Flattened(base: self)
    }
}
```

06:22 By appending `flattened` to our decompressed data sequence, we get a sequence of bytes. Now we can use the built-in `lines` sequence to iterate over strings of the decompressed XML's lines:

```swift
func sample() async throws {
    let start = Date.now
    let url = Bundle.main.url(forResource: "enwik8", withExtension: "zlib")!
    var counter = 0
    let fileHandle = try FileHandle(forReadingFrom: url)
    for try await line in fileHandle.bytes.chunked.decompressed.flattened.lines {
        print(line)
        counter += 1
    }
    print(counter)
    print("Duration: \(Date.now.timeIntervalSince(start))")
}
```

07:01 This loop is doing a lot of work: reading data from a file, decompressing it, chunking bytes into lines, and decoding strings. And this all happens in a streaming fashion, keeping the memory usage at a constant ~60 MB.

## Parsing XML Data

07:44 The next step is to turn the sequence of lines into a stream of XML elements. Whenever we have to parse XML, we first turn to `NSXMLParser`. Unfortunately, this parser doesn't have an API for processing chunks of XML.

08:57 Instead of DOM-based parsing — where the entire XML structure is loaded into memory — we want to do event-based parsing, which means chunks of XML are parsed, and we get called back with events. With `NSXMLParser`, we can't control how it reads data, so we can't integrate it into our `AsyncSequence` model.

10:33 However, libxml2, available on iOS, is a C library with almost the same API as `NSXMLParser`, and it allows us to control how data is fed into it. We've written a wrapper around libxml2 function calls, and we've added it to the project, so let's see how we can integrate this wrapper.

11:11 We create an `AsyncSequence` of `XMLEvent`s that takes a base sequence of `Data`:

```swift
struct XMLEvents<Base: AsyncSequence>: AsyncSequence where Base.Element == Data {
    var base: Base
    typealias Element = XMLEvent
    
    struct AsyncIterator: AsyncIteratorProtocol {
        var base: Base.AsyncIterator
        
        mutating func next() async throws -> Element? {
            

        }
    }
    
    func makeAsyncIterator() -> AsyncIterator {
        AsyncIterator(base: base.makeAsyncIterator())
    }
}
```

12:47 We create a parser in the iterator. If we can take data from the base sequence, we pass it into a parser, which results in a number of `onEvent` callbacks. We store the `XMLEvent`s from these callbacks in a buffer:

```swift
struct XMLEvents<Base: AsyncSequence>: AsyncSequence where Base.Element == Data {
    var base: Base
    typealias Element = XMLEvent
    
    struct AsyncIterator: AsyncIteratorProtocol {
        var base: Base.AsyncIterator
        let parser = PushParser()
        var buffer: [XMLEvent] = []
        
        mutating func next() async throws -> Element? {
            if let data = try await base.next() {
                parser.onEvent = { event in
                    buffer.append(event)
                }
                parser.process(data)

            }

        }
    }
    
    func makeAsyncIterator() -> AsyncIterator {
        AsyncIterator(base: base.makeAsyncIterator())
    }
}
```

14:01 If the buffer is non-empty, we return the first element. Otherwise, we try getting more data from the base sequence and passing that data to the parser. If there's no more data in the base sequence, we clean up the parser and we return `nil`:

```swift
struct XMLEvents<Base: AsyncSequence>: AsyncSequence where Base.Element == Data {
    var base: Base
    typealias Element = XMLEvent
    
    struct AsyncIterator: AsyncIteratorProtocol {
        var base: Base.AsyncIterator
        let parser = PushParser()
        var buffer: [XMLEvent] = []
        
        mutating func next() async throws -> Element? {
            if !buffer.isEmpty {
                return buffer.removeFirst()
            }
            if let data = try await base.next() {
                parser.onEvent = { event in
                    buffer.append(event)
                }
                parser.process(data)
                return try await next()
            }
            parser.finish()
            return nil
        }
    }
    
    func makeAsyncIterator() -> AsyncIterator {
        AsyncIterator(base: base.makeAsyncIterator())
    }
}
```

15:56 We get a compiler error because we can't mutate `buffer` from an escaping closure. One way to solve this is by creating a local buffer variable, `newEvents`, and assigning it to the `buffer` property after the parsing. This is possible because `process` runs synchronously:

```swift
struct XMLEvents<Base: AsyncSequence>: AsyncSequence where Base.Element == Data {
    var base: Base
    typealias Element = XMLEvent
    
    struct AsyncIterator: AsyncIteratorProtocol {
        var base: Base.AsyncIterator
        let parser = PushParser()
        var buffer: [XMLEvent] = []
        
        mutating func next() async throws -> Element? {
            if !buffer.isEmpty {
                return buffer.removeFirst()
            }
            if let data = try await base.next() {
                var newEvents: [XMLEvent] = []
                parser.onEvent = { event in
                    newEvents.append(event)
                }
                parser.process(data)
                buffer = newEvents
                return try await next()
            }
            parser.finish()
            return nil
        }
    }
    
    func makeAsyncIterator() -> AsyncIterator {
        AsyncIterator(base: base.makeAsyncIterator())
    }
}
```

17:11 Then we add a property to create an `XMLEvents` sequence out of a `Data` sequence:

```swift
extension AsyncSequence where Element == Data {
    var xmlEvents: XMLEvents<Self> {
        XMLEvents(base: self)
    }
}
```

17:42 Finally, we remove the flattening and data chunking from our pipeline, and we use the above `xmlEvents` sequence instead. When we print out the starts of parsed XML elements, we see that it works:

```swift
func sample() async throws {
    let start = Date.now
    let url = Bundle.main.url(forResource: "enwik8", withExtension: "zlib")!
    var counter = 0
    let fileHandle = try FileHandle(forReadingFrom: url)
    for try await event in fileHandle.bytes.chunked.decompressed.xmlEvents {
        guard case let .didStart(name) = event else { continue }
        print(name)
        counter += 1
    }
    print(counter)
    print("Duration: \(Date.now.timeIntervalSince(start))")
}

/*
mediawiki
siteinfo
sitename
base
generator
case
namespaces
[...]
page
title
id
revision
id
timestamp
[...]
*/
```

## Next: Parsing XML Elements

18:58 The difficult thing about event-based parsing is that it requires a lot of work to maintain context for the parser delegate: we need to keep track of the state we're in to interpret incoming events.

19:30 But in the next episode, we'll see how we can leverage the asynchronous context to avoid the delegate pattern. Thanks to async/await, we can write parsing functions like we would on a normal array of XML events, which is much easier than parsing with events and delegates.
