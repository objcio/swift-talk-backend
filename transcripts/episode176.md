00:06 [Last week](https://talk.objc.io/episodes/S01E175-building-a-shopping-cart-animation), we built a shopping cart and we animated the way new items are added to the cart. We focused on getting the animation correct so that the animated copy started at the position of the button and ended at the correct position in the shopping cart. But the resulting code can still be cleaned up a lot.

## Anchor Preference

00:47 We used an `HStack` to present the shopping items at the top of the screen. On each `ShoppingItem`, we use the `anchorPreference` modifier to store the item's anchor as a preference value. We then pick up that anchor in another modifier, `overlayPreferenceValue`, in order to use it inside the button's action:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .anchorPreference(key: AnchorKey.self, value: .topLeading, transform: { $0 })
                        .overlayPreferenceValue(AnchorKey.self, { anchor in
                            // ...
                        })
                    
                }
            }
            // ...
        }
    }
}
```

01:16 Our first step is to move these separate steps into a new method on `View`, which we call `overlayWithAnchor`. This method takes the anchor we want — `.topLeading` — as well as a function that builds a view from the anchor value.

01:47 We look at the `anchorPreference` method to determine the type of the anchor parameter: `Anchor<A>.Source`. The second parameter, the transform function, takes a value of that same type and returns a `V` that conforms to `View`:

```swift
extension View {
    func overlayWithAnchor<A, V: View>(value: Anchor<A>.Source, transform: @escaping (Anchor<A>) -> V) -> some View {
        
    }
}
```

03:03 This will basically be a more specific version of `overlayPreferenceValue`, but instead of storing any value by a given key, this method only stores the anchor we're interested in.

03:24 We paste our code into the method and we adjust it to work with the method's parameters. We also need to make `AnchorKey` generic over the type of anchor it stores:

```swift
struct AnchorKey<A>: PreferenceKey {
    typealias Value = Anchor<A>?
    // ...
}

extension View {
    func overlayWithAnchor<A, V: View>(value: Anchor<A>.Source, transform: @escaping (Anchor<A>) -> V) -> some View {
        self
            .anchorPreference(key: AnchorKey<A>.self, value: value, transform: { $0 })
            .overlayPreferenceValue(AnchorKey<A>.self, { anchor in
                // ...
            })
    }
}
```

04:04 We pass the anchor to the `transform` function in order to produce a content view:

```swift
extension View {
    func overlayWithAnchor<A, V: View>(value: Anchor<A>.Source, transform: @escaping (Anchor<A>) -> V) -> some View {
        self
            .anchorPreference(key: AnchorKey<A>.self, value: value, transform: { $0 })
            .overlayPreferenceValue(AnchorKey<A>.self, { anchor in
                transform(anchor!)
            })
    }
}
```

04:14 Since we store an anchor preference, we know that it will be there when the transform function in `overlayPreferenceValue` is run, so we can safely force-unwrap the value that is passed into the function. This is a benefit of pulling this code out into a helper method, because we no longer have to worry about the optional anchor where we use the method.

04:29 Now we can rewrite our call site:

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
                }
            }
            // ...
        }
    }
}
```

## Showing the Cart Contents

05:18 The next step is to change the way the shopping cart works. It works fine in the current form, but what if we want to show the contents of the cart in a horizontal row? We'll run into new problems with our animation.

05:49 We replace the `ZStack` that holds the cart items with an `HStack`, and we remove the gray rectangle:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            // ...
            GeometryReader { proxy in
                HStack {
                    ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                        ShoppingItem(index: item.index)
                            .animation(.default)
                            .transition(.offset(x: proxy[item.anchor].x, y: proxy[item.anchor].y))
                    }
                }
            }.frame(height: 50)
        }
    }
}
```

06:39 It almost still works: the selected shopping items move into the horizontal row at the bottom of the screen, but the beginning of the animation is wrong. When we tap the red shopping item, the newly added item appears somewhere in the top-right corner instead of at the shopping item.

07:18 Because we're using a `GeometryReader` — which fills the entire width of the screen — to resolve the cart item's anchor, we calculate the offset between the item's anchor and its own origin instead of calculating the offset between the anchor and the item's destination. Somehow, we have to calculate the originating location of the `ShoppingItem` in relation to its final spot inside the `HStack`.

08:05 We move the `GeometryReader` directly around the `ShoppingItem`:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            // ...
            HStack {
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                    GeometryReader { proxy in
                        ShoppingItem(index: item.index)
                            .animation(.default)
                            .transition(.offset(x: proxy[item.anchor].x, y: proxy[item.anchor].y))
                    }
                }
            }.frame(height: 50)
        }
    }
}
```

08:26 This breaks two things. The placement of the added item in the shopping cart gets weird, because each item sits at the leading edge of its surrounding `GeometryReader`. And we lost the animation: the transition on the `ShoppingItem` is no longer triggered because it is inside the `GeometryReader` that appears when we add a new item.

09:33 In order to fix the placement of the cart items, we give the `GeometryReader` the same, fixed size as its contained `ShoppingItem`. It isn't nice to have to replicate the size, but it does fix our layout issue:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            // ...
            HStack {
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                    GeometryReader { proxy in
                        ShoppingItem(index: item.index)
                            .animation(.default)
                            .transition(.offset(x: proxy[item.anchor].x, y: proxy[item.anchor].y))
                    }.frame(width: 50, height: 50)
                }
            }.frame(height: 50)
        }
    }
}
```

09:59 Next we want to fix the animation. Unfortunately, we can't attach the transition to the `GeometryReader` because it depends on the geometry proxy that we receive in the `GeometryReader`'s view function.

10:42 We don't know any other way to solve this than that of using `onAppear`. The idea of this trick, which was suggested by [@SwiftUILab](https://twitter.com/SwiftUILab) on Twitter, is to not use the transition API, but instead to manually trigger the animation. We do so by setting a starting position for the view and animating it to the end position when it has appeared:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            // ...
            HStack {
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                    GeometryReader { proxy in
                        ShoppingItem(index: item.index)
                            .animation(.default)
                            .offset(/* start or end position */)
                            .onAppear(perform: {
                                // update state
                            })
                    }.frame(width: 50, height: 50)
                }
            }.frame(height: 50)
        }
    }
}
```

12:00 We'll need to add a little state to each cart item to store whether it's at its starting position or at its final position. Depending on this state, we set the item's offset to its resolved anchor point or to zero:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            // ...
            HStack {
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                    GeometryReader { proxy in
                        ShoppingItem(index: item.index)
                            .animation(.default)
                            .offset(item.didAppear ? .zero : CGSize(width: proxy[item.anchor].x, height: proxy[item.anchor].y))
                            .onAppear(perform: {
                                // update state
                            })
                    }.frame(width: 50, height: 50)
                }
            }.frame(height: 50)
        }
    }
}
```

12:42 We update the type of `cartItems` to also store the state of each item:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>, didAppear: Bool)] = []
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .overlayWithAnchor(value: .topLeading) { anchor in
                            Button(action: {
                                self.cartItems.append((index: index, anchor: anchor, didAppear: false))
                            }, label: { Color.clear })
                        }
                }
            }
            // ...
        }
    }
}
```

13:20 In `onAppear`, we update the item's state in order to trigger the view update:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>, didAppear: Bool)] = []
    
    var body: some View {
        VStack {
            // ...
            HStack {
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (ix, item) in
                    GeometryReader { proxy in
                        ShoppingItem(index: item.index)
                            .animation(.default)
                            .offset(item.didAppear ? .zero : CGSize(width: proxy[item.anchor].x, height: proxy[item.anchor].y))
                            .onAppear {
                                self.cartItems[ix].didAppear = true
                            }
                    }
                    .frame(width: 50, height: 50)
                }
            }.frame(height: 50)
        }
    }
}
```

13:52 The items now move from the correct position to their spot in the `HStack`. The implicit animations of the cart items don't yet work, but we can fix that by moving the animation from the `ShoppingItem` to the `GeometryReader`. Not only do the cart items now move in an animated fashion, but the `HStack` animates the opacity of newly added items so that they fade in.

## Abstracting State

15:20 It would be nice if we could get rid of the `GeometryReader` and the `didAppear` state. We can try packaging these things in a view modifier that allows us to simply state that the `ShoppingItem` inside the `ForEach` should appear from a given anchor.

16:18 We write a method, `appearFrom(anchor:)`, in an extension on `View`:

```swift
extension View {
    func appearFrom(anchor: Anchor<CGPoint>) -> some View {
        
    }
}
```

16:43 Since we need to store some state (whether or not the view has appeared), this method should return either a new `View` or a `ViewModifier`, and it seems that the latter is more appropriate because we'll be wrapping `self` in another view. We write a new `ViewModifier` and we paste our `GeometryReader` into the `body` function, except here we wrap the passed-in `content`, instead of the `ShoppingItem`, in the `GeometryReader`:

```swift
fileprivate struct AppearFrom: ViewModifier {
    func body(content: Content) -> some View {
        GeometryReader { proxy in
            content
                .offset(/* item.didAppear ? .zero : CGSize(width: proxy[item.anchor].x, height: proxy[item.anchor].y) */)
                .onAppear {
                    // self.cartItems[ix].didAppear = true
                }
        }
    }
}
```

17:38 We add both a private state variable to store the `didAppear` state and a property for the anchor:

```swift
fileprivate struct AppearFrom: ViewModifier {
    let anchor: Anchor<CGPoint>
    @State private var didAppear: Bool = false
    
    func body(content: Content) -> some View {
        GeometryReader { proxy in
            content
                .offset(self.didAppear ? .zero : CGSize(width: proxy[self.anchor].x, height: proxy[self.anchor].y))
                .onAppear {
                    self.didAppear = true
                }
        }
    }
}
```

18:40 In the `appearFrom` helper, we create an instance of `AppearFrom` and pass in the anchor:

```swift
extension View {
    func appearFrom(anchor: Anchor<CGPoint>) -> some View {
        self.modifier(AppearFrom(anchor: anchor))
    }
}
```

19:08 Now we can use the helper on the `ShoppingItem` inside the cart. We no longer need the `GeometryReader` here, but we do keep the `frame` and `animation` modifiers:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>, didAppear: Bool)] = []
    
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
            }.frame(height: 50)
        }
    }
}
```

19:40 Finally, we can remove the `didAppear` state from the `cartItems` array, because it became an implementation detail of the `AppearFrom` wrapper:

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
                }
            }
            Spacer()
            HStack {
                ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (ix, item) in
                    ShoppingItem(index: item.index)
                        .appearFrom(anchor: item.anchor)
                        .animation(.default)
                        .frame(width: 50, height: 50)
                }
            }.frame(height: 50)
        }
    }
}
```

## Room for Improvement

20:07 This is much better already, but there are some downsides to our current solution. For example, we still have to set the frame of the cart's `ShoppingItem` because it gets wrapped in a `GeometryReader` by the `appearFrom` helper. Omitting the `frame` call would lead to strange effects.

20:47 We will revisit that and tackle some new challenges in an upcoming episode.
