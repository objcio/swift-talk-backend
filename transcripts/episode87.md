00:06 Last week we started adding a mini player to the voice recordings app from our [_App Architecture_](https://www.objc.io/books/app-architecture) book. We've updated our storyboard, and today we'll change our code and actually implement a single player that is shared by all play view controllers.

00:43 To be more precise, we're going to wrap the audio player, along with the selected recording, in another object. This wrapper will be the singleton that's shared by multiple view controllers.

01:06 This is a pretty common practice when working with MVC: we build a feature locally at first, but once we need it in two different places in our app, we have to push the functionality a level deeper. More specifically, up to this point, the player was owned by the play view controller, but now that we have two play view controllers, we need to pull out the player functionality and let the view controllers connect to it.

01:35 Another important point is that once we have a shared player instance that anyone can read from and write to, we also have to make sure to observe it, because another view controller could change the player we're presenting.

01:59 Our approach is to use a singleton for the shared player, but alternatively, we could inject the same player object into each view controller, as the two approaches are comparable in their implementations.

## Creating a Singleton

02:08 We create a `SharedPlayer` class and assign a static shared instance of itself. We then move the `audioPlayer` and `recording` properties from `PlayViewController` to `SharedPlayer`:

```swift
class SharedPlayer {
    static let shared = SharedPlayer()

    var audioPlayer: Player?
    var recording: Recording? {
        didSet {
            updateForChangedRecording()
        }
    }
}
```

02:40 In `didSet`, we still have a call to the view controller's update method. This is the method that mixes player and UI code, which we need to disentangle. We copy the method into the `SharedPlayer`, where we'll cut out all the UI code.

03:13 In the view controller, we write a new computed property for the selected recording, which simply forwards to the shared player's recording. This way, the interface of the view controller stays the same:

```swift
class PlayViewController: UIViewController, /*...*/ {
    // ...
    var recording: Recording? {
        get { return SharedPlayer.shared.recording }
        set { SharedPlayer.shared.recording = newValue }
    }
    // ...
}
```

03:48 We work our way through the `updateForChangedRecording` method, line by line, removing all UI code and replacing it with notifications to communicate with play view controllers:

```swift
class SharedPlayer {
    static let shared = SharedPlayer()
    
    var audioPlayer: Player?
    var recording: Recording? {
        didSet {
            if recording === oldValue { return }
            updateForChangedRecording()
        }
    }
	
    func updateForChangedRecording() {
        if let r = recording, let store = r.store {
            audioPlayer = Player(url: store.fileURL(for: r)) { [weak self] time in
                if let t = time {
                    // todo notification
                } else {
                    self?.recording = nil
                }
            }
            
            if let ap = audioPlayer {
                // todo notification
            } else {
                recording = nil
            }
        } else {
            audioPlayer = nil
            // todo notification
        }
    }
}
```

04:41 The code above is quite tricky, so let's examine each code path. The creation of a `Player` fails if the recording can't be loaded, in which case we set the recording back to `nil`. Additionally, something can go wrong after we start playing. This is handled by the player callback, which also resets our recording.

05:49 If the recording property itself is set to `nil`, it means the view controller wants to stop playing, so that's when we remove the player by setting it to `nil` as well. We remove the player at this point, because rather than reusing it, we'll create a new one for each recording.

06:21 Now we have to think about how we want to post notifications. There are a few pieces of information to send out: which recording we're dealing with (if any), the current play position, and the total duration. We could split this up into two notifications — one for the recording, and one for the play position — but for this example, it's simpler to combine everything into one notification, even if it means we send out more information than we need to.

07:26 We add a notification name:

```swift
extension Notification.Name {
    static let sharedPlayerChanged = Notification.Name(rawValue: "io.objc.sharedPlayerChanged")
}
```

07:58 For the payload of this notification, it's useful to combine the play position and duration into a struct:

```swift
class SharedPlayer {
    // ...
    struct PlayerState {
        var progress: TimeInterval
        var duration: TimeInterval
    }
    // ...
}
```

08:29 Every line where we planned to send a notification is also where we can update the current player state. We can combine the two by using a property observer that sends the notifications:

```swift
class SharedPlayer {
    // ...
    var state: PlayerState {
        didSet {
            NotificationCenter.default.post(name: .sharedPlayerChanged, object: self, userInfo: [
                "recording": recording as Any, 
                "state": state
                ])
        }
    }
    // ...
}
```

10:13 We could also wrap the user info dictionary, as we discussed in the first [Typed Notifications](https://talk.objc.io/episodes/S01E27-typed-notifications-part-1) episode, in order to work with a more type-safe interface.

10:30 In the update method, we now simply update the state, which triggers a notification to be sent. In the player callback, we update the state's progress with the player's current time. When the player is created, we set a new state with the player's duration. And finally, when there's no recording, we set a "zero" state:

```swift
class SharedPlayer {
    // ...
    func updateForChangedRecording() {
        if let r = recording, let store = r.store {
            audioPlayer = Player(url: store.fileURL(for: r)) { [weak self] time in
                if let t = time {
                    self?.state.progress = t
                } else {
                    self?.recording = nil
                }
            }
            
            if let ap = audioPlayer {
                state = PlayerState(progress: 0, duration: ap.duration)
            } else {
                recording = nil
            }
        } else {
            audioPlayer = nil
            state = PlayerState(progress: 0, duration: 0)
        }
    }
}
```

## Using the Shared Player

12:31 Back in the `PlayViewController`, we still have the old update method as well. We can use it, but we'll change its signature slightly so that we can pass in the information the method needs:

```swift
func updateForChangedRecording(_ recording: Recording?, state: SharedPlayer.PlayerState) {
    // ...
}
```

13:18 This method now has all the information necessary to update the UI. There are basically two situations: we either have a recording or we don't. We copy and modify the old code to work with the new method parameters:

```swift
func updateForChangedRecording(_ recording: Recording?, state: SharedPlayer.PlayerState) {
    if let r = recording {
        updateProgressDisplays(progress: state.progress, duration: state.duration)
        navigationItem.title = r.name
        nameTextField?.text = r.name
        activeItemElements?.isHidden = false
        noRecordingLabel?.isHidden = true
    } else {
        updateProgressDisplays(progress: 0, duration: 0)
        navigationItem.title = ""
        activeItemElements?.isHidden = true
        noRecordingLabel?.isHidden = false
    }
}
```

14:36 Now we have to fix some other issues. In the methods `updatePlayButton`, `setProgress`, and `play`, we have to use the shared player:

```swift
func updatePlayButton() {
    let audioPlayer = SharedPlayer.shared.audioPlayer
    if audioPlayer?.isPlaying == true {
        playButton?.setTitle(.pause, for: .normal)
    } else if audioPlayer?.isPaused == true {
        playButton?.setTitle(.resume, for: .normal)
    } else {
        playButton?.setTitle(.play, for: .normal)
    }
}

// ...

@IBAction func setProgress() {
    guard let s = progressSlider else { return }
    SharedPlayer.shared.audioPlayer?.setProgress(TimeInterval(s.value))
}

@IBAction func play() {
    SharedPlayer.shared.audioPlayer?.togglePlay()
    updatePlayButton()
}
```

15:29 We used to set the recording to `nil` in `viewDidDisappear`, because we wanted playback to stop when we popped the play view controller off the stack. This doesn't make sense anymore, since we have a persistent mini player, so we can delete the entire method.

## Initial State and Observing the Player

16:09 In `viewDidLoad`, we now have to pass the shared player's current recording and state into the update method:

```swift
updateForChangedRecording(SharedPlayer.shared.recording, state: SharedPlayer.shared.state)
```

16:45 This is where we make sure that the initial state of the view controller is matched up with the player's current state. And as we stated earlier, we also have to observe the player for changes:

```swift
NotificationCenter.default.addObserver(self, selector: #selector(playerChanged(notification:)), name: .sharedPlayerChanged, object: nil)
```

17:37 In the observer method, we verify that we receive the expected notification by getting the (optional) recording and player state from the user info dictionary:

```swift
@objc func playerChanged(notification: Notification) {
    guard let r = notification.userInfo?["recording"] as? Recording?,
        let s = notification.userInfo?["state"] as? SharedPlayer.PlayerState else {
            return
    }
    updateForChangedRecording(r, state: s)
}
```

19:28 The compiler complains about a missing initializer for `SharedPlayer`, but that's because we forgot to assign an initial value for the `state` property:

```swift
class SharedPlayer {
    // ...
    
    var state: PlayerState = PlayerState(progress: 0, duration: 0) {
        didSet {/*...*/}
    }
}
```

21:07 It's time to run the app and see if everything works! When we select a recording and then close the modal, we can see that the mini player also updates to show the correct duration. But if we hit play and then pause a few seconds later and then open the same recording modally, we notice the modal player has reset its progress to zero seconds.

21:35 This is actually a minor bug: when we open a recording, we send it to the `SharedPlayer`, which then calls its update method, which loads up a new audio player instance. But we shouldn't call the update method if we're setting the same recording as the one that's already playing:

```swift
class SharedPlayer {
    // ...
    var recording: Recording? {
        didSet {
            if recording === oldValue { return }
            updateForChangedRecording()
        }
    }
    // ...
}
```

## Conclusion

22:10 The modal play view controller and the mini play view controller now have a shared state. Similar to the single `Store` shared by multiple folder view controllers, the `SharedPlayer` keeps multiple play view controllers in sync:

![](https://d2sazdeahkz1yk.cloudfront.net/images/87-shared-player.jpg)

23:15 It's been tricky to correctly hook everything up, but based on our quick walkthrough, it seems to work. That said, we should probably put some tests in place before we can officially confirm the correctness of the code.

23:44 In the previous episode, we mentioned that implementing this update would look very different in another architectural pattern, like in the Elm version of this app. We'll give that a try in a future episode.
