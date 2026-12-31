00:06 We can already search in our Workshop app, but we can't yet do anything with the presented search results. What we want is to navigate to the correct page in the app when a result is selected.

00:22 As far as we can tell, the search API is quite limited. The only thing we can do in the suggestions list is provide a search completion for each result, and this completion is a string. We somehow need to detect which search result was selected based on this completion. 

00:44 We could use the search piece's ID as the completion string, but making this visible in the search field might be weird for the user. We could also form a more legible string, like "Exercise 4 Introduction Text 2," but that's also strange — we want the search field to only show what the user typed in it.

01:16 So what we could do is add the unique identifier of the selected `SearchPiece` to the completion string, parse that ID off the completion when the user selects a result, and immediately reset the query to what the user has entered. For this, we first give `SearchPiece` an identifier:

```swift
struct SearchPiece: Hashable, Identifiable {
    var id = UUID()
    var string: String
    var exercise: Navigation
}
```

02:00 We don't store the query anywhere else, so to keep it around during the completion step, we append the ID to the query in the search completion:

```swift
fileprivate struct MakeSearchable<E: ExerciseList>: ViewModifier {
    @State private var query: String = ""
    @State private var pieces: [SearchPiece] = []
    var exercises: E
    
    var completions: [Completion] {
        // ...
    }
    
    func body(content: Content) -> some View {
        content
            .searchable(text: $query) {
                ForEach(completions) { completion in
                    VStack(alignment: .leading) {
                        Text("Exercise \(completion.piece.exercise.number + 1) – \(completion.piece.exercise.part.title)").bold()
                        Text(completion.context)
                    }
                    .searchCompletion("\(query)|\(completion.piece.id.uuidString)")
                }
            }
            .background {
                // ...
            }
    }
}
```

03:10 Using the `onSubmit(of: .search)` modifier, we can define a closure that's executed when the user selects a search suggestion. In this closure, we split `query` into components separated by a vertical bar. We then check that there are two components, and that the second component is a `UUID` string. If yes, we can retrieve the selected completion by its ID and reset the query to the first component:

```swift
fileprivate struct MakeSearchable<E: ExerciseList>: ViewModifier {
    // ...
    
    func body(content: Content) -> some View {
        content
            .searchable(text: $query) {
                // ...
            }
            .onSubmit(of: .search) {
                let comps = query.components(separatedBy: "|")
                guard comps.count == 2,
                      let id = UUID(uuidString: comps[1]),
                      let piece = pieces.first(where: { $0.id == id }) else {
                          return
                      }
                query = comps[0]
                print(piece)
            }
            .background {
                // ...
            }
    }
}
```

## Navigating to a Search Result

05:23 We now know which search piece is selected. The next step is to navigate to the page on which this piece is found. On that page, we should also scroll to the text view that contains the piece.

05:55 Navigating to the correct page is simple: our app has a shared `GlobalState` object with a `navigation` property that defines the selected page. So we can update this property to change the visible page:

```swift
fileprivate struct MakeSearchable<E: ExerciseList>: ViewModifier {
    // ...
    
    func body(content: Content) -> some View {
        content
            .searchable(text: $query) {
                // ...
            }
            .onSubmit(of: .search) {
                let comps = query.components(separatedBy: "|")
                guard comps.count == 2,
                      let id = UUID(uuidString: comps[1]),
                      let piece = pieces.first(where: { $0.id == id }) else {
                          return
                      }
                query = comps[0]
                GlobalState.shared.navigation = piece.exercise
            }
            .background {
                // ...
            }
    }
}
```

06:52 To scroll to the correct point on the exercise page, we need to wrap its scroll view in a `ScrollViewReader`:

```swift
struct Page<Content: View>: View {
    var startingPoint: URL?
    var content: Content
    var title: String
    var navigationState: Navigation?
        
    var body: some View {
        return VStack(spacing: 0) {
            ScrollViewReader { reader in
                ScrollView(.vertical) {
                    VStack(alignment: .leading, spacing: 40) {
                        Markdown("# \(title)")
                        content
                    }
                    .pageWidth()
                    .padding(.bottom, 40)
                    .padding(.top, 20)
                }
            }
            .id(navigationState?.link)
        }
        // ...
    }
}
```

07:55 To scroll to the text view containing the selected search piece, the exercise page needs to know which search piece was selected. This means we have to propagate some representation of that search piece down the view tree via the environment. Rather than having to manually reference each text view on the page with an identifier, we can use the hash value of the search piece's string to find the view. So, we write an environment key that stores a selected search piece as an `AnyHashable?`:

```swift
enum SearchResultKey: EnvironmentKey {
    static var defaultValue: AnyHashable? = nil
}

extension EnvironmentValues {
    var selectedSearchResult: AnyHashable? {
        get { self[SearchResultKey.self] }
        set { self[SearchResultKey.self] = newValue }
    }
}
```

10:44 We add a property for the content identifier to `SearchPiece`:

```swift
struct SearchPiece: Hashable, Identifiable {
    var id = UUID()
    var contentId: AnyHashable
    var string: String
    var exercise: Navigation
}
```

11:58 We need to pass this ID into the `propagateSearchPiece` view modifier, which is where we construct the `SearchPiece` value:

```swift
extension View {
    func propagateSearchPiece(_ string: String, id: AnyHashable) -> some View {
        modifier(PropagateSearchPiece(string: string, contentId: id))
    }
}

fileprivate struct PropagateSearchPiece: ViewModifier {
    var string: String
    var contentId: AnyHashable
    @Environment(\.exercise) var exercise
    
    func body(content: Content) -> some View {
        if let e = exercise {
            content.preference(key: SearchPieceKey.self, value: [SearchPiece(contentId: contentId, string: string, exercise: e)])
        } else {
            content
        }
    }
}
```

13:07 In the text view, `AttributedText`, we pass the string's hash value in as the content ID. And since we'll want to scroll to this view, we use the same value as the view's `id`:

```swift
public struct AttributedText: View  {
    let attributedString: NSAttributedString
    
    public init(_ attributedString: NSAttributedString) {
        self.attributedString = attributedString
    }

    public var body: some View {
        let id = attributedString.string.hashValue
        AttributedTextRepresentable(attributedString: attributedString)
            .propagateSearchPiece(attributedString.string, id: id)
            .id(id)
    }
}
```

13:55 To set the selected content ID on the environment, we need to store it in a state property in `MakeSearchable`:

```swift
fileprivate struct MakeSearchable<E: ExerciseList>: ViewModifier {
    @State private var query: String = ""
    @State private var pieces: [SearchPiece] = []
    @State private var selectedContentId: AnyHashable? = nil
    var exercises: E
    
    // ...
    
    func body(content: Content) -> some View {
        content
            // ...
            .onSubmit(of: .search) {
                let comps = query.components(separatedBy: "|")
                guard comps.count == 2,
                      let id = UUID(uuidString: comps[1]),
                      let piece = pieces.first(where: { $0.id == id }) else {
                          return
                      }
                query = comps[0]
                selectedContentId = piece.contentId
                GlobalState.shared.navigation = piece.exercise
            }
            .environment(\.selectedSearchResult, selectedContentId)
            // ...
    }
}
```

15:06 Finally, we get the content ID of the selected search result from the environment, and we use the scroll view reader's proxy to scroll to the view with that ID. We need to do this both when the view appears and when the content ID changes. Previously, we wrote a helper to run an action in both those cases, but [Tom](https://twitter.com/tomlokhorst/status/1546076248048271360) suggested we use the `task` modifier with an ID, which is available on newer system versions and achieves the same thing:

```swift
struct Page<Content: View>: View {
    var startingPoint: URL?
    var content: Content
    var title: String
    var navigationState: Navigation?
    
    @Environment(\.selectedSearchResult) private var contentId
    
    var body: some View {
        return VStack(spacing: 0) {
            ScrollViewReader { reader in
                ScrollView(.vertical) {
                    VStack(alignment: .leading, spacing: 40) {
                        Markdown("# \(title)")
                        content
                    }
                    .pageWidth()
                    .padding(.bottom, 40)
                    .padding(.top, 20)
                }
                .task(id: contentId) {
                    if let id = contentId {
                        reader.scrollTo(id, anchor: .center)
                    }
                }
            }
            .id(navigationState?.link)
        }
        // ...
    }
}
```

17:17 The `.center` anchor tells the scroll view to scroll so that the view with the given ID gets centered in the viewport.

## Highlighting

17:41 As a last improvement, we want to highlight occurrences of the query to make it easier to spot them. We do this by adding a background to the attributed string displayed in the `AttributedText` view. 

In a helper function, we create a copy of an attributed string, we find the range of the query, and we add a `.background` attribute to that range. The `addAttributes(_:range:)` method takes an `NSRange`, which we can get by converting the string to an `NSString` and searching for the query. We also check if the returned range is valid before adding the background attribute:

```swift
extension NSAttributedString {
    func highlight(query: String?) -> NSAttributedString {
        guard let q = query else { return self }
        
        let copy = NSMutableAttributedString(attributedString: self)
        let range = (copy.string as NSString).range(of: q)
        if range.location != NSNotFound {
            copy.addAttributes([.backgroundColor: NSColor.yellow.withAlphaComponent(0.3)], range: range)
        }
        return copy
    }
}
```

19:53 The only thing missing is the query itself, which we'll have to get from the environment:

```swift
public struct AttributedText: View  {
    let attributedString: NSAttributedString
    
    @Environment(\.searchQuery) private var query: String?
    
    public init(_ attributedString: NSAttributedString) {
        self.attributedString = attributedString
    }

    public var body: some View {
        let id = attributedString.string.hashValue
        AttributedTextRepresentable(attributedString: attributedString.highlight(query: query))
            .propagateSearchPiece(attributedString.string, id: id)
            .id(id)
    }
}
```

20:58 We define an environment key for the query:

```swift
enum SearchQueryKey: EnvironmentKey {
    static var defaultValue: String? = nil
}

extension EnvironmentValues {
    var searchQuery: String? {
        get { self[SearchQueryKey.self] }
        set { self[SearchQueryKey.self] = newValue }
    }
}
```

21:48 And then we use that key to pass the query to the environment. We also check if the string is empty, because if it is, we should replace it with `nil`:

```swift
fileprivate struct MakeSearchable<E: ExerciseList>: ViewModifier {
    @State private var query: String = ""
    @State private var pieces: [SearchPiece] = []
    @State private var selectedContentId: AnyHashable? = nil
    var exercises: E
    
    // ...
    
    func body(content: Content) -> some View {
        content
            // ...
            .environment(\.selectedSearchResult, selectedContentId)
            .environment(\.searchQuery, query.isEmpty ? nil : query)
            // ...
    }
}
```

22:33 The query is highlighted on the exercise page as we type in the search field. And when we clear the field, the highlight disappears.

## Conclusion

22:59 There are many more things that can be done to improve our search. The search algorithm itself could be more advanced than simply calling `contains` — we could save all text to an SQLite database to do a full-text search, or we could use [SearchKit](https://developer.apple.com/documentation/coreservices/search_kit). 

Another useful feature would be to have previous and next buttons to jump between search results. Or we could move the search field over to the sidebar and use it to filter the list of exercises.

We can keep thinking about whether some of these details belong in our app, but we're already content with this series of episodes, so let's discuss a new topic next week.
