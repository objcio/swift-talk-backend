00:06 [Last week](http://talk.objc.io/episodes/S01E177-building-a-shopping-cart-drag-drop-part-1), we made it possible to drag our shopping items around. Today, we'll add the ability to drop an item into the shopping cart area.

00:16 In the app's current state, when we drag a shopping item and release it outside the cart area, it snaps back to its original location. We detect when an item is dragged over the cart area, and if that's the case, we change the background color of the cart. But one part is missing: if we release a dragged item on top of the drop zone, it gets inserted into the cart in the same way as when we tap a shopping item.

00:48 As a first step, we set a z-index on the `HStack` that contains the shopping items so that the dragged item is displayed over the shopping cart area instead of underneath it:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .overlayWithAnchor(value: .topLeading) { anchor in
                            Button(action: {
                                self.cartItems.append((index, anchor))
                            }, label: { Color.clear })
                        }
                        .modifier(Draggable())
                }
            }.zIndex(1)
            Spacer()
            HStack {
                // shopping cart
            }
            // ...
        }
        .onPreferenceChange(DragRectKey.self) { self.dragRect = $0 }
        .onPreferenceChange(DropRectKey.self) { self.dropRect = $0 }
    }
    // ...
}
```

## Drag Gesture's End

01:21 Next, we'll update the API of `Draggable` in order to be notified of the ending of the drag gesture. Ideally, we can pass an `onEnded` callback to the `Draggable`:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .overlayWithAnchor(value: .topLeading) { anchor in
                            Button(action: {
                                self.cartItems.append((index, anchor))
                            }, label: { Color.clear })
                        }
                        .modifier(Draggable(onEnded: {
                            print("Insert \(index)")
                        }))
                }
            }.zIndex(1)
            // ...
        }
        .onPreferenceChange(DragRectKey.self) { self.dragRect = $0 }
        .onPreferenceChange(DropRectKey.self) { self.dropRect = $0 }
    }
    // ...
}
```

01:49 We add the new callback as a property, and we call it from the gesture's `onEnded` callback, ignoring the state that gets passed in:

```swift
struct Draggable: ViewModifier {
    let onEnded: () -> ()
    
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .highPriorityGesture(DragGesture().updating(self.$state, body: { (value, state, _) in
                    state = value
                }).onEnded { _ in self.onEnded() })
            if state != nil {
                // ...
            }
        }
    }
}
```

02:40 Now, no matter where we let go of the dragged item, we get a printout. We can easily update this behavior to only print when we end the drag inside the drop zone:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    @State var dragRect: CGRect? = nil
    @State var dropRect: CGRect? = nil

    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .overlayWithAnchor(value: .topLeading) { anchor in
                            Button(action: {
                                self.cartItems.append((index, anchor))
                            }, label: { Color.clear })
                        }
                        .modifier(Draggable(onEnded: {
                            guard self.isInDropZone else { return }
                            print("Insert \(index)")
                        }))
                }
            }.zIndex(1)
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

## Adding the Dragged Item to the Cart

03:20 To be able to add a released item to the cart items, we need the item's index, as well as an anchor. We've been using the anchor to animate a tapped item from the row of items at the top into the cart, and it would be nice to do the same when we release a dragged item and animate it from the point of release to its new location in the shopping cart.

04:02 So we need to receive an anchor from the `Draggable` modifier's `onEnded` callback:

```swift
.modifier(Draggable(onEnded: { anchor in
    guard self.isInDropZone else { return }
    self.cartItems.append((index, anchor))
    print("Insert \(index)")
}))
```

```swift
struct Draggable: ViewModifier {
    let onEnded: (Anchor<CGPoint>) -> ()
    
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .highPriorityGesture(DragGesture().updating(self.$state, body: { (value, state, _) in
                    state = value
                }).onEnded { _ in self.onEnded() }) // Error: Missing argument for parameter #1 in call
            if state != nil {
                content
                    .overlay(GeometryReader { proxy in
                        Color.clear.preference(key: DragRectKey.self, value: proxy.frame(in: .global))
                    })
                    .offset(state?.translation ?? .zero)
                    .animation(.default)
                    .transition(.offset(-(state?.translation ?? .zero)))
            }
        }
    }
}
```

05:17 The problem is that we have to get the anchor from the dragged view that lives in one branch of our view tree. However, we need to use the anchor in the other branch, namely within the gesture's `onEnded` callback. 

Perhaps we can try picking up the anchor as a preference value on a higher level, i.e. on the `ZStack` that contains both branches. For this, we first create another preference key to store the anchor of the dragged view:

```swift
struct DragAnchorKey: PreferenceKey {
    static var defaultValue: Anchor<CGPoint>? { nil }
    static func reduce(value: inout Anchor<CGPoint>?, nextValue: () -> Anchor<CGPoint>?) {
        value = value ?? nextValue()
    }
}
```

07:17 Then, we make the dragged view store an anchor preference and, on the `ZStack`'s level, we'll read the preference value in order to assign it to a state variable:

```swift
struct Draggable: ViewModifier {
    let onEnded: (Anchor<CGPoint>) -> ()
    
    @GestureState private var state: DragGesture.Value = nil
    @State var anchor: Anchor<CGPoint>? = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .highPriorityGesture(DragGesture().updating(self.$state, body: { (value, state, _) in
                    state = value
                }).onEnded { _ in self.onEnded(self.anchor!) })
            if state != nil {
                content
                    .anchorPreference(key: DragAnchorKey.self, value: .topLeading, transform: { $0 })
                    .overlay(GeometryReader { proxy in
                        Color.clear.preference(key: DragRectKey.self, value: proxy.frame(in: .global))
                    })
                    .offset(state?.translation ?? .zero)
                    .animation(.default)
                    .transition(.offset(-(state?.translation ?? .zero)))
            }
        }.onPreferenceChange(DragAnchorKey.self) { anchor in // Compiler error
            
        }
    }
}
```

08:43 We don't like the fact that we have to force-unwrap the optional anchor to pass it into the `onEnded` closure.

08:51 But we're facing an even bigger problem, because the `onPreferenceChange` method requires the anchor value to be `Equatable`. But `Anchor` isn't `Equatable`, nor can we add the conformance ourselves.

09:27 There's no quick way around this issue, so we have to rethink the structure of the view. 

09:48 It's no good to get the anchor from the dragged view itself; we somehow have to produce the anchor at a higher level so that we can use it in the gesture's `onEnded` callback without relying on `onPreferenceChange`.

10:08 We use our `overlayWithAnchor` helper, which combines `anchorPreference` and `overlayWithPreference`, and we use a `Color.clear` to add the gesture. This way, we can remove both the custom preference key and the state variable that we used to store the anchor:

```swift
struct Draggable: ViewModifier {
    let onEnded: (Anchor<CGPoint>) -> ()
    
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        ZStack {
            content
                .overlayWithAnchor(value: .topLeading, transform: { anchor in
                    Color.clear
                        .highPriorityGesture(DragGesture().updating(self.$state, body: { (value, state, _) in
                            state = value
                        }).onEnded { _ in self.onEnded(anchor) })
                })
            // ...
        }
    }
}
```

11:26 But we're not yet using the correct anchor: we still need to translate the `.topLeading` anchor to account for the offset from the drag gesture. So instead of the `.topLeading` anchor, we can use a `.point` anchor, which takes a `CGPoint` relative to the origin of the view's frame:

```swift
struct Draggable: ViewModifier {
    let onEnded: (Anchor<CGPoint>) -> ()
    
    @GestureState private var state: DragGesture.Value = nil
    
    func body(content: Content) -> some View {
        let translation = state?.translation ?? .zero
        return ZStack {
            content
                .overlayWithAnchor(value: .point(CGPoint(x: translation.width, y: translation.height)), transform: { anchor in
                    Color.clear
                        .highPriorityGesture(DragGesture().updating(self.$state, body: { (value, state, _) in
                            state = value
                        }).onEnded { _ in self.onEnded(anchor) })
                })
            // ...
        }
    }
}
```

## View vs. ViewModifier

12:43 When we run the app, we see that all our shopping items have mysteriously disappeared. The issue is that the `content` view disappears as soon as we do anything with an overlay inside the `ViewModifier`. Theoretically it should work, but somehow it doesn't.

13:45 Our workaround is to make `Draggable` be a `View` instead of a `ViewModifier`. We then have to provide the `content` view ourselves, and we replace the `body` function with a computed property:

```swift
struct Draggable<Content: View>: View {
    let content: Content
    let onEnded: (Anchor<CGPoint>) -> ()
    
    @GestureState private var state: DragGesture.Value = nil
    
    var body: some View {
        let translation = state?.translation ?? .zero
        return ZStack {
            // ...
        }
    }
}
```

14:46 By writing a helper method on `View` that takes the same parameters as the `Draggable`, we can more easily update our existing code:

```swift
extension View {
    func draggable(onEnded: @escaping (Anchor<CGPoint>) -> ()) -> some View {
        Draggable(content: self, onEnded: onEnded)
    }
}
```

16:00 Now we can simply call `draggable` instead of calling `modifier`:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .overlayWithAnchor(value: .topLeading) { anchor in
                            Button(action: {
                                self.cartItems.append((index, anchor))
                            }, label: { Color.clear })
                        }
                        .draggable(onEnded: { anchor in
                            guard self.isInDropZone else { return }
                            self.cartItems.append((index, anchor))
                            print("Insert \(index)")
                        })
                }
            }.zIndex(1)
            // ...
        }
        .onPreferenceChange(DragRectKey.self) { self.dragRect = $0 }
        .onPreferenceChange(DropRectKey.self) { self.dropRect = $0 }
    }
    // ...
}
```

16:17 Running the app, we see that our shopping items have returned. We can no longer drag them, but tapping the items still works.

16:34 After spending some time to figure out what's going on, we discovered that dragging does work when we add the `DragGesture` to `Color.red` instead of to `Color.clear` — or actually, when we use any other color that isn't `Color.clear`. Under the hood, SwiftUI creates a view for `Color.red`, but it's probably smart enough to not create a `UIView` for `Color.clear`. Even so, that optimization results in our gesture not working. The quickest fix is to use a white color with a very low — but not too low — opacity:

```swift
struct Draggable<Content: View>: View {
    // ...
    var body: some View {
        let translation = state?.translation ?? .zero
        return ZStack {
            content
                .overlayWithAnchor(value: .point(CGPoint(x: translation.width, y: translation.height)), transform: { anchor in
                    Color.white.opacity(0.001)
                        .highPriorityGesture(DragGesture().updating(self.$state, body: { (value, state, _) in
                            state = value
                        }).onEnded { _ in self.onEnded(anchor) })
                })
            // ...
        }
    }
}
```

We've also tried using an `EmptyView` and a `Spacer`, but neither made the drag gesture work. Using an almost fully transparent color is obviously a weird fix, but we'll go with it, as long as our designer doesn't complain...

## Transitions

17:45 Dragging now works, and we're almost there. When we release the shopping item, we see two animations at the same time: one is the dragged item snapping back to its original position, and the other one is the newly added cart item moving into its final position. 

We shouldn't let the dragged item snap back if we release it inside the drop zone. So we add a Boolean property that determines whether to animate back using the `.offset` transition or to not animate at all by using the `.identity` transition:

```swift
struct Draggable<Content: View>: View {
    let content: Content
    let snapBack: Bool
    let onEnded: (Anchor<CGPoint>) -> ()
    
    @GestureState private var state: DragGesture.Value = nil
    
    var body: some View {
        let translation = state?.translation ?? .zero
        return ZStack {
            // ...
            if state != nil {
                content
                    .overlay(GeometryReader { proxy in
                        Color.clear.preference(key: DragRectKey.self, value: proxy.frame(in: .global))
                    })
                    .offset(state?.translation ?? .zero)
                    .animation(.default)
                    .transition(snapBack ? .offset(-(state?.translation ?? .zero)) : .identity)
            }
        }
    }
}
```

19:01 We also add the Boolean parameter to the `draggable` helper, and we pass it in from the content view:

```swift
extension View {
    func draggable(snapBack: Bool, onEnded: @escaping (Anchor<CGPoint>) -> ()) -> some View {
        Draggable(content: self, snapBack: snapBack, onEnded: onEnded)
    }
}

struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    @State var dragRect: CGRect? = nil
    @State var dropRect: CGRect? = nil
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .overlayWithAnchor(value: .topLeading) { anchor in
                            Button(action: {
                                self.cartItems.append((index, anchor))
                            }, label: { Color.clear })
                        }
                        .draggable(snapBack: !self.isInDropZone, onEnded: { anchor in
                            guard self.isInDropZone else { return }
                            self.cartItems.append((index, anchor))
                            print("Insert \(index)")
                        })
                }
            }.zIndex(1)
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

19:42 But the item still snaps back when we release it in the drop zone. This is another case where we think that our code should be correct, yet it doesn't work. Our theory is that after the `.offset` transition is initially installed on the `UIView`, the type of the transition never gets updated to `.identity`.

20:44 What does work is to use an `.offset` transition for both cases and to move the condition inside — to where we specify the offset value:

```swift
.transition(.offset(snapBack ? -(state?.translation ?? .zero) : .zero))
```

21:27 That works well, but there's still another detail to improve. When we release the dragged item in the cart, it moves into the cart, but it also animates its opacity so that it fades in. This fade transition comes from the `HStack` that holds the cart items, and we can opt out of it by giving the items the `.identity` transition:

```swift
ShoppingItem(index: item.index)
    .appearFrom(anchor: item.anchor)
    .animation(.default)
    .frame(width: 50, height: 50)
    .transition(.identity)
```

## Fixing Tap Behavior

22:40 There's yet another problem: we can't tap the shopping items anymore, because their buttons stopped working. Tapping is currently handled by a button in an overlay on the `ShoppingItem`, but when we added another (nearly invisible) overlay inside `Draggable`, we probably made the button unreachable.

23:20 An easy way to test this is to add a tap gesture on the overlay:

```swift
struct Draggable<Content: View>: View {
    // ...
    var body: some View {
        let translation = state?.translation ?? .zero
        return ZStack {
            content
                .overlayWithAnchor(value: .point(CGPoint(x: translation.width, y: translation.height)), transform: { anchor in
                    Color.white.opacity(0.001)
                        .onTapGesture { print("tapped") }
                        .highPriorityGesture(DragGesture().updating(self.$state, body: { (value, state, _) in
                            state = value
                        }).onEnded { _ in self.onEnded(anchor) })
                })
            // ...
        }
    }
}
```

23:43 We receive the "tapped" log, which means this gesture works. We add a second callback to `Draggable` to handle the tap gesture, and this is where we execute the actions that we had in the button's action closure:

```swift
struct Draggable<Content: View>: View {
    let content: Content
    let snapBack: Bool
    let onTapped: (Anchor<CGPoint>) -> ()
    let onEnded: (Anchor<CGPoint>) -> ()
    
    @GestureState private var state: DragGesture.Value = nil
    
    var body: some View {
        let translation = state?.translation ?? .zero
        return ZStack {
            content
                .overlayWithAnchor(value: .point(CGPoint(x: translation.width, y: translation.height)), transform: { anchor in
                    Color.white.opacity(0.001)
                        .onTapGesture { self.onTapped(anchor) }
                        .highPriorityGesture(DragGesture().updating(self.$state, body: { (value, state, _) in
                            state = value
                        }).onEnded { _ in self.onEnded(anchor) })
                })
            // ...
        }
    }
}

struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    @State var dragRect: CGRect? = nil
    @State var dropRect: CGRect? = nil
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .draggable(snapBack: !self.isInDropZone, onTapped: { anchor in
                            self.cartItems.append((index: index, anchor: anchor))
                        }, onEnded: { anchor in
                            guard self.isInDropZone else { return }
                            self.cartItems.append((index, anchor))
                        })
                }
            }.zIndex(1)
            Spacer()
            HStack {
                Spacer()
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (ix, item) in
                    ShoppingItem(index: item.index)
                        .appearFrom(anchor: item.anchor)
                        .animation(.default)
                        .frame(width: 50, height: 50)
                        .transition(.identity)
                }
                Spacer()
            }.frame(height: 50)
                .padding()
                .background(Color(white: isInDropZone ? 0.7 : 0.5))
                .overlay(GeometryReader { proxy in
                   Color.clear.preference(key: DropRectKey.self, value: proxy.frame(in: .global))
                })
        }.onPreferenceChange(DragRectKey.self) { self.dragRect = $0 }
        .onPreferenceChange(DropRectKey.self) { self.dropRect = $0 }
    }
    
    var isInDropZone: Bool {
        guard let drag = dragRect, let drop = dropRect else { return false }
        return drag.intersects(drop)
    }
}
```

By also registering taps inside `Draggable`, we can entirely remove the overlay that held the button, which is a nice side effect.

24:47 And we have to update the convenience method:

```swift
extension View {
    func draggable(snapBack: Bool, onTapped: @escaping (Anchor<CGPoint>) -> (), onEnded: @escaping (Anchor<CGPoint>) -> ()) -> some View {
        Draggable(content: self, snapBack: snapBack, onTapped: onTapped, onEnded: onEnded)
    }
}
```

25:27 Tapping the shopping items now works again, and dragging them still works as expected.

25:40 Even though writing the logic of tapping and dragging hasn't been very easy, in the end, it's all contained within the `Draggable` struct, and the body of the content view didn't become much more complicated at all.

25:57 We still have some cleaning up to do, but let's deal with that next time.
