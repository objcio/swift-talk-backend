00:06 Today we'll add the ability to log in to our SwiftUI-based Swift Talk app. This will allow us to store a viewer's progress in watching an episode so that they can easily resume from the same point at a later time.

00:27 The plan is to add an account tab in which the user can log in using GitHub. After receiving the user's credentials back from GitHub, we store them in the keychain so that we can use them to make requests to store the play progress.

## Views and Authentication

00:46 We first add the new tab to `ContentView`:

```swift
struct ContentView : View {
    @ObjectBinding var store = sharedStore
    var body: some View {
        // ...
        TabbedView {
            NavigationView {
                CollectionsList(collections: store.collections)
            }.tabItem { Text("Collections" )}.tag(0)
            NavigationView {
                AllEpisodes(episodes: store.episodes)
            }.tabItem { Text("All Episodes" )}.tag(1)
            NavigationView {
                Account()
            }.tabItem { Text("Account") }.tag(2)
        }
        // ...
    }
}
```

01:21 Then we create the `Account` view, which at first contains a static form with a button for logging in:

```swift
struct Account: View {
    var body: some View {
        Form {
            Button(action: {
            }) {
                Text("Log In")
            }
        }.navigationBarTitle("Account")
    }
}
```

02:29 Now we have to make the login button functional. For this, we'll use Apple's [`ASWebAuthenticationSession`](https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession). This API opens a Safari browser window in which the user can log in and authorize our app. The authentication page opens in an actual Safari window that includes the browser's existing sessions and credentials, so the user may already be logged in without having to manually enter their information.

02:59 We'll use this API — without going into further detail, because we're simply following the documentation that everyone can look up — inside a wrapper function that can be found in the sample code. This function asks for a window and a callback, and in the latter, we receive the user's credentials after authorization.

## EnvironmentKey

03:51 The question is: how do we get ahold of the window from this view? In SwiftUI, we can't directly access the window that contains this view, so we have to somehow pass it in to the struct ourselves. And we don't want to store the app's window in a singleton, because there could be multiple windows at some point. 

04:13 The alternative is to use dependency injection. We don't want to inject the window as an `EnvironmentObject`, because then we'd have to conform `UIWindow` to `ObservableObject`. Instead, we'll add a dynamic `Environment` property for a window, which we can access from any view in the view hierarchy without having to first pass the window all the way down to that view.

04:55 We begin by creating a type that serves as the key that uniquely identifies the window property in the `Environment`. The `EnvironmentKey` protocol's single requirement is a static `defaultValue` property of the type of value that this key is associated with — in this case, that type is `UIWindow?`:

```swift
struct WindowKey: EnvironmentKey {
    static let defaultValue: UIWindow? = nil
}
```

05:35 Next, we write an extension of `EnvironmentValues`, in which we add a computed property that accesses the `UIWindow` value in the environment using the above key:

```swift
extension EnvironmentValues {
    var window: UIWindow? {
        get {
            self[WindowKey.self]
        }
        set {
            self[WindowKey.self] = newValue
        }
    }
}
```

06:20 This computed property gives us the ability to refer to the environment's window using a key path — and we leave off the type declaration:

```swift
struct Account: View {
    @Environment(\.window) var window
    // ...
}
```

06:44 We can now simply use the `self.window` property in the view's body. Here, we force-unwrap the value, which causes a crash unless we actually add a window to the environment:

```swift
struct Account: View {
    @Environment(\.window) var window
    var body: some View {
        Form {
            Button(action: {
                getAuthToken(window: self.window!, onComplete: { result in
                    
                })
            }) {
                Text("Log In")
            }
        }
        .navigationBarTitle("Account")
    }
}
```

07:06 In the scene delegate, we provide the window value to the environment:

```swift
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?


    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let windowScene = scene as? UIWindowScene {
            let window = UIWindow(windowScene: windowScene)
            let contentView = ContentView().environment(\.window, window)
            window.rootViewController = UIHostingController(rootView: contentView)
            self.window = window
            window.makeKeyAndVisible()
        }
    }

}
```

07:33 Now when we run the app and we tap the login button, both an alert and an authentication page are presented by the `ASWebAuthenticationSession` framework. Because we previously logged in during testing this project, the authentication page gets dismissed immediately. At this point, our callback gets called, which we can demonstrate by printing something to the console:

```swift
struct Account: View {
    @Environment(\.window) var window
    var body: some View {
        Form {
            Button(action: {
                getAuthToken(window: self.window!, onComplete: { result in
                    switch result {
                    case let .failure(e): print(e)
                    case let .success(info): print("SUCCESS") // this prints
                    }
                })
            }) {
                Text("Log In")
            }
        }
        .navigationBarTitle("Account")
    }
}
```

## Storing Credentials

08:46 The next step is to store the received credentials in order to prevent the user from having to log in each time they launch the app. There are two pieces of information — a session ID, and a CSRF token that our backend expects for POST requests — and we'll store them both in the keychain.

09:23 This storing will be handled by a `Session` class — this is a class because we want to include a `shared` singleton:

```swift
final class Session {
    static let shared = Session()
}
```

10:04 Earlier, we wrote a property wrapper around a keychain item, and we imported this wrapper into our project as a package. So now we can create a `KeychainItem` for each of the two credentials:

```swift
import KeychainItem

final class Session {
    @KeychainItem(account: "sessionId") private var sessionId
    @KeychainItem(account: "csrf") private var csrf

    static let shared = Session()
}
```

11:26 The two individual keychain items remain private, and we expose an optional tuple containing both values. This approach leverages the type system to eliminate junk states, in which only one of the two values would be present:

```swift
final class Session {
    @KeychainItem(account: "sessionId") private var sessionId
    @KeychainItem(account: "csrf") private var csrf

    var credentials: (sessionId: String, csrf: String)? {
        get {
            guard let s = sessionId, let c = csrf else { return nil }
            return (s, c)
        }
        set {
            sessionId = newValue?.sessionId
            csrf = newValue?.csrf
        }
    }

    static let shared = Session()
}
```

12:41 In the `Account` view, we store the received credentials in the shared session:

```swift
struct Account: View {
    @Environment(\.window) var window
    var body: some View {
        Form {
            Button(action: {
                getAuthToken(window: self.window!, onComplete: { result in
                    switch result {
                    case let .failure(e): print(e) // todo
                    case let .success(info):
                        Session.shared.credentials = info
                    }
                })
            }) {
                Text("Log In")
            }
        }.navigationBarTitle("Account")
    }
}
```

13:16 The problem is that this mutation doesn't invalidate the view, because `Session` doesn't yet partake in SwiftUI's state management. So instead of calling out to `Session.shared` directly, we add an `ObjectBinding` property to the view and assign the shared session to this property:

```swift
struct Account: View {
    @Environment(\.window) var window
    @ObjectBinding var session = Session.shared
    var body: some View {
        Form {
            Button(action: {
                getAuthToken(window: self.window!, onComplete: { result in
                    switch result {
                    case let .failure(e): print(e) // todo
                    case let .success(info):
                        self.session.credentials = info
                    }
                })
            }) {
                Text("Log In")
            }
        }.navigationBarTitle("Account")
    }
}
```

13:59 In order to use a `Session` as an `ObjectBinding`, we have to conform `Session` to `BindableObject`:

```swift
import SwiftUI
import Combine

final class Session: BindableObject {
    // ...
    let willChange = PassthroughSubject<(), Never>()
    
    var credentials: (sessionId: String, csrf: String)? {
        get {
            // ...
        }
        set {
            willChange.send()
            sessionId = newValue?.sessionId
            csrf = newValue?.csrf
        }
    }
    // ...
}
```

14:46 Back in the view, we can now differentiate between the logged-in and logged-out states: only if the session's credentials are `nil` do we show the login button. Otherwise, the user is logged in and we show a logout button that sets `credentials` back to `nil`:

```swift
struct Account: View {
    @Environment(\.window) var window
    @ObjectBinding var session = Session.shared
    var body: some View {
        Form {
            if session.credentials == nil {
                Button(action: {
                    getAuthToken(window: self.window!, onComplete: { result in
                        switch result {
                        case let .failure(e): print(e) // todo
                        case let .success(info):
                            self.session.credentials = info
                        }
                    })
                }) {
                    Text("Log In")
                }
            } else {
                Button(action: { self.session.credentials = nil }) {
                    Text("Log Out")
                }
            }
        }.navigationBarTitle("Account")
    }
}
```

15:47 Running the app, we immediately see the logout button because we've already stored the same credentials to our keychain during testing, but if this weren't the case, we'd see the login button first. And when we tap Log Out, we see the form to log back in.

## Modifying the Progress Observer

16:01 We were building the authentication in order to submit the viewer's progress to the server. Last time, we prepared the `EpisodeProgress` class in such a way that it prints the received progress updates to the console, but we want to refine this behavior before we actually post the value to the server.

16:37 By subscribing to our own `willChange` publisher and calling a couple of modifiers, we can easily specify some extra conditions. The first modifier throttles the updates so that they occur no more than once every 10 seconds, and the second modifier ignores any updates with the same repeated value:

```swift
willChange
    .throttle(for: 10, scheduler: RunLoop.main, latest: true)
    .removeDuplicates()
    .sink { time in
        print("Send to network \(time) \(episode.id)")
    }
```

18:04 To make this work, `willChange` needs to send out `TimeInterval` values instead of sending out `Void`:

```swift
final class EpisodeProgress: BindableObject {
    let willChange = PassthroughSubject<TimeInterval, Never>()
    let episode: EpisodeView
    var progress: TimeInterval {
        willSet {
            willChange.send(newValue)
        }
    }
    init(episode: EpisodeView, progress: TimeInterval) {
        // ...
    }
}
```

18:37 Finally, we have to hold on to the new observer returned from the `sink` call:

```swift
final class EpisodeProgress: BindableObject {
    let willChange = PassthroughSubject<TimeInterval, Never>()
    let sink: Subscribers.Sink<TimeInterval, Never>
    let episode: EpisodeView
    var progress: TimeInterval {
        willSet {
            willChange.send(newValue)
        }
    }
    init(episode: EpisodeView, progress: TimeInterval) {
        self.episode = episode
        self.progress = progress
        sink = willChange
            .throttle(for: 10, scheduler: RunLoop.main, latest: true)
            .removeDuplicates()
            .sink { time in
                print("Send to network \(time) \(episode.id)")
        }
    }
}
```

19:07 We run the app and play an episode, and we see that we get a print every 10 seconds. We're now ready to post these updates to our server by constructing an `Endpoint`, setting its headers and its body data, and handing it off to `URLSession`. We've seen these steps a few times already, so we'll do this work after the episode in preparation of the next one.
