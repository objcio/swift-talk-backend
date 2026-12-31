00:06 Today we'll try to add keyboard commands to our path drawing app. One reason for doing so is that we want to have more precise control over the position of path points.

00:36 We can think of a few different ways to add more precision. We could, for example, have an editor pop up from a point that lets us enter exact coordinates. Or we could make points snap to a grid.

00:50 But we want to start with key commands. Specifically, we'll use the arrow keys to move selected points, optionally modified with the shift key to move with larger increments. After that, we'll also add a key command to delete points.

## Keyboard Commands in SwiftUI

01:06 The API to add a keyboard command to a SwiftUI view is simple and declarative. We first call `focusable` to allow the view to get keyboard focus and then, for example, `onMoveCommand` to listen for the specific command of moving something in any direction. This command takes a closure that receives the direction of moving:

```swift
struct PathPoint: View {
    // ...
    
    func pathPoint(at: CGPoint) -> some View {
        // ...
        return Circle()
            .stroke(selected ? Color.blue : .black, lineWidth: selected ? 2 : 1)
            .background(Circle().fill(Color.white))
            .padding(2)
            .frame(width: 14, height: 14)
            .offset(x: at.x-7, y: at.y-7)
            .gesture(optionDrag.exclusively(before: drag).simultaneously(with: doubleClick.simultaneously(with: shiftClick.exclusively(before: click))))
            .focusable()
            .onMoveCommand(perform: { print($0) })
    }

    // ...
}
```

01:47 The `onMoveCommand` modifier is related to AppKit [methods](https://developer.apple.com/documentation/appkit/nsstandardkeybindingresponding) such as `moveUp`, `moveDown`, `moveLeft`, and `moveRight`. Under the hood, the system interprets specific keyboard events — e.g. a certain key is pressed and released — and it calls these semantic methods we implement to respond to the user's action.

02:25 Let's see if it works. If we draw a few points, select one of them, and press the arrow keys, nothing gets printed to the console yet. The computer also produces an error sound to indicate the key command isn't being responded to. 

03:12 When we first press the tab key once to focus on another view, followed by an arrow key, we do receive a printed message in the console. By also printing the coordinates of the point that's receiving the command, we can figure out which point has focus:

```swift
.onMoveCommand(perform: { print($0, self.element) })
```

03:47 Each time we press tab and then an arrow key, we can tell from the printed coordinates that the focus moves to a previous path point. We also notice that the point views don't get highlighted with a focus ring, which makes it hard to see what's going on.

04:19 And there's no way of manually setting the focus to a certain view. If we want to select multiple points and move them using the arrow keys, we can only implement this by letting another view up the hierarchy have focus and mutating the drawing from there. So we move the command to the `Points` view:

```swift
struct DrawingView: View {
    // ...
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
            liveDrawing.path.stroke(Color.black, lineWidth: 2)
            Points(drawing: Binding(get: { liveDrawing }, set: { drawing = $0 }))
                .focusable()
                .onMoveCommand(perform: { print($0) })
        }
        .gesture(
            // ...
        )
    }
}
```

05:27 Still, nothing happens when we press an arrow key. We only start receiving move commands after we press tab. Let's try using the outer `ZStack` of the drawing view instead:

```swift
struct DrawingView: View {
    // ...
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
            liveDrawing.path.stroke(Color.black, lineWidth: 2)
            Points(drawing: Binding(get: { liveDrawing }, set: { drawing = $0 }))
        }
        .gesture(
            // ...
        )
        .focusable()
        .onMoveCommand(perform: { print($0) })
    }
}
```

05:52 Now we see a blue focus ring immediately after the app launches. And when we start drawing, we can see that everything inside the view also has focus rings, which isn't ideal either:

![](https://d2sazdeahkz1yk.cloudfront.net/images/250-1.png)

06:28 When we make the background view focusable, the vector drawing doesn't get highlighted, but we still receive the key commands without having to press tab first. And this also works if we use an extra, transparent view instead of the background view to make the focus ring invisible:

```swift
struct DrawingView: View {
    // ...
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
                .focusable()
                .opacity(0)
                .onMoveCommand(perform: { print($0) })
            Color.white
            liveDrawing.path.stroke(Color.black, lineWidth: 2)
            Points(drawing: Binding(get: { liveDrawing }, set: { drawing = $0 }))
        }
        .gesture(
            // ...
        )
    }
}
```

07:18 Now we should be able to respond to key commands by moving the selected points.

## Moving Selected Points

07:29 We write a new method on `Drawing` to move the selection in a given direction. This method takes a `MoveCommandDirection`, which is the value we receive from `onMoveCommand`:

```swift
extension Drawing {
    mutating func moveKeyCommand(_ direction: MoveCommandDirection) {
        var point = CGPoint.zero
        switch direction {
        case .up:
            point.y = -1
        case .down:
            point.y = 1
        case .left:
            point.x = -1
        case .right:
            point.x = 1
        @unknown default:
            ()
        }
        move(by: point)
    }
}
```

09:59 We call the above method from the key command callback:

```swift
struct DrawingView: View {
    // ...
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
                .focusable()
                .opacity(0)
                .onMoveCommand(perform: { drawing.moveKeyCommand($0) })
            Color.white
            liveDrawing.path.stroke(Color.black, lineWidth: 2)
            Points(drawing: Binding(get: { liveDrawing }, set: { drawing = $0 }))
        }
        .gesture(
            // ...
        )
    }
}
```

10:08 Now we can move a selected point by pressing the arrow keys. And selecting multiple points and then moving them using the arrow keys works automatically too.

## Shift Modifier

10:29 Next, we want to move with a bigger increment (10 points instead of 1) when the shift key is pressed.

10:48 Unlike gestures, the `onMoveCommand` doesn't allow us to specify a modifier. So we need to find out on our own which modifier flags are active. After much experimentation, we've concluded that we only know how to do this in AppKit, not in SwiftUI.

11:49 We create an `NSHostingView` subclass that listens for changes to the modifier flags. Since `NSHostingView` is generic over the type of `View` it hosts, the subclass needs to be generic as well. We then override the `flagsChanged` method to pass the current modifier flags to a callback:

```swift
final class MyHostingView<C: View>: NSHostingView<C> {
    var onFlagsChanged: ((NSEvent.ModifierFlags) -> ())?

    override func flagsChanged(with event: NSEvent) {
        onFlagsChanged?(event.modifierFlags)
    }
}
```

13:15 In the app delegate, we update the creation of the hosting view to use the new subclass and to include a callback that passes the received flags to the hosting view's root SwiftUI view — i.e. our `ContentView`:

```swift
@main
class AppDelegate: NSObject, NSApplicationDelegate {
    // ...

    func applicationDidFinishLaunching(_ aNotification: Notification) {
        // Create the SwiftUI view that provides the window contents.
        let contentView = ContentView()

        // Create the window and set the content view.
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 480, height: 300),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("Main Window")
        let hostingView = MyHostingView(rootView: contentView)
        window.contentView = hostingView
        hostingView.onFlagsChanged = { [unowned hostingView] in
            hostingView.rootView.flags = $0
        }
        window.makeKeyAndOrderFront(nil)
    }

    // ...
}
```

13:59 This means we need a `flags` property on `ContentView`:

```swift
struct ContentView: View {
    @State var drawing = Drawing()
    var flags: NSEvent.ModifierFlags = []
    
    var body: some View {
        // ...
    }
}
```

14:43 By passing the flags to the environment, every subview gets the ability to read them. As always, when we want to use the environment, we first need to write an `EnvironmentKey` and a computed property on `EnvironmentValues`:

```swift
struct FlagsKey: EnvironmentKey {
    static let defaultValue: NSEvent.ModifierFlags = []
}

extension EnvironmentValues {
    var flags: NSEvent.ModifierFlags {
        get { self[FlagsKey.self] }
        set { self[FlagsKey.self] = newValue }
    }
}
```

15:39 The computed property gives us a key path to pass a `flags` value to the environment:

```swift
struct ContentView: View {
    @State var drawing = Drawing()
    var flags: NSEvent.ModifierFlags = []
    
    var body: some View {
        VStack {
            // ...
        }
        .environment(\.flags, flags)
        .background(Color.white)
    }
}
```

15:55 And in `DrawingView`, we add an `@Environment` property to get the flags out:

```swift
struct DrawingView: View {
    @Binding var drawing: Drawing
    @GestureState var currentDrag: DragGesture.Value? = nil
    @Environment(\.flags) var flags
    
    // ...
}
```

16:27 Now we can check the flags to pass a `shiftPressed` parameter to the moving method on `Drawing`:

```swift
struct DrawingView: View {
    // ...
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
                .focusable()
                .opacity(0)
                .onMoveCommand(perform: { drawing.moveKeyCommand($0, shiftPressed: flags.contains(.shift)) })
            Color.white
            liveDrawing.path.stroke(Color.black, lineWidth: 2)
            Points(drawing: Binding(get: { liveDrawing }, set: { drawing = $0 }))
        }
        .gesture(
            // ...
        )
    }
}
```

16:47 If the parameter is `true`, we move the points by 10 points instead of 1:

```swift
extension Drawing {
    mutating func moveKeyCommand(_ direction: MoveCommandDirection, shiftPressed: Bool) {
        var point = CGPoint.zero
        let step: CGFloat = shiftPressed ? 10 : 1
        switch direction {
        case .up:
            point.y = -step
        case .down:
            point.y = step
        case .left:
            point.x = -step
        case .right:
            point.x = step
        @unknown default:
            ()
        }
        move(by: point)
    }
}
```

17:29 It took quite a few steps to add the shift modifier, and we wonder if there's an easier way to do so. But we got there, and this approach works on macOS Big Sur as well as on Catalina.

## Delete Command

18:01 One last thing we can do is introduce a delete command:

```swift
struct DrawingView: View {
    // ...
    
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.white
                .focusable()
                .opacity(0)
                .onMoveCommand(perform: { drawing.moveKeyCommand($0, shiftPressed: flags.contains(.shift)) })
                .onDeleteCommand { drawing.delete() }
            Color.white
            liveDrawing.path.stroke(Color.black, lineWidth: 2)
            Points(drawing: Binding(get: { liveDrawing }, set: { drawing = $0 }))
        }
        .gesture(
            // ...
        )
    }
}
```

18:38 In its `delete` method, `Drawing` can simply delete the currently selected points. But before we implement that, we print a message to see if the command arrives at all:

```swift
extension Drawing {
    mutating func delete() {
        print("delete")
    }
}
```

19:05 But nothing happens when we press the delete key. In the app's edit menu, we can click the "Delete" option, and this triggers the command. So we just need to assign the delete key as the keyboard shortcut for this menu option in our storyboard:

![](https://d2sazdeahkz1yk.cloudfront.net/images/250-2.png)

19:44 Now the message is printed when we press the delete key. So we can go forward and remove the points that are included in the current selection (and clear the selection after):

```swift
extension Drawing {
    mutating func delete() {
        elements.removeAll { selection.contains($0.id) }
        selection.removeAll()
    }
}
```

## Discussion

21:04 We aren't yet content with our current understanding of keyboard handling in SwiftUI. Most of our work has to be done through trial and error due to lack of documentation. And some APIs may simply be missing still, like the modifier flags for key commands.

21:27 Or perhaps we just don't understand how to do certain things. In preparing for this episode, we also tried to create a custom `View` containing an `NSHostingView`, which contains an `NSView` subclass that handles key commands. But we couldn't get that to work at all and we're not sure why.

21:50 What almost worked was having an `NSHostingView` subclass at the top level and listening for key commands there. To know which commands to respond to, we tried propagating a dictionary of commands with modifiers and callbacks up to the hosting view as a preference. But that doesn't work due to the fact that `onPreferenceChange` requires preference values to be `Equatable`, which is impossible for closures.

22:42 But we got there in the end. In the next episode, we want to keep adding support for precision by adding a grid.
