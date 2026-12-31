00:06 Today we'll continue working on the Swift Talk app. We want to display a list of episodes that belong to a collection, so we have to find out how we can get access to the episode data from a collection detail view.

## Image Endpoints

00:38 But before we get to that, we first want to refactor the code that loads the artwork image of the collection detail view. We want to pull this code out of the view in order to make it reusable.

01:03 In the `CollectionDetails` view, we constructed an endpoint that turns remote data into a `UIImage?`. Instead of having this code in the view's initializer, we move it into a custom initializer of `Endpoint`:

```swift
extension Endpoint where A == UIImage {
    init(imageURL url: URL) {
        self.init(.get, url: url, expectedStatusCode: expected200to300) { data in
            guard let d = data, let i = UIImage(data: d) else {
                return .failure(ImageError())
            }
            return .success(i)
        }
    }
}
```

02:23 And back in the view, we call the new initializer with the artwork's URL:

```swift
struct CollectionDetails : View {
    let collection: CollectionView
    @ObjectBinding var image: Resource<UIImage>
    init(collection: CollectionView) {
        self.collection = collection
        self.image = Resource(endpoint: Endpoint(imageURL: collection.artwork.png))
    }
    var body: some View {
        // ...
    }
}
```

02:44 That's much better: now the same code can be used to load any remote image.

## Loading Episodes

03:00 Next, let's look at loading in the episodes. We first add a property on `CollectionDetails` that can hold an array of `EpisodeView`. And we start out with an empty array of episodes, just so we can get the rest of the view to work:

```swift
struct CollectionDetails : View {
    let collection: CollectionView
    let episodes: [EpisodeView] = []
    // ...
}
```

03:21 To reiterate: the name `EpisodeView` incorrectly suggests that it's a SwiftUI "view," but it's actually a JSON view of the data on our server. We're using code that's shared between the app and the server, and this has resulted in unfortunate naming in the context of the app.

03:34 To display the collection's episodes, we append a `List` of episode titles to the `VStack` that already holds the collection's title, artwork, and description:

```swift
struct CollectionDetails : View {
    // ...
    var body: some View {
        VStack {
            Text(collection.title)
                .font(.largeTitle)
                .lineLimit(nil)
            if image.value != nil {
                Image(uiImage: image.value!)
                    .resizable()
                    .aspectRatio(contentMode: .fit)
            }
            Text(collection.description)
                .lineLimit(nil)
            List {
                ForEach(episodes) { episode in
                    Text(episode.title)
                }
            }
        }
    }
}
```

03:59 This doesn't yet compile, because the `EpisodeView` type isn't identifiable, but `ForEach` requires it to be. So we add conformance by defining the `id` property:

```swift
extension EpisodeView: Identifiable {
    public var id: Int { number }
}
```

04:44 Now the code compiles and we have an empty list below the collection's description. In order to fill this list with episodes, we'll pass them in from the outside:

```swift
struct CollectionDetails : View {
    let collection: CollectionView
    let episodes: [EpisodeView] = []
    @ObjectBinding var image: Resource<UIImage>
    init(collection: CollectionView, episodes: [EpisodeView]) {
        self.collection = collection
        self.episodes = episodes
        // ...
    }
    var body: some View {
        // ...
    }
}

#if DEBUG
struct CollectionDetails_Previews : PreviewProvider {
    static var previews: some View {
        CollectionDetails(collection: sampleCollections[1], episodes: sampleEpisodes)
    }
}
#endif
```

05:49 Next, we define both the remote endpoint from which we can load all episodes and a sample array of static data:

```swift
let allCollections = Endpoint<[CollectionView]>(json: .get, url: URL(string: "https://talk.objc.io/collections.json")!)
let allEpisodes = Endpoint<[EpisodeView]>(json: .get, url: URL(string: "https://talk.objc.io/episodes.json")!)

let sampleCollections: [CollectionView] = sample(name: "collections")
let sampleEpisodes: [EpisodeView] = sample(name: "episodes")
```

06:32 In the `CollectionsList` view, we have to pass an array of episodes into the collection detail view. Like before, we first use an empty array to make the code compile. After doing so, we can already see the static list of episodes in the `CollectionDetails` preview:

```swift
struct CollectionsList : View {
    let collections: [CollectionView]
    var body: some View {
        List {
            ForEach(collections) { coll in
                NavigationButton(destination: CollectionDetails(collection: coll, episodes: [])) {
                    VStack(alignment: .leading) {
                        Text(coll.title)
                        Text("\(coll.episodes_count) episodes ᐧ \(TimeInterval(coll.total_duration).hoursAndMinutes)").font(.caption).color(.gray)
                    }
                }
            }
        }.navigationBarTitle(Text("Collections"))
    }
}
```

06:52 The `CollectionDetails` view asks for an array of episodes to be passed into it, so we need to pass the episodes all the way down the hierarchy from the point where we load the episodes in the first place — most probably the root view, `ContentView`.

07:26 That means we need an array of all episodes in the `CollectionsList` so that we can pass them on to the `CollectionDetails` view. And we only want to pass in the episodes that belong to a given collection, so we filter out the episodes with a `collection` property that doesn't match the current collection's `id`:

```swift
struct CollectionsList : View {
    let collections: [CollectionView]
    let episodes: [EpisodeView]
    var body: some View {
        List {
            ForEach(collections) { coll in
                NavigationButton(destination: CollectionDetails(collection: coll, episodes: episodes.filter { $0.collection == coll.id })) {
                    // ...
                }
            }
        }.navigationBarTitle(Text("Collections"))
    }
}
```

08:23 For the preview of `CollectionsList`, we pass in the sample episodes that we've loaded from disk:

```swift
#if DEBUG
struct CollectionsList_Previews : PreviewProvider {
    static var previews: some View {
        NavigationView {
            CollectionsList(collections: sampleCollections, episodes: sampleEpisodes)
        }
    }
}
#endif
```

08:32 And in the `ContentView`, we load the episodes from the server:

```swift
struct ContentView : View {
    @ObjectBinding var collections = Resource(endpoint: allCollections)
    @ObjectBinding var episodes = Resource(endpoint: allEpisodes)
    var body: some View {
        Group {
            if collections.value == nil || episodes.value == nil {
                Text("Loading...")
            } else {
                NavigationView {
                    CollectionsList(collections: collections.value!, episodes: episodes.value!)
                }
            }
        }
    }
}
```

09:19 Then we can build again, and when we navigate to a collection, we see the episodes that belong to that collection.

## Global Resources

09:39 Even though it works, it can be quite tedious to pass data around to all the places we need it — and we're only working on a relatively small example app. This gets worse should we add the possibility to go to an episode and, from there, open another collection or a related episode. Then we'd need to pass in even more data.

10:08 There are a few alternative approaches, and the simplest one we can explore is pulling the resources out to global variables:

```swift
let sharedCollections = Resource(endpoint: allCollections)
let sharedEpisodes = Resource(endpoint: allEpisodes)
```

10:47 Then, in `ContentView`, we assign the shared collections resource to the local binding. And we no longer need the episodes resource here directly:

```swift
struct ContentView : View {
    @ObjectBinding var collections = sharedCollections
    var body: some View {
        Group {
            if collections.value == nil {
                Text("Loading...")
            } else {
                NavigationView {
                    CollectionsList(collections: collections.value!)
                }
            }
        }
    }
}
```

11:19 We also remove the episodes property from the `CollectionsList`, because it was only needed to pass the episodes on to the `CollectionDetails` view. Now, `CollectionDetails` only takes a collection as its identity, and from that, it can reconstruct the episodes it needs.

11:58 In `CollectionDetails`, we create an object binding from the shared episodes resource. This causes the view to subscribe to that shared resource. We also add a computed property that filters the episodes:

```swift
struct CollectionDetails : View {
    let collection: CollectionView
    @ObjectBinding var episodes = sharedEpisodes
    // ...
    var collectionEpisodes: [EpisodeView] {
        return episodes.value?.filter { $0.collection == collection.id } ?? []
    }
    // ...
    var body: some View {
        VStack {
            // ...
            List {
                ForEach(collectionEpisodes) { episode in
                    Text(episode.title)
                }
            }
        }
    }
}

#if DEBUG
struct CollectionDetails_Previews : PreviewProvider {
    static var previews: some View {
        CollectionDetails(collection: sampleCollections[1])
    }
}
#endif
```

14:32 It would be better to move the filtering of the episodes to the model layer instead of doing it directly in the view. We can look at this later.

## Shared Store

14:54 Instead of having a global variable for each of the shared resources, we can bundle them up in a single, shared store. Typically, an app doesn't just depend on one or two endpoints, but rather on a whole range of resources, and we don't want to have all these bits and pieces scattered all over the place. So the `Store` class can be the central place for loading and managing all data.

15:37 In our model file, we move the two shared resources into the `Store` class:

```swift
final class Store: BindableObject {
    let sharedCollections = Resource(endpoint: allCollections)
    let sharedEpisodes = Resource(endpoint: allEpisodes)
}
```

15:57 We want to be able to bind our view to an instance of the `Store`, so we need to conform the class to `BindableObject`. This involves declaring a publisher that sends out changes. We can start out with the most commonly used publisher — `PassthroughSubject` — which is generic over the type of change it emits and over its failure type. We use `Void` for the change type, and the failure type must be `Never` in order to use `Store` for view binding:

```swift
import Combine

final class Store: BindableObject {
    let didChange: PassthroughSubject<(), Never>
    let sharedCollections = Resource(endpoint: allCollections)
    let sharedEpisodes = Resource(endpoint: allEpisodes)
}
```

17:14 Now we need to combine the publishers of the two resources into the `Store`'s publisher. We do so by zipping the `didChange` properties of the two resources:

```swift
sharedCollections.didChange.zip(sharedEpisodes.didChange)
```

17:57 This zip operation returns a rather complicated new type. We can map the emitted value to `Void` so that it matches up with the change type of the `PassthroughSubject`:

```swift
sharedCollections.didChange.zip(sharedEpisodes.didChange).map { _ in () }
```

18:16 We could then forward changes from the zipped streams by subscribing to the combined publisher and calling `send` on the `Store`'s publisher whenever we receive an update:

```swift
let subscription = sharedCollections.didChange.zip(sharedEpisodes.didChange).map { _ in () }.sink {
    self.didChange.send()
}
```

18:35 This is getting a little messy, and there's a much easier way of forwarding changes from both resources — we can simply assign the result from zipping the two streams to the `Store`'s publisher:

```swift
import Combine

final class Store: BindableObject {
    let didChange: AnyPublisher<([CollectionView]?, [EpisodeView]?), Never>
    let sharedCollections = Resource(endpoint: allCollections)
    let sharedEpisodes = Resource(endpoint: allEpisodes)

    init() {
        didChange = sharedCollections.didChange.zip(sharedEpisodes.didChange).eraseToAnyPublisher()
    }
}
```

We call `eraseToAnyPublisher` to simplify the return type of the zip operation, and we adopt that type for our `didChange` property.

## Using a Shared Store

19:40 Now we create a shared `Store` instance that can be used in the views:

```swift
let sharedStore = Store()
```

20:09 From the views, we need to check if we're in the loading state. Instead of asking the store if specific resources are loaded, we define a Boolean that returns `true` if the store is done loading entirely. We also add a computed property for each of the two resources. This returns either a loaded value or, if the resource isn't done loading, an empty array:

```swift
final class Store: BindableObject {
    let didChange: AnyPublisher<([CollectionView]?, [EpisodeView]?), Never>
    let sharedCollections = Resource(endpoint: allCollections)
    let sharedEpisodes = Resource(endpoint: allEpisodes)
    
    init() {
        didChange = sharedCollections.didChange.zip(sharedEpisodes.didChange).eraseToAnyPublisher()
    }
    
    var loaded: Bool {
        sharedCollections.value != nil && sharedEpisodes.value != nil
    }

    
    var collections: [CollectionView] { sharedCollections.value ?? [] }
    var episodes: [EpisodeView] { sharedEpisodes.value ?? [] }
}
```

These changes clean up our view code a lot:

```swift
struct ContentView : View {
    @ObjectBinding var store = sharedStore
    var body: some View {
        Group {
            if !store.loaded {
                Text("Loading...")
            } else {
                NavigationView {
                    CollectionsList(collections: store.collections)
                }
            }
        }
    }
}

#if DEBUG
struct ContentView_Previews : PreviewProvider {
    static var previews: some View {
        ContentView()
    }
}
#endif
```

```swift
struct CollectionDetails : View {
    let collection: CollectionView
    @ObjectBinding var store = sharedStore
    @ObjectBinding var image: Resource<UIImage>
    var collectionEpisodes: [EpisodeView] {
        return store.episodes.filter { $0.collection == collection.id }
    }
    // ...
}
```

21:57 The app still works correctly. And with the `Store` class, we now have a good place to put more model logic, such as that of filtering the episodes for a given collection.

## Pros and Cons

22:21 Our first approach of having a few separate resources was simpler. This works well if the app doesn't grow too much, and there's the added advantage that each resource can be observed individually. The `Store` approach probably works better if the app starts to grow and we need to load more and more (combined) resources.

22:54 There's a third technique we haven't tried out, and that's to declare an `@EnvironmentObject` in a view instead of declaring an `@ObjectBinding`. This value has to be injected somewhere up the view hierarchy. 

At compile time, there isn't any type checking that makes sure we actually inject the correct environment object, and we think this is problematic. On the plus side: a view can override an environment object for its children, making it easy to create local context.

23:59 Each approach has its pros and cons, so let's see how the app further develops and what it is we'll really need.
