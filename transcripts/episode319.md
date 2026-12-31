00:06 Today, we'll continue working with the `Layout` protocol to investigate how SwiftUI's layout system works and how views get their sizes. First, we'll visualize the logged sizes on the screen, and then we'll look into the layout of stacks and text views.

## Console

00:44 Instead of printing to the console, we'll create our own global object to which we can send the sizes logged by the `LogSizes` layout. By making that global object an `ObservableObject`, it'll be easier to display the logs with a `List` view.

01:10 We could store the logs as an array of strings, but we won't be able to iterate over this array in a `ForEach`, because SwiftUI will complain about the length of the array changing over time. With that in mind, it's more convenient to wrap the strings in `Identifiable` items:

```swift
final class Console: ObservableObject {
    @Published var log: [Item] = []
    
    struct Item: Identifiable {
        var id = UUID()
        var text: String
    }
    
    static let shared = Console()
}
```

02:08 Taking inspiration from `print` being a global function, we write our own global function to log to the shared `Console` instance:

```swift
func log(_ text: String) {
    Console.shared.log.append(.init(text: text))
}
```

02:50 Now we can replace `print` with `log`:

```swift
struct LogSizes: Layout {
    var label: String
    
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        assert(subviews.count == 1)
        log("Propose \(label): \(proposal.pretty)")
        let result = subviews[0].sizeThatFits(proposal)
        log("Report \(label): \(result.pretty)")
        return result
    }
    
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews[0].place(at: bounds.origin, proposal: proposal)
    }
}
```

03:07 Next, we want to output the logged items in a `List`. We create a separate view for this:

```swift
struct ConsoleView: View {
    @ObservedObject var console = Console.shared
    
    var body: some View {
        List(console.log) { item in
            HStack {
                Text(item.text)
            }
        }
        .listStyle(.plain)
    }
}
```

03:52 We add the view to `ContentView`, where we also remove the fixed frame from the orange rectangle so that it doesn't overlap with the console view:

```swift
struct ContentView: View {
    @State var proposedSize: CGSize = CGSize(width: 200, height: 100)

    var body: some View {
        VStack {
            Text("Hello, world!")
                .font(.title)
                .logSizes("Text")
                .padding(10)
                .logSizes("Padding")
                .background {
                    Color.orange
                        .logSizes("Orange")
                }
                .logSizes("Background")
                .border(Color.red)
                .frame(width: proposedSize.width, height: proposedSize.height)
                .border(Color.green)
            Slider(value: $proposedSize.width, in: 0...300, label: { Text("Width")})
            ConsoleView()
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/319-1.png)

05:01 It would improve readability if we'd align the labels to the leading side and the values to the trailing side. For this, we have to change the model of the log items and then output them using two text views with a spacer in between them:

```swift
final class Console: ObservableObject {
    @Published var log: [Item] = []

    struct Item: Identifiable {
        var id = UUID()
        var label: String
        var value: String
    }

    static let shared = Console()
}

func log(_ label: String, _ value: String) {
    Console.shared.log.append(.init(label: label, value: value))
}

struct ConsoleView: View {
    @ObservedObject var console = Console.shared

    var body: some View {
        List(console.log) { item in
            HStack {
                Text(item.label)
                Spacer()
                Text(item.value)
            }
        }
        .listStyle(.plain)
    }
}
```

06:15 We also have to update how we log sizes, because we now need to pass in the label and the value as two separate parameters:

```swift
struct LogSizes: Layout {
    var label: String

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        assert(subviews.count == 1)
        log("Propose \(label)", proposal.pretty)
        let result = subviews[0].sizeThatFits(proposal)
        log("Report \(label)", result.pretty)
        return result
    }

    // ...
}
```

06:58 That looks better. But once we start changing the slider's value, we see many logs are being appended to the list. We need a way to clear the log with each layout refresh. We can think of yet another hack of the `Layout` protocol — the following conformance clears the log when it receives a call to `sizeThatFits`:

```swift
struct ClearConsole: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        assert(subviews.count == 1)
        Console.shared.log.removeAll()
        return subviews[0].sizeThatFits(proposal)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews[0].place(at: bounds.origin, proposal: proposal)
    }
}
```

08:51 We add a helper on `View` to wrap any view in a `ClearConsole` layout:

```swift
extension View {
    func clearConsole() -> some View {
        ClearConsole { self }
    }
}
```

09:14 We call the method on our top-level view, which clears the console as the view gets laid out:

```swift
struct ContentView: View {
    @State var proposedSize: CGSize = CGSize(width: 200, height: 100)

    var body: some View {
        VStack {
            Text("Hello, world!")
                .font(.title)
                .logSizes("Text")
                .padding(10)
                .logSizes("Padding")
                .background {
                    Color.orange
                        .logSizes("Orange")
                }
                .logSizes("Background")
                .border(Color.red)
                .clearConsole()
                .frame(width: proposedSize.width, height: proposedSize.height)
                .border(Color.green)
            Slider(value: $proposedSize.width, in: 0...300, label: { Text("Width")})
            ConsoleView()
        }
    }
}
```

09:23 As we drag the slider, we notice that the orange shape doesn't get redrawn each time. It seems like the shape's layout only gets invalidated in some circumstances. We could mirror this behavior and also cache the layout information of views. In this way, we can keep displaying it even when SwiftUI doesn't recalculate the sizes, but we can also ignore it for now.

10:08 Before looking at more interesting views, we pull the view we're measuring out into a separate property:

```swift
struct ContentView: View {
    @State var proposedSize: CGSize = CGSize(width: 100, height: 100)

    @ViewBuilder var subject: some View {
        Text("Hello, world!")
            .font(.title)
            .logSizes("Text")
            .padding(10)
            .logSizes("Padding")
            .background {
                Color.orange
                    .logSizes("Orange")
            }
            .logSizes("Background")
    }


    var body: some View {
        VStack {
            subject
                .clearConsole()
                .frame(width: proposedSize.width, height: proposedSize.height)
            Slider(value: $proposedSize.width, in: 0...300, label: { Text("Width")})
            ConsoleView()
        }
    }
}
```

## Stack Views

10:40 We're now ready to see a stack view in action. We replace the `Text` view with an `HStack`, which contains a few shapes. We call `logSizes` on the shapes and on the `HStack`:

```swift
struct ContentView: View {
    @State var proposedSize: CGSize = CGSize(width: 200, height: 100)

    @ViewBuilder var subject: some View {
        HStack {
            Circle()
                .fill(.orange)
                .logSizes("Circle")
            Rectangle()
                .fill(.red)
                .frame(minWidth: 80)
                .logSizes("Rectangle")
        }
        .logSizes("HStack")
    }

    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/319-2.png)

12:12 We get a long list of logged sizes, and it confirms what we concluded about how the layout of a stack view works back when we [reimplemented parts of the layout system](https://talk.objc.io/episodes/S01E232-hstack-with-flexible-views).

12:31 The proposed size for the `HStack` is defined by the frame around the `subject` view, which, by default, starts with a size of 200 by 100 points. The `HStack` begins its layout process by probing its subviews. It does this by first proposing a width of 0 points and then proposing an infinite width. By looking at the difference in the widths reported back by the subviews, the stack view determines the flexibility of each subview. The red rectangle can take on any width between 80 and infinity.

13:44 The circle reports a maximum width of 100 points because of its aspect ratio. If we replace the circle with an orange rectangle without a frame, we see that it's the most flexible, since it can become any width between zero and infinity:

```swift
struct ContentView: View {
    // ...

    @ViewBuilder var subject: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(.orange)
                .logSizes("Orange")
            Rectangle()
                .fill(.red)
                .frame(minWidth: 80)
                .logSizes("Red")
        }
        .logSizes("HStack")
    }

    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/319-3.png)

14:50 After the stack view has determined the flexibilities of its subviews, it does another pass to propose their final sizes, starting with the least flexible view: the red rectangle. For each view, the `HStack` divides the remaining space over the remaining children, and it proposes that width. The red rectangle accepts the size of 100 by 100 points. The stack then proposes the remaining space of 100 by 100 points to the orange rectangle, which it also accepts. Finally, the stack reports a size of 200 by 100 points.

15:52 When we add another rectangle to the stack, we'll see that the stack proposes a third of its space to the first subview:

```swift
struct ContentView: View {
    // ...

    @ViewBuilder var subject: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(.orange)
                .logSizes("Orange")
            Rectangle()
                .fill(.red)
                .frame(minWidth: 80)
                .logSizes("Red")
            Rectangle()
                .fill(.blue)
                .logSizes("Blue")
        }
        .logSizes("HStack")
    }

    // ...
}
```

16:16 After the probing, the stack proposes a width of 66.67 points (a third of 200) to the red rectangle, to which the red rectangle responds by reporting a width of 80 points. The stack then subtracts 80 from the remaining width, so it has 120 points left to divide over the other two subviews.

16:55 What's most interesting here is that the stack view first computes the flexibility of each subview, and then it orders the views by flexibility so that it can lay out the views from least to most flexible. In this case, the red rectangle is the least flexible view, because it has the smallest difference between its minimum and maximum size. After ordering subviews by flexibility, the stack view proposes sizes to the views in order of how they're added to the stack — so, first the orange rectangle, and then the blue rectangle.

## Layout Priority

17:43 Let's see what happens when we give one of the subviews a higher layout priority:

```swift
struct ContentView: View {
    // ...

    @ViewBuilder var subject: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(.orange)
                .logSizes("Orange")
            Rectangle()
                .fill(.red)
                .frame(minWidth: 80)
                .logSizes("Red")
            Rectangle()
                .fill(.blue)
                .logSizes("Blue")
                .layoutPriority(2)
        }
        .logSizes("HStack")
    }

    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/319-4.png)

18:13 The orange rectangle has now disappeared completely. Looking at the logs, we can see that the stack view starts by proposing a size to the blue rectangle, which is the one with the highest priority. The proposed width is 120 points, which is the space of 200 points minus the minimum width of 80 points of the red rectangle. The blue rectangle accepts the proposed size. 

Then the stack view proceeds with the least flexible view of the next priority group, which is the red rectangle. It proposes half of the remaining space, 40 points, to the red rectangle, but that reports its minimum width of 80 points. After this, there's no space available for the orange rectangle.

## Text Views

19:22 It's also interesting to see how `Text` views are laid out. We replace the middle rectangle with a `Text`, and we remove the layout priority from the blue rectangle:

```swift
struct ContentView: View {
    // ...

    @ViewBuilder var subject: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(.orange)
                .logSizes("Orange")
            Text("Hello, world")
                .logSizes("Text")
            Rectangle()
                .fill(.blue)
                .logSizes("Blue")
        }
        .logSizes("HStack")
    }

    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/319-5.png)

Even though, in theory, there's enough space to fit the text in one line, the `Text` view wraps to two lines because it's proposed a third of the stack view's available width. The stack view proposes to the `Text` view first, because it's the least flexible view — it can only grow to 89 points wide. So because of how `HStack` works, the text is broken over multiple lines. We can work around this by setting a layout priority on the `Text` or by calling `fixedSize` on it.

## Conclusion

21:52 It's much simpler to see how SwiftUI works now that we can hook into the process using the `Layout` protocol. In a future episode, we can look at some of the newer views.
