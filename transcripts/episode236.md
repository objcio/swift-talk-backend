00:06 So far, we've built a lot of stuff for our SwiftUI layout implementation, but we haven't written any automated tests yet. And we're starting to lose confidence that we won't break something as we keep working on the library. So today we'll look into testing our layouts.

00:40 Specifically, we'll test our stack view implementation, `HStack_`, because it's the most complicated view we have, and testing it will cover many other components as well, including fixed frames, flexible frames, and views without specified frames.

## From macOS to iOS

00:56 We've found that SwiftUI sometimes behaves strangely on macOS if there's not enough space for `HStack` to fit its content. So we've decided to port our code to iOS and run our tests there. 

01:38 For this, we had to replace some types we use — `NSFont` and `NSColor` — with type aliases that return platform-specific versions — so that `UIFont` and `UIColor` are used on iOS. Also, because of the flipped coordinate system on iOS, we had to change our built-in vertical alignments to return the correct values. Another difference between the two platforms is the implicit alignment of geometry readers: a geometry reader on iOS aligns its content to the top-leading guide instead of to its center.

02:29 After having made these and some other minor changes — making `CTFramesetter` render text with the right side up, and using `UIGraphicsImageRenderer` to render our view hierarchy to PNG data instead of a PDF — our project now has two targets, and we can run our tests on iOS.

## Generating Frames

03:16 We aren't going to write tests by hand; we'll be *fuzz testing* instead. That means we'll generate a random number of views with random parameters, insert them into an `HStack_`, and check if the stack's layout matches its SwiftUI counterpart. And we'll do this in many iterations to see if anything breaks.

03:50 Before we can generate an `HStack_` with an array of children, we need to think about how to generate a single child view. We can begin by defining the types of views we want to generate:

- Completely flexible views
- Fixed-width views
- Views with a minimum width
- Views with a maximum width
- Views with both a minimum and a maximum width

05:06 The plan is to model these options with an enum and to randomly generate values of that enum. One benefit of using an enum instead of generating views directly is having a clear and simple value, which can be printed to the console if the view it generated fails the test. Without the enum, we'd have to print the entire view structure, and it'd be challenging to figure out what exactly we're attempting to render.

05:26 We define the enum with cases for the types of frames we want to generate, with each case holding the associated values needed to fill out the frame's parameters:

```swift
enum Frame {
    case flexible
    case fixed(CGFloat)
    case min(CGFloat)
    case max(CGFloat)
    case minMax(min: CGFloat, max: CGFloat)
}
```

06:10 We extend the enum with a static method that returns a random case with random associated values:

```swift
extension Frame {
    static func random() -> Frame {
        func randomWidth() -> CGFloat {
            CGFloat.random(in: 0..<100).rounded()
        }
        switch Int.random(in: 0..<5) {
        case 0:
            return .flexible
        case 1:
            return .fixed(randomWidth())
        case 2:
            return .min(randomWidth())
        case 3:
            return .max(randomWidth())
        case 4:
            let max = randomWidth()
            return .minMax(min: CGFloat.random(in: 0...max).rounded(), max: max)
        default: fatalError()
        }
    }
}
```

07:41 We round the floating-point values because we aren't aiming to be pixel perfect, and because if we didn't, we'd get unnecessary failures due to tiny differences between SwiftUI's layouts and ours. And having round numbers also makes it easier to compare frame parameters when we print out test results.

08:17 For frames with both a minimum and a maximum width, we have to make sure that the minimum width is less than the maximum width. That's why we first generate a random maximum width and then a minimum width that's between zero and the generated maximum.

## Converting Frames to Views

09:17 Next, we need the ability to convert frames into `AnyView_`s, which can then be added to an `HStack_`. We add a computed property to `Frame` to convert the frame into one of these views:

```swift
extension Frame {
    var view: AnyView_ {
        let r = Rectangle_()
        switch self {
        case .flexible:
            return AnyView_(r)
        case .fixed(let w):
            return AnyView_(r.frame(width: w))
        case .min(let w):
            return AnyView_(r.frame(minWidth: w))
        case .max(let w):
            return AnyView_(r.frame(maxWidth: w))
        case .minMax(min: let min, max: let max):
            return AnyView_(r.frame(minWidth: min, maxWidth: max))
        }
    }
}
```

11:34 Now we can generate a random number of random frames:

```swift
func testLayout() throws {
    let frames = (0...Int.random(in: 0..<10)).map { _ in
        Frame.random()
    }
    print(frames)
}

/*
Prints:
[SwiftUILayoutiOSTests.Frame.flexible, 
    SwiftUILayoutiOSTests.Frame.minMax(min: 11.0, max: 44.0),
    SwiftUILayoutiOSTests.Frame.flexible,  
    SwiftUILayoutiOSTests.Frame.fixed(74.0), 
    SwiftUILayoutiOSTests.Frame.minMax(min: 61.0, max: 66.0),
    SwiftUILayoutiOSTests.Frame.fixed(76.0), 
    SwiftUILayoutiOSTests.Frame.minMax(min: 33.0, max: 41.0), 
    SwiftUILayoutiOSTests.Frame.max(73.0)]
*/
```

13:33 This can be wrapped in a loop to test 10 iterations at once — we can increase this number if the test passes:

```swift
func testLayout() throws {
    for _ in 0..<10 {
        let frames = (0...Int.random(in: 0..<10)).map { _ in
            Frame.random()
        }
        print(frames)
    }
}
```

13:46 Then we turn the generated frames into `AnyView_`s, and we copy the array, mapping the views to their SwiftUI versions so that we have both versions side by side:

```swift
func testLayout() throws {
    for _ in 0..<10 {
        let frames = (0...Int.random(in: 0..<10)).map { _ in
            Frame.random()
        }
        let subviews = frames.map { $0.view }
        let swiftUIViews = subviews.map { $0.swiftUI }
    }
}
```

14:22 We insert the `AnyView_`s into an `HStack_`, and we generate a random width for the stack's proposed size:

```swift
func testLayout() throws {
    for _ in 0..<10 {
        let frames = (0...Int.random(in: 0..<10)).map { _ in
            Frame.random()
        }
        let subviews = frames.map { $0.view }
        let swiftUIViews = subviews.map { $0.swiftUI }
        let proposedWidth = CGFloat.random(in: 0..<500).rounded()
        let stack = HStack_(children: subviews)
    }
}
```

15:43 And we call `layout` to let the stack calculate sizes for its child views:

```swift
func testLayout() throws {
    for _ in 0..<10 {
        let frames = (0...Int.random(in: 0..<10)).map { _ in
            Frame.random()
        }
        let subviews = frames.map { $0.view }
        let swiftUIViews = subviews.map { $0.swiftUI }
        let proposedWidth = CGFloat.random(in: 0..<500).rounded()
        let stack = HStack_(children: subviews)
        stack.layout(proposed: ProposedSize(width: proposedWidth, height: 100))
        print(stack.sizes)
    }
}

/*
Prints:
[(22.0, 100.0), (61.333333333333333, 100.0), (34.0, 100.0), (61.33333333333333, 100.0), (61.33333333333333, 100.0), (27.0, 100.0), (60.0, 100.0)]
[(34.0, 100.0)]
[(30.25, 100.0), (0.0, 100.0), (30.25, 100.0), (0.0, 100.0), (94.0, 100.0), (95.0, 100.0), (0.0, 100.0), (10.0, 100.0), (80.0, 100.0), (30.25, 100.0)]
[(47.0, 100.0), (16.0, 100.0), (117.0, 100.0), (89.0, 100.0)]
[(52.0, 100.0), (40.0, 100.0), (0.0, 100.0), (7.0, 100.0), (0.0, 100.0), (15.0, 100.0), (0.0, 100.0)]
[(0.0, 100.0), (6.0, 100.0), (6.0, 100.0), (51.0, 100.0), (66.0, 100.0), (0.0, 100.0), (4.0, 100.0), (0.0, 100.0)]
[(38.0, 100.0), (0.0, 100.0), (0.0, 100.0), (17.0, 100.0)]
[(49.0, 100.0), (81.0, 100.0), (37.0, 100.0), (78.0, 100.0), (7.0, 100.0)]
[(27.0, 100.0), (104.0, 100.0), (9.0, 100.0)]
[(11.0, 100.0), (36.0, 100.0), (0.0, 100.0), (0.0, 100.0), (33.0, 100.0), (0.0, 100.0)]
*/
```

## Measuring SwiftUI Views

17:35 We also need to find out the sizes of the SwiftUI stack's subviews, but there's no `layout` function we can call. Instead, we can use geometry readers to measure the width of each view, and we can propagate these widths up through SwiftUI's preference system. 

To store and retrieve width values, we need a preference key that combines `CGFloat` arrays:

```swift
struct WidthKey: PreferenceKey {
    static var defaultValue: [CGFloat] =  []
    static func reduce(value: inout [CGFloat], nextValue: () -> [CGFloat]) {
        value.append(contentsOf: nextValue())
    }
}
```

18:48 Now we can create an `HStack` with the SwiftUI versions of our randomly generated views, add a geometry reader to each child view, and pass the view's measured width to the preference system:

```swift
func testLayout() throws {
    for _ in 0..<10 {
        // ...
        let swiftUI = HStack(spacing: 0) {
            ForEach(swiftUIViews.indices) { ix in
                swiftUIViews[ix].overlay(GeometryReader { proxy in
                    Color.clear.preference(key: WidthKey.self, value: [proxy.size.width])
                })
            }
        }
    }
}
```

20:18 And the `HStack` can receive the widths of its subviews in an `onPreferenceChange` block, where we print them to the console:

```swift
func testLayout() throws {
    for _ in 0..<10 {
        // ...
        let swiftUI = HStack(spacing: 0) {
            ForEach(swiftUIViews.indices) { ix in
                swiftUIViews[ix].overlay(GeometryReader { proxy in
                    Color.clear.preference(key: WidthKey.self, value: [proxy.size.width])
                })
            }
        }.onPreferenceChange(WidthKey.self) {
            print($0)
        }
    }
}
```

20:47 SwiftUI won't compute the `HStack`'s layout until the view needs to be displayed in an actual view hierarchy. So we create a hosting controller with the stack as its root view, and we try to trigger a layout pass by calling `layoutIfNeeded` on it:

```swift
func testLayout() throws {
    for _ in 0..<10 {
        // ...
        let swiftUI = HStack(spacing: 0) {
            ForEach(swiftUIViews.indices) { ix in
                swiftUIViews[ix].overlay(GeometryReader { proxy in
                    Color.clear.preference(key: WidthKey.self, value: [proxy.size.width])
                })
            }
        }.onPreferenceChange(WidthKey.self) {
            print($0)
        }
        let controller = UIHostingController(rootView: swiftUI)
        controller.view.layoutIfNeeded()
    }
}
```

21:28 But that doesn't seem to work. However, when we call `snapshotView(afterScreenUpdates:)` on the controller's view, the view is forced to draw itself, and the measured sizes get printed out:

```swift
func testLayout() throws {
    for _ in 0..<10 {
        // ...
        let swiftUI = HStack(spacing: 0) {
            ForEach(swiftUIViews.indices) { ix in
                swiftUIViews[ix].overlay(GeometryReader { proxy in
                    Color.clear.preference(key: WidthKey.self, value: [proxy.size.width])
                })
            }
        }.onPreferenceChange(WidthKey.self) {
            print($0)
        }
        let controller = UIHostingController(rootView: swiftUI)
        controller.view.snapshotView(afterScreenUpdates: true)
    }
}
```

21:56 We can now store the array of view widths and compare it to the widths calculated by our implementation:

```swift
func testLayout() throws {
    for _ in 0..<10 {
        let frames = (0...Int.random(in: 0..<10)).map { _ in
            Frame.random()
        }
        let subviews = frames.map { $0.view }
        let swiftUIViews = subviews.map { $0.swiftUI }
        let proposedWidth = CGFloat.random(in: 0..<500).rounded()
        let stack = HStack_(children: subviews)
        stack.layout(proposed: ProposedSize(width: proposedWidth, height: 100))
        
        var swiftUISizes: [CGFloat]! = nil
        let swiftUI = HStack(spacing: 0) {
            ForEach(swiftUIViews.indices) { ix in
                swiftUIViews[ix].overlay(GeometryReader { proxy in
                    Color.clear.preference(key: WidthKey.self, value: [proxy.size.width])
                })
            }
        }.onPreferenceChange(WidthKey.self) {
            swiftUISizes = $0
        }
        
        let controller = UIHostingController(rootView: swiftUI)
        controller.view.snapshotView(afterScreenUpdates: true)
        XCTAssertEqual(swiftUISizes, stack.sizes.map { $0.width })
    }
}
```

## Running the Test

23:00 When we run the test a first time, nine out of ten iterations fail.  Some of these failures are due to the fact that we're not yet setting a frame on the SwiftUI `HStack`. If we want to compare the two layouts, we obviously need both stack views to be proposed the same size:

```swift
func testLayout() throws {
    for _ in 0..<10 {
        // ...
        let proposedWidth = CGFloat.random(in: 0..<500).rounded()
        let stack = HStack_(children: subviews)
        stack.layout(proposed: ProposedSize(width: proposedWidth, height: 100))

        var swiftUISizes: [CGFloat]! = nil
        let swiftUI = HStack(spacing: 0) {
            ForEach(swiftUIViews.indices) { ix in
                swiftUIViews[ix].overlay(GeometryReader { proxy in
                    Color.clear.preference(key: WidthKey.self, value: [proxy.size.width])
                })
            }
        }
        .frame(width: proposedWidth, height: 100)
        .onPreferenceChange(WidthKey.self) {
            swiftUISizes = $0
        }
        // ...
    }
}
```

23:52 Now the test runs with two failures. The test report shows some numbers that are equal between SwiftUI and our implementation, but others are completely off. To get a better picture of what's going on, we adjust the test to generate stack views with fewer subviews, and we increase the number of iterations to have a higher chance of finding a failing layout.

25:08 And in case of a failure, we want to know the frames involved, as well as the proposed width of the stack view, so we print these values out in the assertion's failure message:

```swift
XCTAssertEqual(swiftUISizes, stack.sizes.map { $0.width }, "\(frames) - proposedWidth: \(proposedWidth)")
```

26:06 We run the test again, and we hit a failure with a layout containing a flexible view, a view with a minimum width of 74, and a view with a maximum width of 23. The stack's proposed width is 58. We go back to `ContentView` and recreate this layout:

```swift
struct ContentView: View {
    // ...
    // [SwiftUILayoutiOSTests.Frame.flexible, SwiftUILayoutiOSTests.Frame.min(74.0), SwiftUILayoutiOSTests.Frame.max(23.0)]
    var sample: some View_ {
        HStack_(children: [
            AnyView_(
                Rectangle_()
                    .foregroundColor(Color_.red)
                    .measured
            ),
            AnyView_(
                Rectangle_()
                    .foregroundColor(Color_.green)
                    .frame(minWidth: 74)
                    .measured
            ),
            AnyView_(
                Rectangle_()
                    .foregroundColor(Color_.yellow)
                    .frame(maxWidth: 23)
                    .measured
            ),
        ])
        .frame(width: width, height: 200)
        .border(Color_.white)
    }
    // ...
}
```

27:47 We run the app to see how our implementation compares to SwiftUI, and it turns out that the results start to differ if the proposed size becomes too small to fit all subviews. The SwiftUI view layout is like we'd expect: with a proposed width of 120, the yellow rectangle first takes on its maximum width of 23. Then the stack proposes half of the remaining width, 49, to the green rectangle, which becomes its maximum width of 74. After this, the red rectangle takes the remaining width of 23:

![](https://d2sazdeahkz1yk.cloudfront.net/images/236-1.png)

29:31 But in our implementation, the red rectangle's width is 49. This leads us to believe that the red rectangle gets proposed a size before the green one:

![](https://d2sazdeahkz1yk.cloudfront.net/images/236-2.png)

29:42 So the order of proposing sizes to subviews seems to be wrong. The calculated `LayoutInfo` values of the subviews determines the order in which we propose sizes, and when we print out the `CGFloat`s representing the flexibility of the views, we get an interesting result:

```swift
struct HStack_: View_, BuiltinView {
    // ...
    
    func layout(proposed: ProposedSize) {
        let flexibility: [LayoutInfo] = children.indices.map { idx in
            let child = children[idx]
            let lower = child.size(proposed: ProposedSize(width: 0, height: proposed.height)).width
            let upper = child.size(proposed: ProposedSize(width: .greatestFiniteMagnitude, height: proposed.height)).width
            return LayoutInfo(minWidth: lower, maxWidth: upper, idx: idx, priority: child.layoutPriority)
        }.sorted()
        print(flexibility.map(\.flexibility))
        // ...
    }
    
    // ...
}
```

31:14 We're calculating the same flexibility for the red and green rectangles. This happens because we're using `CGFloat.greatestFiniteMagnitude`, the greatest number that can be represented by `CGFloat`. The larger the floating-point number, the less precision it has, both before and after the decimal point.

32:18 We aren't experts on floating-point numbers, but it seems that a 64-bit floating-point number can represent 15 or 16 digits without any loss in precision before the decimal point. So instead of using `.greatestFiniteMagnitude`, we should use a maximum value in that range:

```swift
struct HStack_: View_, BuiltinView {
    // ...
    
    func layout(proposed: ProposedSize) {
        let flexibility: [LayoutInfo] = children.indices.map { idx in
            let child = children[idx]
            let lower = child.size(proposed: ProposedSize(width: 0, height: proposed.height)).width
            let upper = child.size(proposed: ProposedSize(width: 1e15, height: proposed.height)).width
            return LayoutInfo(minWidth: lower, maxWidth: upper, idx: idx, priority: child.layoutPriority)
        }.sorted()
        print(flexibility.map(\.flexibility))
        // ...
    }
    
    // ...
}

/*
Prints:
[23.0, 999999999999926.0, 1000000000000000.0]
*/
```

33:15 After this change, there's a small difference between the flexibilities of the red and green rectangles, and the layout of the sample view matches with SwiftUI's layout. A caveat of using the above hardcoded maximum `CGFloat` value is that it would cause a crash on a 32-bit system.

## Conclusion

33:51 The test now succeeds, even when we increase the number of iterations to 1,000 and we insert up to 10 subviews in the stack view. Playing around with sliders gives us a lot of insight into how our layouts behave, but now that we have a randomized test in place, we can be reassured that everything works correctly.

35:08 And there's a lot more we could test. For example, it should be easy to generate a random layout priority between `0` and `5` for each view and include that in the tested layouts. But even without us doing this, it's nice that our single test already covers `HStack_`, fixed frames, flexible frames, and minimum and maximum widths.

35:55 Next time, we can start implementing `ZStack`.
