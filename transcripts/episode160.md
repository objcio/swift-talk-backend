00:06 In this episode, we'll take a deeper look at loading data in our SwiftUI-based app. Previously, we misunderstood how `NavigationButton`s work — or `NavigationLink`s, as they have been known since Xcode 11 beta 3. Let's take a look at what went wrong.

00:33 The `CollectionDetails` view has a binding to a `Resource` that loads an image. Because this `Resource` starts loading on initialization, the collection's image gets loaded as soon as we construct the `CollectionDetails`. If we add a print statement in the `reload` method, we can see this in action:

```swift
final class Resource<A>: BindableObject {
    // ...
    
    func reload() {
        print(endpoint.request.url!)
        URLSession.shared.load(endpoint) { result in
            self.value = try? result.get()
        }
    }
}
```

01:21 When we launch the app and view the list of collections, we hope to see only the prints from loading the collections resource and loading the episodes resource. But immediately after the two expected prints, we see that all images for the collections' detail views are loaded as well. This happens because the destination of a `NavigationLink` is evaluated immediately instead of when we actually navigate to it.

## Lazy View

02:04 A partial solution would be to make the destination view lazy. To do this, we can write a wrapper that conforms to `View` and stores a view building function and that only executes the view builder when `body` is requested:

```swift
struct LazyView<V: View>: View {
    let build: () -> V
    
    init(_ build: @escaping @autoclosure () -> V) {
        self.build = build
    }
    
    var body: V {
        build()
    }
}
```

03:30 When we wrap the `CollectionDetails` view in a `LazyView`, the body is only constructed when SwiftUI needs it — which is proven by the fact that no image URL is printed until we navigate to a collection detail:

```swift
struct CollectionsList : View {
    let collections: [CollectionView]
    var body: some View {
        List {
            ForEach(collections) { coll in
                NavigationLink(destination: LazyView(CollectionDetails(collection: coll))) {
                    // ...
                }
            }
        }.navigationBarTitle(Text("Collections"))
    }
}
```

04:08 This solves the problem, but it's less than ideal having to wrap every destination view in a `LazyView`. It's easy to forget, and the whole approach feels a bit hacky; it would be better if we get the lazy behavior automatically.

## Lazy Loading

04:30 Let's look at a different solution. We remove the `LazyView` wrapper again, and we'll change how `Resource` itself works. Instead of calling `reload` within the initializer, we defer this action to the moment SwiftUI subscribes to the `Resource`.

05:05 We first make the `didChange` publisher private, and we rename it `subject`:

```swift
final class Resource<A>: BindableObject {
    private let subject = PassthroughSubject<A?, Never>()
    let endpoint: Endpoint<A>
    var value: A? {
        didSet {
            DispatchQueue.main.async {
                self.subject.send(self.value)
            }
        }
    }
    
    // ...
}

```

05:45 Then, we expose a different publisher to the outside. By calling `handleEvents` on the internal publisher `subject`, we get a new publisher, which we assign to `didChange`. The `handleEvents` method lets us pass in a closure that is executed when the upstream publisher (`subject`) receives a new subscription, and this is when we start loading the resource:

```swift
final class Resource<A>: BindableObject {
    var didChange: AnyPublisher<A?, Never> = Publishers.Empty().eraseToAnyPublisher()
    private let subject = PassthroughSubject<A?, Never>()
    // ...
    
    init(endpoint: Endpoint<A>) {
        self.endpoint = endpoint
        // todo only reload on the first subscriber
        self.didChange = subject.handleEvents(receiveSubscription: { [weak self] sub in
            self?.reload()
        }).eraseToAnyPublisher()
    }
    
    func reload() {
        print(endpoint.request.url!)
        URLSession.shared.load(endpoint) { result in
            self.value = try? result.get()
        }
    }
}
```

07:16 We first initialize `didChange` with an empty publisher to get around the problem of referencing `self` within the setup and assignment of the actual publisher.

07:41 We test the app and we see that the collections' images aren't loaded until we navigate to a collection detail view, just like with the first solution, but this time without having to wrap the collection detail view.

08:03 The `LazyView` wrapper assumes that SwiftUI only calls the `body` property (shortly) before it renders the view onscreen. This new approach solves the problem of eagerly loading resources more implicitly than `LazyView`, but it also makes an assumption: that SwiftUI doesn't subscribe to a view's bindings until it displays the view. Both of these behaviors are undocumented.

08:54 We've also tried loading the resource in the view's `onAppear` method, but that feels like it belongs in imperative programming and not in SwiftUI's declarative pattern.

## Images in a List

09:24 Let's see what it looks like to use our image resources in a `List`. For this, we're going to add a second tab in which we can display a list of all episodes, along with their poster images.

09:49 We first copy the `List` of episodes from the collection detail view into its own file:

```swift
import SwiftUI
import Model

struct AllEpisodes : View {
    let episodes: [EpisodeView]
    
    var body: some View {
        List {
            ForEach(episodes) { episode in
                VStack(alignment: .leading, spacing: 2) {
                    Text(episode.title)
                        .font(.headline)
                    Text(episode.durationAndDate)
                        .font(.subheadline)
                        .color(.gray)
                }
            }
        }.navigationBarTitle("All Episodes")
    }
}

#if DEBUG
struct AllEpisodes_Previews : PreviewProvider {
    static var previews: some View {
        AllEpisodes(episodes: sampleEpisodes)
    }
}
#endif
```

10:47 Then, in the `ContentView`, we move the `CollectionsList`'s navigation view into a `TabbedView`, and to this `TabbedView` we add a navigation view containing the `AllEpisodes` view. For both navigation views, we set a tab button title using the `tabItem` modifier, and we define a tag in order to make the tabs selectable:

```swift
struct ContentView : View {
    @ObjectBinding var store = sharedStore
    var body: some View {
        Group {
            if !store.loaded {
                Text("Loading...")
            } else {
                TabbedView {
                    NavigationView {
                        CollectionsList(collections: store.collections)
                    }.tabItem { Text("Collections" )}.tag(0)
                    NavigationView {
                        AllEpisodes(episodes: store.episodes)
                    }.tabItem { Text("All Episodes" )}.tag(1)
                }
            }
        }
    }
}
```

11:49 Running the app, we see that the list of all episodes shows up in the second tab.

12:02 Now we want to check how the lazily loading `Resource` behaves in this setup by adding poster images to all episode list items. For this, we pull the list item out to a separate view, and we give it a `Resource` for the poster image:

```swift
import SwiftUI
import Model
import TinyNetworking

struct EpisodeItem: View {
    let episode: EpisodeView
    @ObjectBinding var image: Resource<UIImage>
    
    init(_ episode: EpisodeView) {
        self.episode = episode
        self.image = Resource(endpoint: Endpoint(imageURL: episode.poster_url))
    }
    
    var body: some View {
        HStack {
            if image.value != nil {
                Image(uiImage: image.value!)
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                    .frame(width: 150)
            }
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

struct AllEpisodes : View {
    let episodes: [EpisodeView]
    
    var body: some View {
        List {
            ForEach(episodes) { episode in
                EpisodeItem(episode)
            }
        }.navigationBarTitle("All Episodes")
    }
}
```

14:38 Running this, we see the images show up in the list of all episodes when they're loaded. And judging by the prints in the console, only the images of the visible list items (plus a few extra list items) are loaded. When we scroll down, another batch of images gets loaded. This confirms that the lazy loading technique of the `Resource` also works for list items.

## To Do

15:26 This is already a big improvement compared to what we had before, but we're not done yet. As far as we know, SwiftUI can theoretically discard a view struct — e.g. our `CollectionDetails` view — and recreate it sometime later. And along with the struct, its contained `Resource` would be discarded and recreated too.

16:11 The `Resource` object is in charge of loading something over the network and then holding on to the resulting value. Ideally, we'd have some controller or model object that can hold on to `Resource` objects for us, because this would prevent both unnecessarily loading the same resource more than once and loading duplicate resources.
