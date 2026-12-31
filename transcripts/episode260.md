00:06 Today we'll finish our reimplementation of SwiftUI's matched geometry effect. We've come a long way already, but one aspect that needs more work is the effect's matched properties parameter, which allows us to match only the sizes or only the positions of views.

00:24 Where we compute the offset needed to align a view to the source view, we should check if the matched properties parameter contains `.position`. If it doesn't, we return `.zero` for the offset:

```swift
struct MatchedGeometryEffect<ID: Hashable>: ViewModifier {
    // ...
    var properties: MatchedGeometryProperties
    // ...
    
    var offset: CGSize {
        guard let target = frame, let original = originalFrame, properties.contains(.position) else {
            return .zero
        }
        return CGSize(width: target.minX - original.minX, height: target.minY - original.minY)
    }
    
    func body(content: Content) -> some View {
        Group {
            if isSource {
                // ...
            } else {
                content
                    .onFrameChange {
                        self.originalFrame = $0
                    }
                    .hidden()
                    .overlay(
                        content
                            .offset(offset)
                            .frame(width: frame?.size.width, height: frame?.size.height)
                        , alignment: .topLeading
                    )
            }
        }
    }
}
```

00:51 When we set the matched properties parameter to `.size`, we see that the views are correctly matched in size, but we're still positioning the views differently than SwiftUI. This is fixed by changing the alignment of the modified view's frame to top-leading:

```swift
struct MatchedGeometryEffect<ID: Hashable>: ViewModifier {
    // ...
    
    func body(content: Content) -> some View {
        Group {
            if isSource {
                // ...
            } else {
                content
                    .onFrameChange {
                        self.originalFrame = $0
                    }
                    .hidden()
                    .overlay(
                        content
                            .offset(offset)
                            .frame(width: frame?.size.width, height: frame?.size.height, alignment: .topLeading)
                        , alignment: .topLeading
                    )
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/260-1.png)

01:51 Next, let's try selecting `.position` for the matched properties parameter. In this setting, we shouldn't be modifying the sizes of views. So, rather than unconditionally applying the source frame's size, we first check if the `properties` value contains `.size`:

```swift
struct MatchedGeometryEffect<ID: Hashable>: ViewModifier {
    // ...
    
    var frame: CGRect? { database[key] }
    var size: CGSize? {
        guard properties.contains(.size) else { return nil }
        return frame?.size
    }
    
    // ...
    
    func body(content: Content) -> some View {
        Group {
            if isSource {
                // ...
            } else {
                content
                    .onFrameChange {
                        self.originalFrame = $0
                    }
                    .hidden()
                    .overlay(
                        content
                            .offset(offset)
                            .frame(width: size?.width, height: size?.height, alignment: .topLeading)
                        , alignment: .topLeading
                    )
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/260-2.png)

02:53 That brings us closer, but there are still some differences between our implementation and the built-in effect. Most prominently, our views are top-leading aligned, whereas SwiftUI centers the views.

03:21 Also, we can't see the green circle in the SwiftUI layout because it's covered by the blue circle. We replace the green circle with a rounded rectangle so that we can better see where it is at all times:

```swift
struct Sample: View {
    var builtin = true
    var properties: MatchedGeometryProperties
    @Namespace var ns

    var body: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(Color.red)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties)
                .frame(width: 100, height: 100)
            RoundedRectangle(cornerRadius: 10)
                .fill(Color.green)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, isSource: false)
                .frame(height: 50)
                .border(Color.blue)
            Circle()
                .fill(Color.blue)
                .frame(width: 25, height: 25)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, isSource: false)

        }
        .frame(width: 150, height: 100)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/260-3.png)

03:30 Now that we can see all three views, it's obvious that we need to change our alignment to centering the modified views. As a quick fix, we could change the way we compute the offset. By subtracting the `midX` values of the views — instead of their `minX` values — we get the same layout as SwiftUI:

```swift
struct MatchedGeometryEffect<ID: Hashable>: ViewModifier {
    // ...
    
    var offset: CGSize {
        guard let target = frame, let original = originalFrame, properties.contains(.position) else {
            return .zero
        }
        return CGSize(width: target.midX - original.midX, height: target.midY - original.midY)
    }
    
    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/260-4.png)

04:23 But then we see some issues when we select `.frame` for the matched properties parameter. The first problem has to do with the fact that we're using a view's center as its anchor point, and this center is computed from the view's unmodified size:

![](https://d2sazdeahkz1yk.cloudfront.net/images/260-5.png)

05:39 Instead of measuring just the view's original frame, we should take the origin from that frame, but take the size from the modified version of the view:

```swift
struct MatchedGeometryEffect<ID: Hashable>: ViewModifier {
    // ...
    
    @State var originalFrame: CGRect = .zero
    
    var offset: CGSize {
        guard let target = frame, properties.contains(.position) else {
            return .zero
        }
        return CGSize(width: target.midX - originalFrame.midX, height: target.midY - originalFrame.midY)
    }
    
    func body(content: Content) -> some View {
        Group {
            if isSource {
                // ...
            } else {
                content
                    .onFrameChange {
                        self.originalFrame.origin = $0.origin
                    }
                    .hidden()
                    .overlay(
                        content
                            .offset(offset)
                            .onFrameChange {
                                self.originalFrame.size = $0.size
                            }
                            .frame(width: size?.width, height: size?.height, alignment: .topLeading)
                        , alignment: .topLeading
                    )
            }
        }
    }
}
```

07:08 Now the flexible views match up correctly, but the fixed-sized blue circle has a different position in our layout than it does in SwiftUI's version:

![](https://d2sazdeahkz1yk.cloudfront.net/images/260-6.png)

07:36 So we still see some unexpected results when using `.frame` for the matched properties parameter, but everything looks correct for the `.position` and `.size` properties.

## Anchors

07:44 Before we try to improve our handling of the `.frame` properties, let's add the missing anchor parameter to our API. This allows us to specify an alignment for the matched geometry effect:

```swift
extension View {
    func myMatchedGeometryEffect<ID: Hashable>(useBuiltin: Bool = true, id: ID, in ns: Namespace.ID, properties: MatchedGeometryProperties = .frame, anchor: UnitPoint = .center, isSource: Bool = true) -> some View {
        Group {
            if useBuiltin {
                self.matchedGeometryEffect(id: id, in: ns, properties: properties, anchor: anchor, isSource: isSource)
            } else {
                modifier(MatchedGeometryEffect(id: id, namespace: ns, properties: properties, anchor: anchor, isSource: isSource))
            }
        }
    }
}
```

08:26 Instead of using the hardcoded center anchor, we have to now use the `anchor` parameter to compute the alignment point in both the target rect and the original rect. Then we have to subtract those two points to get the offset:

```swift
extension CGRect {
    func point(for anchor: UnitPoint) -> CGPoint {
        CGPoint(x: minX + anchor.x * width, y: minY + anchor.y * height)
    }
}

struct MatchedGeometryEffect<ID: Hashable>: ViewModifier {
    // ...
    var anchor: UnitPoint
    // ...
    
    var offset: CGSize {
        guard let target = frame, properties.contains(.position) else {
            return .zero
        }
        let targetP = target.point(for: anchor)
        let originalP = originalFrame.point(for: anchor)
        return CGSize(width: targetP.x - originalP.x, height: targetP.y - originalP.y)
    }
    
    func body(content: Content) -> some View {
        // ...
    }
}
```

09:58 Everything still behaves the same way, since the `anchor` parameter defaults to the center. By adding sliders to `ContentView`, we can play with the anchor's X and Y values to see how the matched geometry effect deals with other anchor points:

```swift
struct ContentView: View {
    @State var properties: MatchedGeometryProperties = .frame
    @State var anchor: UnitPoint = .center
    
    var body: some View {
        VStack {
            Picker("Properties", selection: $properties) {
                Text("Position").tag(MatchedGeometryProperties.position)
                Text("Size").tag(MatchedGeometryProperties.size)
                Text("Frame").tag(MatchedGeometryProperties.frame)
            }
            Slider(value: $anchor.x, in: 0...1, label: { Text("Anchor X")})
            Slider(value: $anchor.y, in: 0...1, label: { Text("Anchor Y")})
            Sample(builtin: true, properties: properties, anchor: anchor)
            Sample(builtin: false, properties: properties, anchor: anchor)
        }
        .modifier(ApplyGeometryEffects())
        .padding(100)
    }
}
```

11:00 We add an `anchor` property to the `Sample` view, and we pass its value on to each instance of `myMatchedGeometryEffect`:

```swift
struct Sample: View {
    var builtin = true
    var properties: MatchedGeometryProperties
    var anchor: UnitPoint
    @Namespace var ns

    var body: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(Color.red)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, anchor: anchor)
                .frame(width: 100, height: 100)
            RoundedRectangle(cornerRadius: 10)
                .fill(Color.green)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, anchor: anchor, isSource: false)
                .frame(height: 50)
                .border(Color.blue)
            Circle()
                .fill(Color.blue)
                .frame(width: 25, height: 25)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, anchor: anchor, isSource: false)

        }
        .frame(width: 150, height: 100)
    }
}
```

11:25 For both the `.position` and `.size` properties, our implementation produces the same results from any anchor value as SwiftUI does.

11:51 But when matching the views' `.frame` properties, we see some differences again. Contrary to our implementation, the anchor's Y position doesn't seem to have any effect on the layout produced by the built-in effect. Changing the anchor's X position, however, does affect the alignment of views in SwiftUI, but not in the way we'd expect — if we move the slider to `0.5`, the blue circle reaches the trailing edge of the source view, and if we move the slider to `1`, the blue circle travels to twice the width of the source view:

![](https://d2sazdeahkz1yk.cloudfront.net/images/260-7.png)

12:31 We can also run our code on iOS to see how it behaves there. Interestingly, where views are top-aligned on macOS, they're bottom-aligned on iOS, which is probably tied to the difference in the coordinate systems of the two platforms. On iOS, we see the same behavior of SwiftUI moving views twice as far when `.frame` is used for the matched properties setting:

![](https://d2sazdeahkz1yk.cloudfront.net/images/260-8.png)

13:35 When matching either the `.size` or the `.position` properties, our implementation and SwiftUI treat different anchor points in exactly the same way.

## Flexible Frames

13:45 We should also see how flexible views are matched. We add a text view, and we give it a red border to see its original frame. We also remove the fixed width from the outer frame so that we can resize the app's window:

```swift
struct Sample: View {
    var builtin = true
    var properties: MatchedGeometryProperties
    var anchor: UnitPoint
    @Namespace var ns

    var body: some View {
        HStack(spacing: 0) {
            // ...
            Text("Hello world")
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, anchor: anchor, isSource: false)
                .border(Color.red)

        }
        .frame(height: 100)
    }
}
```

14:19 Aside from the different alignment of views when matching the `.frame` properties, our implementation does exactly the same things as SwiftUI. This includes the adding of line breaks to reflow text when the window becomes too narrow for the text view to fit its text on a single line.

15:02 We could try to replicate SwiftUI's alignment behavior, but we don't know if we should. Perhaps it's a bug. It's unclear to us why views get positioned the way they are, and we feel that the layouts produced by our implementation actually make more sense — i.e. when passing a center anchor to the matched geometry effect, views should get centered.

15:43 Apparently, the matched geometry effect can only be applied to flexible views. This needs to be made more explicit in the documentation or the strange alignment behavior should be fixed.

## Exercise

16:08 One more thing to try is giving some views a different anchor. This should also work because we aren't required to use the same anchor on all views. We pass the `.center` anchor to the source view's matched geometry effect:

```swift
struct Sample: View {
    var builtin = true
    var properties: MatchedGeometryProperties
    var anchor: UnitPoint
    @Namespace var ns

    var body: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(Color.red)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, anchor: .center)
                .frame(width: 100, height: 100)
            RoundedRectangle(cornerRadius: 10)
                .fill(Color.green)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, anchor: anchor, isSource: false)
                .frame(height: 50)
                .border(Color.blue)
            Circle()
                .fill(Color.blue)
                .frame(width: 25, height: 25)
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, anchor: anchor, isSource: false)
            Text("Hello world")
                .myMatchedGeometryEffect(useBuiltin: builtin, id: "ID", in: ns, properties: properties, anchor: anchor, isSource: false)
                .border(Color.red)

        }
        .frame(height: 100)
    }
}
```

16:28 We set the X slider to `0` to place the anchor on the leading edge of each matched view. In our implementation, this results in the matched views being aligned to the leading edge of the source view, because we ignore the source view's anchor. But SwiftUI handles the different anchors correctly by aligning the leading edge of the matched views to the center of the source view.

16:47 To fix this, we should propagate both the source view's frame and the anchor up. Then we can use that anchor to compute the correct offsets. We'll leave this as an exercise for the viewer.
