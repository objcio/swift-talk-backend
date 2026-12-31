00:06 Today it's time to add the possibility of playing videos to our Swift Talk app. In building this feature, we'll integrate a UIKit component — `AVPlayerViewController` — into our SwiftUI app.

00:26 As a first step, we add an episode detail view that we can open both from the collection detail view and from the list of all episodes:

```swift
import SwiftUI
import Model

struct Episode : View {
    let episode: EpisodeView
    
    var body: some View {
        VStack(alignment: .leading) {
            Text(episode.title)
                .font(.largeTitle)
                .fontWeight(.bold)
                .lineLimit(nil)
            Text(episode.synopsis)
                .lineLimit(nil)
        }
    }
}

#if DEBUG
struct Episode_Previews : PreviewProvider {
    static var previews: some View {
        Episode(episode: sampleEpisodes[0])
    }
}
#endif
```

02:08 In the `AllEpisodes` view, we add a `NavigationLink` to each of the list items, with the new `Episode` view as its destination:

```swift
struct AllEpisodes : View {
    let episodes: [EpisodeView]
    
    var body: some View {
        List {
            ForEach(episodes) { episode in
                NavigationLink(destination: Episode(episode: episode)) {
                    EpisodeItem(episode)
                }
            }
        }.navigationBarTitle("All Episodes")
    }
}
```

02:54 And we do the same in `CollectionDetails`:

```swift
struct CollectionDetails : View {
    // ...
    var body: some View {
        VStack(alignment: .leading) {
            // ...
            List {
                ForEach(collectionEpisodes) { episode in
                    NavigationLink(destination: Episode(episode: episode)) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(episode.title)
                                .font(.headline)
                            Text(episode.durationAndDate)
                                .font(.subheadline)
                                .color(.gray)
                        }
                    }
                }
            }
        }
    }
}
```

03:25 When we navigate to an episode detail view in the app, we notice that the title label fails to span multiple lines even though we specified a `nil` line limit. This seems to be a bug in SwiftUI at the time of recording, so we won't spend any time on it. Instead, we'll shift our focus to building our video player.

## Player View

03:55 We create a new SwiftUI file for the player. Because we want to integrate an `AVPlayerViewController` into our view hierarchy, we remove the `body` property and replace the struct's `View` protocol with `UIViewControllerRepresentable`.

04:40 We add the two protocol stubs and, from the `makeUIViewController` method, we return an `AVPlayerViewController` with an `AVPlayer` inside of it:

```swift
import SwiftUI
import AVKit

struct Player: UIViewControllerRepresentable {
    let url: URL
   
    func makeUIViewController(context: UIViewControllerRepresentableContext<Player>) -> AVPlayerViewController {
        let player = AVPlayer(url: url)
        let playerVC = AVPlayerViewController()
        playerVC.player = player
        return playerVC
    }
    
    func updateUIViewController(_ uiViewController: AVPlayerViewController, context: UIViewControllerRepresentableContext<Player>) {
        
    }
}
```

05:29 For the preview of `Player`, we pass in a URL of a placeholder video:

```swift
#if DEBUG
struct Player_Previews : PreviewProvider {
    static var previews: some View {
        Player(url: URL(string: "https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8")!)
    }
}
#endif
```

05:55 After we include a `Player` in the episode detail view, we see the default system video player show up with the episode's video ready for playback:

```swift
struct Episode : View {
    // ...
    var body: some View {
        VStack(alignment: .leading) {
            Text(episode.title)
                .font(.largeTitle)
                .fontWeight(.bold)
                .lineLimit(nil)
            Text(episode.synopsis)
                .lineLimit(nil)
            Player(url: episode.mediaURL!)
              .aspectRatio(16/9, contentMode: .fit)
        }
    }
}
```

06:54 By default, the `AVPlayer` loads the first frame of the video and displays it underneath the controls before we start playing the video. But we have a custom poster image that we want to show instead. There are several ways to go about embedding this image.

07:27 The fastest way would be to load the poster image, use a `ZStack` to place the image over the video player, and then hide the image when the video starts playing. But we'd hide the player's controls under the image and we prefer not to create our own play button that might look different than the system controls that appear after we hide our overlay.

08:02 `AVPlayerViewController` can help us out here, because it supports custom overlays, which it places in between the video and the controls. But now we're faced with two challenges. The first one: when do we show our poster image? The player won't automatically show and hide an overlay, so we have to come up with a condition for displaying it ourselves. And second: we want to provide a SwiftUI view for the overlay, but `AVPlayerViewController` expects a `UIView`.

## Observing AVPlayer

08:43 Starting with the first task at hand, let's think about when to show the poster overlay. We want to show the poster before it has started playing, and once it plays, we'll never show it again. So, we need to know when the video is playing. It makes sense for `Player`, our SwiftUI view, to expose information about whether or not it's playing as a `@Binding` property:

```swift
struct Player: UIViewControllerRepresentable {
    let url: URL
    @Binding var isPlaying: Bool

    // ...
}
```

09:38 In order to assign a value to the `isPlaying` property, we use KVO to observe the `AVPlayer`:

```swift
let player = AVPlayer(url: url)
player.observe(\.rate, options: [.new]) { _, change in
    if let v = change.newValue, v > 0 {
        self.isPlaying = true
    } else {
        self.isPlaying = false
    }
}
```

11:02 Depending on personal preference, we could rewrite the above closure in such a way that there's only one assignment to `isPlaying` — even though it may be a bit harder to read the logic:

```swift
let player = AVPlayer(url: url)
player.observe(\.rate, options: [.new]) { _, change in
    self.isPlaying = (change.newValue ?? 0) > 0
}
```

11:25 We're not yet holding on to the KVO observation. And we can't store it in the view struct, because that might not stay around. But we do know that the `AVPlayerViewController` stays around, because it's kept alive by SwiftUI. We can make use of a custom coordinator in order to store the observation in the view controller.

By implementing the `makeCoordinator` method on `Player`, SwiftUI creates our coordinator and stores it in the context that gets passed to us in the two `UIViewControllerRepresentable` protocol methods. This context also stays around, along with the view controller:

```swift
final class PlayerCoordinator {
    var observer: NSKeyValueObservation?
}

struct Player: UIViewControllerRepresentable {
    let url: URL
    @Binding var isPlaying: Bool
    
    func makeCoordinator() -> PlayerCoordinator {
        return PlayerCoordinator()
    }
    
    func makeUIViewController(context: UIViewControllerRepresentableContext<Player>) -> AVPlayerViewController {
        let player = AVPlayer(url: url)
        context.coordinator.observer = player.observe(\.rate, options: [.new]) { _, change in
            self.isPlaying = (change.newValue ?? 0) > 0
        }

        // ...
    }

    
    func updateUIViewController(_ uiViewController: AVPlayerViewController, context: UIViewControllerRepresentableContext<Player>) {
        
    }
}
```

13:39 We could also make the binding work in the other direction, which would make it possible to control the `AVPlayer` by simply updating `isPlaying`. If we wanted to implement this, we'd have to update the play state in the `updateUIViewController` method. But because we don't need this functionality yet, we'll skip it for now.

13:56 In order to make the preview of `Player` work, we pass in a constant for the `isPlaying` binding:

```swift
#if DEBUG
struct Player_Previews : PreviewProvider {
    static var previews: some View {
        Player(url: URL(string: "https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8")!, isPlaying: .constant(false))
    }
}
#endif
```

14:18 And in the `Episode` view where we use `Player`, we add a `@State` variable to which we can bind the player's `isPlaying` property. We also add a temporary text label showing the current value of `isPlaying`, so that we can quickly see if the binding works:

```swift
struct Episode : View {
    let episode: EpisodeView
    @State var isPlaying = false

    var body: some View {
        VStack(alignment: .leading) {
            Text(episode.title)
                .font(.largeTitle)
                .fontWeight(.bold)
                .lineLimit(nil)
            Text(episode.synopsis)
                .lineLimit(nil)
            Player(url: episode.mediaURL!, isPlaying: $isPlaying)
              .aspectRatio(16/9, contentMode: .fit)
            Text(isPlaying ? "y" : "n")
        }
    }
}
```

## Showing an Overlay

16:06 The next step is to conditionally display the overlay view. Let's start with the call site: we'd like to simply pass an optional `View` to `Player`, which it will then use as an overlay. If we later pass in `nil` for the overlay argument, `Player` should remove the overlay from the view hierarchy:

```swift
Player(url: episode.mediaURL!, isPlaying: $isPlaying, overlay: Text("MY OVERLAY"))
    .aspectRatio(16/9, contentMode: .fit)
```

17:09 To allow any `View` (e.g. a `Text` or an `Image`) to be passed in for the overlay parameter, we add a generic type parameter to `Player`:

```swift
struct Player<Overlay: View>: UIViewControllerRepresentable {
    let url: URL
    @Binding var isPlaying: Bool
    let overlay: Overlay?

    // ...
}
```

17:32 Note that we've defined `overlay` as a `let` property. That's because we technically won't be mutating this property: each time we update the player's overlay parameter from the `Episode` view, an entirely new `Player` value is created.

17:48 Now that `Player` receives an overlay, it needs to add it to the view hierarchy. In order to add the passed-in SwiftUI `View` to the `UIView` of the `AVPlayerViewController`, we create a `UIHostingController`, and we add it as a child view controller.

We also add a new property to the `PlayerCoordinator`, and in this property we can store a reference to the overlay hosting controller:

```swift
final class PlayerCoordinator<Overlay: View> {
    var observer: NSKeyValueObservation?
    var hostingViewController: UIHostingController<Overlay>?
}

struct Player<Overlay: View>: UIViewControllerRepresentable {
    // ...
    
    func makeCoordinator() -> PlayerCoordinator<Overlay?> {
        return PlayerCoordinator()
    }
    
    func makeUIViewController(context: UIViewControllerRepresentableContext<Player>) -> AVPlayerViewController {
        let player = AVPlayer(url: url)
        context.coordinator.observer = player.observe(\.rate, options: [.new]) { _, change in
            self.isPlaying = (change.newValue ?? 0) > 0
        }
        
        let playerVC = AVPlayerViewController()
        playerVC.player = player
        
        let hostingVC = UIHostingController(rootView: overlay)
        playerVC.addChild(hostingVC)
        playerVC.contentOverlayView?.addSubview(hostingVC.view)
        hostingVC.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        hostingVC.didMove(toParent: playerVC)
        context.coordinator.hostingViewController = hostingVC
        
        return playerVC
    }

    // ...
}
```

19:59 Since `UIHostingController` is generic over the type of view it hosts, and since we're storing one of these controllers in the `PlayerCoordinator`, we have to make `PlayerCoordinator` generic as well. In the `makeCoordinator` function, we specify the generic type parameter to be `Overlay?`. This type is optional, so we can pass in `nil` in order to remove the overlay.

## Showing and Hiding the Overlay

21:28 Now we have a working overlay in our player, but it doesn't yet go away when we play the video; we still have to write the logic that determines whether or not we want to show the overlay. For this, we can add another state variable, `startedPlaying`. This starts out as `false` and we'll set it to `true` once `isPlaying` becomes `true`.

22:35 Unfortunately, we can't use the `didSet` property observer to update `startedPlaying` when `isPlaying` changes, because `didSet` doesn't get triggered for a `@State` property:

```swift
struct Episode : View {
    // ...
    @State var isPlaying = false {
        didSet {
            if isPlaying { startedPlaying = true } // doesn't work
        }
    }
    @State var startedPlaying = false
    // ...
}
```

22:58 Instead, we encapsulate the logic in a custom struct and use that struct as our state:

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
    let episode
    @State var playState = PlayState()
    
    var body: some View {
        VStack(alignment: .leading) {
            Text(episode.title)
                .font(.largeTitle)
                .fontWeight(.bold)
                .lineLimit(nil)
            Text(episode.synopsis)
                .lineLimit(nil)
            Player(url: episode.mediaURL!, isPlaying: $playState.isPlaying, overlay: playState.startedPlaying ? nil : Text("MY OVERLAY"))
              .aspectRatio(16/9, contentMode: .fit)
        }
    }
}
```

24:45 We won't yet see any changes if we run the app now, because we still have to update `AVPlayerViewController` with the overlay parameter: in the `updateUIViewController` method of `Player`, we get the hosting controller from the passed-in context, and if the `overlay` property is set, we set that as the hosting controller's root view. Otherwise — if `overlay` is `nil` — we hide the hosting controller's view:

```swift
struct Player<Overlay: View>: UIViewControllerRepresentable {
    let url: URL
    @Binding var isPlaying: Bool
    let overlay: Overlay?
    
    // ...
    
    func updateUIViewController(_ uiViewController: AVPlayerViewController, context: UIViewControllerRepresentableContext<Player>) {
        guard let hc = context.coordinator.hostingViewController else { return }
        if let p = overlay {
            hc.rootView = p
            hc.view.isHidden = false
        } else {
            hc.view.isHidden = true
        }
    }
}
```

27:22 The overlay now disappears when we start playing the video. Everything works as it should, so we can move on to loading the actual poster image and then replace the text placeholder with it.

27:59 We add a `Resource` property for loading the poster image to the `Episode` view, and we configure it in the initializer:

```swift
import TinyNetworking

struct Episode : View {
    let episode: EpisodeView
    @State var playState = PlayState()
    @ObjectBinding var image: Resource<UIImage>
    init(episode: EpisodeView) {
        self.episode = episode
        self.image = Resource(endpoint: Endpoint(imageURL: episode.poster_url))
    }

    // ...
}
```

28:51 We pull out a computed property, `overlay`, that returns an `Image` view if the poster image is loaded:

```swift
struct Episode : View {
    // ...
    var overlay: Image? {
        if let i = image.value, !playState.startedPlaying {
            return Image(uiImage: i)
        } else {
            return nil
        }
    }
    var body: some View {
        VStack(alignment: .leading) {
            Text(episode.title)
                .font(.largeTitle)
                .fontWeight(.bold)
                .lineLimit(nil)
            Text(episode.synopsis)
                .lineLimit(nil)
            Player(url: episode.mediaURL!, isPlaying: $playState.isPlaying, overlay: overlay)
              .aspectRatio(16/9, contentMode: .fit)
        }
    }
}
```

29:56 Without any modifiers, SwiftUI displays an image in its native size, so we need to make the image resizable and set its content mode to fit inside the available space. Because these modifiers change the result into a complex type, we wrap the view in an `AnyView` to erase the type:

```swift
struct Episode : View {
    // ...
    var overlay: AnyView? {
        if let i = image.value, !playState.startedPlaying {
            return AnyView(Image(uiImage: i).resizable().aspectRatio(contentMode: .fit))
        } else {
            return nil
        }
    }
    // ...
}
```

30:45 Now the image displays correctly, and the overlay works the way we want it to.

## Conclusion

30:57 We've now interfaced between SwiftUI and UIKit in various ways: we were first using a `UIViewController` inside the SwiftUI hierarchy, and then we injected a SwiftUI view into that view controller to be used as a `UIView`. 

On top of that, we're bridging between KVO and SwiftUI bindings. Another time, we can look at completing the binding in the other direction as well, where we'll update a UIKit component by setting a binding property.
