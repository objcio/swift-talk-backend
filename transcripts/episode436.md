00:06 Today, we'll add the `View` protocol to our attribute graph reimplementation. So far, we've been manually creating nodes for our subviews and hooking them up. By writing a `View` protocol, we start the process of automatically deriving an attribute graph from a view definition. The only dependency for this graph should be an input size — i.e. the size of the window in which we're laying out our view.

01:20 We start by deleting some code — we keep the input size node, but we remove the toggle node from our graph:

```swift
func sample() -> [GraphValue] {
    // ...

    let graph = AttributeGraph()
    let inputSize = graph.input(name: "inputSize", CGSize(width: 200, height: 100))

    var result: [GraphValue] = []
    result.append(graph.snapshot())

//    let _ = displayList.wrappedValue
//    result.append(graph.snapshot())
//
//    inputSize.wrappedValue.width = 300
//    result.append(graph.snapshot())
//
//    let _ = displayList.wrappedValue
//    result.append(graph.snapshot())

    return result
}
```

01:43 As a sample view, we'll work with a simple blue rectangle:

```swift
/*
struct ContentView: View {
    var body: some View {
        Color.blue
    }
}
*/
```

## Color and View

01:57 For this, we need to create a struct, `MyColor`. We give the struct a `name` property, whose value will be resolved using the environment:

```swift
struct MyColor {
    var name: String
}
```

02:08 We also need our version of the `View` protocol, we'll call it `MyView`. If we look into SwiftUI's `View` protocol, we find a static method called `makeView`, which receives `ViewInputs` and returns `ViewOutputs`:

```swift
protocol MyView {
    static func makeView(inputs: ViewInputs) -> ViewOutputs
}

struct ViewInputs {

}

struct ViewOutputs {

}
```

02:47 Because `makeView` is a static function — i.e. it's defined on the view type — it also needs to receive a view instance node as a parameter:

```swift
protocol MyView {
    static func makeView(node: Node<Self>, inputs: ViewInputs) -> ViewOutputs
}
```

03:03 As users of SwiftUI, we only see the public interface of the `View` protocol, i.e. the `body` property. But behind the scenes, the `makeView` function is the thing that takes a `View` value as an input parameter to produce an attribute graph.

03:37 We think `ViewInputs` contains additional information for rendering the view, such as a position and a size, and the returned `ViewOutputs` value contains the layout computer and the display list:

```swift
struct ViewInputs {
    let frame: Node<CGRect>
}

struct ViewOutputs {
    let layoutComputer: Node<LayoutComputer>
    let displayList: Node<DisplayList>
}
```

04:34 As we can see, all these input and output properties are nodes in the graph. That means they're lazy — they only get computed when we access them. The `frame` in the `ViewInputs` might not be there until we start laying out the view. In other words, it's just a description of how the view's frame can be computed.

05:28 For a shape like `Color`, that description is easy: whatever frame is given as an input will be used for the display list in the output. But it's more complicated for a view like a `Text` embedded in a frame layout — the actual frame around the text depends on the text's layout computer, which means that the output of the text node is fed back into the frame node input. We'll see this happening soon.

06:00 Let's first conform `MyColor` to `MyView` by implementing `makeView`. For this, we need to return a `ViewOutputs` value containing a layout computer node and a display list node. To create these nodes, we first need access to a graph, which we can get from the `node` parameter:

```swift
extension MyColor: MyView {
    static func makeView(node: Node<MyColor>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let layoutComputer = graph.rule(name: "layout computer") {
            fatalError()
        }
        let displayList = graph.rule(name: "display list") {
            fatalError()
        }
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

08:07 The layout computer node should return a `LayoutComputer`, which we create by providing two closures — `sizeThatFits` and `place`. In `sizeThatFits`, we receive a proposed size, and we have to return an actual size, which we get by replacing the proposed size's unspecified dimensions with the default 10 points:

```swift
extension MyColor: MyView {
    static func makeView(node: Node<MyColor>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let layoutComputer = graph.rule(name: "layout computer") {
            LayoutComputer { proposal in
                proposal.replacingUnspecifiedDimensions()
            } place: { rect in
                fatalError()
            }
        }
        let displayList = graph.rule(name: "display list") {
            fatalError()
        }
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

08:59 Next, we have to create a `DisplayList` with `name` and `frame` parameters. For `name`, we can use the name of `node`. We get the `frame` from the `inputs` parameter, which we assume to be computed using the layout computer:

```swift
extension MyColor: MyView {
    static func makeView(node: Node<MyColor>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let layoutComputer = graph.rule(name: "layout computer") {
            LayoutComputer { proposal in
                proposal.replacingUnspecifiedDimensions()
            } place: { rect in
                fatalError()
            }
        }
        let displayList = graph.rule(name: "display list") {
            DisplayList(items: [.init(name: node.wrappedValue.name, frame: inputs.frame.wrappedValue)])
        }
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

10:10 We can now create a `MyColor` value and wrap it in a node:

```swift
func sample() -> [GraphValue] {
    // ...

    let graph = AttributeGraph()
    let rootSize = graph.input(name: "inputSize", CGSize(width: 200, height: 100))
    let colorValue = MyColor(name: "blue")
    let colorNode = graph.rule(name: "color node", { colorValue })
    
    // ...
}
```

10:46 To access the display list, we have to call `MyColor.makeView`, for which we need a `ViewInputs` value. The only thing we need for the inputs is a frame, which we construct from the `inputSize` node's size. For the frame's origin, we'll use `.zero` for now:

```swift
func sample() -> [GraphValue] {
    // ...
    
    let graph = AttributeGraph()
    let rootSize = graph.input(name: "inputSize", CGSize(width: 200, height: 100))
    let colorValue = MyColor(name: "blue")
    let colorNode = graph.rule(name: "color node", { colorValue })
    let rootInputs = ViewInputs(frame: graph.rule(name: "root frame", {
        CGRect(origin: .zero, size: rootSize.wrappedValue)
    }))
    let outputs = MyColor.makeView(node: colorNode, inputs: rootInputs)
    
    // ...
}
```

12:19 Calling `makeView` gives us a `ViewOutputs` value containing a display list node, which we can use to resolve our graph:

```swift
func sample() -> [GraphValue] {
    // ...
    
    let graph = AttributeGraph()
    let rootSize = graph.input(name: "inputSize", CGSize(width: 200, height: 100))
    let colorValue = MyColor(name: "blue")
    let colorNode = graph.rule(name: "color node", { colorValue })
    let rootInputs = ViewInputs(frame: graph.rule(name: "root frame", {
        CGRect(origin: .zero, size: rootSize.wrappedValue)
    }))
    let outputs = MyColor.makeView(node: colorNode, inputs: rootInputs)
    let displayList = outputs.displayList
    
    var result: [GraphValue] = []
    result.append(graph.snapshot())
    
    let _ = displayList.wrappedValue
    result.append(graph.snapshot())
    
    rootSize.wrappedValue.width = 300
    result.append(graph.snapshot())
    
    let _ = displayList.wrappedValue
    result.append(graph.snapshot())
    
    return result
}
```

12:56 Running this, we can see the various nodes we've created:

![](https://d2sazdeahkz1yk.cloudfront.net/images/436-1.jpg)

After the first step, the nodes get wired up, and we can see that the input size feeds into the root frame, and the root frame and the color node feed into the display list. The layout computer node isn't connected to anything because we aren't using it:

![](https://d2sazdeahkz1yk.cloudfront.net/images/436-2.jpg)

When the input size is changed and the display list is recomputed, the layout computer reports the updated size:

![](https://d2sazdeahkz1yk.cloudfront.net/images/436-3.jpg)

## A More Generic run Function

14:12 But first, it'd be helpful to write a reusable function for turning a view definition into an attribute graph — a `run` function that can take any view and that returns the view outputs:

```swift
func run<V: MyView>(_ view: V, inputSize: Node<CGSize>) -> ViewOutputs
```

14:48 Inside this function, we create a node for the view, we construct the view inputs, we call `makeView`, and we return the result:

```swift
func run<V: MyView>(_ view: V, inputSize: Node<CGSize>) -> ViewOutputs {
    let graph = inputSize.graph
    let rootNode = graph.rule(name: "root node") { view }
    let rootInputs = ViewInputs(frame: graph.rule(name: "root frame", {
        CGRect(origin: .zero, size: inputSize.wrappedValue)
    }))
    return V.makeView(node: rootNode, inputs: rootInputs)
}
```

15:40 In our `sample` function, we can now call this function to "run" the view and get the display list:

```swift
func sample() -> [GraphValue] {
    // ...

    let graph = AttributeGraph()
    let rootSize = graph.input(name: "inputSize", CGSize(width: 200, height: 100))
    let colorValue = MyColor(name: "blue")
    let outputs = run(colorValue, inputSize: rootSize)
    let displayList = outputs.displayList

    // ...
}
```

## Modifiers

The general idea seems to work. The next thing we want to do is add a frame around our color view:

```swift
/*
struct ContentView: View {
    var body: some View {
        Color.blue
           .frame(width: 80, height: 80)
    }
}
*/
```

16:15 We're going to need a lot of other stuff to apply modifiers like `frame`. We've already written the `MyLayout` protocol, and it'll be easy to implement a frame layout with it. But it'll be more difficult to evaluate this layout into nodes.

17:02 We'll need a view called `ModifiedContent` or `LayoutModifier`, which takes a layout value and a content view. Like any `MyView`, it needs to construct a layout computer and a display list for the `ViewOutputs`:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let layoutComputer: Node<LayoutComputer> = graph.rule(name: "layout computer") {
            fatalError()
        }
        let displayList: Node<DisplayList> = graph.rule(name: "displayList") {
            fatalError()
        }
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

18:28 It'll be hard to distinguish multiple layout computer nodes and display list nodes in a more complex graph, so why don't we add a name to the layout protocol:

```swift
protocol MyLayout {
    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize
    func place(in rect: CGRect, subviews: [LayoutProxy])

    static var name: String { get }
}
```

19:02 `HStackLayout` can then provide "HStack" as its name:

```swift
struct HStackLayout: MyLayout {
    static let name = "HStack"

    // ...
}
```

19:13 In `LayoutModifier`, we can now use the layout's name for the layout computer and display list nodes:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let layoutComputer: Node<LayoutComputer> = graph.rule(name: "layout computer (\(L.name))") {
            fatalError()
        }
        let displayList: Node<DisplayList> = graph.rule(name: "displayList  (\(L.name))") {
            fatalError()
        }
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

19:44 Creating a frame layout should be straightforward, and implementing the display list will also be easy — it's just a display list of the subviews. But creating the layout computer will be more challenging; we'll need to somehow create nodes for the content view and use a nested layout computer. Previously, we had a global array of rects for placing subviews, but that isn't going to work anymore. Let's see what this'll look like in the next episode.
