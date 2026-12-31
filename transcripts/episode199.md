00:06 Today we'll improve the Recordings app that we've been porting to SwiftUI, and we'll do so by changing the way we create instances of `Player`, which is our audio player object. We currently create a player for every recording in a folder before the user even decides to play any recording. But `Player` is an expensive object, so we should only create it when the user navigates to the player view.

00:36 In the `FolderList` view, we create a `PlayerView` as the destination for each recording's navigation link. These player views each instantiate a `Player` upon initialization, which is too eager.

## Some Cleanup

01:04 Before we start fixing this behavior, we go through some smaller changes we've implemented since the last episode. First, we've added a symbol to each folder item to indicate whether the item is a folder or a recording:

```swift
extension Item {
    var symbolName: String {
        self is Folder ? "folder" : "waveform"
    }
}

struct FolderList: View {
    // ...
    var body: some View {
        List {
            ForEach(folder.contents) { item in
                NavigationLink(destination: item.destination) {
                    HStack {
                        Image(systemName: item.symbolName)
                            .frame(width: 20, alignment: .leading)
                        Text(item.name)
                    }
                }
            }
            // ...
        }
        // ...
    }
}
```

01:24 We've also used the text alert wrapper from last week to let the user enter a name for newly created folders:

```swift
struct FolderList: View {
    // ...
    @State var createFolder = false
    var body: some View {
        List {
            // ...
        }
        .textAlert(isPresented: $createFolder, title: "Create Folder", placeholder: "Name", callback: { name in
            guard let n = name else { return }
            self.folder.add(Folder(name: n, uuid: UUID()))
        })
        .navigationBarTitle("Recordings")
        .navigationBarItems(trailing: HStack {
            Button(action: {
                self.createFolder = true
            }, label: {
                Image(systemName: "folder.badge.plus")
            })
            // ...
        })
        // ...
    }
}
```

01:31 And we've removed the `TextAlert` type, which was a `ViewModifier` type that wrapped the passed-in view in an `AlertWrapper`. We got rid of the extra layer of abstraction and decided to create the `AlertWrapper` directly in the `textAlert` method:

```swift
extension View {
    func textAlert(isPresented: Binding<Bool>, title: String, placeholder: String = "", callback: @escaping (String?) -> ()) -> some View {
        AlertWrapper(isPresented: isPresented, title: title, placeholder: placeholder, callback: callback, content: self)
    }
}
```

## Lazy

01:59 To start fixing the eager `Player` creation, we add a print statement in the player's initializer. When we run the app, we see that two players get created — one for each of our two recordings. But no player should be created at this point at all.

02:52 We create a player in the initializer of `PlayerView` because the `@ObservedObject` property wrapper that holds the player doesn't allow optionals:

```swift
struct PlayerView: View {
    // ...
    @ObservedObject private var player: Player
    
    init?(recording: Recording) {
        self.recording = recording
        self._name = State(initialValue: recording.name)
        guard let u = recording.fileURL, let p = Player(url: u) else { return nil }
        self.player = p
    }
    // ...
}
```

03:38 Perhaps it will be possible in the future, but we can't observe an optional object today. However, we can work around this by writing a wrapper of observable objects, called `Lazy`, that's also observable itself:

```swift
final class Lazy<O: ObservableObject>: ObservableObject {
    init(_ build: @escaping () -> O) {

    }
}
```

04:39 The question is: when should this wrapper run the passed-in `build` function that creates the wrapped object? A technique we've previously used is to observe the observable object's publisher for new subscriptions. This works because the system subscribes to observable objects when it's presenting the view that holds those objects:

```swift
final class Lazy<O: ObservableObject>: ObservableObject {
    private var subject = PassthroughSubject<(), Never>()
    var value: O? = nil
    init(_ build: @escaping () -> O) {
        subject.handleEvents(receiveSubscription: { sub in
            self.value = build()
        })
    }
}
```

06:03 The result from calling `handleEvents` is a publisher that we expose to SwiftUI by storing it in the property called `objectWillChange`. We initialize the property with an `Empty` publisher at first, in order to make `Lazy` fully initialized so that we can refer to `self.subject` in our creation of the actual publisher:

```swift
final class Lazy<O: ObservableObject>: ObservableObject {
    var objectWillChange: AnyPublisher<(), Never> = Empty().eraseToAnyPublisher()
    private var subject = PassthroughSubject<(), Never>()
    var value: O? = nil
    init(_ build: @escaping () -> O) {
        objectWillChange = subject.handleEvents(receiveSubscription: { sub in
            self.value = build()
        }).eraseToAnyPublisher()
    }
}
```

07:36 In `PlayerView`, we move the creation of the player into the build function of the `Lazy` wrapper:

```swift
struct PlayerView: View {
    // ...
    @ObservedObject private var player: Lazy<Player>
    
    init?(recording: Recording) {
        self.recording = recording
        self._name = State(initialValue: recording.name)
        guard let u = recording.fileURL else { return nil }
        self.player = Lazy { Player(url: u)! } // todo deal with optional
    }
    // ...
}
```

08:26 Everywhere that we use the player in `PlayerView`, we now have to reach for the `Lazy` wrapper's `value`. In order to not have to force-unwrap the optional `value`, we make it an implicitly unwrapped optional:

```swift
final class Lazy<O: ObservableObject>: ObservableObject {
    // ...
    var value: O!
    // ...
}

struct PlayerView: View {
    // ...
    
    var playButtonTitle: String {
        if player.value.isPlaying { return "Pause" }
        else if player.value.isPaused { return "Resume" }
        else { return "Play" }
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
            HStack {
                Text(timeString(0))
                Spacer()
                Text(timeString(player.value.duration))
            }
            Slider(value: $player.value.time, in: 0...player.value.duration)
            Button(playButtonTitle) { self.player.value.togglePlay() }
                .buttonStyle(PrimaryButtonStyle())
            Spacer()
        }
        .padding()
    }
}
```

09:12 The code now compiles, but nothing seems to happen when we run the app and we play a recording. Or actually, the audio is playing, but the interface just isn't updating because `Lazy` doesn't emit change events from the player.

## Publishing Events

09:57 `Lazy` needs to reemit events from its wrapped object. By calling `sink` on the object's publisher, we make `Lazy` observe the object in order to trigger its own publisher:

```swift
final class Lazy<O: ObservableObject>: ObservableObject {
    var objectWillChange: AnyPublisher<(), Never> = Empty().eraseToAnyPublisher()
    var value: O!
    
    private var subject = PassthroughSubject<(), Never>()
    private var cancellable: Cancellable?
    
    init(_ build: @escaping () -> O) {
        self.objectWillChange = subject.handleEvents(receiveSubscription: { sub in
            self.value = build()
            self.cancellable = self.value.objectWillChange.sink { _ in
                self.subject.send()
            }
        }).eraseToAnyPublisher()
    }
}
```

11:24 Now the UI updates with changes, but our code seems rather complicated for just creating a value lazily and then subscribing to it. We can rewrite this by storing the `build` function and running it from the value's getter:

```swift
final class Lazy<O: ObservableObject>: ObservableObject {
    var value: O {
        buildValueIfNeeded()
        return _value!
    }
    
    private var _value: O?
    private var cancellable: Cancellable?
    private let build: () -> O
    
    init(_ build: @escaping () -> O) {
        self.build = build
    }
    
    func buildValueIfNeeded() {
        guard _value == nil else { return }
        _value = build()
        cancellable = _value!.objectWillChange.sink { _ in
            self.objectWillChange.send()
        }
    }
}
```

13:21 This way, we no longer need the `subject` property or the custom `objectWillChange`. Instead, we just call the default `objectWillChange` to forward events from the wrapped object.

14:02 But now there's a problem in `PlayerView`. For the slider, we create a `Binding` to the player's time property, but `Lazy.value` is currently defined as a read-only property, which doesn't work for `Binding`. To make the code compile, we add a temporary setter that throws a fatal error:

```swift
final class Lazy<O: ObservableObject>: ObservableObject {
    var value: O {
        get {
            buildValueIfNeeded()
            return _value!
        }
        set {
            fatalError()
        }
    }
    // ...
}
```

15:00 Before we take care of the setter, we can simplify `Lazy` even further. Instead of calling `sink` on the wrapped object's publisher in order to forward events, we can just expose the wrapped object's publisher itself:

```swift
final class Lazy<O: ObservableObject>: ObservableObject {
    var objectWillChange: O.ObjectWillChangePublisher {
        value.objectWillChange
    }
    var value: O {
        get {
            buildValueIfNeeded()
            return _value!
        }
        set {
            fatalError()
        }
    }
    
    private var _value: O?
    private let build: () -> O
    
    init(_ build: @escaping () -> O) {
        self.build = build
    }
    
    func buildValueIfNeeded() {
        guard _value == nil else { return }
        _value = build()
    }
}
```

15:57 `Lazy` now relies on the fact that SwiftUI only accesses `value` when the view appears onscreen. Before, when we used the subscription event to construct the value, we assumed that SwiftUI only subscribes to the observed object when the view becomes visible. Both of these things hold true in the current version of SwiftUI, but it's an important disclaimer to make.

16:48 We try running the app and we see that scrubbing the slider still hits the fatal error.

## Dynamic Member Lookup

17:04 Instead of adding a setter on `Lazy.value` to allow for bindings, we can take some inspiration from how property wrappers like `State` are implemented. These wrappers resort to dynamic member lookup in order to make properties of the wrapped type available on the wrapper.

17:50 For a `Lazy<Player>`, this would mean that a property like `isPlaying` becomes available on the `Lazy` wrapper directly. We make this work by implementing a generic subscript that uses a key path of the wrapped type, `O`:

```swift
subscript<Property>
```

18:42 In order to create a `Binding` to a property on the wrapped type, we need to provide access to a mutable property. By making the key path a `ReferenceWritableKeyPath`, we're allowed to mutate properties on the wrapped object without having to make the object itself mutable:

```swift
@dynamicMemberLookup
final class Lazy<O: ObservableObject>: ObservableObject {
    // ...
    
    subscript<Property>(dynamicMember kp: ReferenceWritableKeyPath<O, Property>) -> Property {
        get {
            value[keyPath: kp]
        }
        set {
            value[keyPath: kp] = newValue
        }
    }
}
```

20:11 In `PlayerView`, we can now omit the `value` and instead access player properties on the `Lazy` wrapper directly:

```swift
Slider(value: $player.time, in: 0...player.value.duration)
```

20:31 By implementing an additional subscript that uses a regular `KeyPath`, we can also expose read-only properties such as `duration` and `isPlaying`:

```swift
@dynamicMemberLookup
final class Lazy<O: ObservableObject>: ObservableObject {
    // ...
    
    subscript<Property>(dynamicMember kp: ReferenceWritableKeyPath<O, Property>) -> Property {
        get {
            value[keyPath: kp]
        }
        set {
            value[keyPath: kp] = newValue
        }
    }
    
    subscript<Property>(dynamicMember kp: KeyPath<O, Property>) -> Property {
        value[keyPath: kp]
    }
}
```

## Conclusion

21:52 We haven't completely hidden the fact that we're using `Lazy`, because we still need to write `value` when we call `togglePlay`. It'll probably be possible to solve this with dynamic member lookup in the future. 

22:12 It would also be nice if, instead of defining our property with a `Lazy<Player>` type, we could write a `LazyObservableObject` property wrapper. But writing that property wrapper still appears to be a little too complicated.

22:29 Even so, we've managed to put an end to creating a whole bunch of unneeded players. And thanks to dynamic member lookup, we're able to use the `Lazy` wrapper more or less invisibly, keeping our code as readable as it was before.
