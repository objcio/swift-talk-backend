00:06 Today we'll add a binding for the play position of [last week](https://talk.objc.io/episodes/S01E161-integrating-uikit-components)'s `Player` view so that we can store the user's progress in watching an episode and resume playback when they return to the same episode.

## Binding the Player's Position

00:35 The `Player` view already has a binding for its `isPlaying` state, so we'll now add a second one for the play position:

```swift
struct Player<Overlay: View>: UIViewControllerRepresentable {
    let url: URL
    @Binding var isPlaying: Bool
    @Binding var playPosition: TimeInterval
    let overlay: Overlay?
    
    // ...
}
```

01:00 We used KVO to update `isPlaying`, but we'll use a different API for `playPosition`: a periodic time observer. We set this observer up by defining the granularity of time updates we want to receive — in our case, one second:

```swift
player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 1, preferredTimescale: 1), queue: .main) { time in
    self.playPosition = pos
}
```

01:42 Just like with the KVO observer, we have to keep a strong reference to this time observer. For this, we add a property to our coordinator:

```swift
final class PlayerCoordinator<Overlay: View> {
    var observer: NSKeyValueObservation?
    var timeObserver: Any?
    var hostingViewController: UIHostingController<Overlay>?
}

struct Player<Overlay: View>: UIViewControllerRepresentable {
    // ...
    func makeUIViewController(context: UIViewControllerRepresentableContext<Player>) -> AVPlayerViewController {
        let player = AVPlayer(url: url)
        
        context.coordinator.observer = player.observe(\.rate, options: [.new]) { /*...*/ }
        
        context.coordinator.timeObserver = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 1, preferredTimescale: 1), queue: .main) { time in
            let pos = time.seconds
            self.playPosition = pos
            context.coordinator.lastObservedPosition = pos
        }
        // ...
    }
    // ...
}
```

02:42 We have to pass in a play position binding to the `Player`'s preview. We simply use a constant in order to make the code compile:

```swift
#if DEBUG
struct Player_Previews : PreviewProvider {
    static var previews: some View {
        Player(url: URL(string: "https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8")!, isPlaying: .constant(false), playPosition: .constant(0), overlay: Text("sample overlay"))
    }
}
#endif
```

02:57 Also, we still have to remove the time observer from the `AVPlayer` when the player view controller goes away. We can do so by implementing the protocol method `dismantleUIViewController` on our `Player` view:

```swift
struct Player<Overlay: View>: UIViewControllerRepresentable {
    // ...
    static func dismantleUIViewController(_ uiViewController: AVPlayerViewController, coordinator: PlayerCoordinator<Overlay?>) {
        if let o = coordinator.timeObserver {
            uiViewController.player?.removeTimeObserver(o)
        }
    }
}
```

03:42 In the `Episode` view, where we use `Player`, we bind the play position to a new property on our `PlayState` struct:

```swift
struct PlayState {
    // ...
    var position = TimeInterval(0)
}
```

```swift
struct Episode : View {
    // ...
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // ...
            Player(url: episode.mediaURL!, isPlaying: $playState.isPlaying, playPosition: $playState.position, overlay: overlay)
              .aspectRatio(16/9, contentMode: .fit)
            Slider(value: $progress.progress, from: 0, through: TimeInterval(episode.media_duration))
            Spacer()
        }.padding([.leading, .trailing])
    }
}
```

04:24 Finally, we demonstrate that the binding works by adding a `Slider`, the value of which we bind to the play position:

```swift
struct Episode : View {
    // ...
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // ...
            Player(url: episode.mediaURL!, isPlaying: $playState.isPlaying, playPosition: $playState.position, overlay: overlay)
              .aspectRatio(16/9, contentMode: .fit)
            Slider(value: $playState.position, from: 0, through: TimeInterval(episode.media_duration))
            Spacer()
        }.padding([.leading, .trailing])
    }
}
```

05:16 We run the app and play a public episode (this needs to be a public episode for now, because subscriber-only episodes provide a shorter preview video with a duration that doesn't match up with the value of `media_duration` that we used for the slider's range). As the video plays, we see the slider slowly moving forward.

05:46 If we scrub through the video using the player view controller's controls, we see our slider being updated to reflect the changing play position. But when we drag the slider, the video doesn't scrub, because we haven't yet implemented the binding in that direction. So the slider is set back to the current play position at the next call of the periodic time observer.

## Two-Way Binding

06:11 The `updateUIViewController` method is where we respond to changes in our bindings by applying them to the player view controller. So this is where we should update the play position with the value from the slider.

06:25 We ask the `AVPlayer` to `seek` to the play position stored in our binding:

```swift
struct Player<Overlay: View>: UIViewControllerRepresentable {
    // ...
    func updateUIViewController(_ uiViewController: AVPlayerViewController, context: UIViewControllerRepresentableContext<Player>) {
        uiViewController.player?.seek(to: CMTime(seconds: playPosition, preferredTimescale: 1))
        // ...
    }
```

But this doesn't work, because now the video no longer plays smoothly, instead stuttering for a few frames every second or so. And dragging the slider only works some of the time. Let's look at the process happening under the hood to understand what the problem is.

07:36 Every time the player's time observer calls us, we assign the player's current position to the `playPosition` property. This changes the view's state, which means the view has to be rerendered. SwiftUI then calls `updateUIViewPosition`, in which we update the player's position again.

So we've effectively created a loop: we observe the player's position, and when it changes, we update the player with the received value. Normally this loop could go unnoticed, but the updating of the player's position by calling `seek` happens asynchronously and thus introduces delays into the process.

08:22 We break out of this loop by checking whether or not the value stored in `playPosition` is the same position we received from the player. If it is, we should not update the player:

```swift
final class PlayerCoordinator<Overlay: View> {
    var observer: NSKeyValueObservation?
    var timeObserver: Any?
    var hostingViewController: UIHostingController<Overlay>?
    var lastObservedPosition: CMTime = CMTime(seconds: 0, preferredTimescale: 1)
}
```

```swift
struct Player<Overlay: View>: UIViewControllerRepresentable {
    // ...
    func makeUIViewController(context: UIViewControllerRepresentableContext<Player>) -> AVPlayerViewController {
        // ...
        context.coordinator.timeObserver = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 1, preferredTimescale: 1), queue: .main) { time in
            self.playPosition = time.seconds
            context.coordinator.lastObservedPosition = time
        }
        // ...
    }
    
    func updateUIViewController(_ uiViewController: AVPlayerViewController, context: UIViewControllerRepresentableContext<Player>) {
        let time = CMTime(seconds: playPosition, preferredTimescale: 1)
        if context.coordinator.lastObservedPosition != time {
            uiViewController.player?.seek(to: time)
        }
        // ...
    }
    // ...
}
```

09:57 Now when we use the slider to update the play position, we store a value that's different from what we received from the player, and so the player is updated with that value.

10:12 We try playing a video, but we don't yet see any big improvements, so we must still be doing something wrong. We add a print statement to our update code, which shouldn't be called as long as we don't touch the slider. But we do see prints in the console, which means `lastObservedPosition` and `playPosition` aren't equal to each other.

11:40 The problem lies in our conversion between `CMTime` and `TimeInterval`. We store the `playPosition` as a `TimeInterval`, but `lastObservedPosition` is a `CMTime`, and when we compare the two, we're comparing two differently rounded values. We get rid of the differences by storing the same `TimeInterval` to both properties:

```swift
final class PlayerCoordinator<Overlay: View> {
    var observer: NSKeyValueObservation?
    var timeObserver: Any?
    var hostingViewController: UIHostingController<Overlay>?
    var lastObservedPosition = TimeInterval(0)
}
```

```swift
struct Player<Overlay: View>: UIViewControllerRepresentable {
    // ...
    func makeUIViewController(context: UIViewControllerRepresentableContext<Player>) -> AVPlayerViewController {
        // ...
        context.coordinator.timeObserver = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 1, preferredTimescale: 1), queue: .main) { time in
            let pos = time.seconds
            self.playPosition = pos
            context.coordinator.lastObservedPosition = pos
        }
        // ...
    }
    
    func updateUIViewController(_ uiViewController: AVPlayerViewController, context: UIViewControllerRepresentableContext<Player>) {
        if context.coordinator.lastObservedPosition != playPosition {
            print("seeking")
            let time = CMTime(seconds: playPosition, preferredTimescale: 1)
            uiViewController.player?.seek(to: time)
        }
        // ...
    }
    // ...
}
```

13:25 Now the test line no longer gets printed to the console, which means we aren't unnecessarily updating the player. Only when we interact with the slider do we send the new play position to the player.

13:55 It makes sense that it takes some extra work to wrap async operations. And when writing any two-way binding, we have to pay attention to not get stuck in an update loop.

## Preparations for Storing Progress

14:13 We need to do a lot more work — such as implementing a login form and storing credentials in a session — before we can send the play position to the server. We'll do all of this in a next episode, but we can already prepare some of the work.

14:34 It would be good to have a separate `BindableObject` that knows about the episode and the play position and which can send out updates when the play position needs to be stored:

```swift
final class EpisodeProgress: BindableObject {
    let willChange = PassthroughSubject<(), Never>()
    
    let episode: EpisodeView
    var progress: TimeInterval {
        willSet {
            print(newValue)
            willChange.send()
        }
    }
    init(episode: EpisodeView, progress: TimeInterval) {
        self.episode = episode
        self.progress = progress
    }
}
```

16:09 Whenever we update `progress`, we call `willChange.send` (before Xcode 11 beta 4, the publisher property was called `didChange`).

16:26 In the `Episode` view, we use this new object — instead of `PlayState` — to store the play position:

```swift
struct PlayState {
    var isPlaying = false {
        didSet {
            if isPlaying { startedPlaying = true }
        }
    }
    var startedPlaying = false
}

struct Episode : View {
    let episode: EpisodeView
    @State var playState = PlayState()
    @ObjectBinding var image: Resource<UIImage>
    @ObjectBinding var progress: EpisodeProgress
    init(episode: EpisodeView) {
        // ...
        self.progress = EpisodeProgress(episode: episode, progress: 0) // todo real progress
    }
    
    // ...
    
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // ...
            Player(url: episode.mediaURL!, isPlaying: $playState.isPlaying, playPosition: $progress.progress, overlay: overlay)
              .aspectRatio(16/9, contentMode: .fit)
            Slider(value: $progress.progress, from: 0, through: TimeInterval(episode.media_duration))
            Spacer()
        }.padding([.leading, .trailing])
    }
}
```

17:50 We run the app and play a video, and we see the progress logged to the console every second, because that's the interval with which we set up the time observer.

18:14 In the future, we'll continue to make this work by throttling the updates to every 10 seconds and sending the progress to the server.
