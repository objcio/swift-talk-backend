00:06 In this episode, we'll clean up the code of the Recordings app by getting rid of some force-unwraps, and we'll add the missing feature of asking the user to enter a name when saving a new recording.

## Handling Optionals

00:31 Let's start by fixing the initializer of `PlayerView`. Instead of force-unwrapping the recording's URL and the `Player` instance, we guard against them being `nil`. If either or both of them are `nil`, we return `nil`, for which we have to make the view's initializer failable:

```swift
struct PlayerView: View {
    // ...
    init?(recording: Recording) {
        self.recording = recording
        self._name = State(initialValue: recording.name)
        guard let u = recording.fileURL, let p = Player(url: u) else { return nil }
        self.player = p
    }
    // ...
}
```

01:10 The idea is to only construct the player view if we have both a URL and a player. Otherwise, we'll show a different view.

01:26 Perhaps surprisingly, the following code still compiles at this point, even with the optional `PlayerView`:

```swift
extension Item {
    var destination: some View {
        Group {
            if self is Folder {
                FolderList(folder: self as! Folder)
            } else {
                PlayerView(recording: self as! Recording)
            }
        }
    }
}
```

That's because we're allowed to use an optional view inside a view builder function. This is comparable to writing an if statement in a view builder, which also results in an optional view.

02:02 However, instead of defining an optional destination of the recording's navigation link, we want to provide an alternative destination if the `PlayerView` can't be constructed. To do so, we can overload the `nil`-coalescing operator:

```swift
func ??<A: View, B: View>(lhs: A?, rhs: B) -> some View {
    Group {
        if lhs != nil {
            lhs!
        } else {
            rhs
        }
    }
}

extension Item {
    var destination: some View {
        Group {
            if self is Folder {
                FolderList(folder: self as! Folder)
            } else {
                PlayerView(recording: self as! Recording) ?? Text("Something went wrong.")
            }
        }
    }
}
```

03:11 Now an error message is shown if we try to open a recording without a URL or if the audio player can't load the recording. We can test this by temporarily returning `nil` from the `PlayerView`'s initializer.

03:54 In a real codebase, it may not be a good idea to overload an operator like `??` because this could inadvertently affect other uses of the operator. But we'll leave it for now.

## Alert View

04:05 The second issue we want to tackle is the missing alert view. We want to ask the user to enter a name for a new recording by using an alert as a prompt. When we try to construct an `Alert`, we notice that there is no initializer variant that includes a text field, unlike `UIAlertController`.

05:12 We copied the following extension from the MVC version of the app, which presents an alert with a text field and uses a callback to handle the user's input. If the user enters a name and taps the OK button, the name is passed to the callback. And if the cancel button is tapped, the callback receives `nil`:

```swift
extension UIViewController {
    func modalTextAlert(title: String, accept: String = .ok, cancel: String = .cancel, placeholder: String, callback: @escaping (String?) -> ()) -> UIAlertController {
        let alert = UIAlertController(title: title, message: nil, preferredStyle: .alert)
        alert.addTextField { $0.placeholder = placeholder }
        alert.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in
            callback(nil)
        })
        alert.addAction(UIAlertAction(title: accept, style: .default) { _ in
            callback(alert.textFields?.first?.text)
        })
        present(alert, animated: true)
    }
}
```

05:35 We can use the same code, with a few minor modifications, in order to present a UIKit alert from the SwiftUI interface. As the main difference, we don't want this function to `present` the alert immediately, but instead return a `UIAlertController`:

```swift
func modalTextAlert(title: String, accept: String = .ok, cancel: String = .cancel, placeholder: String, callback: @escaping (String?) -> ()) -> UIAlertController {
    let alert = UIAlertController(title: title, message: nil, preferredStyle: .alert)
    alert.addTextField { $0.placeholder = placeholder }
    alert.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in
        callback(nil)
    })
    alert.addAction(UIAlertAction(title: accept, style: .default) { _ in
        callback(alert.textFields?.first?.text)
    })
    return alert
}
```

06:35 Now we need a way to present the alert. Somewhere in the view hierarchy, we'll need some `UIViewController` on which we can call `present`. This is where `UIViewControllerRepresentable` comes in; it lets us wrap a view controller in SwiftUI:

```swift
struct AlertWrapper: UIViewControllerRepresentable {
    func makeUIViewController(context: UIViewControllerRepresentableContext<AlertWrapper>) -> UIViewController{
        // ...
    }
    
    func updateUIViewController(_ uiViewController: UIViewController, context: UIViewControllerRepresentableContext<AlertWrapper>) {
        
    }
}
```

08:13 In the wrapper, we create a `UIHostingController`, which holds a SwiftUI `View`. By writing an initializer that takes a view builder, we can use the normal SwiftUI syntax to wrap our entire view hierarchy in this wrapper:

```swift
struct AlertWrapper<Content: View>: UIViewControllerRepresentable {
    let content: Content
    
    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }
    
    func makeUIViewController(context: UIViewControllerRepresentableContext<AlertWrapper>) -> UIHostingController<Content> {
        UIHostingController(rootView: content)
    }
    
    func updateUIViewController(_ uiViewController: UIHostingController<Content>, context: UIViewControllerRepresentableContext<AlertWrapper>) {
        
    }
}
```

10:37 For now, the wrapper does nothing more than wrap the body of the `RecordingView` in a hosting controller:

```swift
struct RecordingView: View {
    // ...
    var body: some View {
        AlertWrapper {
            VStack(spacing: 20) {
                Text("Recording")
                Text(timeString(time))
                    .font(.title)
                Button("Stop") { self.isSaving = true }
                    .buttonStyle(PrimaryButtonStyle())
            }
            .padding()
            .onAppear {
                guard let s = self.folder.store, let url = s.fileURL(for: self.recording) else { return }
                self.recorder = Recorder(url: url) { time in
                    self.time = time ?? 0
                }
            }
            .onDisappear {
                // TODO stop and delete
            }
        }
    }
}
```

11:08 When we run the app and start recording, we notice that the recording time isn't running. Or more precisely, the recording process under the hood still works — we still see the new recording pop up in the folder list after we save it — but the UI isn't updating, and that's because we haven't yet implemented the `updateUIViewController` method of the wrapper.

12:38 This is easy to fix. While the recording is running, the `time` state variable is being updated, which causes the view hierarchy to be recomputed and passed into the `AlertWrapper`. All we have to do to see the updates in the interface is assign the modified `content` value to the `UIHostingController`:

```swift
struct AlertWrapper<Content: View>: UIViewControllerRepresentable {
    let content: Content
    
    init(@ViewBuilder content: () -> Content) {
        self._isPresented = isPresented
        self.callback = callback
        self.content = content()
    }
    
    func makeUIViewController(context: UIViewControllerRepresentableContext<AlertWrapper>) -> UIHostingController<Content> {
        UIHostingController(rootView: content)
    }
    
    func updateUIViewController(_ uiViewController: UIHostingController<Content>, context: UIViewControllerRepresentableContext<AlertWrapper>) {
        uiViewController.rootView = content
    }
}
```

## Showing the Alert

13:50 Next, we want to show the alert based on some state. So we add a binding to `AlertWrapper`, and we use the binding to control the alert's visibility. If the binding is set to `true` and we aren't yet presenting any view controller, then we present the alert:

```swift
struct AlertWrapper<Content: View>: UIViewControllerRepresentable {
    @Binding var isPresented: Bool
    let content: Content
    
    init(isPresented: Binding<Bool>, @ViewBuilder content: () -> Content) {
        self._isPresented = isPresented
        self.content = content()
    }
    
    func makeUIViewController(context: UIViewControllerRepresentableContext<AlertWrapper>) -> UIHostingController<Content> {
        UIHostingController(rootView: content)
    }
    
    func updateUIViewController(_ uiViewController: UIHostingController<Content>, context: UIViewControllerRepresentableContext<AlertWrapper>) {
        uiViewController.rootView = content
        if isPresented && uiViewController.presentedViewController == nil {
            let vc = modalTextAlert(title: "Save Recording", placeholder: "Name", callback: { 
                print($0)
            })
            uiViewController.present(vc, animated: true)
        }
    }
}
```

16:20 In `RecordingView`, we create a new state variable, `isSaving`, to which we can bind the wrapper's `isPresented` property, and we set this variable to `true` in the stop button's action closure:

```swift
struct RecordingView: View {
    // ...
    @State private var isSaving: Bool = false
    // ...
    var body: some View {
        AlertWrapper(isPresented: $isSaving) {
            VStack(spacing: 20) {
                Text("Recording")
                Text(timeString(time))
                    .font(.title)
                Button("Stop") { self.isSaving = true }
                    .buttonStyle(PrimaryButtonStyle())
            }
            // ...
        }
    }
}
```

17:46 We run the app and start recording. When we stop the recording, the alert appears and we can enter a name. After tapping OK, the alert disappears and the name is printed to the console. After this, the alert is immediately presented again.

18:10 We fix the repeated presentation by setting `isPresented` to `false` in the alert's callback:

```swift
struct AlertWrapper<Content: View>: UIViewControllerRepresentable {
    @Binding var isPresented: Bool
    
    // ...
    
    func updateUIViewController(_ uiViewController: UIHostingController<Content>, context: UIViewControllerRepresentableContext<AlertWrapper>) {
        uiViewController.rootView = content
        if isPresented && uiViewController.presentedViewController == nil {
            let vc = modalTextAlert(title: "Save Recording", placeholder: "Name", callback: {
                self.isPresented = false
                print($0)
            })
            uiViewController.present(vc, animated: true)
        }
    }
}
```

## Alert Callback

18:19 The next step is to add a callback to the `AlertWrapper` so that we can pass on the result from the alert:

```swift
struct AlertWrapper<Content: View>: UIViewControllerRepresentable {
    @Binding var isPresented: Bool
    let callback: (String?) -> ()
    let content: Content
    
    init(isPresented: Binding<Bool>, callback: @escaping (String?) -> (), @ViewBuilder content: () -> Content) {
        self._isPresented = isPresented
        self.callback = callback
        self.content = content()
    }
    
    func makeUIViewController(context: UIViewControllerRepresentableContext<AlertWrapper>) -> UIHostingController<Content> {
        UIHostingController(rootView: content)
    }
    
    func updateUIViewController(_ uiViewController: UIHostingController<Content>, context: UIViewControllerRepresentableContext<AlertWrapper>) {
        uiViewController.rootView = content
        if isPresented && uiViewController.presentedViewController == nil {
            let vc = modalTextAlert(title: "Save Recording", placeholder: "Name", callback: { result in
                self.isPresented = false
                self.callback(result)
            })
            uiViewController.present(vc, animated: true)
        }
    }
}
```

20:24 In the place where we use the wrapper in `RecordingView`, we now call the `save` method with the alert's result:

```swift
struct RecordingView: View {
    // ...
    
    func save(name: String?) {
        recorder?.stop()
        if let n = name {
            recording.setName(n)
            folder.add(recording)
        } else {
            recording.deleted()
        }
        isPresented = false
    }

    var body: some View {
        AlertWrapper(isPresented: $isSaving, callback: { result in
            self.save(name: result)
        }) {
            // ...
        }
    }
}
```

## View Modifier

21:29 Let's quickly see how this would work if we wanted to use a view modifier instead of a view builder. First, we create a new struct that conforms to `ViewModifier` and that returns the wrapped view in an `AlertWrapper`:

```swift
struct TextAlertModifier: ViewModifier {
    @Binding var isPresented: Bool
    let callback: (String?) -> ()
    
    func body(content: Content) -> some View {
        AlertWrapper<Content>(isPresented: _isPresented, callback: callback, content: { content })
    }
}
```

23:17 In an extension on `View`, we write a helper method that applies the above view modifier:

```swift
extension View {
    func textAlert(isPresented: Binding<Bool>, callback: @escaping (String?) -> ()) -> some View {
        self.modifier(TextAlertModifier(isPresented: isPresented, callback: callback))
    }
}
```

On second thought, we could have just used the `AlertWrapper` in this helper method directly, without a separate `ViewModifier` type. But what we did works as well.

24:13 Finally, we can use a more standard syntax to add the `AlertWrapper` to the recording view — i.e. by applying the view modifier to the `VStack`:

```swift
struct RecordingView: View {
    // ...
    
    var body: some View {
        VStack(spacing: 20) {
            Text("Recording")
            Text(timeString(time))
                .font(.title)
            Button("Stop") { self.isSaving = true }
                .buttonStyle(PrimaryButtonStyle())
        }
        .padding()
        .onAppear {
            guard let s = self.folder.store, let url = s.fileURL(for: self.recording) else { return }
            self.recorder = Recorder(url: url) { time in
                self.time = time ?? 0
            }
        }
        .onDisappear {
            // TODO stop and delete
        }
        .textAlert(isPresented: $isSaving, callback: { self.save(name: $0) })
    }
}
```

## Looking Ahead

25:21 We could do some refactoring that would clean things up further: we could write a struct, `TextAlert`, that holds all parameters that the alert needs — the title, the text field's placeholder, and the button titles — and it could even provide some default values. From the player view, we could then pass that struct as a single value, via the view modifier, all the way to the `UIHostingController`, where we could replace the hardcoded alert title with a dynamic one.

26:01 Making `AlertWrapper` generic over its result type would be another improvement. This would allow us to use the same wrapper to present alerts with other result types — e.g. an alert with two text fields.

26:21 We'll skip these things for the time being, but there are some things we will definitely fix in this project. Most importantly, the audio player of `PlayerView` still needs to be created lazily.
