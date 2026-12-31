00:06 This week we want to do some cleanup. We still have a few bits of logic hidden inside gesture recognizers that we should move into our model. We also currently have a standard window-based app, but it'd be nice to make it document-based instead.

## Refactoring Resize Logic

00:29 We start with the snapping logic from last week. Right now, our drag gesture stores the start point and updates the frame directly, but ideally, we should move all of this into the model. So we take the `onChange` code from the drag gesture and move it into a method on `EditableGraph`. We can call it `handleResize` and it can take a `DragGesture.Value`. It's not directly testable because we can't easily create a gesture value in tests, but it's a good first step:

```swift
struct EditableGraph {
    // ...

    mutating func handleResize(value: DragGesture.Value) {
        guard let startPoint = resizeStart else {
            resizeStart = value.location
            onStart() // todo
            return
        }
        frameBinding.wrappedValue[point] = startPoint + value.translation // todo
        frameBinding.wrappedValue.size.width.snap(to: model.snappableWidths()) // todo
    }
}
```

01:50 We created the `frameBinding` inside the resize modifier. Since we're moving this logic into the model, we no longer need a binding. Instead, we can directly access the node's frame in the `translated` graph. For this, we also need to pass in the node's ID along with the handle's unit point to know which corner we're resizing:

```swift
struct EditableGraph {
    // ...

    mutating func handleResize(node: Node.ID, point: UnitPoint, value: DragGesture.Value) {
        guard let startPoint = resizeStart else {
            resizeStart = value.location
            onStart() // todo
            return
        }
        translated[node: node].frame[point] = startPoint + value.translation
        translated[node: node].frame.size.width.snap(to: snappableWidths())
    }
}
```

02:56 The array returned by `snappableWidths` excludes the widths of the current selection, so we should ensure that our node is selected before resizing, since we don't want to snap to the node's own width. That's what the `onStart` closure handled previously. Now we can replace that with a direct model call and remove the closure from the modifier.

We also make sure to call `handleResize` from the drag gesture's update closure:

```swift
struct ResizeModifier: ViewModifier {
    var node: Node.ID
    @Binding var model: EditableGraph

    // ...

    func body(content: Content) -> some View {
        let frameBinding = $model.translated[node: node].frame
        let frame = frameBinding.wrappedValue
        content
            .overlay {
                if enabled {
                    ForEach(positions, id: \.self) { point in
                        ResizeHandle()
                            .position(frame[point])
                            .gesture(DragGesture(minimumDistance: 0).onChanged({ value in
                                model.handleResize(node: node, point: point, value: value)
                            }).onEnded { _ in
                                model.resizeStart = nil
                            })

                    }
                }
            }
            // ...
    }
}
```

03:43 Back in the model, we inline the logic that previously lived in the `onStart` closure, i.e. updating the selection to the dragged node. This way, we make sure that this is the only node selected when we start resizing it:

```swift
struct EditableGraph {
    // ...

    mutating func handleResize(node: Node.ID, point: UnitPoint, value: DragGesture.Value) {
        guard let startPoint = resizeStart else {
            resizeStart = value.location
            selection = [node]
            return
        }
        translated[node: node].frame[point] = startPoint + value.translation
        translated[node: node].frame.size.width.snap(to: snappableWidths())
    }
}
```

04:38 Everything still behaves as before. We can drag, resize, and snap nodes exactly as last time. The next improvement is to move the `onEnded` logic from the gesture into the model as well for consistency.

05:07 In the `ResizeModifier`, we remove the contents of the `onEnded` handler and replace it with a call to the model. This makes the model responsible for resetting its internal state appropriately:

```swift
struct ResizeModifier: ViewModifier {
    // ...
    func body(content: Content) -> some View {
        let frameBinding = $model.translated[node: node].frame
        let frame = frameBinding.wrappedValue
        content
            .overlay {
                if enabled {
                    ForEach(positions, id: \.self) { point in
                        ResizeHandle()
                            .position(frame[point])
                            .gesture(DragGesture(minimumDistance: 0).onChanged({ value in
                                model.handleResize(node: node, point: point, value: value)
                            }).onEnded { _ in
                                model.resizeEnded()
                            })

                    }
                }
            }
            // ...
    }
}
```

05:34 Then we write the method in `EditableGraph` to clear the resize state. Once that's in place, everything compiles, and we can confirm by testing a few resizes in sequence. It all still works as expected:

```swift
struct EditableGraph {
    var graph: Graph
    var selection: Set<Node.ID> = []
    var modifiers: EventModifiers = []
    var dragTranslation: CGSize = .zero
    var resizeStart: CGPoint? = nil

    // ...

    mutating func resizeEnded() {
        resizeStart = nil
    }
}
```

## Editing Node Titles

06:07 Another issue is that our text fields aren't editable. They display correctly, but when we type a new title and leave the field, it reverts to the previous value. In the node view, we currently use a `.constant` binding for the text field — something we did earlier just to get things working:

```swift
struct NodeView: View {
    var node: Node
    var isSelected: Bool

    var body: some View {
        Rectangle()
            .fill(.background)
            .stroke(isSelected ? Color.accentColor : .primary, lineWidth: 2)
            .frame(width: node.frame.width, height: node.frame.height)
            .overlay {
                TextField("Title", text: .constant(node.title))
            }
    }
}
```

06:39 To fix this, we need to pass in a binding to the node and make the text field bind to the node's title:

```swift
struct NodeView: View {
    @Binding var node: Node
    var isSelected: Bool

    var body: some View {
        Rectangle()
            .fill(.background)
            .stroke(isSelected ? Color.accentColor : .primary, lineWidth: 2)
            .frame(width: node.frame.width, height: node.frame.height)
            .overlay {
                TextField("Title", text: $node.title)
            }
    }
}
```

06:56 In `GraphView`, we need to pass node bindings into the `NodeView`s. That means changing the `ForEach` to use the dollar sign syntax to create bindings as we iterate over the nodes:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph


    var body: some View {
        let tempGraph = state.translated
        ZStack(alignment: .topLeading) {
            // ...
            ForEach(tempGraph.nodes) { $node in
                NodeView(node: $node, isSelected: state.selection[contains: node.id])
                    .offset(x: node.frame.minX, y: node.frame.minY)
                    .gesture(DragGesture().onChanged({ value in
                        state.dragChanged(node: node.id, translation: value.translation)
                    }).onEnded({ _ in
                        state.dragEnded()
                    }))
                    .modifier(ResizeModifier(node: node.id, model: $state))
                    .onTapGesture {
                        state.tapped(node: node.id)
                    }
            }
        }
        // ...
    }
}
```

07:22 That means we have to change the local `tempGraph` variable to become a binding as well. Where we use the variable, we now have to reach into the binding's `wrappedValue`. And while we're at it, we also give the variable a more descriptive name — `translated`:

```swift
struct GraphView: View {
    @Binding var state: EditableGraph

    var body: some View {
        let translated = $state.translated
        ZStack(alignment: .topLeading) {
            Color.clear
                .contentShape(.rect)
                .onTapGesture {
                    state.selection = []
                }
            ForEach(translated.wrappedValue.edges) { edge in
                let resolved = translated.wrappedValue.resolve(edge)
                Edgeview(edge: resolved)
            }
            ForEach(translated.nodes) { $node in
                NodeView(node: $node, isSelected: state.selection[contains: node.id])
                    // ...
            }
        }
        // ...
    }
}
```

08:33 Now the basics all work: we can drag, multi-select, resize, and snap nodes. Plus, we can now edit node titles directly in the view and have the changes persist in the model.

## Converting to a Document-Based App

08:59 The next step is to transform the app into a document-based one. This should be straightforward. We start by creating a new file called `GraphDocument.swift`. Inside it, we define a `GraphDocument` struct, which we can conform to `FileDocument` by adding an initializer to read data, a `fileWrapper` method for saving, and a `readableContentTypes` property to define the document's type:

```swift
import SwiftUI
import UniformTypeIdentifiers

struct GraphDocument: FileDocument {
    init(configuration: ReadConfiguration) throws {

    }

    static var readableContentTypes: [UTType] {

    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {

    }
}
```

10:17 This document struct represents the per-document state of our app. In our case, this means it holds an `EditableGraph`, though we only save the pure `graph` data to disk. We create our graph variable, and we also add an empty initializer to make it easy to create new documents:

```swift
struct GraphDocument: FileDocument {
    var model = EditableGraph(graph: exampleGraph)

    init() { }

    // ...
}
```

10:53 In the other initializer, we read the data from the passed-in `configuration`. We guard against missing data, throwing an error if needed. We then use `JSONDecoder` to decode the data into a `Graph`. Once decoded, we wrap the graph in an `EditableGraph` and assign it to our model:

```swift
struct GraphDocument: FileDocument {
    var model = EditableGraph(graph: exampleGraph)

    init() { }

    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else {
            throw CocoaError(.fileReadUnknown)
        }
        let graph = try JSONDecoder().decode(Graph.self, from: data)
        model = EditableGraph(graph: graph)
    }

    // ...
}

```

11:49 To make this work, we have to conform `Graph` — as well as `Node` and `Edge` — to `Codable`:

```swift
struct Graph: Codable {
    var nodes: [Node]
    var edges: [Edge]

    // ...
}

struct Node: Identifiable, Codable {
    var id: UUID = UUID()
    var title: String
    var frame: CGRect
}

struct Edge: Identifiable, Codable {
    var id: UUID = UUID()
    var source: Node.ID
    var destination: Node.ID
}
```

12:09 For the readable content type, we can return `.json`. Later, we'll make this a more specific type:

```swift
struct GraphDocument: FileDocument {
    // ...

    static var readableContentTypes: [UTType] {
        return [.json]
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {

    }
}

```

12:18 For saving, we use `JSONEncoder` to convert the graph into `Data` and then return a `FileWrapper` containing that data:

```swift
struct GraphDocument: FileDocument {
    // ...

    static var readableContentTypes: [UTType] {
        return [.json]
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        let data = try JSONEncoder().encode(model.graph)
        return .init(regularFileWithContents: data)
    }
}

```

12:40 Both the configuration initializer and this `fileWrapper` method can throw errors, so we can let Swift's document architecture handle any encoding/decoding failures.

## Hooking Up the Document

12:48 Now we need to actually use the new document type. In `NodeEditorApp.swift`, we replace the `WindowGroup` with a `DocumentGroup`. This takes a new document and a content builder. The content builder receives a configuration struct containing a document, and it returns a `GraphView` into which we pass a binding to the document's model. This becomes the root view for each document window:

```swift
@main
struct NodeEditorApp: App {
    var body: some Scene {
        DocumentGroup(newDocument: GraphDocument()) { configuration in
            GraphView(state: configuration.$document.model)
        }
    }
}
```

13:45 Launching the app now lets us create and save graph documents. Initially, saving fails due to a sandbox entitlement issue. We can fix that in the project's capabilities tab by enabling "User Selected File" access for both reading and writing.

## A Custom Document Type

14:49 As a final touch, we add a custom file extension so that our app opens its own documents instead of competing with other JSON editors. This is configured in the `Info.plist` file by defining a new document type entry with a unique identifier and a display name like "Graph Document":

![](https://d2sazdeahkz1yk.cloudfront.net/images/466-1.jpg)

15:57 Because we're the owner of this document type, we can also define an exported type identifier. We specify an extension, such as `.graph`, and we use the same unique identifier as above. We also set the description to "Graph Document" and specify that it conforms to `public.json`. Icons and other metadata are all optional:

![](https://d2sazdeahkz1yk.cloudfront.net/images/466-2.jpg)

16:37 In our `GraphDocument` type, we update `readableContentTypes` to use our custom identifier instead of the default JSON type:

```swift
struct GraphDocument: FileDocument {
    // ...

    static var readableContentTypes: [UTType] {
        return [.init("io.objc.graph")!]
    }

    // ...
}

```

17:10 Testing this shows that the app can now open `.graph` files directly. After we rename our previous JSON document to use the new extension, we can select it in the app's Open dialog. We can also double-click `.graph` files in Finder to open them directly in our app.

18:04 This is a really elegant workflow — just a few adjustments in the `Info.plist` and our document setup, and it all works. It's impressive how simple this is compared to older macOS APIs. Back in the day, setting up document types manually was much more complex. Now it's quick and straightforward.

18:37 That's it for today. Next time, we can perhaps look at a few missing features.
