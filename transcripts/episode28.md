00:06 [Last time](https://talk.objc.io/episodes/S01E27-typed-notifications-part-1) we talked about notifications and built a lightweight, type-safe wrapper around `Notification`s. However, there are still a lot of other aspects and questions to cover in regard to this topic.

00:27 We'll start with custom notifications. Our wrapper works well for system notifications, which are "read-only": you typically only read and process them, but you don't post them yourself.

00:47 For posting notifications, we can adapt what we wrote last time. For example, we had a notification descriptor struct:

```swift
struct NotificationDescriptor<A> {
    let name: Notification.Name
    let convert: (Notification) -> A
}
```

## Custom Notifications

01:01 We can duplicate the struct and call it `CustomNotificationDescriptor`. We need to change it to support the other direction as well: posting notifications. Currently, we can convert a `Notification` into an `A`, but we also need to encode it, i.e. convert an `A` into a `Notification`. We'll rename `convert` to `decode`, and we'll add an `encode` function:

```swift
struct CustomNotificationDescriptor<A> {
    let name: Notification.Name
    let decode: (Notification) -> A
    let encode: (A) -> Notification
}
```

01:34 With a struct like this, we can adjust the `addObserver` method from the previous episode. We can take it, copy/paste it, and make some minor adjustments:

```swift
extension NotificationCenter {
    func addObserver<A>(forDescriptor d: CustomNotificationDescriptor<A>, using block: @escaping (A) -> ()) -> Token {
        return Token(token: addObserver(forName: d.name, object: nil, queue: nil, using: { note in
            block(d.decode(note))
        }), center: self)
    }
}
```

02:01 We can use the new `addObserver` to listen to notifications, and we can now write a method for posting notifications. This method needs to be generic as well, and in addition to the descriptor, we pass in the value for the notification. Similar to the `addObserver` method, we use the existing API on `NotificationCenter` to post a new notification:

```swift
extension NotificationCenter {
    func post<A>(descriptor: CustomNotificationDescriptor<A>, value: A) {
        post(descriptor.encode(value))
    }
}
```

02:49 This works, and it's a logical extension of what we built before. However, it's a little complicated, and it's easy to make mistakes. For example, you have to ensure that `decode` and `encode` match up. 

## Phantom Types

03:22 We can remove both `encode` and `decode` and use `A` as a [phantom type](https://wiki.haskell.org/Phantom_type). The `A` is there in the type, but it's not used at the value level. Let's go back to `addObserver` and change it. We're going to store `A` in the `object` parameter of the `Notification`, and in the `addObserver`, we can get it out and force cast it:

```swift
struct CustomNotificationDescriptor<A> {
    let name: Notification.Name
}

extension NotificationCenter {
    func addObserver<A>(forDescriptor d: CustomNotificationDescriptor<A>, using block: @escaping (A) -> ()) -> Token {
        return Token(token: addObserver(forName: d.name, object: nil, queue: nil, using: { note in
            block(note.object as! A)
        }), center: self)
    }
}
```

03:55 Likewise, in the `post` method, we can simply pass on the payload value as the `Notification`'s object. By using this new API, you can be sure that the types match up and everything is type safe:

```swift
extension NotificationCenter {
    func post<A>(descriptor: CustomNotificationDescriptor<A>, value: A) {
        post(name: descriptor.name, object: value)
    }
}
```

04:28 With the approach above, we no longer have to bother with any of the conversion functions.

04:32 We got the question of why we're putting in all this effort to make Foundation's notification API nicer. Why not write a custom notification center instead? The code it takes to write a type-safe wrapper around the existing notification center is so small that it's much easier to maintain because we're building on a foundation that has been tested for a long time. Trying to write it from scratch sounds easy at first, but it'll be a lot of effort: you need to maintain it, you need to test it, you need to make it thread-safe, and so on. It's much better to not write that code.

## Adding Support for Queues

05:38 Another interesting issue: there are a couple of ways in which notification-related code can go wrong. One is using the wrong keys when accessing the `userInfo` dictionary, and we showed a solution to that in the [previous episode](https://talk.objc.io/episodes/S01E27-typed-notifications-part-1). Another thing that can happen is if a notification gets posted on a different queue. For example, you receive a notification (e.g. from Core Data), listen to it in your view controller, and update the views when you receive it. However, if you're not on the main queue, this causes problems. Currently, in our version of `addObserver`, we omitted the queue parameter that's normally there in the notification center API. It's important to have this parameter, so we'll add it back:

```swift
extension NotificationCenter {
    func addObserver<A>(forDescriptor d: NotificationDescriptor<A>, queue: OperationQueue? = nil, using block: @escaping (A) -> ()) -> Token {
        return Token(token: addObserver(forName: d.name, object: nil, queue: queue, using: { note in
            block(d.convert(note))
        }), center: self)
    }
}
```

## Global Definitions

07:06 There's another issue. We created a global variable, `playgroundNotification`, which you can use to listen to the notification that gets posted when the `needsIndefiniteExecution` value changes for a playground page. Global variables are considered a code smell; they just feel a bit wrong.

07:32 There are a couple of ways to avoid using a global variable. We could move it into an extension on the `PlaygroundPage` and improve the name a little bit:

```swift
extension PlaygroundPage {
    static let needsIndefiniteExecutionChanged = NotificationDescriptor<PlaygroundPayload>(name: Notification.Name("PlaygroundPageNeedsIndefiniteExecutionDidChangeNotification"), convert: PlaygroundPayload.init)
}
```

08:03 This feels better, because it's not a global variable anymore. Actually, it *is* still a global variable, just namespaced. It's really the same thing, but because we have a namespace, it feels more familiar. The namespace also helps with autocompletion.

## Protocol-Oriented Notifications

08:33 There's also a completely different approach that uses protocols. Instead of having a payload struct, we'll have a `PlaygroundPageNotification` struct, and it'll have to conform to some kind of notification protocol. This protocol is the same thing we previously had in our `NotificationDescriptor` struct. We'll refactor our struct to a protocol:

```swift
protocol NotificationDescriptor {
    static var name: Notification.Name { get }
    init(notification: Notification)
}
```

09:42 We can now rename our payload struct and make it conform to the protocol. The `convert` function becomes an initializer, and the type now needs to have a `name` property:

```swift
extension PlaygroundPageNotification: NotificationDescriptor {
    static let name = Notification.Name("PlaygroundPageNeedsIndefiniteExecutionDidChangeNotification")
    
    init(notification: Notification) {
        page = notification.object as! PlaygroundPage
        needsIndefiniteExecution = notification.userInfo!["PlaygroundPageNeedsIndefiniteExecution"] as! Bool
        
    }
}
```

10:14 Now we'll need to change the rest of our code as well. We need to adjust the methods to actually observe the notifications. In the `addObserver` method, we can remove the descriptor parameter. We'll change the generic parameter from `A` to `Note`, and we'll make sure that `Note` conforms to the `NotificationDescriptor` protocol. The body of `addObserver` will stay very similar:

```swift
extension NotificationCenter {
    func addObserver<Note: NotificationDescriptor>(queue: OperationQueue? = nil, using block: @escaping (Note) -> ()) -> Token {
        return Token(token: addObserver(forName: Note.name, object: nil, queue: queue, using: { note in
            block(Note(notification: note))
        }), center: self)
    }
}

```

11:46 When we use our new API, we don't have to pass in the descriptor anymore, but we need to provide explicit type information in the notification callback to make sure we're subscribed to the right notification type. This is an interesting solution, and we can compare it with the previous solution. Instead of providing a descriptor, we now have to specify a type. The notification information gets passed in to the `addObserver` method implicitly through the protocol. Adding a protocol also always adds a bit of complexity, so it's worth asking: what does the protocol get us? 

13:22 Having a struct, `PlaygroundPageNotification`, feels more familiar than having a global variable. It's a real type; it just "feels right." However, in the end, they're the same thing. In a way, a type is similar to a global variable (or rather, a global constant), just with a capital letter. One downside of the current approach is that it's hard to share payloads between different notifications (for example, with the `keyboardDidShow`/`keyboardDidHide` notifications). Another thing to consider is that with the protocol, we have the initializer exposed publicly. In the previous approach, we were able to hide this initializer and not make it publicly available.

## Thread Safety

15:19 There was a question around the `Token` class we built in the previous episode. What happens if a notification comes in while we're deiniting or deallocing? To recap: we introduced the `Token` class as a helper to make it easier to deregister notifications. We store an instance of `Token` as a property on the view controller, and once the view controller goes away, it automatically deallocates and deregisters itself.

16:04 The deinitialization happens in phases. Once the view controller becomes `nil` and goes away, `deinit` will get called. Inside the view controller's `deinit`, `self` will be available, along with other properties of the view controller. Once `deinit` is done, all the properties will get deinited (unless someone else is holding a reference). For example, after the view controller is deinited, the `Token` instance will get its `deinit` called. There are two points at which the notification could come in: while the view controller is deiniting, or while the token is deiniting. If it comes in while the view controller is deiniting, the weak reference to the view controller inside the token's observer block will already be `nil`. Even though `self` is available in the `deinit`, the weak reference will be `nil`. Therefore, while deinitialization is happening, at no point will it be dangerous to access a weak reference. It's easy to test it out by creating a `Logger` class that logs on `deinit`.
