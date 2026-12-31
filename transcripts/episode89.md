00:06 Together with our guest Brandon, we're continuing [last week](https://talk.objc.io/episodes/S01E88-extensible-libraries-1-enums-vs-classes)'s discussion, in which we tried to extend an enum-based library and a class-based diagram library. In both cases, we extended the library with a new interpretation (a `CALayer` rendering) and a new case (an alpha primitive). In the enum-based approach, we could have easily added a new interpretation, but it was hard to add a new case — and vice versa with the class-based library.

01:06 A library's choice of using enums or classes dictates how users of that library are able to extend it. The holy grail is the ability to extend a library with both new cases and new interpretations. This challenge is called the Expression Problem. And as it turns out, we can solve it in Swift.

## Writing the Protocol-Based Library

01:32 Instead of an enum or a class, we'll use a protocol to define `Diagram`. The protocol looks a lot like the enum we had before, so we'll use that as a starting point. We convert the enum cases into static methods that return a `Self`, which stands for the type conforming to the protocol:

```swift
public protocol Diagram {
    static func rectangle(_ rect: CGRect, _ color: NSColor) -> Self
    static func ellipse(in rect: CGRect, _ color: NSColor) -> Self
    static func combined(_ d1: Self, _ d2: Self) -> Self
}
```

03:56 Now, in order to implement the rendering functionality, we have to make something conform to this protocol. Because we can't directly make the `draw` function conform to a protocol, we wrap it in a struct:

```swift
struct ContextRenderer {
    public let draw: (CGContext) -> ()
}
```

04:43 We write an extension to make `ContextRenderer` conform to `Diagram`. When we use Xcode's fix-it to add the protocol stubs to the extension, we see how `Self` is replaced with the concrete type `ContextRenderer`:

```swift
extension ContextRenderer: Diagram {
    public static func rectangle(_ rect: CGRect, _ fill: NSColor) -> ContextRenderer {
        // ...
    }
    
    public static func ellipse(_ rect: CGRect, _ fill: NSColor) -> ContextRenderer {
        // ...
    }
    
    public static func combined(_ d1: ContextRenderer, _ d2: ContextRenderer) -> ContextRenderer {
        // ...
    }
}
```

05:05 Each of these static methods has to return a `ContextRenderer` with a `draw` function that consumes a `CGContext`:

```swift
extension ContextRenderer: Diagram {
    public static func rectangle(_ rect: CGRect, _ fill: NSColor) -> ContextRenderer {
        return ContextRenderer { context in
            context.saveGState()
            context.setFillColor(fill.cgColor)
            context.fill(rect)
            context.restoreGState()
        }
    }
    
    public static func ellipse(_ rect: CGRect, _ fill: NSColor) -> ContextRenderer {
        return ContextRenderer { context in
            context.saveGState()
            context.setFillColor(fill.cgColor)
            context.fillEllipse(in: rect)
            context.restoreGState()
        }
    }
    
    public static func combined(_ d1: ContextRenderer, _ d2: ContextRenderer) -> ContextRenderer {
        return ContextRenderer { context in
            context.saveGState()
            d1.draw(context)
            d2.draw(context)
            context.restoreGState()
        }
    }
}
```

## Consuming the Library

06:56 This completes our library code, and we can now use the library to construct a diagram in our own code. We'll need a generic type, so we're going to use a function to construct the diagram:

```swift
func diagram<D: Diagram>() -> D {
    // ...
}
```

07:36 This function will define a diagram without any knowledge of how `D` is implemented. Later, when we want to call the function to create a diagram, we'll have to specify the concrete type that conforms to `Diagram`.

08:28 Since we specified that `D` is a `Diagram`, we can construct our diagram by calling the static functions offered by `Diagram`:

```swift
func diagram<D: Diagram>() -> D {
    return D.combined(
        .rectangle(CGRect(x: 20, y: 20, width: 100, height: 100), .red),
        .ellipse(in: CGRect(x: 60, y: 60, width: 80, height: 100), .green)
    )
}
```

09:12 We have to tell Swift how to specialize the generic parameter `D` by using an explicit type. That's all we have to do to create an actual diagram, and the compiler figures out the rest:

```swift
let d: ContextRenderer = diagram()
```

09:50 We can now draw this diagram in the view controller:

```swift
class ViewController: NSViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        let frame = CGRect(x: 0, y: 0, width: 200, height: 200)
        let diagramView = CGContextView(frame: frame, render: { ctx in
            let d: ContextRenderer = diagram()
            d.draw(ctx)
        })
        view.addSubview(diagramView)
    }
}
```

10:18 It already works: the diagram shows up in our app. But we can still clean up the code a bit.

Since `Diagram.draw` is a function and `CGContextView` asks for a function, we can move the creation of the diagram outside the render closure and avoid using the anonymous closure altogether:

```swift
class ViewController: NSViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        let frame = CGRect(x: 0, y: 0, width: 200, height: 200)
        let d: ContextRenderer = diagram()
        let diagramView = CGContextView(frame: frame, render: d.draw)
        view.addSubview(diagramView)
    }
}
```

## Extending with CALayer

11:01 We're now at the same point we were with the enum approach: we have a library that defines some primitives (rectangle, ellipse, and the combination) and a backend (`CGContextRenderer`). Now we want to add another backend, `CALayer`, from outside the library.

11:36 It would be nice if we could make `CALayer` conform to the `Diagram` protocol. But because of some nasty subclassing problems, we have to wrap it up in a struct and make the struct conform:

```swift
struct Layer {
    let layer: CALayer
}

extension Layer: Diagram {
    static func rectangle(_ rect: CGRect, _ fill: NSColor) -> Layer {
        let result = CALayer()
        result.frame = rect
        result.backgroundColor = fill.cgColor
        return Layer(layer: result)
    }

    static func ellipse(_ rect: CGRect, _ fill: NSColor) -> Layer {
        let result = CAShapeLayer()
        result.path = CGPath(ellipseIn: rect, transform: nil)
        result.fillColor = fill.cgColor
        return Layer(layer: result)
    }

    static func combined(_ d1: Layer, _ d2: Layer) -> Layer {
        let result = CALayer()
        result.addSublayer(d1.layer)
        result.addSublayer(d2.layer)
        return Layer(layer: result)
    }
}
```

13:54 The view controller can now specify that it wants a diagram backed by a `CALayer`:

```swift
class ViewController: NSViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        let frame = CGRect(x: 0, y: 0, width: 200, height: 200)
        let r: Layer = diagram()
        let diagramView = LayerView(frame, r.layer)
        view.addSubview(diagramView)
    }
}
```

## Extending with a New Case

14:38 This works, which means our current solution is at least as powerful as the enum approach. But unlike the enum approach, we can also add another case from outside the library.

15:10 For the alpha case, we add a protocol named `Alpha`:

```swift
protocol Alpha {
    static func alpha(_ alpha: CGFloat, _ d: Self) -> Self
}
```

15:46 Next, we want to make `Layer` conform to `Alpha`:

```swift
extension Layer: Alpha {
    static func alpha(_ alpha: CGFloat, _ d: Layer) -> Layer {
        let result = CALayer()
        result.opacity = Float(alpha)
        result.addSublayer(d.layer)
        return Layer(layer: result)
    }
}
```

16:42 In the function that constructs the diagram, we change the generic parameter to not just be `Diagram`, but rather `D: Diagram & Alpha`. Combining the protocols allows us to also call the `alpha` function in the construction of the diagram:

```swift
func diagram<D: Diagram & Alpha>() -> D {
    return D.combined(
        .rectangle(CGRect(x: 20, y: 20, width: 100, height: 100), .red),
        .alpha(0.5, .ellipse(CGRect(x: 60, y: 60, width: 80, height: 100), .green))
    )
}
```

17:35 We've now added the alpha case and the `CALayer` interpretation, all from outside of the library. That's impressive! 

17:59 We also get all the benefits from protocols, like default implementations and extensions. For example, we could easily add a `circle` that uses the `ellipse` function:

```swift
extension Diagram {
    static func circle(center: CGPoint, radius: CGFloat, color: NSColor) -> Self {
        return .ellipse(in: /* a calculated CGRect */, color)
    }
}
```

19:20 The above convenience method could just as well be defined inside the library. This way, as long as the type conforming to `Diagram` is able to create an ellipse, the library can provide an automatic way to draw a circle.

## Use Case Ideas

19:35 We can use today's technique in a lot of places. Imagine a protocol-based view hierarchy library that defines elements like a button, a text view, a stack view, etc. From outside the library, we could add our custom views, just like with UIKit. On top of that, we could add our own interpretations: instead of just rendering to a `UIView`, we could also render to `NSView` for AppKit, or render to virtual views that can be used with Elm, or serialize the entire view hierarchy. 

20:30 We could even define extra cases that only work on certain backends — for example, an outline view that can only be used on a Mac, but not on other platforms. By leveraging type safety, the library can require us to only use this view hierarchy with the correct backend.

20:56 Today's technique would also be useful for handling Markdown. When working on our books, we always render Markdown files to two different backends (attributed strings and HTML), and we transform the Markdown into custom cases. We could use the protocol approach to support these new cases for both backends.

21:23 But even if we only have one backend, the technique is useful. In a forms library, a protocol can define each particular type of form element as a static method. When we're building up our concrete form, we won't be able to forget supporting any element, unlike the class-based approach in which we might forget to override a function.

22:02 In a world where a lot of libraries use the protocol approach, we can imagine a huge ecosystem of composable libraries. If person A adds the alpha case to the diagram library and person B independently adds a new renderer, then person C could take both extensions and glue them together.

23:03 Sometimes though, we don't want extensibility. For example, Swift's `Optional` enum should only ever be either `some` or `none`. It doesn't make sense to extend this enum with a new case, so it would be bad to define `Optional` as a protocol.

23:12 The protocol approach can break down with functions that work on generic types. Perhaps we need to wait for Swift to handle those situations better. But we can't wait to play around with it more and find new ways to apply the discussed technique.
