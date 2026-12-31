00:06 In the last few episodes, we've played around with animations in SwiftUI, and we're now ready to try something a little more complex. Once we go beyond moving something in a straight line from A to B or along a custom path, we have to let go of our preconceived notions from UIKit and instead think about how to express what we want to do in SwiftUI.

00:37 We've prepared a little app that shows five icons in a row. These icons represent items that can be placed in a shopping cart:

![](https://d2sazdeahkz1yk.cloudfront.net/images/175-1@2x.png)

When we tap one of the icons, we want a copy of it to move into the gray rectangle that represents the cart.

## Adding Buttons

01:52 We're using an `HStack` with a `ForEach` to lay the five icons out in a row. The `RoundedRectangle` inside the `ForEach` represents a shopping item, and it makes sense to extract this into a separate view.

02:37 Two global variables define the colors and icons of the shopping items, so we decide to initialize `ShoppingItem` with an index into these arrays:

```swift
let colors = (0..<5).map { ix in
    Color(hue: Double(ix)/5, saturation: 1, brightness: 0.8)
}
let icons = ["airplane", "studentdesk", "hourglass", "headphones", "lightbulb"]

struct ShoppingItem: View {
    let index: Int
    var body: some View {
        RoundedRectangle(cornerRadius: 5)
            .fill(colors[index])
            .frame(width: 50, height: 50)
            .overlay(
                Image(systemName: icons[index])
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                    .foregroundColor(.white)
                    .padding(10)
            )
    }
}
```

03:27 Now we can use `ShoppingItem` in the `ContentView`:

```swift
struct ContentView: View {
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                }
            }
            Spacer()
                .frame(height: 150)
            RoundedRectangle(cornerRadius: 5)
                .fill(Color.gray)
                .frame(width: 80, height: 80)
        }
    }
}
```

03:42 Next, we wrap each of the shopping items in a button that, at first, just prints the item's index:

```swift
struct ContentView: View {
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    Button(action: {
                        print(index)
                    }) {
                        ShoppingItem(index: index)
                    }
                }
            }
            // ...
        }
    }
}
```

04:23 That works, so we can start to store the indices of the tapped items in an array, `cartItems`:

```swift
struct ContentView: View {
    @State var cartItems: [Int] = []
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    Button(action: {
                        self.cartItems.append(index)
                    }) {
                        ShoppingItem(index: index)
                    }
                }
            }
            // ...
        }
    }
}
```

04:55 And to the rounded rectangle that represents the shopping cart, we add an overlay that shows the number of items in the cart. We could style the number as a red badge on the top-right corner of the cart rectangle, but we'll just leave it as a plain number:

```swift
struct ContentView: View {
    @State var cartItems: [Int] = []
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    Button(action: {
                        self.cartItems.append(index)
                    }) {
                        ShoppingItem(index: index)
                    }
                }
            }
            Spacer()
                .frame(height: 150)
            RoundedRectangle(cornerRadius: 5)
                .fill(Color.gray)
                .frame(width: 80, height: 80)
                .overlay(Text("\(cartItems.count)"))
        }
    }
}
```

05:10 Since `cartItems` is a `@State` variable, the displayed count gets updated automatically when we add an item.

## Transition

05:30 The next step is to add a copy of the selected item and animate it from the button to the cart.

05:57 We'll do so by placing it at the target position — in the shopping cart — and using a transition to animate it into that target position from somewhere else.

07:00 We place the contents of the shopping cart in a `ZStack` behind the gray rectangle using the `background` modifier. In order to pass the items to `ForEach`, we call `enumerated` to get tuples that each hold an offset and an index, and we use the offset to identify each element. We also have to create an `Array` out of the enumerated sequence in order to pass it into `ForEach`:

```swift
struct ContentView: View {
    @State var cartItems: [Int] = []
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    Button(action: {
                        self.cartItems.append(index)
                    }) {
                        ShoppingItem(index: index)
                    }
                }
            }
            Spacer()
                .frame(height: 150)
            RoundedRectangle(cornerRadius: 5)
                .fill(Color.gray)
                .frame(width: 80, height: 80)
                .overlay(Text("\(cartItems.count)"))
                .background(
                    ZStack {
                        ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                            ShoppingItem(index: item)
                        }
                    }
                )
        }
    }
}
```

08:12 Note that we're drawing all cart items behind the gray rectangle for the sole purpose of animating newly added items into the cart. And we animate by first calling the `transition` modifier with an offset transition and then setting the default animation:

```swift
struct ContentView: View {
    @State var cartItems: [Int] = []
    
    var body: some View {
        VStack {
            // ...
            RoundedRectangle(cornerRadius: 5)
                .fill(Color.gray)
                .frame(width: 80, height: 80)
                .overlay(Text("\(cartItems.count)"))
                .background(
                    ZStack {
                        ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                            ShoppingItem(index: item)
                                .animation(.default)
                                .transition(.offset(x: 0, y: -100))
                        }
                    }
                )
        }
    }
}
```

10:14 We're getting closer, because new items now animate straight down into the cart, but we still have to calculate the correct offset with which to start the transition.

10:57 In UIKit, we would simply store the location of the shopping item button as a `CGPoint` and later convert it into the shopping cart's coordinate system. But SwiftUI provides `Anchor`, which is a type that stores both a `CGPoint` and its originating coordinate system.

11:55 We update `cartItems` to store shopping items' indices together with anchors that point to the locations from where the items originate. Later, we'll be able to convert these anchors into coordinates that we can use in the context of the shopping cart's view:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    // ...
}
```

12:32 In order to get an anchor, we can use an `anchorPreference` on the shopping item. For this preference, we need to define a key that uses `Anchor<CGPoint>` as its value type:

```swift
struct AnchorKey: PreferenceKey {
    typealias Value = Anchor<CGPoint>
    // ...
}

struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    Button(action: {
                        // todo
                    }) {
                        ShoppingItem(index: index)
                            .anchorPreference(key: AnchorKey.self, value: .topLeading, transform: { $0 })
                    }
                }
            }
            // ...
        }
    }
}
```

14:24 To conform to the `PreferenceKey` protocol, we have to provide a default value and a reduce function. But we can't supply a default value of the type `Anchor<CGPoint>` because we don't yet have a view or coordinate system to take an anchor from. So we define the value type as an optional, and we use `nil` as the default value:

```swift
struct AnchorKey: PreferenceKey {
    typealias Value = Anchor<CGPoint>?
    static var defaultValue: Value { nil }
    
    // ...
}
```

15:07 In the reduce function, all we have to do is assign the value that we receive from the `nextValue` function argument to the in-out variable:

```swift
struct AnchorKey: PreferenceKey {
    typealias Value = Anchor<CGPoint>?
    static var defaultValue: Value { nil }
    
    static func reduce(value: inout Value, nextValue: () -> Value) {
        value = nextValue()
    }
}
```

15:53 There's a compiler error we have to fix before code completion works again. Where we display the cart items, we now have to get the `index` out of the tuple that we get from the enumeration:

```swift
ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
    ShoppingItem(index: item.index)
        .animation(.default)
        .transition(.offset(x: 0, y: -100))
}
```

17:19 The anchor preference on the shopping item propagates up the view hierarchy and we can read it using an `overlayPreferenceValue` on the button. The problem with this setup is that we need the anchor inside the button's action:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    Button(action: {
                        // needs index and anchor
                    }) {
                        ShoppingItem(index: index)
                            .anchorPreference(key: AnchorKey.self, value: .topLeading, transform: { $0 })
                    }
                    .overlayPreferenceValue(AnchorKey.self) { anchor in
                        // use anchor
                    }
                }
            }
            // ...
        }
    }
}
```

18:14 If we turn things around by overlaying the button on the `ShoppingItem` icon, we can get access to the anchor preference inside the button's action closure:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            HStack {
                ForEach(0..<colors.count) { index in
                    ShoppingItem(index: index)
                        .anchorPreference(key: AnchorKey.self, value: .topLeading, transform: { $0 })
                        .overlayPreferenceValue(AnchorKey.self) { anchor in
                            Button(action: {
                                self.cartItems.append((index: index, anchor: anchor!))
                            }, label: { Color.clear })
                        }
                }
            }
            // ...
        }
    }
}
```

The button is now an invisible overlay on top of the icon since we use a clear color as the button's contents, which is admittedly a bit hacky. 

Also, we force-unwrap the optional anchor because we know that we get an anchor back from the preference, but it might be a good idea to abstract the optional away so that we won't make any mistakes with this in the future.

19:41 Now we should have all the information we need to configure the correct transition for the shopping item going into the cart.

## Animating from Button to Cart

20:01 We embed the shopping item in a `GeometryReader`, which gives us access to a geometry proxy. By passing the anchor to the proxy, we transform the anchor back to a `CGPoint` in the current coordinate system:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            // ...
            RoundedRectangle(cornerRadius: 5)
                .fill(Color.gray)
                .frame(width: 80, height: 80)
                .overlay(Text("\(cartItems.count)"))
                .background(
                    ZStack {
                        ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                            GeometryReader { proxy in
                                ShoppingItem(index: item.index)
                                    .animation(.default)
                                    .transition(.offset(x: proxy[item.anchor].x, y: proxy[item.anchor].y))
                            }
                        }
                    }
                )
        }
    }
}
```

20:52 When we tap one of the buttons, nothing happens. It took us quite a bit of time to figure out that this is because a `GeometryReader` is added to the view when we add a new cart item to the array, and the transition on the `ShoppingItem` — hidden inside the `GeometryReader` — is unaffected by this view update. 

By pulling the `GeometryReader` outside the `ForEach`, we're adding a `ShoppingItem` view itself, and so the view's transition comes into effect:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            // ...
            RoundedRectangle(cornerRadius: 5)
                .fill(Color.gray)
                .frame(width: 80, height: 80)
                .overlay(Text("\(cartItems.count)"))
                .background(
                    ZStack {
                        GeometryReader { proxy in
                            ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                                ShoppingItem(index: item.index)
                                    .animation(.default)
                                    .transition(.offset(x: proxy[item.anchor].x, y: proxy[item.anchor].y))
                            }
                        }
                    }
                )
        }
    }
}
```

21:56 The new cart item now starts at the correct position, and it animates to the top-left corner of the shopping cart, but we want it to move to the cart's center. Let's break down what happens here.

22:22 A `ZStack` always takes on the same size as its contents. If the shopping items were direct children of the `ZStack`, the `ZStack` would be 50 by 50 points. But the `ZStack` contains a `GeometryReader`, which grows to take up all the available space, so it becomes as large as the gray rounded rectangle. 

Without the `GeometryReader`, the `ZStack` would shrink until it had the same size as the icons, thereby centering the icons behind the gray rectangle. And this is precisely what happens if we pull the `GeometryReader` outside the `ZStack`:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            // ...
            RoundedRectangle(cornerRadius: 5)
                .fill(Color.gray)
                .frame(width: 80, height: 80)
                .overlay(Text("\(cartItems.count)"))
                .background(
                    GeometryReader { proxy in
                        ZStack {
                            ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                                ShoppingItem(index: item.index)
                                    .animation(.default)
                                    .transition(.offset(x: proxy[item.anchor].x, y: proxy[item.anchor].y))
                            }
                        }
                    }
                )
        }
    }
}
```

24:13 Now, new cart items animate to the correct location — centered behind the gray rectangle — but they start at a small offset from the button. That's because we're converting the anchor to a point in the coordinate system of the `GeometryReader` that is slightly larger than the shopping item. This results in the starting position of a newly added cart item being offset by the same distance as the target position is offset to its surrounding gray rectangle.

25:12 We're not sure what the best way to fix this is. One way is to force the geometry reader to have the same size as the shopping item:

```swift
struct ContentView: View {
    @State var cartItems: [(index: Int, anchor: Anchor<CGPoint>)] = []
    
    var body: some View {
        VStack {
            // ...
            RoundedRectangle(cornerRadius: 5)
                .fill(Color.gray)
                .frame(width: 80, height: 80)
                .overlay(Text("\(cartItems.count)"))
                .background(
                    GeometryReader { proxy in
                        ZStack {
                            ForEach(Array(self.cartItems.enumerated()), id: \.offset) { (_, item) in
                                ShoppingItem(index: item.index)
                                    .animation(.default)
                                    .transition(.offset(x: proxy[item.anchor].x, y: proxy[item.anchor].y))
                            }
                        }
                    }.frame(width: 50, height: 50)
                )
        }
    }
}
```

25:54 This doesn't feel like the most beautiful solution. For one, we should abstract away the size we're setting on both the `GeometryReader` and on the `ShoppingItem`. But at least it's a practical solution that makes sense.

26:11 There are other improvements to make. Maybe we could show the items inside the cart, think of a more interesting animation, or simply clean up our code. But let's call it a day for now.
