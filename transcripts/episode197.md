00:06 In this episode, we pick up where we left off in bringing the voice notes app from [_App Architecture_](https://www.objc.io/books/app-architecture/) to SwiftUI. When last week's episode ended, we were in the middle of building the recording sheet.

00:22 After the sheet pops up, we see the running time of a new recording. But we have no way to stop or, more importantly, to save the recording.

## Save the Recording

00:49 So we add a button labeled "Stop," and in its action, we call a method, `save`, which we will write next:

```swift
struct RecordingView: View {
    let folder: Folder
    private let recording = Recording(name: "", uuid: UUID())
    @State private var recorder: Recorder? = nil
    @State private var time: TimeInterval = 0
    
    var body: some View {
        VStack {
            Text("Recording")
                .font(.title)
            Text(timeString(time))
            Button("Stop") { self.save() }
        }
        .onAppear {
            guard let s = self.folder.store, let url = s.fileURL(for: self.recording) else { return }
            self.recorder = Recorder(url: url) { time in
                self.time = time ?? 0
            }
        }
    }
}
```

01:25 Within the `save` method, we would normally prompt the user to enter a name, but in the current version of SwiftUI, it's impossible to insert a text field in a SwiftUI alert. In a future episode, we'll work around this problem by using a UIKit alert instead. But for now, we skip the prompt and simulate its result by assigning a placeholder name to an optional string.

03:06 If we have a name value — i.e. if the optional is not `nil` — we assign it to the recording's name and we add the recording to our folder. Otherwise, we call `deleted` on the recording, which causes the audio file to be removed from the file system:

```swift
struct RecordingView: View {
    // ...
    func save() {
        recorder?.stop()
        let name: String? = "Recording \(Date())"
        if let n = name {
            recording.setName(n)
            folder.add(recording)
        } else {
            recording.deleted()
        }
    }
    // ...
}
```

03:56 Another thing we have to do when the stop button is tapped is dismiss the recording sheet. There's no API like `self.dismiss`, but we can pass on the Boolean binding that we use to present the sheet and set it to `false` in order to dismiss the sheet:

```swift
struct FolderList: View {
    // ...
    @State var presentsNewRecording = false
    var body: some View {
        List {
            // ...
        }
        // ...
        .sheet(isPresented: $presentsNewRecording) {
            RecordingView(folder: self.folder, isPresented: self.$presentsNewRecording)
        }
    }
}

struct RecordingView: View {
    let folder: Folder
    @Binding var isPresented: Bool
    // ...
    
    func save() {
        recorder?.stop()
        let name: String? = "Recording \(Date())"
        if let n = name {
            recording.setName(n)
            folder.add(recording)
        } else {
            recording.deleted()
        }
        isPresented = false
    }
    // ...
}
```

05:36 We run the app and we start a new recording. When we tap the stop button, the recording sheet goes away and we see the recording as a new item in the folder list.

## Styling

05:59 Let's work on the visual look of the interface. We add some spacing to the `VStack`, and we move the title font to the time label:

```swift
struct RecordingView: View {
    // ...
    var body: some View {
        VStack(spacing: 20) {
            Text("Recording")
            Text(timeString(time))
                .font(.title)
            Button("Stop") { self.save() }
        }
        // ...
    }
}
```

06:25 Next, we create a button style with an orange background and rounded corners, just like the buttons in the MVC version of the app have:

```swift
struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .padding()
            .frame(maxWidth: .infinity)
            .background(RoundedRectangle(cornerRadius: 5).fill(Color.orange))
            
    }
}
```

07:56 By setting the frame's maximum width to `.infinity`, the button takes the entire width of its proposed size.

08:42 Then we apply the style to the stop button:

```swift
struct RecordingView: View {
    // ...
    var body: some View {
        VStack(spacing: 20) {
            Text("Recording")
            Text(timeString(time))
                .font(.title)
            Button("Stop") { self.save() }
                .buttonStyle(PrimaryButtonStyle())
        }
        // ...
    }
}
```

09:12 Finally, we add some padding to the `VStack` so that the button doesn't touch the screen's edge, and we give the button label a white foreground color, which also works well in Dark Mode:

```swift
struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .padding()
            .frame(maxWidth: .infinity)
            .background(RoundedRectangle(cornerRadius: 5).fill(Color.orange))
            
    }
}
```

09:36 The recording sheet is in pretty good shape for now, but in the future, we should consider the fact that the sheet can be dismissed not only with the stop button, but also with a drag gesture. We write a comment to remind ourselves that the recording needs to be discarded if the user manually dismisses the sheet:

```swift
struct RecordingView: View {
    // ...
    var body: some View {
        VStack(spacing: 20) {
            // ...
        }
        .padding()
        .onAppear {
            // ...
        }
        .onDisappear {
            // TODO stop and delete
        }
    }
}
```

## Building the Player View UI

10:37 We can now create new recordings, but we can't yet play them back. So let's create a new view that can be opened by tapping a recording in the `FolderList` view:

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

struct PlayerView: View {
    let recording: Recording
    var body: some View {
        
    }
}
```

11:45 `PlayerView` holds a text field that lets the user edit the recording's name. We don't want to bind the text field to the recording's `name` property directly, because this would result in the object being updated with every key stroke. Instead, we want to update the recording once: when the user stops editing. So we create a state variable that serves as an intermediate binding:

```swift
struct PlayerView: View {
    let recording: Recording
    @State private var name: String = ""
    
    var body: some View {
        VStack {
            HStack {
                Text("Name")
                TextField("Name", text: $name)
            }
        }
    }
}
```

13:52 Below the text field, we add a slider and two time labels. One label is at the leading edge side of the slider and it shows zero seconds as a formatted timestamp, and the other label is at the trailing edge and it shows the recording's duration. Since we don't know the duration until the player has loaded the audio file, we use a placeholder value at first:

```swift
struct PlayerView: View {
    let recording: Recording
    @State private var name: String = ""
    
    var body: some View {
        VStack {
            HStack {
                Text("Name")
                TextField("Name", text: $name)
            }
            HStack {
                Text(timeString(0))
                Spacer()
                Text(timeString(300)) // TODO
            }
            Slider(/* ... */)
        }
    }
}
```

15:00 The slider itself needs a binding for its current value, for which we also use a placeholder:

```swift
struct PlayerView: View {
    let recording: Recording
    @State private var name: String = ""
    @State private var position: TimeInterval = 0
    
    var body: some View {
        VStack {
            HStack {
                Text("Name")
                TextField("Name", text: $name)
            }
            HStack {
                Text(timeString(0))
                Spacer()
                Text(timeString(300)) // TODO
            }
            Slider(value: $position, in: 0...300) // TODO
        }
    }
}
```

15:38 The last element we need is a button that controls the playback. This button's label will depend on the player's state, but we use a static label for now. We also add a spacer, which pushes the other children of the stack up to the top of the view:

```swift
struct PlayerView: View {
    // ...
    var body: some View {
        VStack {
            HStack {
                Text("Name")
                TextField("Name", text: $name)
            }
            HStack {
                Text(timeString(0))
                Spacer()
                Text(timeString(300)) // TODO
            }
            Slider(value: $player.time, in: 0...300) // TODO
            Button(playButtonTitle) { }
                .buttonStyle(PrimaryButtonStyle())
            Spacer()
        }
        .padding()
    }
}
```

16:36 The UI is shaping up nicely, but before we move on to making it work, we apply a text field style that gives the name text field a border in order to make it more recognizable as an input field:

```swift
struct PlayerView: View {
    // ...
    var body: some View {
        VStack {
            HStack {
                Text("Name")
                TextField("Name", text: $name)
                    .textFieldStyle(RounderBorderTextFieldStyle())
            }
            // ...
        }
        .padding()
    }
}
```

## Making the Player View Work

17:18 The recording's name isn't shown in the player view's text field yet. So we write an initializer that assigns the passed-in recording's name to the `name` state variable, but that doesn't seem to work:

```swift
struct PlayerView: View {
    let recording: Recording
    @State private var name: String = ""
    @State private var position: TimeInterval = 0
    
    init(recording: Recording) {
        self.recording = recording
        self.name = recording.name
    }
    // ...
}
```

17:55 We're not exactly sure why this doesn't work, but we can think of a solution if we more closely examine what the above assignment actually does: it updates the wrapped value of the `@State` property. The following is the exact same thing but without the syntactic sugar:

```swift
struct PlayerView: View {
    // ...
    init(recording: Recording) {
        self.recording = recording
        self._name.wrappedValue = recording.name
    }
    // ...
}
```

18:21 Instead of updating the wrapped value, we can initialize a new wrapper with the initial value we want:

```swift
struct PlayerView: View {
    // ...
    init(recording: Recording) {
        self.recording = recording
        self._name = State(initialValue: recording.name)
    }
    // ...
}
```

18:47 When the user finishes editing the text field, we have to update the recording's name. We can do this work in a closure, which we pass to the `onEditingChanged` parameter of the text field. This closure is called whenever the text field resigns as first responder — e.g. when the keyboard is dismissed or when the user navigates back out of the view:

```swift
struct PlayerView: View {
    let recording: Recording
    @State private var name: String = ""
    @State private var position: TimeInterval = 0
    
    init(recording: Recording) {
        self.recording = recording
        self._name = State(initialValue: recording.name)
    }
    
    var body: some View {
        VStack(spacing: 20) {
            HStack {
                Text("Name")
                TextField("Name", text: $name, onEditingChanged: { _ in
                    self.recording.setName(self.name)
                })
                    .textFieldStyle(RoundedBorderTextFieldStyle())
            }
            // ...
        }
        .padding()
    }
}
```

## Creating a Player

20:09 The next step is to create an audio player, and unlike with the `Recorder`, we will want to observe the `Player` instance. Making `Player` observable is useful for several reasons. For one, when we use the slider to scrub through the audio, we want to get feedback from the player that it works. Secondly, we want to be notified when the playback ends.

20:56 An observed object can't be optional, so this means we need to create the player instance when the view initializes instead of lazily creating it when the view appears:

```swift
struct PlayerView: View {
    let recording: Recording
    @State private var name: String = ""
    @State private var position: TimeInterval = 0
    @ObservedObject private var player: Player // TODO create lazily
        
    init(recording: Recording) {
        self.recording = recording
        self._name = State(initialValue: recording.name)
        self.player = Player(url: recording.fileURL!, update: { _ in  // todo force unwrap
        
        })!
    }
    // ...
}
```

21:52 The problem with creating the player in this way is that it gets created even if we never need to use it. And because we create a `PlayerView` as the destination for each recording, we also create a player for every recording in a folder. We definitely have to fix this by creating the player lazily, but we will do so later.

22:41 The next step is to modify `Player` so that it works nicely with SwiftUI. Instead of using a callback to receive the player's current time, we conform `Player` to `ObservableObject` and create a `time` property:

```swift
class Player: NSObject, AVAudioPlayerDelegate, ObservableObject {
    private var audioPlayer: AVAudioPlayer
    private var timer: Timer?
    
    var time: TimeInterval {
        
    }
    
    init?(url: URL) {
        // ...
    }
    // ...
}
```

23:52 And where we used to call the `update` callback — i.e. wherever the time variable is affected — we now call `objectWillChange.send`:

```swift
class Player: NSObject, AVAudioPlayerDelegate, ObservableObject {
    // ...
    
    func togglePlay() {
        self.objectWillChange.send()
        if audioPlayer.isPlaying {
            audioPlayer.pause()
            timer?.invalidate()
            timer = nil
        } else {
            audioPlayer.play()
            if let t = timer {
                t.invalidate()
            }
            timer = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in
                guard let s = self else { return }
                self?.objectWillChange.send()
            }
        }
    }
    
    func setProgress(_ time: TimeInterval) {
        self.objectWillChange.send()
        audioPlayer.currentTime = time
    }

    func audioPlayerDidFinishPlaying(_ pl: AVAudioPlayer, successfully flag: Bool) {
        self.objectWillChange.send()
        timer?.invalidate()
        timer = nil
    }
    
    // ...
}
```

25:07 We implement the `time` property by simply hooking it up to the audio player's `currentTime`:

```swift
class Player: NSObject, AVAudioPlayerDelegate, ObservableObject {
    private var audioPlayer: AVAudioPlayer
    // ...
    var time: TimeInterval {
        get { audioPlayer.currentTime }
        set { audioPlayer.currentTime = newValue }
    }
    // ...
}
```

25:51 In another version, we can make `time` into a `@Published` property so that subscribers get notified automatically if its value changes. That way, we no longer have to trigger the `objectWillChange` publisher everywhere.

27:08 Next, we update the initialization of the player in `PlayerView`:

```swift
struct PlayerView: View {
    // ...
    @ObservedObject private var player: Player // TODO create lazily
    
    init(recording: Recording) {
        self.recording = recording
        self._name = State(initialValue: recording.name)
        self.player = Player(url: recording.fileURL!)! // TODO
    }
    // ...
}
```

28:29 And now we can use the player's duration and time in our UI. Even though `time` is a normal `TimeInterval` property, we can easily create a `Binding<TimeInterval>` out of it — using the `$player.time` notation — because `player` is an observable object:

```swift
struct PlayerView: View {
    // ...
    @ObservedObject private var player: Player // TODO create lazily
    // ...
    var body: some View {
        VStack(spacing: 20) {
            // ...
            HStack {
                Text(timeString(0))
                Spacer()
                Text(timeString(player.duration))
            }
            Slider(value: $player.time, in: 0...player.duration)
            // ...
        }
        .padding()
    }
}
```

29:43 After we toggle the play state in the play button's action closure and we run the app, we see that the slider starts moving as the recording plays:

```swift
struct PlayerView: View {
    // ...
    var body: some View {
        VStack(spacing: 20) {
            // ...
            Button("Play") { self.player.togglePlay() }
                .buttonStyle(PrimaryButtonStyle())
            // ...
        }
    }
}
```

30:19 In the MVC version of this app, we update the label of the play button to indicate whether tapping it will play, pause, or resume the player. We can implement this logic in a computed property that returns a label based on various properties exposed by the player:

```swift
struct PlayerView: View {
    // ...
    
    var playButtonTitle: String {
        if player.isPlaying { return "Pause" }
        else if player.isPaused { return "Resume" }
        else { return "Play" }
    }
    
    var body: some View {
        VStack(spacing: 20) {
            // ...
            Button(playButtonTitle) { self.player.togglePlay() }
                .buttonStyle(PrimaryButtonStyle())
            // ...
        }
    }
}
```

## To Do

31:52 At this point, there's quite a bit of cleaning up left: we inserted some to-do list items, e.g. to lazily load the player and to stop force-unwrapping some optionals, and we still need to use an alert to set the name of a new recording. We will return to all these things in a future episode.
