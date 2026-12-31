00:06 Today we'll look at how we can turn our vector drawing app into a document-based app. We decided to drop support for Catalina, so we can get rid of the app delegate and instead adopt the SwiftUI app life cycle.

## Setting Up

00:36 We create a new document-based app project in Xcode, selecting the SwiftUI app life cycle. 

00:49 Then we copy over the other files from our previous project, replacing the default `ContentView` with our own.

01:23 The template project automatically created a `DrawingDocument`, and by default, this is a text document. We change it so that our document type holds a `Drawing` instead of text, and we start out with an empty drawing. We also specify JSON for the document's content type so that we can serialize drawings using `Codable`:

```swift
struct DrawingDocument: FileDocument {
    var drawing: Drawing = Drawing()

    init() {
    }

    static var readableContentTypes: [UTType] { [.json] }

    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents
        else {
            throw CocoaError(.fileReadCorruptFile)
        }
        // todo
    }
    
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        fatalError() // todo
    }
}
```

01:56 We'll finish the implementation of `DrawingDocument` by adding the reading and writing of documents in a little bit.

02:15 In `ContentView`, we replace the `Drawing` property with a binding to a `DrawingDocument`. And from this binding, we derive the drawing needed for the view's body:

```swift
struct ContentView: View {
    @Binding var document: DrawingDocument
    var flags: NSEvent.ModifierFlags = []
    
    var body: some View {
        VStack {
            DrawingView(drawing: $document.drawing)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            ScrollView {
                Text(document.drawing.path.code)
                    .multilineTextAlignment(.leading)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
            .frame(height: 150)
            .background(Color(.windowBackgroundColor))
        }
        .environment(\.flags, flags)
        .background(Color.white)
    }
}
```

03:00 That's all we need to do to make our app run as a document-based app. It launches with an empty drawing, and we can create more documents to work on multiple drawings simultaneously.

## Saving and Opening Documents

03:39 Next, we can implement the reading and writing of drawing documents. For the reading part, we use a `JSONDecoder` to decode the file's data as a `Drawing`:

```swift
struct DrawingDocument: FileDocument {
    var drawing: Drawing = Drawing()

    init() {
    }

    static var readableContentTypes: [UTType] { [.json] }

    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents
        else {
            throw CocoaError(.fileReadCorruptFile)
        }
        self.drawing = try JSONDecoder().decode(Drawing.self, from: data)
    }
    
    // ...
}
```

04:14 Both `Drawing` and `Drawing.Element` need to conform to `Codable` for this:

```swift
struct Drawing: Codable {
    var elements: [Element] = []
    var selection: Set<Element.ID> = []
    var grid: CGSize? = CGSize(width: 50, height: 50)
    
    struct Element: Identifiable, Codable {
        let id = UUID()
        var point: CGPoint
        var secondaryPoint: CGPoint?
        var _primaryPoint: CGPoint?
        
        var primaryPoint: CGPoint? {
            _primaryPoint ?? secondaryPoint?.mirrored(relativeTo: point)
        }
        
        init(point: CGPoint, secondaryPoint: CGPoint?) {
            self.point = point.rounded()
            self.secondaryPoint = secondaryPoint?.rounded()
        }
    }
}
```

04:42 For the writing of a document to a file, we encode the drawing as JSON data, and we return this data wrapped in a `FileWrapper`:

```swift
struct DrawingDocument: FileDocument {
    var drawing: Drawing = Drawing()

    // ...
    
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        let data = try JSONEncoder().encode(drawing)
        return FileWrapper(regularFileWithContents: data)
    }
}
```

05:16 Now we can create a new document, draw a path in it, save it to the desktop, and close it. We can also open the document again — e.g. from the automatically populated recent items menu — and continue with our drawing.

05:48 Since we store everything in the `Drawing` struct — including the set of identifiers of selected path points — we expect the selection state to be restored when we open a file. But this only works after we declare the drawing's `id` property with `var` to allow the JSON decoder to reassign its deserialized identifiers:

```swift
struct Drawing: Codable {
    // ...
    
    struct Element: Identifiable, Codable {
        var id = UUID()
        var point: CGPoint
        var secondaryPoint: CGPoint?
        var _primaryPoint: CGPoint?
        
        // ...
    }
}
```

## Toggling the Grid

06:37 The other thing we want to do today is add a menu item that toggles the grid on and off. We can construct a menu with a toggle by calling the `commands` API on the app's `DocumentGroup`:

```swift
@main
struct DrawingApp: App {
    var body: some Scene {
        DocumentGroup(newDocument: DrawingDocument()) { file in
            ContentView(document: file.$document)
        }
        .commands {
            CommandMenu("Drawing") {
                Toggle("Show Grid", isOn: /* ... */)
            }
        }
    }
}
```

08:00 But now we run into two problems: `Drawing` doesn't have a Boolean property to toggle, and we also don't have access to a `Drawing` outside the `DocumentGroup` closure.

08:40 The former is easily solved: we add a Boolean property to `Drawing` that indicates whether the grid is on or off. We then store the grid size in a private property, and we add a computed property that returns the grid size if the grid is on:

```swift
struct Drawing: Codable {
    var elements: [Element] = []
    var selection: Set<Element.ID> = []
    var _grid: CGSize = CGSize(width: 50, height: 50)
    var snapsToGrid: Bool = true
    
    var grid: CGSize? {
        snapsToGrid ? _grid : nil
    }
    
    struct Element: Identifiable, Codable {
        // ...
    }
}
```

09:57 Next, we need to get access to the document that's in the content view. For this, we can use something similar to SwiftUI's preference system. `FocusedValue` is a property wrapper that observes a value from the currently focused view, down the view tree. 

Just like preferences, these focused values travel up the view tree. But only one view can be focused at a time, so unlike preferences, focused values don't need to be combined as they propagate up.

11:50 To use a focused value, the first thing we need is a `FocusedValueKey`. This key defines the type of value we want to observe. In our case, this type is `Binding<DrawingDocument>` — a binding because we want to mutate the document's grid state from the app struct:

```swift
struct DocumentKey: FocusedValueKey {
    typealias Value = Binding<DrawingDocument>
}
```

12:35 Second, in an extension of `FocusedValues`, we write a computed property to get access to our focused value using the key from above. This property returns an optional because there may not be a focused view with a document binding:

```swift
extension FocusedValues {
    var document: Binding<DrawingDocument>? {
        get { self[DocumentKey.self] }
        set { self[DocumentKey.self] = newValue }
    }
}
```

13:06 Now we can read out the optional document binding in the app. If it's non-`nil`, we add the toggle to the menu:

```swift
@main
struct DrawingApp: App {
    @FocusedValue(\.document) var document
    
    var body: some Scene {
        DocumentGroup(newDocument: DrawingDocument()) { file in
            ContentView(document: file.$document)
        }
        .commands {
            CommandMenu("Drawing") {
                if let d = document {
                    Toggle("Show Grid", isOn: d.drawing.snapsToGrid)
                }
            }
        }
    }
}
```

13:48 And we set the focused value inside the `DocumentGroup`'s view builder to propagate the currently focused document up the view tree:

```swift
@main
struct DrawingApp: App {
    @FocusedValue(\.document) var document
    
    var body: some Scene {
        DocumentGroup(newDocument: DrawingDocument()) { file in
            ContentView(document: file.$document)
                .focusedValue(\.document, file.$document)
        }
        .commands {
            CommandMenu("Drawing") {
                if let d = document {
                    Toggle("Show Grid", isOn: d.drawing.snapsToGrid)
                }
            }
        }
    }
}
```

14:10 When we run the app, we can toggle the document's grid, save the document, and reopen it with the grid's state restored.

14:57 We could break up our model and separate the parts of the document we want to store from the parts that belong to the UI state, such as the grid's state and the selection of points. On the other hand, saving the entire state in the document is nice because it lets us continue working on a drawing in the same state as we left it.

## Caveat

15:55 In the process of migrating our app to the SwiftUI app life cycle, we lost the hosting view in which we detected presses of the modifier keys. We can look at how we can bring that functionality back into SwiftUI in the future.
