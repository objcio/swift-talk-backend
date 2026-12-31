00:06 Over the past few weeks, we've built remote debugging into our app, for which we wrote networking components, including a buffered writer, a reader, and a decoder. Today we'll try out the new Network framework, and hopefully this will allow us to delete most of our code again.

The Network framework sits at a higher level than the input and output streams we've been using. By relying on the new framework, we can avoid writing a lot of boilerplate code.

01:11 Let's first take a look at our current setup. We run our Recordings iOS app in the simulator, and it connects to the debugger app that runs on the Mac. When we do anything in Recordings, like creating a new folder or navigating between folders, the app sends its app state to the debugger.

01:36 We can select previously received states and inspect them in the debugger. And the communication between the applications works both ways, because we can also send the selected state back to the iOS app. The app then applies that state as if it went back in time.

02:05 On the client's side — the Recordings app — a connection with the debugger is made over Bonjour. The app uses a network service browser to find the debugger. Once it's found the service, the app gets input and output streams from it and uses those to communicate with the debugger. Now we want to get rid of this reading and writing logic and use the Network framework instead.

## Sending Data

02:56 We change the deployment target to iOS 12 so that we can import the Network framework:

```swift
import Network
```

03:29 Then we remove a lot of code, including the reader and writer properties of the `RemoteDebugger` class. We also remove the setup of input and output streams from the service browser delegate method. We keep the write method we used to send data because we can reuse most of it.

04:17 We still use the network service browser to find the service advertised by the Mac app. Once the debugger service is found, we ask the Network framework for an endpoint representing the service:

```swift
final class RemoteDebugger<State: Codable>: NSObject, NetServiceBrowserDelegate {
    let browser = NetServiceBrowser()
    // ...

    override init() {
        super.init()
        browser.delegate = self
        browser.searchForServices(ofType: "_debug._tcp", inDomain: "local")
    }
    
    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        let endpoint = NWEndpoint.service(name: service.name, type: service.type, domain: service.domain, interface: nil)
        
    }

    // ...
}
```

05:10 Then we create a connection with the endpoint. The connection initializer takes parameters describing the kind of connection we wish to make. In our case, we use the TCP initializer with default options. We open the connection by calling `start`, and we store it as a property:

```swift
final class RemoteDebugger<State: Codable>: NSObject, NetServiceBrowserDelegate {
    // ...
    let queue = DispatchQueue(label: "remoteDebugger")
    var connection: NWConnection?
    // ...

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        let endpoint = NWEndpoint.service(name: service.name, type: service.type, domain: service.domain, interface: nil)
        let parameters = NWParameters(tls: nil, tcp: NWProtocolTCP.Options())
        connection = NWConnection(to: endpoint, using: parameters)
        connection?.start(queue: queue)
    }

    // ...
}
```

07:21 We're now ready to send data over the connection. We uncomment the code in the write method, which creates the payload we want to send to the debugger. This is the same code we used in the previous version, except for the last line, where we now use the `connection`, instead of the buffered writer, to send our bytes:

```swift
final class RemoteDebugger<State: Codable>: NSObject, NetServiceBrowserDelegate {
    // ...

    func write(action: String, state: State, snapshot: UIView) throws {
        let image = snapshot.capture()!
        let imageData = UIImagePNGRepresentation(image)!
        let data = DebugData(state: state, action: action, imageData: imageData)
        let encoder = JSONEncoder()
        let json = try! encoder.encode(data)
        var encodedLength = Data(count: 4)
        encodedLength.withUnsafeMutableBytes { bytes in
            bytes.pointee = Int32(json.count)
        }
        connection?.send(content: [206] + encodedLength + json, completion: .idempotent)
    }
}
```

08:06 The completion handler of the connection's send method looks slightly different than what we're used to because it's an enum that allows you to pass in either a closure with the `.contentProcessed` case, or the `.idempotent` case if you don't need a completion handler.

08:31 We run the app and we see that connecting and sending data works just like before. This means we can delete the entire `BufferedWriter` class.

## Receiving Data

09:04 The Network framework has an API for receiving data that's rather different than the one our `Reader` class has. The connection's `receive` method has two different overloads. The first one, `receive(completion:)`, takes a completion handler that's called with all the data that's received until the connection closes or an error occurs. In the second overload, we can specify minimum and maximum lengths, allowing us to read bytes while the connection stays open:

```swift
connection?.receive(minimumIncompleteLength: 0, maximumLength: 1024, completion: { data, _, _, _ in
    // ...
})
```

09:59 Whenever we get data in the completion handler, we feed it into our `JSONOverTCPDecoder`:

```swift
final class RemoteDebugger<State: Codable>: NSObject, NetServiceBrowserDelegate {
    // ...

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        // ...
        startReading()
    }
    
    func startReading() {
        var decoder = JSONOverTCPDecoder<State> { [unowned self] result in
            guard let r = result else { return }
            self.onReceive?(r)
        }
        connection?.receive(minimumIncompleteLength: 0, maximumLength: 1024, completion: { data, _, _, _ in
            guard let d = data else { print("Error"); return }
            decoder.decode(d)
        })
    }

    // ...
}
```

11:32 Running the app, it seems to work, but the problem is that we can only receive a state once. If we want to send a second state from the debugger to our app, nothing happens. This is how the API works: if we call `receive` once, we also get called back with data only once. If we want to keep receiving, we also have to keep calling the `receive` method. 

12:45 We want to create a loop by recursively calling `startReading` from the callback again. This means we have to pull the decoder out of the method because we want to reuse the single decoder for all received data. We create a property for the decoder, and we instantiate it when we create a connection:

```swift
final class RemoteDebugger<State: Codable>: NSObject, NetServiceBrowserDelegate {
    // ...
    var decoder: JSONOverTCPDecoder<State>?
    // ...

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        // ...
        decoder = JSONOverTCPDecoder<State> { [unowned self] result in
            guard let r = result else { return }
            self.onReceive?(r)
        }
        startReading()
    }

    
    func startReading() {
        connection?.receive(minimumIncompleteLength: 0, maximumLength: 1024, completion: { [unowned self] data, _, _, _ in
            guard let d = data else { print("Error"); return }
            self.decoder?.decode(d)
            self.startReading()
        })
    }

    // ...
}
```

14:32 Now it works when we try receiving multiple consecutive states from the debugger. We get to delete some more code now: the `Reader` class can go! The only custom component we're still using is the `JSONOverTCPDecoder`.

## Simplifying Our Code

15:30 The decoder we wrote works like a state machine. It first waits for a five-byte header, after which point it knows the length of the message it needs to receive. If you think about it, it's really designed to work with a stream over which a random number of bytes might come in.

16:25 We can use the Network framework to codify the same behavior. We ask the connection to receive exactly five bytes. In the completion handler, we check that the first byte is the protocol's signature byte containing the number 206, and we assert that there are four other bytes left:

```swift
connection?.receive(minimumIncompleteLength: 5, maximumLength: 5, completion: { [unowned self] data, _, _, _ in
    guard var buffer = data, buffer.removeFirst() == 206 else { print("Error"); return }
    assert(buffer.count == 4)
    
}
```

17:56 Now that we know we have a four-byte buffer, we can decode the length of the message:

```swift
connection?.receive(minimumIncompleteLength: 5, maximumLength: 5, completion: { [unowned self] data, _, _, _ in
    guard var buffer = data, buffer.removeFirst() == 206 else { print("Error"); return }
    assert(buffer.count == 4)
    let count: Int32 = buffer.withUnsafeBytes { $0.pointee }
    let bytesExpected = Int(count)
}
```

18:12 Then we can tell the connection to receive the expected number of bytes, and when we do, we can simply decode our message:

```swift
let decoder = JSONDecoder()
connection?.receive(minimumIncompleteLength: 5, maximumLength: 5, completion: { [unowned self] data, _, _, _ in
    guard var buffer = data, buffer.removeFirst() == 206 else { print("Error"); return }
    assert(buffer.count == 4)
    let count: Int32 = buffer.withUnsafeBytes { $0.pointee }
    let bytesExpected = Int(count)
    self.connection?.receive(minimumIncompleteLength: bytesExpected, maximumLength: bytesExpected, completion: { [unowned self] data, _, _, _ in
        guard let jsonData = data, let result = try? decoder.decode(State.self, from: jsonData) else {
            print("Error")
            return
        }
        self.onReceive?(result)
        self.startReading()
    }
}
```

20:32 This works, and we can remove our last custom component, the `JSONOverTCPDecoder`. We also turn the `JSONDecoder` into a property of `RemoteDebugger` so that it's reused across calls to `startReading`.

## Final Touches

21:43 We've now completely inlined the data-receiving logic in the `startReading` method with two nested receive calls. On the one hand, we've lost our decoupled components, but on the other hand, the code is much shorter now, since the Network framework handles the buffering for us.

22:29 We can clean up the code slightly by factoring out the decoding of the header as a free function:

```swift
func decodeJSONHeader(from data: Data) -> Int? {
    assert(data.count == 5)
    guard data.first! == 206 else { return nil }
    let count: Int32 = data.dropFirst().withUnsafeBytes { $0.pointee }
    return Int(count)
}

final class RemoteDebugger<State: Codable>: NSObject, NetServiceBrowserDelegate {
    // ...
    
    func startReading() {
        connection?.receive(minimumIncompleteLength: 5, maximumLength: 5, completion: { [unowned self] data, _, _, _ in
            guard let d = data, let bytesExpected = decodeJSONHeader(from: d) else  { print("Error"); return }
            // ...
        })
    }
```

## Conclusion

25:09 Being able to use the Network framework has great benefits, one of which is that we no longer have to write the networking logic, including buffering, ourselves.

The downside is that we lose some testability because we're now using a stateful, nested callback instead of the separate components we had before. It's a small price to pay to delete around 200 lines of code. We can have a look at how to bring that testability back in a future episode.
