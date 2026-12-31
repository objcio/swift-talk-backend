00:06 We can draw all kinds of paths in our vector drawing app, but we don't have a way of getting those paths out yet. So today, we'll work on generating SwiftUI code from our drawings. For this, we'll make use of the fact that our data model, `Drawing`, can convert itself into a `Path` value, because the elements of a `Path` describe how to reconstruct the path from code.

## Showing Code in a Text View

01:16 We start by adding a text view, wrapped in a scroll view with a fixed height, to our UI:

```swift
struct ContentView: View {
    var body: some View {
        VStack {
            DrawingView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            ScrollView {
                Text("Path()...")
            }
            .frame(height: 150)
        }
    }
}
```

02:31 To generate the code for in the text view, we need access to the drawing at this level. So we lift the `drawing` property up from the `DrawingView`, and we pass it back in as a binding:

```swift
struct DrawingView: View {
    @Binding var drawing: Drawing
    // ...
}

struct ContentView: View {
    @State var drawing = Drawing()
    
    var body: some View {
        VStack {
            DrawingView(drawing: $drawing)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            ScrollView {
                Text(drawing.path.code)
            }
            .frame(height: 150)
        }
    }
}
```

03:09 In an extension of `Path`, we add a computed property, `code`, that returns a string containing the code to create the path. To make it easier to properly format the generated code, including indentation and newlines, we'll delegate the code generation of each `Path.Element` to that type:

```swift
extension Path.Element {
    var code: String {
        return ""
    }
}

extension Path {
    var code: String {
        var result = "Path { p in \n"
        forEach { el in
            result.append("    \(el.code)\n")
        }
        result.append("}")
        return result
    }
}
```

04:43 To generate the code of a path element, we switch over the element and we let the compiler add the enum cases for us. For each case, we write the code needed to construct the corresponding element. And since we need to create many `CGPoint` values in this process, we also add a `code` property to that type:

```swift
extension Path.Element {
    var code: String {
        switch self {
        case .move(to: let to):
            return "p.move(to: \(to.code))"
        case .line(to: let to):
            return "p.addLine(to: \(to.code))"
        case .quadCurve(to: let to, control: let control):
            return "p.addQuadCurve(to: \(to.code), control: \(control.code))"
        case .curve(to: let to, control1: let control1, control2: let control2):
            return "p.addCurve(to: \(to.code), control1: \(control1.code), control2: \(control2.code))"
        case .closeSubpath:
            return "p.closeSubpath()"
        }
    }
}
```

06:42 We run the app and we see that the initial, empty path already has some elements that we don't want to include in our generated code. So we check `isEmpty` to return the code we want to show for empty paths:

```swift
extension Path {
    var code: String {
        guard !isEmpty else { return "Path()" }
        var result = "Path { p in \n"
        forEach { el in
            result.append("    \(el.code)\n")
        }
        result.append("}")
        return result
    }
}
```

07:23 Now the code for path segments appears as we add the paths to the drawing. But it includes floating-point numbers with many decimals.

## Fixing the Layout

07:56 Before we look at cleaning up the numbers, we want to do something about the layout of the generated code, which gets centered by default. Setting the text view's text alignment to `.leading` isn't enough, because if its content is smaller than the scroll view, the whole text view still gets centered. So we give the text view a flexible frame with infinite width and height to make it accept any proposed size, and we set this frame's alignment to `.topLeading`. We also add some padding around the text view:

```swift
struct ContentView: View {
    @State var drawing = Drawing()
    
    var body: some View {
        VStack {
            DrawingView(drawing: $drawing)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            ScrollView {
                Text(drawing.path.code)
                    .multilineTextAlignment(.leading)
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
            .frame(height: 150)
        }
    }
}
```

09:09 Now the code appears in the top-leading corner of the scroll view:

![](https://d2sazdeahkz1yk.cloudfront.net/images/248-1.png)

## Rounding Values

09:47 To keep fractional numbers from littering our generated code, we need to think about what makes sense for our app. We could decide that our app is integer based. Or, we could keep the fractional numbers but round them in our model.

10:21 We might even consider rounding the numbers for the generated code only. But that wouldn't be a good idea because it causes the generated code to create a slightly different path than the one we display.

10:35 Let's explore what it means to round `CGPoint` values before we store them in the drawing. We have a `rounded` helper on `CGPoint` that rounds both components of a point, and we call it in the method that adds a new drawing element from a drag gesture:

```swift
extension Drawing {
    mutating func update(for state: DragGesture.Value) {
        let isDrag = state.startLocation.distance(to: state.location) > 1
        elements.append(Element(point: state.startLocation.rounded(), secondaryPoint: isDrag ? state.location.rounded() : nil))
    }
}
```

11:31 This results in prettier code when we draw a path by adding a few points. But when we edit one of those points, more fractional numbers appear. Adding elements isn't the only kind of mutation we do; there are many other places where we have to add rounding.

12:17 We go through all mutating methods on `Drawing.Element` to round incoming points:

```swift
extension Drawing.Element {
    // ...
    
    mutating func move(to: CGPoint) {
        let diff = to.rounded() - point
        point = to.rounded()
        _primaryPoint = _primaryPoint.map { $0 + diff }
        secondaryPoint = secondaryPoint.map { $0 + diff }
    }
    
    mutating func moveControlPoint1(to: CGPoint, option: Bool) {
        if option || _primaryPoint != nil {
            _primaryPoint = to.rounded()
        } else {
            secondaryPoint = to.rounded().mirrored(relativeTo: point)
        }
    }
    
    mutating func moveControlPoint2(to: CGPoint, option: Bool) {
        if option && _primaryPoint == nil {
            _primaryPoint = primaryPoint
        }
        secondaryPoint = to.rounded()
    }
    
    // ...
    
    mutating func setCoupledControlPoints(to: CGPoint) {
        _primaryPoint = nil
        secondaryPoint = to.rounded()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/248-2.png)

14:17 The generated code now reads much nicer, but we're not yet happy with our solution. It's too easy to forget to round points wherever we mutate a `Drawing`.

14:36 Instead of calling `rounded` in every mutation, it'd be better to round the primary and secondary points in the initializer of `Drawing.Element`, and then again in the `didSet` of both properties. That way, points are rounded automatically.

14:52 Alternatively, we could create a custom `Point` struct that takes a `CGPoint` in its initializer. This struct could then define if and how points are rounded, or it could even store its components as integers.

15:22 For the moment, we just want to refactor our code and do the rounding in a single place, so it makes sense to go with the first approach. So we write our own initializer within the struct's definition to replace the default memberwise initializer:

```swift
struct Drawing {
    var elements: [Element] = []
    
    struct Element: Identifiable {
        let id = UUID()
        var point: CGPoint
        var _primaryPoint: CGPoint?
        var secondaryPoint: CGPoint?

        var primaryPoint: CGPoint? {
            _primaryPoint ?? secondaryPoint?.mirrored(relativeTo: point)
        }
        
        init(point: CGPoint, secondaryPoint: CGPoint?) {
            self.point = point.rounded()
            self.secondaryPoint = secondaryPoint?.rounded()
        }
    }
}
```

16:36 And then we round the three point properties in their respective `didSet` property observers:

```swift
struct Drawing {
    var elements: [Element] = []
    
    struct Element: Identifiable {
        let id = UUID()
        var point: CGPoint {
            didSet { point = point.rounded() }
        }
        var _primaryPoint: CGPoint? {
            didSet { _primaryPoint = _primaryPoint?.rounded() }
        }
        var secondaryPoint: CGPoint? {
            didSet { secondaryPoint = secondaryPoint?.rounded() }
        }

        var primaryPoint: CGPoint? {
            _primaryPoint ?? secondaryPoint?.mirrored(relativeTo: point)
        }
        
        init(point: CGPoint, secondaryPoint: CGPoint?) {
            self.point = point.rounded()
            self.secondaryPoint = secondaryPoint?.rounded()
        }
    }
}
```

17:14 Now that point values are rounded automatically inside `Drawing.Element`, we can remove all other `rounded` calls from our code.

## Discussion

18:12 Decisions like how and where to handle the rounding of numbers have to do with how the app will be used, and we don't yet have a clear idea about that. For example, we can think of rounding points as snapping them to a one-point grid. In the future, we might want to add a feature that lets you snap to a grid of any size, which would mean we'll have to implement the rounding in a different place again.

18:51 But it works fine for now, and we're successfully generating path-drawing code, even though we can't do much with the code because it isn't selectable. To finish this feature, we'll have to use an `NSTextField` or add a button to the UI to copy the code to the clipboard.
