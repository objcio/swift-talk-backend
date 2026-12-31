00:06 In this episode, we'll continue working on our SwiftUI-based shopping cart and make it more interactive by adding the ability to drag shopping items into the cart.

00:27 Let's first make the shopping cart area visible by adding a gray background and some padding:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    var body: some View {
        VStack {
            // ...
            HStack {
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (ix, item) in
                    ShoppingItem(index: item.index)
                        .appearFrom(anchor: item.anchor)
                        .animation(.default)
                        .frame(width: 50, height: 50)
                }
            }
            .frame(height: 50)
            .padding()
            .background(Color.gray)
        }
    }
}
```

01:00 We want the cart to be visible even before it contains any items, so we make it span the entire width of the screen by adding spacers before and after the `ForEach` inside the `HStack`:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []

    var body: some View {
        VStack {
            // ...
            HStack {
                Spacer()
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (ix, item) in
                    ShoppingItem(index: item.index)
                        .appearFrom(anchor: item.anchor)
                        .animation(.default)
                        .frame(width: 50, height: 50)
                }
                Spacer()
            }
            .frame(height: 50)
            .padding()
            .background(Color.gray)
        }
    }
}
```

## Dragging

01:23 Now, as a first step, we want to be able to grab a shopping item and drag it around. Whenever we drag an item, we need to keep track of both which item it is that we're dragging and an anchor that tells us where the item was picked up from.

02:31 Instead of storing these pieces of information as additional state in the main `ContentView` or modifying `ShoppingItem` itself, we write a separate view modifier that will store the drag state:

```swift
struct Draggable: ViewModifier {
    func body(content: Content) -> some View {
        content
    }
}
```

03:06 And we add the modifier to each shopping item:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .overlayWithAnchor(value: .topLeading) { anchor in
                            Button(action: {
                                self.cartItems.append((index: index, anchor: anchor))
                            }, label: { Color.clear })
                        }
                        .modifier(Draggable())
                }
            }
            // ...
        }
    }
}
```

03:23 The view modifier adds a `DragGesture` to its content view:

```swift
struct Draggable: ViewModifier {
    func body(content: Content) -> some View {
        content
            .gesture(DragGesture())
    }
}
```

04:10 And we call the gesture's `updating` method to handle the gesture. This method takes two parameters: a binding to a `GestureState` — which is basically the same type as `State` except it resets itself when the gesture ends — and a function that should update the state with a given value. Inside this function, we simply assign the new value to the state:

```swift
struct Draggable: ViewModifier {
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        content
            .gesture(DragGesture().updating($state, body: { (value, state, _) in
                state = value
            }))
    }
}
```

05:06 Now we're able to drag, but nothing happens onscreen because we aren't doing anything with the gesture state besides storing it.

05:27 To be able to see if dragging works at all, we can add an offset to the dragged item. Because we don't want to drag the original shopping item, but rather a copy of it, we first add a copy of the `content` view to the view hierarchy when a drag gesture is in progress:

```swift
struct Draggable: ViewModifier {
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .gesture(DragGesture().updating($state, body: { (value, state, _) in
                    state = value
                }))
            if state != nil {
                content
            }
        }
    }
}
```

06:38 Since `content` doesn't refer to an actual view object, but rather describes a view, we can simply render it again by including `content` a second time. And to make the second content view follow the drag gesture, we apply an offset to it:

```swift
struct Draggable: ViewModifier {
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .gesture(DragGesture().updating($state, body: { (value, state, _) in
                    state = value
                }))
            if state != nil {
                content
                    .offset(state?.translation ?? .zero)
            }
        }
    }
}
```

07:19 We try dragging a shopping item, but nothing happens. We set a break point inside the closure that's called to update the drag gesture, but it never hits, which means the updating method isn't called.

07:54 The problem is that the drag gesture we added to the `ShoppingItem` is interfering with the button inside the item's overlay. In other words, there are two gesture recognizers that aren't working well together:

```swift
ShoppingItem(index: index)
    .overlayWithAnchor(value: .topLeading) { anchor in
        Button(action: { /*...*/ }, label: { Color.clear })
    }
    .modifier(Draggable())
```

08:15 We try adding the drag gesture by calling `simultaneousGesture` instead of `gesture`:

```swift
struct Draggable: ViewModifier {
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .simultaneousGesture(DragGesture().updating($state, body: { (value, state, _) in
                    state = value
                }))
            // ...
        }
    }
}
```

08:33 Now we can drag the item, but when we release the item over the button, the gesture is still registered as a tap, causing the released item to be added to the cart.

08:56 By calling `highPriorityGesture`, we get the behavior we want. The drag gesture now cancels the tap gesture recognizer, so when we start dragging, the gesture never turns into a tap gesture, even if we end the drag on the button:

```swift
struct Draggable: ViewModifier {
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .highPriorityGesture(DragGesture().updating($state, body: { (value, state, _) in
                    state = value
                }))
            // ...
        }
    }
}
```

## Transition Back

09:27 Next, when we stop dragging outside the drop area, we want to animate the released item back to its origin. Let's see if we can make that work by using a transition.

09:48 Just to try it out, we add a transition with a hardcoded offset. We won't see the transition until we add an animation to the view as well:

```swift
struct Draggable: ViewModifier {
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .highPriorityGesture(DragGesture().updating($state, body: { (value, state, _) in
                    state = value
                }))
            if state != nil {
                content
                    .offset(state?.translation ?? .zero)
                    .animation(.default)
                    .transition(.offset(CGSize(width: -100, height: -100)))
            }
        }
    }
}
```

10:45 Instead of animating to a fixed offset, we want to transition back to the original position of the shopping item. This is basically the reverse of the offset that we add to place the item at the drag gesture's location:

```swift
struct Draggable: ViewModifier {
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .highPriorityGesture(DragGesture().updating($state, body: { (value, state, _) in
                    state = value
                }))
            if state != nil {
                content
                    .offset(state?.translation ?? .zero)
                    .animation(.default)
                    .transition(.offset(-(state?.translation ?? .zero)))
            }
        }
    }
}
```

10:58 A `-` function for `CGSize` makes it easy to reverse the offset:

```swift
prefix func -(size: CGSize) -> CGSize {
    CGSize(width: -size.width, height: -size.height)
}
```

11:45 Now when we let go of the shopping item, the view copy that we were dragging around gets removed, which results in it transitioning back to its original place.

## Dragging into the Cart

11:58 Then we want to drag an item into the cart, so we have to detect if we're dragging an item over the drop area. As a first action, we could highlight the drop area. To achieve this, we need to check if the dragged item's frame and the drop zone's frame intersect.

12:46 So we need to propagate the rects of these two frames up the view hierarchy to a common ancestor where we can access both of them.

13:08 Previously, we used anchors to represent points, which allowed us to resolve the anchors in the coordinate space where we needed the points. It's possible to use anchors to calculate whether an overlap exists between two frames, but it turns out to be rather complicated. It's much easier to work with plain `CGRect`s in the global coordinate space.

14:21 Let's begin with the view that's being dragged. We need a `GeometryReader` to find the view's frame, and we put it in an overlay on the view. Then we can ask the geometry proxy for the frame in the global coordinate space:

```swift
struct Draggable: ViewModifier {
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .highPriorityGesture(DragGesture().updating($state, body: { (value, state, _) in
                    state = value
                }))
            if state != nil {
                content
                    .overlay(GeometryReader { proxy in
                        let rect = proxy.frame(in: .global)
                        // ...
                    })
                    .offset(state?.translation ?? .zero)
                    .animation(.default)
                    .transition(.offset(-(state?.translation ?? .zero)))
            }
        }
    }
}
```

15:16 We want to use a preference to propagate the rect, but this means we need a view to call `preference` on. Since we don't want to add anything visibly, we use `Color.clear` to set a preference:

```swift
struct Draggable: ViewModifier {
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .highPriorityGesture(DragGesture().updating($state, body: { (value, state, _) in
                    state = value
                }))
            if state != nil {
                content
                    .overlay(GeometryReader { proxy in
                        let rect = proxy.frame(in: .global)
                        Color.clear
                            .preference(key: DragRectKey.self, value: rect)
                    })
                    .offset(state?.translation ?? .zero)
                    .animation(.default)
                    .transition(.offset(-(state?.translation ?? .zero)))
            }
        }
    }
}
```

15:45 We create a preference key to store the rect, like we've done a few times before:

```swift
struct DragRectKey: PreferenceKey {
    static var defaultValue: CGRect? { nil }
    static func reduce(value: inout CGRect?, nextValue: () -> CGRect?) {
        value = nextValue()
    }
}
```

16:43 We get an error (that's rather hard to decipher), because we can't write local variables inside a view builder function. We fix it by inlining the `proxy.frame(in:)` call:

```swift
Color.clear
    .preference(key: DragRectKey.self, value: proxy.frame(in: .global))
```

17:28 Now let's see if we can read this preference further up the view tree. We call `onPreferenceChange` on the top-level `VStack`:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .overlayWithAnchor(value: .topLeading) { anchor in
                            Button(action: {
                                self.cartItems.append((index: index, anchor: anchor))
                            }, label: { Color.clear })
                        }
                        .modifier(Draggable())
                }
            }
            // ...
        }
        .onPreferenceChange(DragRectKey.self) { print($0) }
    }
}
```

18:07 We get a `nil` and nothing else. Where we're setting the preference, there's nothing much we could have done wrong. But in the key's reducer, we blindly overwrite the value with the next value. This function is called to combine values from branches of a view tree, and most views provide our default value, `nil`.

19:23 The solution would be to only assign a new value if the current value is not `nil`. That way, we propagate any non-`nil` value up the tree:

```swift
struct DragRectKey: PreferenceKey {
    static var defaultValue: CGRect? { nil }
    static func reduce(value: inout CGRect?, nextValue: () -> CGRect?) {
        value = value ?? nextValue()
    }
}
```

19:56 Previously, we always assigned the next value in the reducer, and it hasn't been a problem thus far because we've only been reading local preference values by responding to their changes. Only when we read a preference from higher up the view tree do we see the result of combining the preference's values using its key's `reduce` function.

20:47 Now when we drag, we see `CGRect` values printed in the console.

20:55 We need to do the same thing for the drop area. It's tempting to use the same preference key because we again want to store a `CGRect?`, but we need a different key type in order to distinguish between the drag rect and the drop area's rect:

```swift
struct DropRectKey: PreferenceKey {
    static var defaultValue: CGRect? { nil }
    static func reduce(value: inout CGRect?, nextValue: () -> CGRect?) {
        value = value ?? nextValue()
    }
}
```

21:35 We copy the code for setting the preference value, making sure we use `DropRectKey` instead of `DragRectKey`:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            // ...
            HStack {
                Spacer()
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (ix, item) in
                    ShoppingItem(index: item.index)
                        .appearFrom(anchor: item.anchor)
                        .animation(.default)
                        .frame(width: 50, height: 50)
                }
                Spacer()
            }
            .frame(height: 50)
            .padding()
            .background(Color.gray)
            .overlay(GeometryReader { proxy in
                Color.clear
                    .preference(key: DropRectKey.self, value: proxy.frame(in: .global))
            })
        }
        .onPreferenceChange(DragRectKey.self) { print($0) }
        .onPreferenceChange(DropRectKey.self) { print($0) }
    }
}
```

22:19 And we're also listening for and printing out changes to this key at the root view level. With this in place, when we run the app, we see that we also receive the `CGRect` of the drop area's frame.

23:09 Instead of printing, we can now assign both the drag rect and the drop rect to state variables. During our testing, we found that it appeared safe to change the local state within `onPreferenceChange` without getting stuck in an update loop:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    @State var dragRect: CGRect? = nil
    @State var dropRect: CGRect? = nil
    
    var body: some View {
        VStack {
            // ...
        }
        .onPreferenceChange(DragRectKey.self) { self.dragRect = $0 }
        .onPreferenceChange(DropRectKey.self) { self.dropRect = $0 }
    }
}
```

24:20 Given these two state variables, we can write a computed property that checks if the rects intersect:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    @State var dragRect: CGRect? = nil
    @State var dropRect: CGRect? = nil
    
    var body: some View {
        VStack {
            // ...
        }
        .onPreferenceChange(DragRectKey.self) { self.dragRect = $0 }
        .onPreferenceChange(DropRectKey.self) { self.dropRect = $0 }
    }
    
    var isInDropZone: Bool {
        guard let drag = dragRect, let drop = dropRect else { return false }
        return drag.intersects(drop)
    }
}
```

25:12 And we change the cart's background color if a shopping item is being dragged in the drop zone:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    @State var dragRect: CGRect? = nil
    @State var dropRect: CGRect? = nil
    
    var body: some View {
        VStack {
            // ...
            HStack {
                Spacer()
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (ix, item) in
                    ShoppingItem(index: item.index)
                        .appearFrom(anchor: item.anchor)
                        .animation(.default)
                        .frame(width: 50, height: 50)
                }
                Spacer()
            }
            .frame(height: 50)
            .padding()
            .background(Color(white: isInDropZone ? 0.7 : 0.5))
            .overlay(GeometryReader { proxy in
                Color.clear
                    .preference(key: DropRectKey.self, value: proxy.frame(in: .global))
            })
        }
        .onPreferenceChange(DragRectKey.self) { self.dragRect = $0 }
        .onPreferenceChange(DropRectKey.self) { self.dropRect = $0 }
    }
    
    var isInDropZone: Bool {
        guard let drag = dragRect, let drop = dropRect else { return false }
        return drag.intersects(drop)
    }
}
```

25:48 We run the app and we see that the cart's color changes when we drag a shopping item over it. There are a few more steps needed to make the drop happen, and our code can be cleaned up, but we'll continue with these things next time.
