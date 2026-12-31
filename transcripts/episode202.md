00:06 In this episode, we want to take the class-based model layer of Recordings and switch it out for a value-based one.

00:28 Our class hierarchy has an abstract base class, `Item`, and two subclasses, `Folder` and `Recording`. Each `Item` has an identifier and a name, and each `Folder` has an array of items that make up the folder's content. The `Recording` class has no properties besides the ones it inherits from `Item`.

00:54 We have two options for replacing the classes with value types. If we weren't working in SwiftUI, we'd probably write an enum that holds either a recording or a folder. 

01:35 Alternatively, we can use a single struct, `Item`, with an optional content array. This way, we use the `Optional` enum to distinguish between the two model types: if the contents array is `nil`, it means the item is a recording. Otherwise, if it holds some value, the item's a folder. Choosing this approach over writing our own enum has the benefit that `Codable` will work out of the box.

02:39 Once our model objects become structs, they are no longer observable objects, so we'll have to think about how we can mutate properties like a folder name.

## Refactoring Item

03:21 Let's start by changing the `Item` class into a struct. We remove the `ObservableObject` conformance, and we add `Codable` and `Hashable` (whose implementations we get for free). We also add the `contents` property for folders. And we rename the `uuid` property to `id` to satisfy the `Identifiable` protocol:

```swift
struct Item: Identifiable, Codable, Hashable {
    let uuid: UUID
    var name: String
    var contents: [Item]?
}
```

05:12 We can also completely remove the `Recording` and `Folder` types.

05:25 On `Item`, we need a mutating method to add an item to a folder. In this method, we force-unwrap `contents` because we consider calling this method on a non-folder item to be a programming error:

```swift
extension Item {
    mutating func add(_ item: Item) {
        contents!.append(item)
        contents!.sort { $0.name < $1.name }
    }
}
```

06:23 We also write a method to remove an item:

```swift
extension Item {
    // ...
    
    mutating func remove(_ item: Item) {
        contents!.removeAll { $0.id == item.id }
    }
}
```

06:59 Finally, we'll need to know whether an item is a recording or a folder, so we add a computed property that checks whether or not `contents` is `nil`:

```swift
extension Item {
    // ...
    
    var isFolder: Bool {
        contents != nil
    }
}
```

## Observing

07:22 In `Store`, we change the root folder's type to be `Item`, and we make it a published property. For this, we need to make `Store` itself an `ObservableObject`:

```swift
final class Store: ObservableObject {
    // ...
    @Published var rootFolder: Item = Item(folder: "")
    // ...
}
```

07:46 We write an initializer on `Item` that creates a folder with default values for the folder's identifier and contents:

```swift
struct Item: Identifiable, Codable, Hashable {
    let id: UUID
    var name: String
    var contents: [Item]?
    
    init(id: UUID = UUID(), folder name: String, contents: [Item] = []) {
        self.id = id
        self.name = name
        self.contents = contents
    }
}
```

09:09 Another initializer creates a recording:

```swift
struct Item: Identifiable, Codable, Hashable {
    // ...
    
    init(id: UUID = UUID(), recording name: String) {
        self.id = id
        self.name = name
        self.contents = nil
    }
}
```

09:43 We comment out the `fileURL(for:)` method for now, and we'll implement it when we need it.

09:55 Before, items had a back reference to the store, and they would call `save` on it whenever they changed. Now, we want to automatically call `save` in the root folder's `didSet`, but that means we can't use the `@Published` property wrapper for the root folder. So instead, we use the same workaround as last week and call `objectWillChange.send` in the property observer:

```swift
final class Store: ObservableObject {
    // ...
    var rootFolder: Item = Item(folder: "") {
        willSet {
            objectWillChange.send()
        }
        didSet {
            save()
        }
    }

    // ...

    func save() {
        if let url = baseURL, let data = try? JSONEncoder().encode(rootFolder) {
            try! data.write(to: url.appendingPathComponent(.storeLocation))
            // error handling ommitted
        }
    }
}
```

10:35 It's interesting to see how much automatically goes away just because of the value-based model — e.g. an item can't have a back reference to a parent folder because that folder is also a value.

## Mutation through Bindings
 
11:42 There are still many errors left to fix, but we want to focus on making the `FolderList` view work again. We'll worry about the recorder and player views later, so we comment out some code to make things compile again.

12:30 Now let's think about how we should work with our new model. Only the `Store` is observable, but we need to somehow pass a mutable item to `FolderList`:

```swift
struct ContentView: View {
    @ObservedObject var store = Store.shared
    var body: some View {
        NavigationView {
            FolderList(folder: store.rootFolder) // to do
            NoRecordingSelected()
        }
    }
}
```

13:05 We could pass a reference to the store down to each `FolderList` and add methods to the store for mutating the model. But SwiftUI gives us another mechanism for two-way communication in the form of bindings:

```swift
struct FolderList: View {
    @Binding var folder: Item
    // ...
}
```

14:02 While we're here, we can quickly fix the compiler error in the line where we specify how a folder item's navigation link should behave. Before, we looked at an item's type to check if it was a folder or a recording. But now we use the computed property we wrote on `Item`:

```swift
struct FolderList: View {
    @Binding var folder: Item
    @State var presentsNewRecording = false
    @State var createFolder = false
    var body: some View {
        List {
            ForEach(folder.contents!) { item in
                NavigationLink(destination: self.$folder[item.id].destination) {
                    HStack {
                        Image(systemName: item.symbolName)
                            .frame(width: 20, alignment: .leading)
                        Text(item.name)
                    }
                }
                .isDetailLink(!item.isFolder)
            }
            // ...
        }
        // ...
    }
}
```

14:12 The navigation link now also requires us to pass a folder binding into the destination view. As a first step, we can convert the following extension to work on `Binding<Item>` instead of on `Item`:

```swift
extension Binding where Value == Item {
    var destination: some View {
        Group {
            if wrappedValue.isFolder {
                FolderList(folder: self)
            } else {
                EmptyView()
//                PlayerWrapper(recording: self as! Recording)
            }
        }
    }
}
```

15:40 Then, in the `ForEach`, we have to create a binding for each item in a folder. Since the folder is a binding itself, we could create a binding to an item inside it if we have a subscript that accesses the item.

16:29 So let's write that subscript. We use the item's identifier as the subscript's key, and with array subscripts, we crash if an invalid identifier is used:

```swift
extension Item {
    subscript(_ id: UUID) -> Item {
        get {
            contents!.first(where: { $0.id == id })!
        }
        set {
            let idx = contents!.firstIndex(where: { $0.id == id })!
            contents![idx] = newValue
        }
    }
}
```

18:10 Now we can create a binding to a folder item by using the dollar sign notation:

```swift
struct FolderList: View {
    @Binding var folder: Item
    @State var presentsNewRecording = false
    @State var createFolder = false
    var body: some View {
        List {
            ForEach(folder.contents!) { item in
                NavigationLink(destination: self.$folder[item.id].destination) {
                    // ...
                }
                .isDetailLink(!item.isFolder)
            }
            // ...
        }
        // ...
    }
}
```

18:59 We also need to create a binding to the root folder when we set up the initial view:

```swift
struct ContentView: View {
    @ObservedObject var store = Store.shared
    var body: some View {
        NavigationView {
            FolderList(folder: $store.rootFolder)
            NoRecordingSelected()
        }
    }
}
```

19:07 There are just a few more compiler errors to fix. First, we need to force-unwrap the folder's `contents` array in two places in `FolderList` — before passing it to the list's `ForEach`, and also in the `onDelete` block:

```swift
struct FolderList: View {
    @Binding var folder: Item
    @State var presentsNewRecording = false
    @State var createFolder = false
    var body: some View {
        List {
            ForEach(folder.contents!) { item in
                // ...
            }
            .onDelete(perform: { indices in
                let items = indices.map { self.folder.contents![$0] }
                for item in items {
                    self.folder.remove(item)
                }
            })
        }
        // ...
    }
}
```

19:48 Then, in the `textAlert` modifier, we need to use the `Item` type and its new initializer for creating a folder:

```swift
struct FolderList: View {
    @Binding var folder: Item
    @State var presentsNewRecording = false
    @State var createFolder = false
    var body: some View {
        List {
            // ...
        }
        .textAlert(isPresented: $createFolder, title: "Create Folder", placeholder: "Name", callback: { name in
            guard let n = name else { return }
            self.folder.add(Item(folder: n))
        })
        // ...
    }
}
```

20:00 And finally, we use the `isFolder` property to return the correct symbol name:

```swift
extension Item {
    var symbolName: String {
        self.isFolder ? "folder" : "waveform"
    }
}
```

20:08 That makes the app compile, and we're able to create and browse through folders.

## Conclusion

20:36 It's nice that `FolderList` only takes a binding to a folder and it doesn't need to know about `Store` or anything else that lives outside the folder. This allows us to change or replace the `Store` backend with something else, if we want to, without having to adapt the `FolderList` view.

21:16 We now have a single, hierarchically structured value that holds the app's data, and we're using bindings to access and mutate that value at various levels. This reminds us of something we did a long time ago in a two-part episode about what we called [mutable shared structs](https://talk.objc.io/episodes/S01E61-mutable-shared-structs-part-1). At the time, we didn't use the term binding, but we wrote the same mechanism that is now provided to us for free by the `@Binding` property wrapper.

22:10 Fixing the rest of the app should be more or less straightforward, but let's take a look at that another time.
