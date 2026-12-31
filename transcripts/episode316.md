00:06 [Last week](https://talk.objc.io/episodes/S01E315-search-for-a-mac-app-search-field-completions), we started working on the search functionality of our Workshop app. We're off to a good start, but we're only collecting searchable content from the current page. To make the search bar work, we have to make sure to propagate the content from all pages and then filter those pieces of content using the query the user entered to generate short previews for the search completions.

## Filtering Search Pieces

00:49 We already read the `SearchPiece` values propagated up from text views. Our first step is to store those values in a state property:

```swift
fileprivate struct MakeSearchable: ViewModifier {
    @State private var query: String = ""
    @State private var pieces: [SearchPiece] = []
    
    func body(content: Content) -> some View {
        content
            .environment(\.exercise, Navigation(number: 0, part: .intro)) // todo
            .onPreferenceChange(SearchPieceKey.self) { newValue in
                pieces = newValue
            }
            .searchable(text: $query) {
                // ...
            }
    }
}
```

01:39 From this property, we can generate search completions by filtering them with the query. This isn't everything we should do to search the content, but it's already better than what we had before:

```swift
fileprivate struct MakeSearchable: ViewModifier {
    @State private var query: String = ""
    @State private var pieces: [SearchPiece] = []
    
    var completions: [SearchPiece] {
        pieces.filter { $0.string.contains(query) }
    }
    
    // ...
}
```

02:13 We output the completions by looping over them with a `ForEach`:

```swift
fileprivate struct MakeSearchable<E: ExerciseList>: ViewModifier {
    // ...
    
    func body(content: Content) -> some View {
        content
            .environment(\.exercise, Navigation(number: 0, part: .intro)) // todo
            .onPreferenceChange(SearchPieceKey.self) { newValue in
                pieces = newValue
            }
            .searchable(text: $query) {
                ForEach(completions, id: \.self) { completion in
                    VStack(alignment: .leading) {
                        Text("Exercise \(completion.exercise.number + 1) – \(completion.exercise.part.title)").bold()
                        Text(completion.string)
                            .lineLimit(1)
                    }
                    .searchCompletion("Completion 1")
                }

            }
    }
}
```

03:31 Searching for the word "image," we now see some results appearing in the popover:

![](https://d2sazdeahkz1yk.cloudfront.net/images/316-1.png)

04:12 Rather than showing the start of the text containing the query, we should extract the relevant fragment — the part of the text that surrounds the occurrence of the query.

04:31 We write a new type to represent a search completion, with properties for the original `SearchPiece` and a string providing the context of where in the piece the query is found:

```swift
struct Completion: Identifiable {
    var id = UUID()
    var piece: SearchPiece
    var context: String
}
```

04:59 Instead of a `filter`, we use `compactMap` to return completions from the search pieces. Within the closure, we search for the query's index range in each piece. If we can't find that range, we return `nil` to skip the piece:

```swift
fileprivate struct MakeSearchable: ViewModifier {
    @State private var query: String = ""
    @State private var pieces: [SearchPiece] = []
    
    var completions: [Completion] {
        pieces.compactMap { piece in
            guard let r = piece.string.range(of: query) else { return nil }
            return Completion(piece: piece, context: String(piece.string[r]))
        }
    }
    
    func body(content: Content) -> some View {
        content
            .environment(\.exercise, Navigation(number: 0, part: .intro)) // todo
            .onPreferenceChange(SearchPieceKey.self) { newValue in
                pieces = newValue
            }
            .searchable(text: $query) {
                ForEach(completions) { completion in
                    VStack(alignment: .leading) {
                        Text("Exercise \(completion.piece.exercise.number + 1) – \(completion.piece.exercise.part.title)").bold()
                        Text(completion.context)
                    }
                    .searchCompletion("Completion 1")
                }
            }
    }
}
```

07:17 This just copies the occurrence of the query into the context variable, which of course doesn't provide any context at all. But we can expand the range to include a number of characters around the occurrence of the query.

## Adding Context

07:57 In an extension of `String`, we write a helper method that returns the context of a given range of indices. There are smarter ways to get this context, but for now, we take the easy route and expand the range with a fixed distance toward the beginning and end of the string.

08:50 We do this by asking the string to offset the range's lower bound to find a new start index for the context. If this returns `nil` — which happens if the resulting index would be out of the string's bounds — then we fall back to the string's `startIndex`. We do the same with the range's upper bound to find the new end index for the context, falling back to the string's `endIndex` if needed:

```swift
extension String {
    func context(around range: Range<Index>) -> String {
        let l = index(range.lowerBound, offsetBy: -20, limitedBy: startIndex) ?? startIndex
        let u = index(range.upperBound, offsetBy: 20, limitedBy: endIndex) ?? endIndex
        return "…\(self[l..<u])…"
    }
}

fileprivate struct MakeSearchable: ViewModifier {
    @State private var query: String = ""
    @State private var pieces: [SearchPiece] = []
    
    var completions: [Completion] {
        pieces.compactMap { piece in
            guard let r = piece.string.range(of: query) else { return nil }
            let context = piece.string.context(around: r)
            return Completion(piece: piece, context: context)
        }
    }

    // ...
}
```

10:23 When we run this, it quickly becomes clear that it'd be better to respect word boundaries for the context string, e.g. to avoid cutting off the first letter of "necessary," like we see here:

![](https://d2sazdeahkz1yk.cloudfront.net/images/316-2.png)

## Details

11:01 We tidy up the search results by replacing newline characters with spaces so that the search completion doesn't contain any line breaks. We also trim spaces and newlines from the beginning and end of the string:

```swift
extension String {
    func context(around range: Range<Index>) -> String {
        let l = index(range.lowerBound, offsetBy: -20, limitedBy: startIndex) ?? startIndex
        let u = index(range.upperBound, offsetBy: 20, limitedBy: endIndex) ?? endIndex
        let substr = self[l..<u]
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return "…\(substr)…"
    }
}
```

12:08 Next, we want to make our search case-insensitive. Without this, the query "start" wouldn't let us find a sentence containing the word "Start" because it's written with a capital first letter. It's easy to fix this by including the `.caseInsensitive` option when we search for the query's range:

```swift
fileprivate struct MakeSearchable: ViewModifier {
    @State private var query: String = ""
    @State private var pieces: [SearchPiece] = []
    
    var completions: [Completion] {
        pieces.compactMap { piece in
            guard let r = piece.string.range(of: query, options: [.caseInsensitive]) else { return nil }
            let context = piece.string.context(around: r)
            return Completion(piece: piece, context: context)
        }
    }

    // ...
}
```

We think using this option is a better way to make the search case-insensitive than lowercasing the search text is, because that creates a new string and — technically — we shouldn't use a range from one string to index into another string. That said, in most cases, it'd still work, since lowercasing likely doesn't change the layout of the string's code units.

## Searching All Exercises

13:38 Finally, we want to search through all exercises instead of just the currently selected one. For this, we have to pass the list of exercises into the `makeSearchable` modifier. We already have a type called `ExerciseList` that lets us iterate over differently typed exercises, so we use this type for the new parameter. Since `ExerciseList` is a protocol, we need to make the view modifier generic:

```swift
extension View {
    func makeSearchable<E: ExerciseList>(exercises: E) -> some View {
        modifier(MakeSearchable(exercises: exercises))
    }
}

fileprivate struct MakeSearchable<E: ExerciseList>: ViewModifier {
    @State private var query: String = ""
    @State private var pieces: [SearchPiece] = []
    var exercises: E
    
    // ...
}
```

14:56 Now that we have access to the exercises inside `MakeSearchable`, we can render all of them to collect the search pieces from every page. We do this inside a hidden stack view in the background:

```swift
fileprivate struct MakeSearchable<E: ExerciseList>: ViewModifier {
    // ...
    
    func body(content: Content) -> some View {
        content
            // ...
            .background {
                ZStack {
                    ForEach(0..<exercises.count) { number in
                        let e = exercises.exercise(at: number)
                        e.intro
                        e.exercise
                        e.recap
                    }
                }
                .hidden()
            }
    }
}
```

Rendering all exercises is a bit wasteful, so we could consider caching the results at build time, or else only performing this render once, when the app launches.

16:56 We set the `.exercise` environment value for each of the views so that they can define the destinations for their search pieces. We also move the `onPreferenceChange` call to the background view to retrieve the propagated search pieces from the subviews:

```swift
fileprivate struct MakeSearchable<E: ExerciseList>: ViewModifier {
    @State private var query: String = ""
    @State private var pieces: [SearchPiece] = []
    var exercises: E
    
    var completions: [Completion] {
        pieces.compactMap { piece in
            guard let r = piece.string.range(of: query, options: [.caseInsensitive]) else { return nil }
            let context = piece.string.context(around: r)
            return Completion(piece: piece, context: context)
        }
    }
    
    func body(content: Content) -> some View {
        content
            .searchable(text: $query) {
                ForEach(completions) { completion in
                    VStack(alignment: .leading) {
                        Text("Exercise \(completion.piece.exercise.number + 1) – \(completion.piece.exercise.part.title)").bold()
                        Text(completion.context)
                    }
                    .searchCompletion("Completion 1")
                }
            }
            .background {
                ZStack {
                    ForEach(0..<exercises.count) { number in
                        let e = exercises.exercise(at: number)
                        e.intro
                            .environment(\.exercise, Navigation(number: number, part: .intro))
                        e.exercise
                            .environment(\.exercise, Navigation(number: number, part: .exercise))
                        e.recap
                            .environment(\.exercise, Navigation(number: number, part: .recap))
                    }
                }
                .hidden()
                .onPreferenceChange(SearchPieceKey.self) { newValue in
                    pieces = newValue
                }
            }
    }
}
```

17:39 Now we can get results from different exercises when we search.

## Next

18:01 To finish the feature, our presentation of the results needs some more love — e.g. it'd be nice to highlight occurrences of the query in the search results. And we have to actually navigate to the correct exercise when we select a result. Let's look at these things in the next episode.
