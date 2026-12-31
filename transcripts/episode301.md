00:06 Today we're going to reap the rewards of implementing our sequence CRDT by building a very minimal to-do app, which lets us add to-dos and mark them as done.

00:28 The app's model is a simple `ToDo` struct containing an ID, a title, and a `done` state:

```swift
struct Todo: Codable, Identifiable {
    var id = UUID()
    var done: Bool = false
    var title: String
}
```

00:33 The `ToDoList` view takes a binding to an array of to-dos from `ContentView`, and it adds a toggle and a text field for each to-do:

```swift
struct TodoList: View {
    @Binding var model: [Todo]
    @State var newItem = ""
    
    var body: some View {
        VStack {
            TextField("New Item", text: $newItem)
                .onSubmit {
                    add()
                }
            List($model) { $todo in
                HStack {
                    Toggle("Done", isOn: $todo.done)
                        .toggleStyle(.checkmark)
                    TextField("Title", text: $todo.title)
                }
                .labelsHidden()
            }
        }
    }
    
    func add() {
        let todo = Todo(title: newItem)
        model.insert(todo, at: 0)
    }
}

struct ContentView: View {
    @State var model: [Todo] = []
    var body: some View {
        TodoList(model: $model)
    }
}
```

00:48 We added `CRDTs` to the project as a local Swift package, and we also added `Session` and `SessionView` for the Bonjour connectivity. So we're ready to make the app work with the `LSeq` data type in order to sync the to-do list between app instances.

## Using LSeq

01:15 As a first step, we replace the simple array with an `LSeq<Todo>`. We create a UUID string, and we store it globally as the site ID so that each client has a unique ID:

```swift
let siteID = UUID().uuidString

struct ContentView: View {
    @State var model: LSeq<Todo> = LSeq(siteID: siteID)
    var body: some View {
        TodoList(model: $model)
    }
}
```

01:55 We also have to update the model of the `ToDoList` view to be an `LSeq<Todo>`:

```swift
struct TodoList: View {
    @Binding var model: LSeq<Todo>
    // ...
}
```

02:13 The `List` inside this view now gives an error: we're trying to create bindings to to-dos, but the elements of the `LSeq` aren't mutable because the sequence's subscript doesn't have a setter. For now, we can work around this issue by creating constant bindings and only reading the `elements` from the list:

```swift
struct TodoList: View {
    @Binding var model: LSeq<Todo>
    @State var newItem = ""
    
    var body: some View {
        VStack {
            TextField("New Item", text: $newItem)
                .onSubmit {
                    add()
                }
            List(model.elements) { todo in
                HStack {
                    Toggle("Done", isOn: .constant(todo.done))
                        .toggleStyle(.checkmark)
                    TextField("Title", text: .constant(todo.title))
                }
                .labelsHidden()
            }
        }
    }
    // ...
}
```

03:26 This builds, and we're able to create new to-dos, but we can't edit them. Our job is, instead of using a `List(model.elements)`, to make it possible to create a `List(model)`. For this to work, `LSeq` needs to conform to `RandomAccessCollection`. And to create bindings to its elements, `LSeq` also needs to be a `MutableCollection`.

## Random Access Collection

03:57 Let's first work on conforming `LSeq` to `Collection` and `RandomAccessCollection` so that the `List` view can read from the sequence directly.

04:31 To conform `LSeq` to `Collection`, we need to provide start and end indices, an `index(after:)` method, and a subscript method that retrieves an element by its index. Using these pieces of information, the `Collection` protocol unlocks a lot of functionality for free. For example, it allows us to convert a sequence into an array of its elements. We can use this to simplify our `elements` implementation — and if our `Collection` implementation is correct, the tests we wrote earlier will still pass:

```swift
public struct LSeq<Element>: Mergable {
    // ...
    var _elements: [LSeqNode<Element>] = []
    
    // ...
    
    public var elements: [Element] {
        Array(self)
    }
    
    // ...
}
```

05:40 First, we need to define a `Comparable` index type. We could use `Int`, which would allow us to easily subscript into the underlying `_elements` array. But to users of the API, this may suggest that an index can be incremented to find the next element. In reality, we have two different kinds of indices. The indices exposed to the outside world point to the non-deleted elements only. But we also have internal indices, pointing to all elements, including the deleted ones.

06:45 This is very much like the index type of `String`, where the choice was made to provide an opaque index type for the characters, which hides the complexities of the underlying data. For `LSeq`, we can also wrap the internal index of an element into a struct:

```swift
extension LSeq: Collection {
    public struct Index: Comparable {
        var internalIndex: Int
        
        public static func <(lhs: Self, rhs: Self) -> Bool {
            lhs.internalIndex < rhs.internalIndex
        }
    }
    
    
}
```

08:16 We add in the stubs for the protocol requirements, which we'll implement one by one:

```swift
extension LSeq: Collection {
    public struct Index: Comparable {
        var internalIndex: Int
        
        public static func <(lhs: Self, rhs: Self) -> Bool {
            lhs.internalIndex < rhs.internalIndex
        }
    }
    
    public var startIndex: Index {
        
    }
    
    public var endIndex: Index {
        
    }
    
    public func index(after i: Index) -> Index {
        
    }
    
    public subscript(position: Index) -> Element {
        
    }
}
```

08:44 For `startIndex`, we have to return the index of the first non-deleted element. If we don't have a non-deleted element, the sequence is empty, which we convey by returning the same value for `startIndex` and `endIndex`:

```swift
extension LSeq: Collection, RandomAccessCollection, MutableCollection {
    // ...
    
    public var startIndex: Index {
        guard let ix = _elements.firstIndex(where: { !$0.deleted }) else { return endIndex }
        return Index(internalIndex: ix)
    }
    
    // ...
}
```

10:05 The `endIndex` of a collection must return a position past the last valid element. We can use the `endIndex` of the internal `_elements` array for this:

```swift
extension LSeq: Collection, RandomAccessCollection, MutableCollection {
    // ...
    
    public var endIndex: Index {
        Index(internalIndex: _elements.endIndex)
    }
    
    // ...
}
```

10:28 The `index(after:)` method should return the index following the given index. We take the slice of the `_elements` array that follows the given index, and we look for the index of the first non-deleted element from that slice. If we don't find a non-deleted element, we return `endIndex`:

```swift
extension LSeq: Collection, RandomAccessCollection, MutableCollection {
    // ...
    
    public func index(after i: Index) -> Index {
        if let ix = _elements[(i.internalIndex+1)...].firstIndex(where: { !$0.deleted }) {
            return Index(internalIndex: ix)
        }
        return endIndex
    }
    
    // ...
}
```

12:15 In the subscript method, we return the value from the node at the requested position's internal index:

```swift
extension LSeq: Collection, RandomAccessCollection, MutableCollection {
    // ...
    
    public subscript(position: Index) -> Element {
        _elements[position.internalIndex].value
    }
}
```

12:31 We still get an error, because `List` requires the model to not only be a `Collection`, but also a `RandomAccessCollection`. According to the documentation, we should be able to move indices any distance and measure the distance between indices in O(1) time. We can't guarantee this, because we'd need to iterate over elements to find out whether or not they're deleted — though we could try caching the indices to keep track of the non-deleted elements. 

However, the guarantee is a soft requirement of the protocol, so even though our implementation will be wrong, we can make the conformance work.

14:02 In addition to the complexity guarantees, `RandomAccessCollection` requires us to implement the `index(before:)` method, which should return the index before a given position. This is roughly the same work as what the `index(after:)` method does, except we find the index of the _last_ non-deleted element in the slice that comes _before_ the given index. If this comes back as `nil`, we default to `startIndex` — or perhaps we should crash because the method may only be called with indices greater than `startIndex`:

```swift
extension LSeq: Collection, RandomAccessCollection, MutableCollection {
    // ...
    
    public func index(before i: Index) -> Index {
        guard let ix = _elements[..<i.internalIndex].lastIndex(where: { !$0.deleted }) else {
            return startIndex // todo should we crash instead?
        }
        return Index(internalIndex: ix)
    }
    
    // ...
}
```

15:19 We run the tests in the CRDTs package to check our implementations, and they pass.

15:51 To use `LSeq` with the `Session` object, it needs to be `Codable` and `Equatable`, so we add the following conditional conformances of both `LSeq` and `LSeqNode`:

```swift
extension LSeq: Encodable where Element: Encodable { }
extension LSeq: Decodable where Element: Decodable { }
extension LSeq: Equatable where Element: Equatable { }
extension LSeq: Hashable where Element: Hashable { }
```

17:26 Our main project can now be built, so we should be able to sync two connected clients. To enable the connectivity, we add an `online` state variable and a toggle to the view, and we include a `SessionView` if we're online:

```swift
struct TodoList: View {
    @Binding var model: LSeq<Todo>
    @State var newItem = ""
    @State var online = true
    
    var body: some View {
        VStack {
            HStack {
                Toggle("Online", isOn: $online)
                if online {
                    SessionView(model: $model)
                }
            }
            // ...
        }
    }
    
    // ...
}
```

18:43 After we check the App Sandbox settings to make sure incoming connections are allowed, we run two app instances (the iOS and macOS versions), and we see that we can add to-dos and that they get synced between the apps. But we can't yet modify to-dos, because we're using constant bindings for their titles and toggles.

## Mutable Collection

19:43 Rather than iterating over a read-only list, we want to create bindings to the `Todo` elements in the model:

```swift
struct TodoList: View {
    @Binding var model: LSeq<Todo>
    @State var newItem = ""
    @State var online = true
    
    var body: some View {
        VStack {
            // ...
            List($model) { $todo in
                // ...
            }
        }
    }
    
    // ...
}
```

20:04 To make this possible, `LSeq` needs to conform to `MutableCollection` by adding the ability to replace an element of the collection. We implement this by adding a setter to our subscript:

```swift
extension LSeq: Collection, RandomAccessCollection, MutableCollection {
    // ...
    
    public subscript(position: Index) -> Element {
        get {
            _elements[position.internalIndex].value
        }
        set {
            _elements[position.internalIndex].value = newValue
        }
    }
}
```

21:09 Even though this compiles, simply overwriting the node value breaks the merging of `LSeq`. When merging, we call `_insert` with every node. This, is turn, causes the node's `merge` method to be called, which only merges the `deleted` state of each node, ignoring (changes to) the node's `value`:

```swift
struct LSeqNode<Element> {
    var parentID: NodeID?
    var id: NodeID
    var value: Element
    var deleted = false
    
    mutating func merge(_ other: Self) {
        assert(parentID == other.parentID)
        assert(id == other.id)
        deleted = deleted || other.deleted
    }
}
```

21:51 Therefore, updating the value this way won't have an effect on other sites. One way of solving this would be to also call `value.merge(other.value)` in the node's merging method, but we can only do so if the value's type is itself `Mergable`. We could constrain `Element` to be `Mergable`, but this would be problematic if we want to store `Character`s in the sequence — like we do in our tests — since we shouldn't be able to change the characters inside nodes.

22:35 It's impossible to try casting a type to `Mergable` because the protocol has "self" requirements, so the only alternative to constraining the `Element` type is to write a type-erased `AnyMergable`. We did something similar for `AnyEquatable` [a while ago](https://talk.objc.io/episodes/S01E264-comparing-views), but it involved some tricky type-casting code.

22:56 For now, we decide to constrain the element type parameter of `LSeq` to be `Mergable`, because it's much easier:

```swift
public struct LSeq<Element: Mergable>: Mergable {
    // ...
}
```

It makes sense for a CRDT sequence to store elements that can themselves be merged. For elements that should be immutable (such as characters of a document), we could explicitly use a `Constant` wrapper that doesn't perform any mutations in its `merge` method.

24:01 We also constrain the `Element` type of `LSeqNode` to be `Mergable` so that we can make the node merge its wrapped value:

```swift
struct LSeqNode<Element: Mergable> {
    var parentID: NodeID?
    var id: NodeID
    var value: Element
    var deleted = false
    
    mutating func merge(_ other: Self) {
        assert(parentID == other.parentID)
        assert(id == other.id)
        deleted = deleted || other.deleted
        value.merge(other.value)
    }
}
```

24:43 Next, `Todo` needs to become `Mergable`. In its `merge` method, we again make sure we only merge values with equal IDs and — since we can't edit titles yet — equal titles, and then we merge the `done` state:

```swift
struct Todo: Codable, Identifiable, Equatable, Mergable {
    var id = UUID()
    var done: Bool = false
    var title: String
    
    mutating func merge(_ other: Todo) {
        assert(id == other.id)
        assert(title == other.title)
        done.merge(other.done) // ?
    }
}
```

25:40 But how do we merge the `done` Boolean in a sensible way? We want to be able to toggle it on and off. For this use case, there's a simple CRDT commonly called Last-Write-Wins:

```swift
struct Todo: Codable, Identifiable, Equatable, Mergable {
    var id = UUID()
    var done: LWW<Bool> = LWW(siteID: siteID, false)
    var title: String
    
    mutating func merge(_ other: Todo) {
        assert(id == other.id)
        assert(title == other.title)
        done.merge(other.done)
    }
}
```

26:41 Using a counter, `LWW` keeps track of the number of mutations, and it chooses the value with the most recent timestamp when merging two instances. If they have equal times, a site ID is used to determine which value should win.

27:29 We use a `didSet` property observer to automatically increment the clock when the value is set. In `merge`, we check that the other `LWW` has a newer timestamp, or that the clocks are equal and the other `LWW` has a greater site ID, before continuing to merge:

```swift
public struct LWW<Value>: Mergable {
    public init(siteID: SiteID, _ value: Value) {
        self.siteID = siteID
        self.value = value
    }
    
    var siteID: SiteID
    var clock = 0
    public var value: Value {
        didSet {
            clock += 1
        }
    }
    
    public mutating func merge(_ other: LWW<Value>) {
        guard other.clock > clock || (other.clock == clock && other.siteID > siteID) else {
            return
        }
        value = other.value
        clock = other.clock
    }
}
```

28:36 `LWW` also needs to be `Codable` and `Equatable` to be synced over our `Session` infrastructure:

```swift
extension LWW: Encodable where Value: Encodable { }
extension LWW: Decodable where Value: Decodable { }
extension LWW: Equatable where Value: Equatable { }
extension LWW: Hashable where Value: Hashable { }
```

29:19 Our sequence type is now a `MutableCollection`, which means we can create bindings to its elements and their properties. So, we can finally check off some to-dos and have this state be synced between app instances:

```swift
struct TodoList: View {
    @Binding var model: LSeq<Todo>
    @State var newItem = ""
    @State var online = true
    
    var body: some View {
        VStack {
            // ...
            List($model) { $todo in
                HStack {
                    Toggle("Done", isOn: $todo.done.value)
                        .toggleStyle(.checkmark)
                    TextField("Title", text: .constant(todo.title))
                }
                .labelsHidden()
            }
        }
    }
    
    // ...
}
```

29:56 There are still some bugs in our project. And we still want to make the text of a to-do item editable using an `LSeq`. But let's work on these things in another episode.
