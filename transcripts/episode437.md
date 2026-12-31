00:06 In this episode, we're building upon our `MyView` protocol from last time by implementing layout modifiers. In the end, we'll be able to evaluate our sample view — a blue color shape with a frame around it — into an attribute graph.

00:32 Currently, we're proposing a root size of 200 by 100 points. When we add a 50-by-50 frame around our blue shape, it should become that size and get centered within the root size. Defining the frame layout will be quick, but we'll spend most of our time on the `LayoutModifier` view. Once that works, we'll be able to build all kinds of layouts, including padding, flexible frames, and stack views.

## Fixed Frame Layout

01:12 Let's start by implementing the easy part, a `FixedFrameLayout`. To conform to `MyLayout`, we need a `sizeThatFits` method and a `place` method. Additionally, the layout struct has optional properties for a width and a height. In `sizeThatFits`, we construct a size proposal for the child view by overriding the received proposal's width and height with the `width` and `height` properties, but only if they're set to non-`nil` values. We also assert that there's a single subview, because otherwise there's something wrong with our implementation of the frame modifier:

```swift
struct FixedFrameLayout: MyLayout {
    static let name: String = "frame"
    var width, height: CGFloat?

    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        assert(subviews.count == 1, "TODO")
        var childProposal = proposedSize
        childProposal.width = width ?? childProposal.width
        childProposal.height = height ?? childProposal.height

        var result = subviews[0].sizeThatFits(childProposal)

    }

    func place(in rect: CGRect, subviews: [LayoutProxy]) {
        
    }
}
```

02:27 Before returning the size reported by the child view, we again override the width and height with the frame's values. That way, whatever size was specified for the frame, that's what it reports back to the outside world:

```swift
struct FixedFrameLayout: MyLayout {
    static let name: String = "frame"
    var width, height: CGFloat?

    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        assert(subviews.count == 1, "TODO")
        var childProposal = proposedSize
        childProposal.width = width ?? childProposal.width
        childProposal.height = height ?? childProposal.height

        var result = subviews[0].sizeThatFits(childProposal)
        result.width = width ?? result.width
        result.height = height ?? result.height
        return result
    }

    func place(in rect: CGRect, subviews: [LayoutProxy]) {
        
    }
}
```

02:47 SwiftUI's version of the `place` method has separate parameters for the frame and the size proposal, but we only have the `rect` parameter, and we're using its size as the proposal. Again, we have to ask the child view for its size to fit inside the given rect, and we're assuming that this rect uses the size computed in the above `sizeThatFits` method, so its dimensions should already take the specified frame `width` and `height` into account:

```swift
struct FixedFrameLayout: MyLayout {
    static let name: String = "frame"
    var width, height: CGFloat?

    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        // ...
    }

    func place(in rect: CGRect, subviews: [LayoutProxy]) {
        let childSize = subviews[0].sizeThatFits(.init(rect.size))

    }
}
```

03:57 We compute the origin at which to place the subview by subtracting the child view's width and height from the given rect's width and height and dividing the results by two. We then call `place` on the subview:

```swift
struct FixedFrameLayout: MyLayout {
    static let name: String = "frame"
    var width, height: CGFloat?
    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        // ...
    }

    func place(in rect: CGRect, subviews: [LayoutProxy]) {
        let childSize = subviews[0].sizeThatFits(.init(rect.size))
        let origin = CGPoint(x: (rect.width-childSize.width)/2, y: (rect.height-childSize.height)/2)
        subviews[0].place(.init(origin: origin, size: childSize))
    }
}
```

04:24 This effectively hardcodes a center alignment for our fixed frames. In an actual implementation, we'd have to use the alignment guides to compute an origin that takes the view's alignment into account.

## Frame Method

05:02 In an extension of `MyView`, we write a helper method that wraps a view in a fixed frame, using the `LayoutModifier` wrapper, which we outlined last week:

```swift
extension MyView {
    func frame(width: CGFloat? = nil, height: CGFloat? = nil) -> some MyView {
        LayoutModifier(layout: FixedFrameLayout(width: width, height: height), content: self)
    }
}
```

05:36 And then we can define our sample view:

```swift
let colorValue = MyColor(name: "blue")
    .frame(width: 60, height: 60)
```

## Implementing Layout Modifier

06:07 Running this, we hit the fatal error placeholders in `LayoutModifier`, so let's actually implement this view. To provide a layout computer and a display list, we first need to create a node for the wrapped content view and call `makeView` with it. To call `makeView`, we need to construct view inputs with a frame, and for now, we just use the frame from the `inputs` parameter, which is incorrect, but at least it'll make our code compile:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let contentNode = graph.rule(name: "content") {
            node.wrappedValue.content
        }
        let inputs = ViewInputs(frame: inputs.frame) // TODO
        let outputs = Content.makeView(node: contentNode, inputs: inputs)
        // ...
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

09:22 Now we can get the display list from the content view's outputs:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let contentNode = graph.rule(name: "content") {
            node.wrappedValue.content
        }
        let inputs = ViewInputs(frame: inputs.frame) // TODO
        let outputs = Content.makeView(node: contentNode, inputs: inputs)
        // ...
        let displayList: Node<DisplayList> = graph.rule(name: "displayList (\(L.name))") {
            outputs.displayList.wrappedValue
        }
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

09:41 This can be simplified because we don't need a separate node for the modifier's display list. Instead, we can output the content view's display list node directly:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let contentNode = graph.rule(name: "content") {
            node.wrappedValue.content
        }
        let inputs = ViewInputs(frame: inputs.frame) // TODO
        let outputs = Content.makeView(node: contentNode, inputs: inputs)
        // ...
        let displayList = outputs.displayList
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}

```

10:21 Next, let's try setting up the layout computer:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let contentNode = graph.rule(name: "content") {
            node.wrappedValue.content
        }
        let inputs = ViewInputs(frame: inputs.frame) // TODO
        let outputs = Content.makeView(node: contentNode, inputs: inputs)
        let layoutComputer = graph.rule(name: "layout computer (\(L.name))") {
            LayoutComputer { proposal in

            } place: { rect in
                fatalError()
            }
        }
        let displayList = outputs.displayList
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

11:49 In the layout computer's `sizeThatFits` closure, we want to call the `sizeThatFits` method of the modifier's `layout`, which we can access through the `node` parameter. Calling the method, we have to pass in an array of subviews, which are defined as `LayoutProxy`, which is a type alias for `LayoutComputer`. This will be an array with a single element; the layout computer of the modifier's `content` view, which we get from the view outputs we already computed:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let contentNode = graph.rule(name: "content") {
            node.wrappedValue.content
        }
        let inputs = ViewInputs(frame: inputs.frame) // TODO
        let outputs = Content.makeView(node: contentNode, inputs: inputs)
        let layoutComputer = graph.rule(name: "layout computer (\(L.name))") {
            let layout = node.wrappedValue.layout
            let lc = outputs.layoutComputer.wrappedValue
            return LayoutComputer { proposal in
                layout.sizeThatFits(proposedSize: proposal, subviews: [lc]
            } place: { rect in
                fatalError()
            }
        }
        let displayList = outputs.displayList
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

## Child Geometries

13:19 So far, we only implemented a `place` method by writing frames into a global variable, but that isn't going to work anymore in this generic implementation. If we look into the OpenSwiftUI framework, we can see that layout computers don't actually have a `place` method. Instead, they have a method called `childGeometries`, which takes a frame and returns the frames, and maybe more, for the child views. 

14:47 Let's explore that approach. We'll have to separate the `LayoutComputer` and `LayoutProxy` types, because the proxies should have a `place` method, just like in SwiftUI's `Layout` protocol, and the layout computer should provide storage for the results of calling `place` on the view proxies.

15:20 First, we get rid of the `LayoutProxy` type alias, and we replace it with a struct that stores a layout computer. In its `sizeThatFits` method, it can call the layout computer:

```swift
struct LayoutProxy: CustomStringConvertible {
    let computer: LayoutComputer
    let place: (CGRect) -> ()

    func sizeThatFits(proposedSize: ProposedViewSize) -> CGSize {
        computer.sizeThatFits(proposedSize)
    }

    var description: String = ""
}
```

16:18 `LayoutComputer` now gets a method called `childGeometries`, a function from `CGRect` to an array of child geometries, which for now can just be an array of `CGRect`s. For a layout computer of an `HStack`, for example, the input parameter would contain the frame for the stack view itself, and the returned array would contain the frames of the stack's child views:

```swift
struct LayoutComputer: CustomStringConvertible {
    let sizeThatFits: (ProposedViewSize) -> CGSize
    let childGeometries: (CGRect) -> [CGRect]

    var description: String = ""
}
```

16:45 Let's update the `layoutComputer` helper on `MyLayout` by defining a `childGeometries` closure instead of a `place` closure. This helper should receive an array of layout computers as a parameter, and it builds an array of proxies. This is also where we define the storage for the `place` methods of the proxies:

```swift
extension MyLayout {
    func layoutComputer(_ subviews: [LayoutComputer]) -> LayoutComputer {
        var storage: [CGRect] = Array(repeating: CGRect.zero, count: subviews.count)
        let proxies: [LayoutProxy] = subviews.enumerated().map { (ix, subview) in
            LayoutProxy(computer: subview, place: {
                storage[ix] = $0
            })
        }
        // ...
    }
}
```

18:15 Then, we have to define the `childGeometries` closure for the returned `LayoutComputer`. In this closure, we have to ask every child view for its geometries for the rect stored in the `storage` array and combine those child geometries into a flattened array:

```swift
extension MyLayout {
    func layoutComputer(_ subviews: [LayoutComputer]) -> LayoutComputer {
        var storage: [CGRect] = Array(repeating: CGRect.zero, count: subviews.count)
        let proxies: [LayoutProxy] = subviews.enumerated().map { (ix, subview) in
            LayoutProxy(computer: subview, place: {
                storage[ix] = $0
            })
        }
        return LayoutComputer { proposal in
            self.sizeThatFits(proposedSize: proposal, subviews: proxies)
        } childGeometries: { rect in
            subviews.enumerated().flatMap { (ix, subview) in
                subview.childGeometries(storage[ix])
            }
        }
    }
}
```

20:14 We work our way through the compiler errors. In `MyColor`, we have to replace the layout computer's `place` closure with a `childGeometries` closure. Here, we want to return the frame as we receive it, because shape views accept any proposed size:

```swift
extension MyColor: MyView {
    static func makeView(node: Node<MyColor>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let layoutComputer = graph.rule(name: "layout computer") {
            LayoutComputer { proposal in
                proposal.replacingUnspecifiedDimensions()
            } childGeometries: {
                [$0]
            }
        }
        let displayList = graph.rule(name: "display list") {
            DisplayList(items: [.init(name: node.wrappedValue.name, frame: inputs.frame.wrappedValue)])
        }
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

20:41 It makes more sense that we only have to return the child geometries now, because before, we were struggling with how to implement a `place` function.

20:59 In `LayoutModifier`, we were trying to define a layout computer for the child views, but that's exactly why we wrote the `layoutComputer` helper, so let's use it:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let contentNode = graph.rule(name: "content") {
            node.wrappedValue.content
        }
        var layoutComputer: Node<LayoutComputer>!
        let childFrame = graph.rule(name: "child geometry") {
            let geometries = layoutComputer.wrappedValue.childGeometries(inputs.frame.wrappedValue)
            return geometries[0]
        }
        let inputs = ViewInputs(frame: childFrame)
        let outputs = Content.makeView(node: contentNode, inputs: inputs)
        layoutComputer = graph.rule(name: "layout computer (\(L.name))") {
            let layout = node.wrappedValue.layout
            let lc = outputs.layoutComputer.wrappedValue
            return layout.layoutComputer([lc])
        }
        let displayList = outputs.displayList
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

## Using Layout Computers

22:11 There's a big "todo" in `LayoutModifier`, and that is to compute a frame for the content view, instead of passing on the frame from the received view inputs. For this, we have to call `childGeometries` on the layout computer constructed a bit further down in the `makeView` function:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let contentNode = graph.rule(name: "content") {
            node.wrappedValue.content
        }
        let childFrame = graph.rule(name: "child geometry") {
            // todo
            let geometries = layoutComputer.wrappedValue.childGeometries(inputs.frame.wrappedValue)
            return geometries[0]
        }
        let inputs = ViewInputs(frame: childFrame)
        let outputs = Content.makeView(node: contentNode, inputs: inputs)
        let layoutComputer = graph.rule(name: "layout computer (\(L.name))") {
            let layout = node.wrappedValue.layout
            let lc = outputs.layoutComputer.wrappedValue
            return layout.layoutComputer([lc])
        }
        let displayList = outputs.displayList
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

24:28 This feels like we're getting into a bit of a loop, because we can only construct the layout computer after we have the outputs from the content view. However, since `childFrame` is a node in the attribute graph, it'll only be evaluated when it's needed, so we can still declare the property for our layout computer above just to make the compiler happy, and it'll be there once we compute the child frame:

```swift
struct LayoutModifier<L: MyLayout, Content: MyView>: MyView {
    let layout: L
    let content: Content
    
    static func makeView(node: Node<LayoutModifier>, inputs: ViewInputs) -> ViewOutputs {
        let graph = node.graph
        let contentNode = graph.rule(name: "content") {
            node.wrappedValue.content
        }
        var layoutComputer: Node<LayoutComputer>!
        let childFrame = graph.rule(name: "child geometry") {
            let geometries = layoutComputer.wrappedValue.childGeometries(inputs.frame.wrappedValue)
            return geometries[0]
        }
        let inputs = ViewInputs(frame: childFrame)
        let outputs = Content.makeView(node: contentNode, inputs: inputs)
        layoutComputer = graph.rule(name: "layout computer (\(L.name))") {
            let layout = node.wrappedValue.layout
            let lc = outputs.layoutComputer.wrappedValue
            return layout.layoutComputer([lc])
        }
        let displayList = outputs.displayList
        return ViewOutputs(layoutComputer: layoutComputer, displayList: displayList)
    }
}
```

26:04 The attribute graph now shows the frame's layout computer's dependencies on the root node and the color view's layout computer. But although the structure of the graph looks alright, the frame's child geometry still shows up as `CGRect.zero`:

![](https://d2sazdeahkz1yk.cloudfront.net/images/437-1.jpg)

27:00 This looks like the initial value of the child frame in the layout computer's storage, which should be overwritten from the proxy's `place` method:

```swift
extension MyLayout {
    func layoutComputer(_ subviews: [LayoutComputer]) -> LayoutComputer {
        var storage: [CGRect] = Array(repeating: CGRect.zero, count: subviews.count)
        let proxies: [LayoutProxy] = subviews.enumerated().map { (ix, subview) in
            LayoutProxy(computer: subview, place: {
                storage[ix] = $0
            })
        }
        return LayoutComputer { proposal in
            self.sizeThatFits(proposedSize: proposal, subviews: proxies)
        } childGeometries: { rect in
            subviews.enumerated().flatMap { (ix, subview) in
                subview.childGeometries(storage[ix])
            }
        }
    }
}
```

27:22 The problem is that we aren't calling `place` yet. Once we do so in the `childGeometries` closure, the `storage` array gets populated:

```swift
extension MyLayout {
    func layoutComputer(_ subviews: [LayoutComputer]) -> LayoutComputer {
        var storage: [CGRect] = Array(repeating: CGRect.zero, count: subviews.count)
        let proxies: [LayoutProxy] = subviews.enumerated().map { (ix, subview) in
            LayoutProxy(computer: subview, place: {
                storage[ix] = $0
            })
        }
        return LayoutComputer { proposal in
            self.sizeThatFits(proposedSize: proposal, subviews: proxies)
        } childGeometries: { rect in
            place(in: rect, subviews: proxies)
            return subviews.enumerated().flatMap { (ix, subview) in
                subview.childGeometries(storage[ix])
            }
        }
    }
}
```

28:09 Now we see some geometry values in the graph:

![](https://d2sazdeahkz1yk.cloudfront.net/images/437-2.jpg)

But the blue shape shows the wrong geometry; its size should be 60-by-60 points, and its origin should be at zero. We're probably doing something wrong in the `place` method of the `FixedFrameLayout`.

## Fixing the Fixed Frame

28:34 In this case, the fixed frame layout receives a frame of 200-by-100 points, and instead of passing that on to the frame's content view, we should be overriding the proposal with the frame's `width` and `height` properties:

```swift
struct FixedFrameLayout: MyLayout {
    static let name: String = "frame"
    var width, height: CGFloat?
    func sizeThatFits(proposedSize: ProposedViewSize, subviews: [LayoutProxy]) -> CGSize {
        assert(subviews.count == 1, "TODO")
        var childProposal = proposedSize
        childProposal.width = width ?? childProposal.width
        childProposal.height = height ?? childProposal.height

        var result = subviews[0].sizeThatFits(proposedSize: childProposal)
        result.width = width ?? result.width
        result.height = height ?? result.height
        return result
    }

    func place(in rect: CGRect, subviews: [LayoutProxy]) {
        let childProposal = ProposedViewSize(width: width ?? rect.width, height: height ?? rect.height)
        let childSize = subviews[0].sizeThatFits(proposedSize: childProposal)
        let origin = CGPoint(x: (rect.width-childSize.width)/2, y: (rect.height-childSize.height)/2)
        subviews[0].place(.init(origin: origin, size: childSize))
    }
}
```

30:07 That's better — the blue shape is 60-by-60 points large, and its origin lies at 70-by-20 points, which means it's centered in the root size of 200-by-100 points:

![](https://d2sazdeahkz1yk.cloudfront.net/images/437-3.jpg)

30:30 When we change the root size to 300 wide, the root frame, the frame's child geometry, and the blue shape's display list are invalidated. The layout computer nodes don't change. The layout computers are called again, but their nodes don't need to be recomputed:

![](https://d2sazdeahkz1yk.cloudfront.net/images/437-4.jpg)

31:01 After reevaluation of the display list, the blue shape correctly reports its new geometry:

![](https://d2sazdeahkz1yk.cloudfront.net/images/437-5.jpg)

31:25 So, our fixed frame seems to work. We can now see how quickly we can add other layouts, such as paddings, flexible frames, and offsets. Let's give those a try next time.
