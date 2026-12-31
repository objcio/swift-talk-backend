00:06 Last time, we ended with a failing test in our reimplementation of the Observation framework, and it's time to fix that. We've already made sure we can track access to the properties of an observable object, and now we need to connect those accesses to observer closures.

## Calling Observers

00:43 In the `withObservationTracking` function, we need to loop over the access list, which is filled with the properties that were accessed during the execution of the `apply` closure:

```swift
func withObservationTracking<T>(_ apply: () -> T, onChange: @escaping () -> ()) -> T {
    let result = apply()
    for (obj, entry) in accessList {


    }
    return result
}
```

01:15 The entries stored in the `accessList` list the key paths to the properties that are being observed. But to call the observers, we also need the registrar, which is where we'll store the observers per object:

```swift
struct Entry {
    var keyPaths: Set<AnyKeyPath> = []
    var registrar: Registrar
}

final class Registrar {
    typealias Observer = () -> ()
    var observers: [AnyKeyPath: [Observer]] = [:]

    func access<Source: AnyObject, Target>(_ obj: Source, _ keyPath: KeyPath<Source, Target>) {
        accessList[ObjectIdentifier(obj), default: Entry(registrar: self)].keyPaths.insert(keyPath)
    }

    // ...
}
```

01:58 Now we can add the observer — i.e. the `onChange` closure — to each entry's registrar:

```swift
func withObservationTracking<T>(_ apply: () -> T, onChange: @escaping () -> ()) -> T {
    let result = apply()
    for (obj, entry) in accessList {
        entry.registrar.addObserver(onChange, for: entry.keyPaths)
    }
    return result
}
```

02:30 Next, we add the `addObserver` method on `Registrar` with a fatal error placeholder in its body:

```swift
final class Registrar {
    // ...
    func addObserver(_ observer: @escaping Observer, for keyPaths: Set<AnyKeyPath>) -> ObservedID{
        fatalError()
    }
    // ...
}
```

02:55 The `testAccess` test no longer works because we've removed the `Equatable` conformance of `Entry`. And because the `testObservation` test implicitly tests the access registration as well, we can remove `testAccess`.

03:19 We implement `addObserver` by looping over the key paths and appending the passed-in observer to each key path's array of observers. We use the `Dictionary` subscript that takes a default value; if a key path doesn't yet exist in the dictionary as a key, the default empty array is returned and — with the observer appended to it — assigned back into the dictionary:

```swift
final class Registrar {
    typealias Observer = () -> ()
    var observers: [AnyKeyPath: [Observer]] = [:]

    // ...

    func addObserver(_ observer: @escaping Observer, for keyPaths: Set<AnyKeyPath>) {
        for kp in keyPaths {
            observers[kp, default: []].append(observer)
        }
    }

    // ...
}

```

## Preventing Repeated Callbacks

05:02 Our test now fails because the observation callback is executed for each change of the `name` property, and it should only be called for the very first change. To fix this, after calling an observer, we should remove it from all key path dictionaries. The problem is, we don't really know which observer we're calling because they're closures, which aren't equatable. To compare observers, we need to assign a token or an identifier to each one.

06:36 In `addObserver`, we generate an ID for each new observer and return it. Then, in the registrar, we can store a dictionary of IDs and observers, and we can change the values of the `observations` dictionary to be sets of IDs rather than the closures themselves:

```swift
final class Registrar {
    typealias Observer = () -> ()
    typealias ObservedID = Int
    var freshID = 0
    var observers: [ObservedID: Observer] = [:]
    var observations: [AnyKeyPath: Set<ObservedID>] = [:]

    // ...

    func addObserver(_ observer: @escaping Observer, for keyPaths: Set<AnyKeyPath>) {
        let id = freshID
        freshID += 1
        observers[id] = observer
        for kp in keyPaths {
            observations[kp, default: []].insert(id)
        }
    }

    // ...
}
```

08:23 In `willSet`, we pull the observer IDs for the given key path out of the `observations` dictionary, and we look up the actual observer callbacks for those IDs in the `observers` dictionary so that we can call them:

```swift
final class Registrar {
    // ...

    func willSet<Source: AnyObject, Target>(_ obj: Source, _ keyPath: KeyPath<Source, Target>) {
        guard let obIDs = observations[keyPath] else { return }
        for id in obIDs {
            observers[id]?()
        }
    }
}
```

09:04 `willSet` is also the place where we should remove an observer after calling it. We write a new method, `removeObserver`, which removes the observer from the `observers` and `observations` dictionaries:

```swift
final class Registrar {
    typealias Observer = () -> ()
    typealias ObservedID = Int
    var freshID = 0
    var observers: [ObservedID: Observer] = [:]
    var observations: [AnyKeyPath: Set<ObservedID>] = [:]

    // ...

    func removeObserver(id: ObservedID) {
        observers[id] = nil
        for key in observations.keys {
            observations[key]!.remove(id)
        }
    }

    func willSet<Source: AnyObject, Target>(_ obj: Source, _ keyPath: KeyPath<Source, Target>) {
        guard let obIDs = observations[keyPath] else { return }
        for id in obIDs {
            observers[id]?()
            removeObserver(id: id)
        }
    }
}
```

10:18 This makes the test pass already, but we can clean up the `observations` dictionary even more by removing empty sets from it:

```swift
final class Registrar {
    typealias Observer = () -> ()
    typealias ObservedID = Int
    var freshID = 0
    var observers: [ObservedID: Observer] = [:]
    var observations: [AnyKeyPath: Set<ObservedID>] = [:]

    // ...

    func removeObserver(id: ObservedID) {
        observers[id] = nil
        for key in observations.keys {
            observations[key]!.remove(id)
            if observations[key]!.isEmpty {
                observations[key] = nil
            }
        }
    }

    // ...
}
```

## Observing Multiple Objects

10:42 Next, we change our test a bit to see what happens when we observe multiple objects. We still expect an observer to be called only once when a property of any object changes:

```swift
let sample = Person()
let sample1 = Person()

final class MyObservationTests: XCTestCase {
    // ...

    func testObservationMultipleObjects() throws {
        var numberOfCalls = 0
        withObservationTracking {
            _ = sample.name
            _ = sample1.name
        } onChange: {
            numberOfCalls += 1
        }
        sample.name.append("!")
        XCTAssertEqual(numberOfCalls, 1)
        sample1.name.append("!")
        XCTAssertEqual(numberOfCalls, 1)
    }
}
```

11:38 This fails because the observer is called multiple times. And this makes sense because we're removing the observer for all key paths of a single object, and not from other objects. This removal is done in the registrar, which is specific to a single object. We can't remove the observer from other objects there, because the registrar doesn't know about the other objects. Instead, we need to do the removal at the level of the global `withObservationTracking` function, where we can have an overview of all the objects that have been accessed:

```swift
func withObservationTracking<T>(_ apply: () -> T, onChange: @escaping () -> ()) -> T {
    let result = apply()
    let fire = {
        onChange()
        // remove all observers
    }
    for (obj, entry) in accessList {
        entry.registrar.addObserver(fire, for: entry.keyPaths)
    }
    return result
}
```

12:36 Basically, after we've called `onChange`, we need to call `removeObserver` on every registrar. But to remove an observer, we need to know its ID. This means the registrar's `addObserver` method should return the generated ID:

```swift
final class Registrar {
    // ...

    func addObserver(_ observer: @escaping Observer, for keyPaths: Set<AnyKeyPath>) -> ObservedID {
        let id = freshID
        freshID += 1
        observers[id] = observer
        for kp in keyPaths {
            observations[kp, default: []].insert(id)
        }
        return id
    }

    // ...
}
```

13:21 Then, we can store the removal of the newly added observer as a closure. We collect the removal closures in an array so that we can loop over the array and run all closures when an `onChange` is called:

```swift
func withObservationTracking<T>(_ apply: () -> T, onChange: @escaping () -> ()) -> T {
    let result = apply()
    var removeObservers: [() -> ()] = []
    let fire = {
        onChange()
        for r in removeObservers {
            r()
        }
    }
    for (obj, entry) in accessList {
        let id = entry.registrar.addObserver(fire, for: entry.keyPaths)
        removeObservers.append({ entry.registrar.removeObserver(id: id) })
    }
    return result
}
```

14:40 That fixes the test with observing multiple objects. But we can go one step further, because now that we're removing all observers in `withObservationTracking`, we no longer have to remove an observer from a registrar's own object in the `willSet` method:

```swift
final class Registrar {
    // ...
    func willSet<Source: AnyObject, Target>(_ obj: Source, _ keyPath: KeyPath<Source, Target>) {
        guard let obIDs = observations[keyPath] else { return }
        for id in obIDs {
            observers[id]?()
        }
    }
}
```

## Discussion

15:18 We now have an idea of how the observation mechanism is implemented in the actual Observation framework, and it's interesting to think about the design choices that were made. For example, it's a bit tedious to generate and keep track of observer IDs per registrar. It could be a lot simpler to wrap the observers in objects and use object identity to compare observers across multiple registrars. But then again, some people would prefer to avoid working with objects.

15:51 The removal of observers also reminds us of the KVO pattern from way back, which works with token objects: an observation stays around as long as its token object is alive. The moment the object goes away, the observation is also gone. We could use the same trick here.

16:32 More practically, there are also things to improve in our code. We haven't yet considered nested `withObservationTracking` calls and what the correct behavior with those would be. We also don't offer thread safety, but we'll keep ignoring that for simplicity. Finally, the main difference with the Observation framework is how an object is opted into being observable: i.e. we just mark it with the `@Observable` macro. This generates all the infrastructure — the registrar and the computed properties — we wrote manually. Let's take a look at how we can replicate the macro next time, and later on, we can figure out a way to incorporate our work into SwiftUI.
