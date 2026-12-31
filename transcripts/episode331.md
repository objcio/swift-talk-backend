00:06 Today, we'll try to improve last week's code. We were planning to change our implementation of the staggered animation by using `Animatable`, but before we do so, there's an opportunity to refactor our code with variadic views.

## Reversed Transition

00:33 First, we can look at reversing the delays of the animation when the menu closes. By swapping the delays when `open` is false, the menu items disappear from top to bottom, as if dropping back into the large menu button:

```swift
struct Menu: View {
    @State private var open = false
    
    var body: some View {
        VStack(alignment: .menu) {
            Label("Add Note", systemImage: "note.text")
                .stagger(open: open, delay: open ? 1 : 0)
            Label("Add Photo", systemImage: "photo")
                .stagger(open: open, delay: open ? 0.5 : 0.5)
            Label("Add Video", systemImage: "video")
                .stagger(open: open, delay: open ? 0 : 1)
            Button {
                open.toggle()
            } label: {
                Image(systemName: "plus")
                    .font(.title)
                    .frame(width: 50, height: 50)
                    .background {
                        Circle()
                            .fill(Color.primary.opacity(0.1))
                    }
            }
        }
        .labelStyle(MenuLabelStyle())
    }
}
```

01:12 That was easy, but it isn't ideal to hardcode the delays. It works now that we have a static number of items, but if we wanted to add another item to the menu, we'd also have to change the numbers to update the animation. And if the number of items is determined at runtime, the current strategy won't work at all.

01:37 The first thing we can do to make the menu more flexible is to define the data for the menu items separately from the view. So we pull the label texts and image names out of the view and store them in an array of tuples:

```swift
struct Menu: View {
    let items = [
        ("Add Note", systemImage: "note.text"),
        ("Add Photo", systemImage: "photo"),
        ("Add Video", systemImage: "video")
    ]
    
    // ...
}
```

02:19 We loop over the tuples using a `ForEach`. Since the array is static, we `enumerate` it to get pairs of elements and offsets, and we use a key path to identify the pairs by their offsets. We then calculate each menu item's delay for the staggered animation from its offset in the array:

```swift
struct Menu: View {
    let items = [
        ("Add Note", systemImage: "note.text"),
        ("Add Photo", systemImage: "photo"),
        ("Add Video", systemImage: "video")
    ]
    
    @State private var open = false
    
    var body: some View {
        VStack(alignment: .menu) {
            ForEach(Array(items.enumerated()), id: \.offset) { (offset, element) in
                let delay = open ? items.count - 1 - offset : offset
                Label(element.0, systemImage: element.systemImage)
                    .stagger(open: open, delay: Double(delay) * 0.3)
            }
            // ...
        }
        .labelStyle(MenuLabelStyle())
    }
}
```

04:58 Now that the delays are calculated from the array indices of the menu items, adding a fourth item is as easy as adding another element to the `items` array; the timing of the transitions is automatically adjusted.

## Variadic Views

05:29 Although the menu is built up more dynamically, we're still bound to one type of view: we create a `Label` for every staggered item. It'd be nice if we had the same flexibility as when we define the contents of a `VStack` — a view builder lets us combine static views, if statements, or a `ForEach`.

06:25 From the [Moving Parts blog](https://movingparts.io/variadic-views-in-swiftui), we learned about a technique using `_VariadicView` — a semi-public and therefore undocumented API — to get access to the views defined inside a view builder. This lets us do things such as iterate over the views, apply modifiers, and get the total number of views, which helps us construct a much nicer interface for creating the staggered animation.

07:21 In an extension of `View`, we write a `variadic` method that takes a closure that can transform a collection of views. The type of this collection is defined as `_VariadicView.Children`:

```swift
extension View {
    func variadic<R: View>(_ transform: @escaping (_VariadicView.Children) -> R) -> some View {
        
    }
}
```

08:50 To get access to the collection of views, we can write a helper that conforms to one of two protocols: `UnaryViewRoot` or `MultiViewRoot`. We choose `MultiViewRoot` because we need to transform a list of children. Just like for a view modifier, we need to implement a `body` method that receives a view and returns a view. In this case, we receive a collection of views, which we pass to the `transform` function:

```swift
struct Helper<R: View>: _VariadicView.MultiViewRoot {
    var transform: (_VariadicView.Children) -> R

    func body(children: _VariadicView.Children) -> some View {
        transform(children)
    }
}
```

10:27 We want to use the helper inside the `variadic` method we're writing. We're in an extension of `View`, so we want to pass `self` to something that destructures it into a collection of views. The API for destructuring a view is provided by `_VariadicView` as well, i.e. `Tree`:

```swift
extension View {
    func variadic<R: View>(_ transform: @escaping (_VariadicView.Children) -> R) -> some View {
        _VariadicView.Tree(Helper(transform: transform), content: {
            self
        })
    }
}
```

## Transforming Views

11:35 Now we can call `variadic` on a view and pass in a `transform` function that does something with the child views. Back in our `Menu` view, we first change the `items` array into a view builder:

```swift
struct Menu: View {
    @ViewBuilder
    var items: some View {
        Label("Add Note", systemImage: "note.text")
        Label("Add Photo", systemImage: "photo")
        Label("Add Video", systemImage: "video")
    }
    
    // ...
}
```

12:36 `items` is now a view with a collection of child views, so we can call `variadic` on it. We move the `ForEach` from earlier into the `transform` closure we pass to `variadic`:

```swift
struct Menu: View {
    @ViewBuilder
    var items: some View {
        Label("Add Note", systemImage: "note.text")
        Label("Add Photo", systemImage: "photo")
        Label("Add Video", systemImage: "video")
    }
    
    @State private var open = false
    
    var body: some View {
        VStack(alignment: .menu) {
            items.variadic { views in
                ForEach(Array(views.enumerated()), id: \.offset) { (offset, element) in
                    let delay = open ? views.count - 1 - offset : offset
                    element
                        .stagger(open: open, delay: Double(delay) * 0.3)
                }
            }
            
            Button {
                // ...
            }
        }
        .labelStyle(MenuLabelStyle())
    }
}
```

13:49 We now have more complicated code that does the same thing as before, but we're about to reap the rewards of our refactoring. Having defined the menu items in a view builder means we can, for example, insert an arbitrary view, and it'll be included in the staggered animation:

```swift
struct Menu: View {
    @ViewBuilder
    var items: some View {
        Label("Add Note", systemImage: "note.text")
        Text("Hello")
        Label("Add Video", systemImage: "video")
    }
    // ...
}
```

14:29 By pulling the `variadic` call into a `StaggeredItems` view, we can create an interface similar to that of `VStack`:

```swift
struct StaggeredItems<Content: View>: View {
    var open: Bool
    @ViewBuilder var content: Content

    var body: some View {
        content.variadic { views in
            ForEach(Array(views.enumerated()), id: \.offset) { (offset, element) in
                let delay = open ? views.count-1-offset : offset
                element
                    .stagger(open: open, delay: Double(delay) * 0.3)
            }
        }
    }
}
```

15:41 The call site becomes very simple — so much so that we can declare the contents of the menu inline. Since the `content` parameter of `StaggeredItems` is a view builder, we can not only insert views; we can also use if statements or iterate using a `ForEach` if we want to:

```swift
struct Menu: View {
    @State private var open = false
    
    var body: some View {
        VStack(alignment: .menu) {
            StaggeredItems(open: open) {
                Label("Add Note", systemImage: "note.text")
                Label("Add Photo", systemImage: "photo")
                Label("Add Video", systemImage: "video")
            }
            Button {
                open.toggle()
            } label: {
                Image(systemName: "plus")
                    .font(.title)
                    .frame(width: 50, height: 50)
                    .background {
                        Circle()
                            .fill(Color.primary.opacity(0.1))
                    }
            }
        }
        .labelStyle(MenuLabelStyle())
    }
}
```

16:28 It's very powerful to be able to access a collection of identifiable subviews. In the `variadic` closure, we can filter and reduce views, swap the order of views, insert separators between the views, etc. Perhaps we'll get something like this as a public API one day. The `Layout` protocol comes pretty close, but we can't use it to modify views.

17:30 We're now really ready to look at using `Animatable` in the next episode.
