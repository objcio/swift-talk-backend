00:06 Today we'll work on the last piece of our `AsyncSequence`-based pipeline for decompressing and parsing XML. At the beginning of this pipeline, we input a compressed XML file containing a Wikipedia dump, and at the very end, we need to parse XML events into Wikipedia pages. We'll see how the async/await abstraction helps us with this last step.

## The XML

00:55 The XML's root element is a `mediawiki` element containing a `siteinfo` element, followed by a number of `page` elements. Each `page` contains a `title`, an `id`, and a `revision`:

```xml
<mediawiki xmlns="http://www.mediawiki.org/xml/export-0.3/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.mediawiki.org/xml/export-0.3/ http://www.mediawiki.org/xml/export-0.3.xsd" version="0.3" xml:lang="en">
  <siteinfo>
    ...
  </siteinfo>
  <page>
    <title>AaA</title>
    <id>1</id>
    <revision>
      <id>32899315</id>
      <timestamp>2005-12-27T18:46:47Z</timestamp>
      <contributor>
        <username>Jsmethers</username>
        <id>614213</id>
      </contributor>
      <text xml:space="preserve">#REDIRECT [[AAA]]</text>
    </revision>
  </page>
  <page>
    <title>AlgeriA</title>
    <id>5</id>
    <revision>
      <id>18063769</id>
      <timestamp>2005-07-03T11:13:13Z</timestamp>
      <contributor>
        <username>Docu</username>
        <id>8029</id>
      </contributor>
      <minor />
      <comment>adding cur_id=5: {{R from CamelCase}}</comment>
      <text xml:space="preserve">#REDIRECT [[Algeria]]{{R from CamelCase}}</text>
    </revision>
  </page>
  ...
```

01:26 We want to parse the page elements from this document. At first, we'll only parse a title for each page:

```swift
struct Page {
    var title: String
}
```

01:48 Our stack currently outputs values of `XMLEvent`, which is an enum with cases for the start of an element, the end of an element, and character data. To turn these events into `Page`s, we'll skip everything until we see the start of a `page` element. Then, we'll look for the start of a `title` element and parse everything until the end of the `title` element.

02:32 This might not be completely correct yet, because we're making assumptions about the structure of the XML document. It would fail if `title` elements occur outside of `page` elements, or if a page's revision contains a `title` element as well. Ultimately, we'll have to examine the XML tree to make our parsing more robust.

## Parsing Pages

02:58 We build our parsing on top of an async iterator of `XMLEvent`s. We keep asking the iterator for elements until we see the start of a page, ignoring `.foundCharacters` and `.didEnd` events. Only when we see `didStart(elementName: "page")` do we try parsing a page and returning it. We also ignore any other `.didStart` events. If we loop through all events and arrive at the end, we return `nil`:

```swift
extension AsyncIteratorProtocol where Element == XMLEvent {
    mutating func parsePage() async throws -> Page? {
        while let event = try await next() {
            switch event {
            case .foundCharacters(_): continue
            case .didEnd(elementName: _): continue
            case .didStart(elementName: "page"):
                return try await parsePageContents()
            case .didStart(elementName: _):
                continue // todo
            }
        }
        return nil
    }
}
```

Note: we have to mark this method as `mutating` because calling it advances the iterator.

05:28 Inside `parsePageContents`, we know that we've seen the start of a page element, and therefore we need to look for a title before hitting the end of the page. This method returns a non-optional `Page`, because we throw an error if we can't parse a page:

```swift
extension AsyncIteratorProtocol where Element == XMLEvent {
    // ...
    
    mutating func parsePageContents() async throws -> Page {
        while let event = try await next() {
            
        }
    }
}

struct ParseError: Error {}
```

06:28 While iterating, we look for the start of a title or the end of the page. If we find the start of a title element, we parse its character data and store the result in a variable. When we encounter the end of the page, we make sure we've found a title, and we use it to create and return a `Page`. If we don't have a title, we need to throw an error:

```swift
extension AsyncIteratorProtocol where Element == XMLEvent {
    // ...
    
    mutating func parsePageContents() async throws -> Page {
        var title: String?
        while let event = try await next() {
            switch event {
            case .didStart(elementName: "title"):
                title = try await parseCharacters(until: "title")
            case .didEnd(elementName: "page"):
                guard let t = title else {
                    throw ParseError()
                }
                return Page(title: t)
            default:
                continue
            }
        }
        throw ParseError()
    }
}
```

08:57 In `parseCharacters(until:)`, we build up a string from `.foundCharacters` events. When we find the end of the element, we return the string. If we find anything else — i.e. an opening tag or a different closing tag — we throw an error:

```swift
extension AsyncIteratorProtocol where Element == XMLEvent {
    // ...
    
    mutating func parseCharacters(until tag: String) async throws -> String {
        var result = ""
        while let event = try await next() {
            switch event {
            case .foundCharacters(let str):
                result += str
            case .didEnd(elementName: tag):
                return result
            default:
                throw ParseError()
            }
        }
        throw ParseError()
    }
}
```

## Event-Based Parsing with async/await

10:23 We've written parsers with this functional pattern before, e.g. on `Substring`. But we've only been able to apply this pattern in situations where we had access to all data upfront. On the other hand, when parsing a stream of data, we've always had to keep track of the state of the parser to make sense of the structure being parsed. 

For example, we'd flip Boolean variables indicating whether or not we're in a `page` or in a `title`, in order to interpret the incoming data. This is manageable for simple structures, but it gets more tedious and error-prone for deeper hierarchies or recursive structures. That's why most people prefer DOM-based parsers.

But now that we have async/await, we can almost pretend we're working synchronously on data that's already there. It allows us to write a parser for a stream as if we're working with an array.

## Pages Sequence

13:17 In our sample for loop, we want to append `.pages` to the `xmlEvents` sequence to iterate over `Page` values, like this:

 ```swift
func sample() async throws {
    let start = Date.now
    let url = Bundle.main.url(forResource: "enwik8", withExtension: "zlib")!
    var counter = 0
    let fileHandle = try FileHandle(forReadingFrom: url)
    for try await page in fileHandle.bytes.chunked.decompressed.xmlEvents.pages {
        print(page)
        counter += 1
    }
    print(counter)
    print("Duration: \(Date.now.timeIntervalSince(start))")
}
```

13:36 So we have to write another `AsyncSequence` using the same boilerplate code we're seeing again and again in this series. From the `next` method, we return the result of calling `parsePage` on the iterator:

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

14:43 In an extension of `AsyncSequence` — constrained to sequences with an element type of `XMLEvent` — we write a property:

```swift
extension AsyncSequence where Element == XMLEvent {
    var pages: Pages<Self> {
        Pages(base: self)
    }
}
```

15:13 Now we're printing out pages parsed from the document:

```
...
Page(title: "Australia/Foreign relations")
Page(title: "Australia/Music")
Page(title: "August 13")
Page(title: "Avicenna")
Page(title: "The Ashes")
...
```

15:35 It's trivial to also parse page IDs. In `parsePageContents`, we add a property to store an ID, and we look for an `id` element to obtain its value. Finally, we check that we've found both a title and an ID in order to create a `Page`:

```swift
struct Page {
    var title: String
    var id: String
}

extension AsyncIteratorProtocol where Element == XMLEvent {
    // ...
    mutating func parsePageContents() async throws -> Page {
        var title: String?
        var id: String?
        while let event = try await next() {
            switch event {
            case .didStart(elementName: "title"):
                title = try await parseCharacters(until: "title")
            case .didStart(elementName: "id"):
                id = try await parseCharacters(until: "id")
            case .didEnd(elementName: "page"):
                guard let t = title, let i = id else {
                    throw ParseError()
                }
                return Page(title: t, id: i)
            default:
                continue
            }
        }
        throw ParseError()
    }
    // ...
}
```

## Edge Cases

16:22 Our parser works for the sample document we're using, but it isn't robust when dealing with malformed XML. If a `page` were to include, say, a `revision` element with a `title` in it, then we'd overwrite the page's title with the revision's title. To avoid cases like this, we can look for an opening tag other than `title` and `id`, parse the children of that element, and ignore the results:

```swift
extension AsyncIteratorProtocol where Element == XMLEvent {
    // ...
    mutating func parsePageContents() async throws -> Page {
        var title: String?
        var id: String?
        while let event = try await next() {
            switch event {
            case .didStart(elementName: "title"):
                title = try await parseCharacters(until: "title")
            case .didStart(elementName: "id"):
                id = try await parseCharacters(until: "id")
            case let .didStart(elementName: name):
                try await parseChildren(until: name)
            case .didEnd(elementName: "page"):
                guard let t = title, let i = id else {
                    throw ParseError()
                }
                return Page(title: t, id: i)
            default:
                throw ParseError()
            }
        }
        throw ParseError()
    }
    // ...
}
```

17:42 The `parseChildren` method doesn't return anything; it just makes sure the element is valid XML. It does this by ignoring characters and recursively parsing child elements until it sees the closing tag:

```swift
extension AsyncIteratorProtocol where Element == XMLEvent {
    // ...
    mutating func parseChildren(until tag: String) async throws {
        while let event = try await next() {
            switch event {
            case .foundCharacters: continue
            case let .didStart(elementName: name):
                try await parseChildren(until: name)
            case .didEnd(elementName: tag):
                return
            default:
                throw ParseError()
            }
        }
        throw ParseError()
    }

    // ...
}
```

19:03 Running this, we encounter a `ParseError`. After adding a few breakpoints and printing the event that causes the error, we find out that we hit a `.foundCharacters` event containing some whitespace between XML elements, which can be ignored:

```swift
extension AsyncIteratorProtocol where Element == XMLEvent {
    // ...
    mutating func parsePageContents() async throws -> Page {
        var title: String?
        var id: String?
        while let event = try await next() {
            switch event {
            case .didStart(elementName: "title"):
                title = try await parseCharacters(until: "title")
            case .didStart(elementName: "id"):
                id = try await parseCharacters(until: "id")
            case let .didStart(elementName: name):
                try await parseChildren(until: name)
            case .didEnd(elementName: "page"):
                guard let t = title, let i = id else {
                    throw ParseError()
                }
                return Page(title: t, id: i)
            case .foundCharacters:
                continue
            default:
                print(event)
                throw ParseError()
            }
        }
        throw ParseError()
    }
    // ...
}
```

## Pulling Data from the Network

20:10 By building our parsing stack using async/await, we made it work without needing to load the input data all at once, thus using constant memory. A cool side effect of having written all operations with `AsyncSequence` is that we can now swap out our local file for data loaded over the network.

21:08 For this, we only have to replace the file handle's bytes sequence with an `AsyncBytes` sequence from `URLSession`. Now pages are printed without the source file having to be completely downloaded first:

```swift
func sample() async throws {
    let start = Date.now
//    let url = Bundle.main.url(forResource: "enwik8", withExtension: "zlib")!
//    let fileHandle = try FileHandle(forReadingFrom: url)
    let (bytes, _) = try await URLSession.shared.bytes(from: onlineURL, delegate: nil)
    for try await page in bytes.chunked.decompressed.xmlEvents.pages {
        print(page)
    }
    print("Duration: \(Date.now.timeIntervalSince(start))")
}
```

22:19 Although the memory usage is slightly higher — due to different APIs being used and network buffering — it's still a constant 84 MB throughout the iteration. 

22:57 The for loop wanting to print a page is what's driving everything. When we ask for a page from the `Pages` struct, it asks the `XMLEvents` struct for the necessary events, and the `XMLEvents` struct asks for decompressed data, and so on, all the way to `URLSession` pulling data from the network on demand.

24:43 Next week, we'll take a look at another API: `AsyncStream`.
