00:06 Today we'll implement one of the most important building blocks for creating layouts in SwiftUI: `HStack`.

00:35 HStack's behavior becomes more complicated if its children have a flexible size. So today, we'll only work with subviews that have a fixed frame. This way, we can first build up the basic infrastructure of the stack view. Next time, we'll dive deeper into the algorithm needed to replicate SwiftUI's layout behavior when dealing with flexible frames.

## AnyView_

01:18 We also won't yet add a result builder API to our version of the stack view. Instead, our initializer will take an array of type-erased views as the children.

02:03 For this, we first need to write `AnyView_`:

```swift
struct AnyView_: View_, BuiltinView {
    
}
```

02:19 The point of `AnyView_` is that it erases its wrapped view's type. Normally, we'd do this by writing an initializer that takes a view and stores only the view's `size` and `render` methods.

03:01 But if we'd later on change the `BuiltinView` protocol to include a method that's generic over the view's type, then this approach will stop working, since we'd have to make `AnyView_` generic as well. That's why we're taking a different approach to type erasure — one that SwiftUI also uses.

03:51 We first write an initializer that wraps the passed-in view in a SwiftUI `AnyView` to fulfill the `swiftUI` requirement:

```swift
struct AnyView_: View_, BuiltinView {
    let swiftUI: AnyView
    
    init<V: View_>(_ view: V) {
        self.swiftUI = AnyView(view.swiftUI)
    }
    
    func render(context: RenderingContext, size: CGSize) {
        
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        
    }
}
```

05:18 We'll erase the view's type through subclassing. There are three steps to this solution. We first write a base class — which conforms to `BuiltinView` — with fatal errors in the protocol methods:

```swift
class AnyViewBase: BuiltinView {
    func render(context: RenderingContext, size: CGSize) {
        fatalError()
    }

    func size(proposed: ProposedSize) -> CGSize {
        fatalError()
    }
}
```

06:21 Then we create a generic subclass that actually implements the protocol methods:

```swift
final class AnyViewImpl<V: View_>: AnyViewBase {
    let view: V

    init(_ view: V) {
        self.view = view
    }

    override func render(context: RenderingContext, size: CGSize) {
        view._render(context: context, size: size)
    }

    override func size(proposed: ProposedSize) -> CGSize {
        view._size(proposed: proposed)
    }
}
```

07:25 And now, `AnyView_` can create an instance of the generic subclass and store this instance as the non-generic superclass:

```swift
struct AnyView_: View_, BuiltinView {
    let swiftUI: AnyView
    let impl: AnyViewBase
    
    init<V: View_>(_ view: V) {
        self.swiftUI = AnyView(view.swiftUI)
        self.impl = AnyViewImpl(view)
    }
    
    // ...
}
```

08:11 In the render and size methods, we can simply call the corresponding methods on `impl`:

```swift
struct AnyView_: View_, BuiltinView {
    // ...
    
    func render(context: RenderingContext, size: CGSize) {
        impl.render(context: context, size: size)
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        impl.size(proposed: proposed)
    }
}
```

08:36 This technique isn't very efficient because we're working with classes, but it's an interesting way of implementing type erasure.

## HStack_

08:42 Now we have everything we need to write `HStack_`, which has properties for alignment and spacing, and which stores an array of its subviews wrapped in `AnyView_`s:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    
    // ...
}
```

10:15 The SwiftUI version of this view needs to produce an `HStack`. To construct its contents, we iterate over the `children` array, and we convert each child to a SwiftUI view:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    
    // ...
    
    var swiftUI: some View {
        HStack(alignment: alignment.swiftUI, spacing: spacing) {
            ForEach(children.indices, id: \.self) { idx in
                children[idx].swiftUI
            }
        }
    }
}
```

## Calculating Size

11:27 Next, we need to calculate the size of the `HStack_` by taking the maximum of the children's heights and adding up their widths. SwiftUI calculates the widths of the children by dividing the proposed size of the stack view over the number of children, and by proposing a portion to each child, one by one. The size reported by a child is then subtracted from the stack view's proposed width, and the remainder of the proposed size is again divided over the remaining children.

13:21 We make a copy of the `children` array, and we keep removing a child view from the array, dividing the remaining width over the size of the array, and proposing this width to the child view until the array is empty. We store the reported sizes of the child views in an array:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    
    func render(context: RenderingContext, size: CGSize) {
        
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        var remainingWidth = proposed.width! // TODO
        var remaining = children
        var sizes: [CGSize] = []
        while !remaining.isEmpty {
            let width = remainingWidth / CGFloat(remaining.count)
            let child = remaining.removeFirst()
            let size = child.size(proposed: ProposedSize(width: width, height: proposed.height))
            sizes.append(size)
            remainingWidth -= size.width
            // todo check what happens when remaining width < 0
        }
        
    }
    
    // ...
}
```

15:52 After finding out each view's width, we subtract it from the stack view's remaining width. If the sum of the children's widths is larger than the width proposed to the stack view, the remainder becomes a negative number. So, we'll have to come back to this and think about how to handle the situation.

16:11 Now that we have the children's sizes, we can return the stack's size by adding up the widths and taking the maximum height:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    
    func render(context: RenderingContext, size: CGSize) {
        
    }
    
    func size(proposed: ProposedSize) -> CGSize {
        var remainingWidth = proposed.width! // TODO
        var remaining = children
        var sizes: [CGSize] = []
        while !remaining.isEmpty {
            let width = remainingWidth / CGFloat(remaining.count)
            let child = remaining.removeFirst()
            let size = child.size(proposed: ProposedSize(width: width, height: proposed.height))
            sizes.append(size)
            remainingWidth -= size.width
            // todo check what happens when remaining width < 0
        }
        let width: CGFloat = sizes.reduce(0) { $0 + $1.width }
        let height: CGFloat = sizes.reduce(0) { max($0, $1.height) }
        return CGSize(width: width, height: height)
    }
    
    // ...
}
```

## Rendering

17:33 Next is rendering the stack view, for which we need to know the size of each child again. We pull a helper method — `layout` — out of the `size` method:

```swift
struct HStack_: View_, BuiltinView {
    var children: [AnyView_]
    var alignment: VerticalAlignment_ = .center
    let spacing: CGFloat? = 0
    
    // ...
    
    func size(proposed: ProposedSize) -> CGSize {
        let sizes = layout(proposed: proposed)
        let width: CGFloat = sizes.reduce(0) { $0 + $1.width }
        let height: CGFloat = sizes.reduce(0) { max($0, $1.height) }
        return CGSize(width: width, height: height)
    }
    
    func layout(proposed: ProposedSize) -> [CGSize] {
        var remainingWidth = proposed.width! // TODO
        var remaining = children
        var sizes: [CGSize] = []
        while !remaining.isEmpty {
            let width = remainingWidth / CGFloat(remaining.count)
            let child = remaining.removeFirst()
            let size = child.size(proposed: ProposedSize(width: width, height: proposed.height))
            sizes.append(size)
            remainingWidth -= size.width
            // todo check what happens when remaining width < 0
        }
        return sizes
    }
    
    // ...
}
```

19:02 In `render`, we call the `layout` method again to find the sizes. And then we keep track of a running `x` coordinate as we loop over the children, translating the rendering context for rendering each child:

```swift
struct HStack_: View_, BuiltinView {
    // ...
    
    func render(context: RenderingContext, size: CGSize) {
        let sizes = layout(proposed: ProposedSize(size))
        var currentX: CGFloat = 0
        for idx in children.indices {
            let childSize = sizes[idx]
            context.saveGState()
            context.translateBy(x: currentX, y: 0)
            children[idx].render(context: context, size: childSize)
            context.restoreGState()
            currentX += childSize.width
        }
    }
    
    // ...
}
```

## First Results

21:44 Now we should be able to construct an `HStack_` containing two rectangles and then render it:

```swift
struct ContentView: View {
    // ...
    
    var sample: some View_ {
        HStack_(children: [
            AnyView_(Rectangle_()
                        .frame(width: 100, height: 200)
                        .foregroundColor(.red)
            ),
            AnyView_(Rectangle_()
                        .frame(width: 50, height: 200)
                        .foregroundColor(.blue)
            ),
        ], alignment: .center)
        .frame(width: width.rounded(), height: 300)
    }

    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/231-1.png)

23:37 If the rectangles have different heights, we see that the alignment is off — we should center the rectangles vertically, but we align them at the bottom because we're running on macOS and we aren't translating the context in the vertical axis:

![](https://d2sazdeahkz1yk.cloudfront.net/images/231-2.png)

23:59 If we make the rectangles less tall than the fixed frame around the sample view, we see that the stack view becomes as tall as the largest rectangle:

![](https://d2sazdeahkz1yk.cloudfront.net/images/231-3.png)

24:15 And if we don't specify a width for either rectangle, the stack view's width is equally distributed over its children:

```swift
struct ContentView: View {
    // ...
    
    var sample: some View_ {
        HStack_(children: [
            AnyView_(Rectangle_()
                        .frame(height: 100)
                        .foregroundColor(.red)
            ),
            AnyView_(Rectangle_()
                        .frame(height: 50)
                        .foregroundColor(.blue)
            ),
        ], alignment: .center)
        .frame(width: width.rounded(), height: 300)
    }

    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/231-4.png)

24:48 Next time, we'll have to fix `HStack_`'s vertical alignment and make sure we render flexible subviews correctly.
