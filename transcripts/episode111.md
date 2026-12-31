00:06 Today we'll enable our iOS client to receive states from the remote debugger running on the Mac. This allows us to go back in time to previously submitted app states. In order to receive states back, we'll copy the buffered writer class we wrote [last week](https://talk.objc.io/episodes/S01E110-ios-remote-debugger-sending-data) and turn it into a reader.

## Creating a Reader

00:50 We copy and paste `BufferedWriter` and rename it to `Reader`. We don't need the resume or write methods or the buffer property, so we remove all of them. We change the output stream property to be an input stream, and we rename the `onEnd` callback to `onResult`:

```swift
final class Reader: NSObject, StreamDelegate {
    private let input: InputStream
    private let queue = DispatchQueue(label: "remote debugger reader")
    private let onResult: (Result) -> ()
    
    // ...
}
```

01:46 We keep the end-of-file and error cases of the `Result` enum, but we need an additional case for a received chunk of data:

```swift
final class Reader: NSObject, StreamDelegate {
    // ...

    enum Result {
        case eof
        case error(Error)
        case chunk(Data)
    }

    // ...
}
```

01:55 We update the initializer to take an input stream, and we rename its callback parameter to `onResult`. We also replace the function that sets the stream's dispatch queue with the "read" version:

```swift
final class Reader: NSObject, StreamDelegate {
    // ...

    init(_ inputStream: InputStream, onResult: @escaping (Result) -> ()) {
        self.input = inputStream
        self.onResult = onResult
        super.init()
        CFReadStreamSetDispatchQueue(inputStream, queue)
        inputStream.open()
        inputStream.delegate = self
    }

    // ...
}
```

02:30 The delegate method that receives stream events now has to deal with events relevant to reading instead of writing. We replace the `.hasSpaceAvailable` case with `.hasBytesAvailable`, which signifies that bytes can be read. We don't have to do anything in the `.openCompleted` event, and the reader handles the error and end-of-file cases the same way the writer does:

```swift
final class Reader: NSObject, StreamDelegate {
    // ...
    
    func stream(_ aStream: Stream, handle eventCode: Stream.Event) {
        switch eventCode {
        case .openCompleted:
            ()
        case .hasBytesAvailable:
            // todo read
            
        case .errorOccurred:
            input.close()
            onResult(.error(input.streamError!))
        case .endEncountered:
            input.close()
            onResult(.eof)
        default:
            fatalError("Unknown event \(eventCode)")
            
        }
    }
}
```

03:29 If the stream has bytes available, we can read a chunk of data from it. We create a `Data` buffer with the reasonable chunk size — 1,024 — and we pass it to the input stream's read method:

```swift
case .hasBytesAvailable:
    let chunkSize = 1024
    var data = Data(count: chunkSize)
    let bytesRead = data.withUnsafeMutableBytes { bytes in
        input.read(bytes, maxLength: chunkSize)
    }
```

04:20 The stream's read method can either return `0` to indicate end-of-file, `-1` in case of an error, or a positive number indicating the number of bytes read. This is similar to the output stream's write method, so we use roughly the same switch statement as last week, with the addition of calling `onResult` with the read chunk of data:

```swift
case .hasBytesAvailable:
    let chunkSize = 1024
    var data = Data(count: chunkSize)
    let bytesRead = data.withUnsafeMutableBytes { bytes in
        input.read(bytes, maxLength: chunkSize)
    }
    switch bytesRead {
    case -1:
        input.close()
        onResult(.error(input.streamError!))
    case 0:
        input.close()
        onResult(.eof)
    case 1...:
        onResult(.chunk(data.prefix(bytesRead)))
    default:
        fatalError()
    }
```

05:44 The code now compiles, so we can move on by adding a `Reader` to the `RemoteDebugger` class. In the reader's result callback, we print the result to the console so we can test whether or not the reader works:

```swift
final class RemoteDebugger: NSObject, NetServiceBrowserDelegate {
    // ...
    var reader: Reader?
    // ...
    
    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        // ...
        
        if let i = input {
            reader = Reader(i) { result in
                print(result)
            }
        }
    }

    // ...
}
```

## Creating a Decoder

08:05 We're receiving chunks of data from the reader, but we still have to make sense of this data. The `RemoteDebugger` communicates using the [JSON over TCP](https://github.com/turn/json-over-tcp#protocol) protocol, which means each message starts with a single byte containing the number 206, followed by four bytes containing the length of JSON data that should be read. Finally, it ends with the actual JSON data. 

The `Reader` doesn't know about this specific protocol, nor do we want it to. So we create a new struct that can take chunks of data from the reader and decode messages by following the protocol:

```swift
struct JSONOverTCPDecoder {
    func decode(_ data: Data) {
        
    }
}
```

11:19 The decode method returns nothing because we only use it to append chunks of data. When the decoder has received enough chunks to successfully decode a complete message, it will call us back with the result. We let the initializer take a callback, and we make the decoder generic over the result type:

```swift
struct JSONOverTCPDecoder<S: Decodable> {
    private let onResult: (S) -> ()

    init(_ onResult: @escaping (S) -> ()) {
        self.onResult = onResult
    }

    func decode(_ data: Data) {
        
    }
}
```

12:49 We add a buffer to the decoder, to which it can append data chunks. Because the `decode` method mutates the buffer property and it's in a struct, we have to mark it as `mutating`:

```swift
struct JSONOverTCPDecoder<S: Decodable> {
    private let onResult: (S) -> ()
    private var buffer = Data()
    
    init(_ onResult: @escaping (S) -> ()) {
        self.onResult = onResult
    }
    
    mutating func decode(_ data: Data) {
        buffer.append(data)
    }
}
```

13:29 In addition to a successfully decoded result, the `onResult` callback should also be able to communicate a failure in case, for example, the message couldn't be decoded. We could wrap the result in an enum with success and error cases, but to keep things simple, we turn the result passed to the callback optional instead:

```swift
private let onResult: (S?) -> ()
```

14:10 We know we need at least five bytes to decode a message: one signature byte and four bytes containing the length of the JSON data. We assert that the first byte in the buffer equals 206. If that first byte is anything else, it means someone is sending us unexpected data, in which case we call the callback with `nil`:

```swift
struct JSONOverTCPDecoder<S: Decodable> {
    // ...
    
    mutating func decode(_ data: Data) {
        buffer.append(data)
        while buffer.count > 5 {
            guard buffer.removeFirst() == 206 else {
                onResult(nil) // error
                return
            }
            
        }
    }
}
```

16:05 The next four bytes must contain the size of the JSON data. We take a four-byte chunk of data off the beginning of the buffer and convert it to an `Int32`:

```swift
struct JSONOverTCPDecoder<S: Decodable> {
    // ...
    
    mutating func decode(_ data: Data) {
        buffer.append(data)
        while buffer.count > 5 {
            guard buffer.removeFirst() == 206 else {
                onResult(nil) // error
                return
            }
            let sizeData = buffer.prefix(4)
            buffer.removeFirst(4)
            assert(sizeData.count == 4)
            let count: Int32 = sizeData.withUnsafeBytes { $0.pointee }
        }
    }
}
```

17:04 Once we know the length of the message, we move into a different state: we have to collect data until the number of bytes equals `count`, after which we can try decoding the message. We store the number of bytes expected as an `Int?`, which we also use to signal which state we're in. If it's `nil`, it means we haven't yet received anything. Otherwise, it means we've read the first five bytes and we're in the process of receiving a certain number of bytes:

```swift
struct JSONOverTCPDecoder<S: Decodable> {
    // ...
    private var bytesExpected: Int?
    // ...
    
    mutating func decode(_ data: Data) {
        buffer.append(data)
        while buffer.count > 5 {
            // ...
            let count: Int32 = sizeData.withUnsafeBytes { $0.pointee }
            bytesExpected = Int(count)
        }
    }
}
```

17:53 Until we've decoded the number of bytes to expect, we check if the buffer contains at least five bytes. Once we do have a number of expected bytes, we check if the buffer is as at least as long as that number of bytes. If so, it means we've received the entire message and we can try to decode it:

```swift
struct JSONOverTCPDecoder<S: Decodable> {
    // ...
    private var bytesExpected: Int?
    // ...
    
    mutating func decode(_ data: Data) {
        buffer.append(data)
        if buffer.count > 5 && bytesExpected == nil {
            // ...
            bytesExpected = Int(count)
        }
        if let b = bytesExpected, buffer.count >= b {
            let jsonData = buffer.prefix(b)
            buffer.removeFirst(b)
            let decoder = JSONDecoder()
            let s = try? decoder.decode(S.self, from: jsonData)
            onResult(s)
        }
    }
}
```

21:18 The buffer can be longer than the message we're processing because we may have already received a (partial) second message. Currently, we don't trigger the processing of the rest of the buffer after we've attempted to decode the first message. Instead, we write a reminder in a comment saying we should wrap the decoding in a loop in order to process the entire buffer.

## Decoding Chunks from the Reader

22:24 Let's put the decoder to work. We add a decoder to the `RemoteDebugger`, and we pass data chunks from the `Reader` to it. The decoder simply prints a decoded result to the console:

```swift
final class RemoteDebugger<State: Decodable>: NSObject, NetServiceBrowserDelegate {
    // ...

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        // ...
        
        if let i = input {
            var decoder = JSONOverTCPDecoder<State> { result in
                print(result)
            }
            reader = Reader(i) { result in
                switch result {
                case .chunk(let data): decoder.decode(data)
                default: () // todo
                }
            }
        }
    }

```

The decoder needs to know the type of result it's expected to decode, so we add a generic `State` parameter to the `RemoteDebugger`. In the app delegate, we specify this parameter to be our specific `AppState`:

```swift
class AppDelegate: UIResponder, UIApplicationDelegate {
    // ...
    let debugger = RemoteDebugger<AppState>()
    // ...
}
```

25:30 The `RemoteDebugger` now has two different generic parameters; the decodable `State` parameter is used for reading, and the write method has a generic, encodable `S` parameter. In reality, we read and write a single type: `AppState`. So we clean things up by replacing the `S` parameter of the write method with `State` as well. `State` then has to be `Codable` — meaning it's both encodable and decodable:

```swift
final class RemoteDebugger<State: Codable>: NSObject, NetServiceBrowserDelegate {
    // ...
    func write(action: String, state: State, snapshot: UIView) throws {
        // ...
    }
    // ...
}
```

25:58 We run the app and the debugger, and we trigger some state changes. When we select a received state in the debugger and send it back, we see that the app prints a decoded `AppState` value in the console.

26:29 All that's left to do is to apply a received app state, so we let the `RemoteDebugger` take an optional callback, into which it passes decoded states:

```swift
final class RemoteDebugger<State: Codable>: NSObject, NetServiceBrowserDelegate {
    // ...
    var onReceive: ((State) -> ())?
    // ...

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        // ...
        
        if let i = input {
            var decoder = JSONOverTCPDecoder<State> { result in
                if let r = result {
                    self.onReceive?(r)
                } else {
                    print("Decoding error")
                }
            }
            reader = Reader(i) { /*...*/ }
        }
    }

    // ...
}
```

27:41 In the app delegate, we supply the callback that tells the driver to apply a state. The callback will be called on the reader's queue, and applying a state is a UI update, so we have to dispatch the call to the driver to the main thread:

```swift
class AppDelegate: UIResponder, UIApplicationDelegate {
    let driver = Driver<AppState, AppState.Message>(/*...*/)
    let debugger = RemoteDebugger<AppState>()

    // ...

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplicationLaunchOptionsKey: Any]?) -> Bool {
        // ...
        debugger.onReceive = { [driver] state in
            DispatchQueue.main.async {
                driver.changeState(state)
            }
        }
        // ...
    }
    // ...
}
```

## Conclusion

28:46 In addition to sending its app state to the debugger, the app can now receive app states back from the `RemoteDebugger` and apply them.

28:59 We like how the networking code consists of decoupled components like the buffered writer, the reader, and the decoder. It's also nice that `JSONOverTCPDecoder` is a struct we can test in isolation; it doesn't depend on any of the other parts.

29:14 There's still code we can clean up further, but we're saving that for the next episode.
