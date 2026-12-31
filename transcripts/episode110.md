00:06 Today we'll continue working on our iOS `RemoteDebugger`. [Last week](https://talk.objc.io/episodes/S01E109-ios-remote-debugger-connecting-with-bonjour), we threw away all the code on the client side and started rebuilding it. It almost looked like sending data worked, but we're not yet correctly listening to all output stream events. So when we tried to send over a large chunk of data, the app stopped working because we didn't check the bytes available for writing.

00:41 The connection to the debugger service, which we establish by using a network service browser, already works. But we can improve the way we handle the output stream. The stream is basically a state machine, and we should observe that it's open with space for writing before sending any data. And if the stream is open but it doesn't have enough space, we should buffer the data.

## Creating a Writer Component

01:59 We could build a buffer into our `RemoteDebugger` class, but to avoid making our code messy, we create a separate class called `BufferedWriter`:

```swift
final class BufferedWriter {
    private let output: OutputStream
    init(_ outputStream: OutputStream) {
        self.output = outputStream
    }
}
```

02:52 Instead of storing the output stream in the `RemoteDebugger`, we now store the writer there:

```swift
final class RemoteDebugger: NSObject, NetServiceBrowserDelegate {
    // ...
    var writer: BufferedWriter?
    // ...

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        var input: InputStream?
        var output: OutputStream?
        service.getInputStream(&input, outputStream: &output)
        CFReadStreamSetDispatchQueue(input, queue)
        guard let o = output else { return }
        writer = BufferedWriter(o)
    }

    // ...
}
```

04:11 The writer's initializer is a good place to set up and open the stream:

```swift
final class BufferedWriter {
    private let output: OutputStream
    private let queue = DispatchQueue(label: "remote debugger writer")
    init(_ outputStream: OutputStream) {
        self.output = outputStream
        CFWriteStreamSetDispatchQueue(outputStream, queue)
        outputStream.open()
    }
}
```

04:35 We set the writer as the stream's delegate so that it'll be called with updates about the stream's state:

```swift
final class BufferedWriter: NSObject, StreamDelegate {
    // ...
    init(_ outputStream: OutputStream) {
        self.output = outputStream
        super.init()
        CFWriteStreamSetDispatchQueue(outputStream, queue)
        outputStream.open()
        outputStream.delegate = self
    }

    func stream(_ aStream: Stream, handle eventCode: Stream.Event) {
        switch eventCode {
        case .openCompleted: // ...
        case .hasBytesAvailable: // ...
        case .hasSpaceAvailable: // ...
        case .errorOccurred: // ...
        case .endEncountered: // ...
        default:
            fatalError("Unknown event \(eventCode)")
        }
    }
}
```

06:15 We know we can try sending data after we receive the `.openCompleted` or `.hasSpaceAvailable` event — in these cases, we call a method, `resume`, which we'll write later. 

The `.hasBytesAvailable` event should never be received, because it applies to input streams only and not output streams. So we remove the event's case from our switch, making the event fall through to the default case:

```swift
final class BufferedWriter: NSObject, StreamDelegate {
    // ...
    private func resume() {

    }

    func stream(_ aStream: Stream, handle eventCode: Stream.Event) {
        switch eventCode {
        case .openCompleted:
            resume()
        case .hasSpaceAvailable:
            resume()
        case .errorOccurred:
            () // todo
        case .endEncountered:
            () // todo
        default:
            fatalError("Unknown event \(eventCode)")
        }
    }
}
```

07:09 We add a "todo" comment on the error and end-of-file cases, because we'll handle those later.

## Writing to the Stream

07:35 For the writer's API, we add a write method that appends data to an internal buffer. Each time we append data, we call `resume`, just in case the output stream is already open and ready for writing:

```swift
final class BufferedWriter: NSObject, StreamDelegate {
    // ...
    private var buffer = Data()
    // ...

    mutating func write(_ data: Data) {
        buffer.append(data)
        resume()
    }

    private func resume() {
    }

    // ...
}
```

08:59 The `resume` method will do the actual writing of bytes from the buffer. It's important to first check that the buffer isn't empty, because an empty byte sent over the output stream is interpreted as an end-of-file character, and this automatically closes the connection.

09:40 As long as the connection is open and it has space available and our buffer isn't empty, we write chunks of data to the stream. The documentation tells us a "reasonable" chunk size is 1,024 bytes:

```swift
final class BufferedWriter: NSObject, StreamDelegate {
    // ...

    private func resume() {
        while output.hasSpaceAvailable && output.streamStatus == .open && !buffer.isEmpty {
            let data = buffer.prefix(1024)
            data.withUnsafeBytes { bytes in
                output.write(bytes, maxLength: data.count)
            }
        }
    }

    // ...
}
```

11:58 The write call returns a number that tells us what happened: it's either a positive number, indicating the number of bytes written; `0`, indicating the stream has reached its end; or `-1`, indicating an error. If we get a number of bytes written, we remove that number of bytes from the beginning of our buffer:

```swift
final class BufferedWriter: NSObject, StreamDelegate {
    // ...

    private func resume() {
        while output.hasSpaceAvailable && output.streamStatus == .open && !buffer.isEmpty {
            let data = buffer.prefix(1024)
            let bytesWritten = data.withUnsafeBytes { bytes in
                output.write(bytes, maxLength: data.count)
            }
            switch bytesWritten {
            case -1: 
                () // todo
            case 0: 
                () // todo
            case 1...:
                buffer.removeFirst(bytesWritten)
            default:
                fatalError()
            }
        }
    }

    // ...
}
```

14:00 It could be the case that not all bytes we tried to write could be written to the output stream. That's why we check the number of bytes actually written and only remove those bytes from our buffer.

## Using BufferedWriter

14:12 The `RemoteDebugger` can now use the buffered writer. We remove all the lines dealing with unsafe (mutable) pointers and bytes and replace them with a single call to the writer:

```swift
final class RemoteDebugger: NSObject, NetServiceBrowserDelegate {
    // ...
    func write<S: Encodable>(action: String, state: S, snapshot: UIView) throws {
        guard let w = writer else { return }

        // ...

        w.write([206] + encodedLength + json)
    }
    // ...
}
```

15:21 We're not yet dealing with error cases, but with the `DebugData` still padded with a megabyte of dummy data, we can test whether or not sending large data over to the debugger already works. 

When we run the app and trigger a state change, we get a crash. This happens because, at first, we trigger data to be sent from the main queue by pressing a button in the UI. Any consequent actions happen on the buffered writer's queue because the output stream's delegate methods are called on that queue. This means our buffer is probably being accessed from multiple queues simultaneously.

16:22 In the writer's `write` method, we dispatch the appending and resuming to the private queue that's also used for delegate methods:

```swift
final class BufferedWriter: NSObject, StreamDelegate {
    // ...
    func write(_ data: Data) {
        queue.async {
            buffer.append(data)
            resume()
        }
    }
    // ...
}
```

17:03 When we run the app now, we see that sending our large test data finally works. It's a good thing we didn't make the `BufferedWriter` specific to our app, because now that we've got it working, it can easily be reused in other places.

17:39 Before we move on, we get rid of the megabyte of padding from `DebugData`. We've tested that our buffer works, so there's no need to keep transferring unnecessarily large data.

## Handling Error Cases

18:04 What's still missing is the error handling. As soon as one of the error cases occurs, we want the buffered writer to close its output stream, and we want it to let the outside world know. We create an enum for the possible results, and we add a callback to the initializer:

```swift
final class BufferedWriter: NSObject, StreamDelegate {
    // ...
    private let onEnd: (Result) -> ()

    enum Result {
        case eof
        case error(Error)
    }

    init(_ outputStream: OutputStream, onEnd: @escaping (Result) -> ()) {
        self.outputStream = outputStream
        self.onEnd = onEnd
        // ...
    }

    // ...
}
```

19:22 Now we can call the `onEnd` closure in case the writing operation returns an error or the end-of-file flag:

```swift
final class BufferedWriter: NSObject, StreamDelegate {
    // ...
    private func resume() {
        while output.hasSpaceAvailable && output.streamStatus == .open && !buffer.isEmpty {
            // ...
            switch bytesWritten {
            case -1:
                output.close()
                onEnd(.error(output.streamError!))
            case 0:
                output.close()
                onEnd(.eof)
            // ...
        }
    }
    // ...
}
```

19:49 We do the same thing in the delegate method that receives stream events:

```swift
final class BufferedWriter: NSObject, StreamDelegate {
    // ...
    func stream(_ aStream: Stream, handle eventCode: Stream.Event) {
        switch eventCode {
        // ...
        case .errorOccurred:
            output.close()
            onEnd(.error(output.streamError!))
        case .endEncountered:
            output.close()
            onEnd(.eof)
        // ...
        }
    }
    // ...
}
```

20:28 In the same place where we initialize the writer from the `RemoteDebugger`, we define the callback that's going to be called with errors. For now, we just print the result to the console. We also remove the writer, since its output stream can no longer be used:

```swift
final class RemoteDebugger: NSObject, NetServiceBrowserDelegate {
    // ...
    var writer: BufferedWriter?
    // ...

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        // ...
        writer = BufferedWriter(o) { [unowned self] result in
            print(result)
            self.writer = nil
        }
    }

    // ...
}
```

21:14 Later, we could use this callback to manage the browser and to try reconnecting to the debugger service.

## Discussion

21:43 Working with streams correctly can be very tricky — especially if you don't yet know your way around them. There are a lot of possibilities for making mistakes, and the type system doesn't catch them for us. We have to use the documentation to find out how to send data and which edge cases to handle. We like that we've wrapped this logic inside `BufferedWriter` and that we can just work with its much simpler interface.

22:15 We've now implemented the sending of our app state to the debugger. Next time, we'll work on the other direction: receiving app states back from the debugger and then applying them.
