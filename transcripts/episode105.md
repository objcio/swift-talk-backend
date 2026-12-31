00:06 In this episode, we continue refactoring the `PlacesViewController` of the Wikipedia iOS app. Today we want to pull some networking code out of the view controller and into a separate service.

00:30 When we type something in the search bar, search suggestions are fetched over the network. If less than 10 suggestions are found, the app automatically does another request to find more suggestions in another category. A progress bar is shown in the navigation bar during the time it takes to fetch the results. All results are then transformed for displaying in a list under the search bar.

01:09 So there's quite a bit of logic surrounding these search suggestions, and it's all being done in one method of the view controller:

```swift
class PlacesViewController /*...*/ {

    func updateSearchCompletionsFromSearchBarTextForTopArticles() {
        // ...
    }

}
```

01:27 Currently, this method performs the fetch requests and it handles the results to update the user interface. But instead of doing all of this in the view controller, we want to create an API that exposes a way to ask for search suggestions based on a search term. After we're done, the view controller will only have to deal with displaying the results.

02:22 There's no low-level networking code because the actual network requests to Wikipedia's servers are already abstracted away in fetcher classes. But the view controller still entangles these fetchers and the UI in a rather complicated way.

## Separating Fetching Logic and UI Updates

02:51 We'll approach today's refactoring the same way we did in the previous episodes of this series. Before pulling code out into its own class, we first split the large method up into one method that deals with UI updates and a second method that contains the logic we want to factor out:

```swift
func updateSearchCompletionsFromSearchBarTextForTopArticles() {
    fetchSearchSuggestions {
        // update UI
    }
}

func fetchSearchSuggestions(completion: @escaping () -> ()) {
    // ...
}
```

04:20 The first parameter we need is the text from the search bar. Because it doesn't really make sense for the string parameter to be an optional, we use the `nil`-coalescing operator to pass in an empty string. We keep the trimming logic in the fetching method:

```swift
func updateSearchCompletionsFromSearchBarTextForTopArticles() {
    fetchSearchSuggestions(searchString: searchBar?.text ?? "") {
    }
}

func fetchSearchSuggestions(searchString: String, completion: @escaping () -> ()) {
    let text = searchString.trimmingCharacters(in: .whitespacesAndNewlines)
    guard text != "" else {
        updateSearchSuggestions(withCompletions: [], isSearchDone: false)
        self.isWaitingForSearchSuggestionUpdate = false
        return
    }
    // ...
}
```

05:49 If the passed-in search text is empty, a method, `updateSearchSuggestions`, is called with an empty result array, along with a Boolean indicating whether or not the operation was successful — in this case, set to `false`. These bits of information are needed to update the UI, so we'll have to pass them into our completion handler:

```swift
func updateSearchCompletionsFromSearchBarTextForTopArticles() {
    fetchSearchSuggestions(searchString: searchBar?.text ?? "") { result, done in
    }
}

func fetchSearchSuggestions(searchString: String, completion: @escaping ([PlaceSearch], Bool) -> ()) {
    // ...
}
```

07:14 Each call from the fetch method to `updateSearchSuggestions` is paired with setting the property `isWaitingForSearchSuggestionUpdate` to `false`. This Boolean indicates whether or not the progress bar should be shown, which is a UI concern, so we should move this logic to the callback and replace all lines where the Boolean is set to a call to the completion handler:

```swift
func updateSearchCompletionsFromSearchBarTextForTopArticles() {
    fetchSearchSuggestions(searchString: searchBar?.text ?? "") { result, done in
        self.updateSearchSuggestions(withCompletions: result, isSearchDone: done)
        self.isWaitingForSearchSuggestionUpdate = false
    }
}

func fetchSearchSuggestions(searchString: String, completion: @escaping ([PlaceSearch], Bool) -> ()) {
    let text = searchString.trimmingCharacters(in: .whitespacesAndNewlines)
    guard text != "" else {
        completion([], false)
        return
    }
    // ...
}
```

10:21 These changes perfectly demonstrate the separation we want to achieve: the fetch method only handles the fetching and processing of search suggestions, and the view controller only deals with updating the UI.

## Processing Search Results

10:43 In order to remove all UI-updating logic from the fetch method, we also have to refactor another method it calls:

```swift
func handleCompletion(searchResults: [MWKSearchResult], siteURL: URL) -> [PlaceSearch] {
    let completions = searchResults.compactMap { (result) -> PlaceSearch? in
        // ...
    }
    updateSearchSuggestions(withCompletions: completions, isSearchDone: true)
    return completions
}
```

10:53 The `handleCompletion` method transforms search results into an array of `PlaceSearch`. It then calls `updateSearchSuggestions` with that array, and it returns the array as well. We can easily turn this method into a pure function by removing the call to `updateSearchSuggestions` and instead triggering the UI updates by passing the returned results to the completion block at the call site:

```swift
func fetchSearchSuggestions(searchString: String, completion: @escaping ([PlaceSearch], Bool) -> ()) {
    // ...
    searchFetcher.fetchArticles(forSearchTerm: text, siteURL: siteURL /*...*/ {
        // ...
        let completions = self.handleCompletion(searchResults: searchResult.results ?? [], siteURL: siteURL)
        completion(completions, true)
        // ...
    }
    // ...
}

func handleCompletion(searchResults: [MWKSearchResult], siteURL: URL) -> [PlaceSearch] {
    let completions = searchResults.compactMap { /*...*/ }
    return completions
}
```

12:44 There's another call to `handleCompletion` in the second fetch request, so we have to call our completion block here as well:

```swift
func fetchSearchSuggestions(searchString: String, completion: @escaping ([PlaceSearch], Bool) -> ()) {
    // ...
    self.locationSearchFetcher.fetchArticles(withSiteURL: siteURL /*...*/ { (locationSearchResults) in
        // ...
        let results = self.handleCompletion(searchResults: combinedResults, siteURL: siteURL)
        completion(results, true)
    }
    // ...
}
```

13:21 We run the app and see that the search suggestions still work. This means we're done with our preparation work of separating the logic and UI updates into two methods, and we can pull the fetch method out into its own class.

## SuggestionsFetcher

14:09 We create a new file, write a class called `SuggestionsFetcher`, and paste in the two methods: `fetchSearchSuggestions` and `handleCompletion`.

15:20 The compiler now tells us about the missing dependencies, the first of which is `siteURL` — a computed property that uses a shared instance and a default URL:

```swift
class PlacesViewController /*...*/ {
    // ...
    fileprivate var siteURL: URL {
        return MWKLanguageLinkController.sharedInstance().appLanguage?.siteURL() 
            ?? NSURL.wmf_URLWithDefaultSiteAndCurrentLocale()!
    }
    // ...
}
```

15:37 We could pass the property's value on to the fetch method, but we'd have to keep it in sync during the fetching process. Alternatively, we could duplicate the logic, but we really don't like that. Since the property's computation is so simple, and since it doesn't rely on any state of the view controller, we turn it into a global variable — perhaps we should put it in a namespace that makes sense, but we're skipping that for now:

```swift
var siteURL: URL {
    return MWKLanguageLinkController.sharedInstance().appLanguage?.siteURL() 
        ?? NSURL.wmf_URLWithDefaultSiteAndCurrentLocale()!
}

class PlacesViewController /*...*/ {
    // ...
}
```

16:22 We update the few places where the property was being accessed as `self.siteURL` to now use the global variable `siteURL`.

16:46 Next, we see that our new class is missing the properties `searchFetcher` and `locationSearchFetcher`. They're no longer used anywhere in the view controller, so we move both properties into the `SuggestionsFetcher` class:

```swift
class SuggestionsFetcher {

    fileprivate let locationSearchFetcher = WMFLocationSearchFetcher()
    fileprivate let searchFetcher = WMFSearchFetcher()

    // ...
}
```

17:17 We also need the current search filter inside the `handleCompletion` method, so we'll pass it on from the view controller:

```swift
class SuggestionsFetcher {
    // ...
    func fetchSearchSuggestions(searchString: String, filter: PlaceFilterType, completion: @escaping ([PlaceSearch], Bool) -> ()) {
        // ...
        let completions = self.handleCompletion(searchResults: searchResults.result ?? [], filter: filter, siteURL: siteURL)
        // ...
        let results = self.handleCompletion(searchResults: combinedResults, filter: filter, siteURL: siteURL)
        // ...
    }

    func handleCompletion(searchResults: [MWKSearchResult], filter: PlaceFilterType, siteURL: URL) -> [PlaceSearch] {
        // ...
    }
}
```

19:11 The next missing dependency of `SuggestionsFetcher` is the `searchBar` property, which is used to check that the text in the search bar hasn't changed during the asynchronous fetch requests. We discard the results if the text has changed since starting the fetch, because we don't want to update the UI with results from a previous search. We can perform this check without looking at the actual search bar by internally storing the latest search text:

```swift
class SuggestionsFetcher {
    // ...
    private var currentSearch = ""
    // ...
    func fetchSearchSuggestions(searchString: String /*...*/) {
        let text = searchString.trimmingCharacters(in: .whitespacesAndNewlines)
        currentSearch = text
        // ...
        searchFetcher.fetchArticles(forSearchTerm: text /*...*/) { (searchResult) in
            guard text == self.currentSearch else {
                return
            }
            // ...
        }
        // ...
    }
    // ...
}
```

21:29 When the user types in the search bar, the text is trimmed and stored privately as the current search text. After the fetching completes, we check in the callback closure that the current value of `self.currentSearch` is still equal to the captured `text`.

22:35 We're missing one last property. The original code to fetch search suggestions also accesses the user's current location on the map, in order to supply additional nearby search suggestions. The `SuggestionsFetcher` has no access to the map view, so we'll pass in the user's location coordinates from the view controller, just like we did with the current search filter:

```swift
class SuggestionsFetcher {
    // ...
    func fetchSearchSuggestions(searchString: String, filter: PlaceFilterType, userLocation: CLLocationCoordinate2D, completion: @escaping ([PlaceSearch], Bool) -> ()) {
        // ...
    }
    // ...
}
```

23:34 In the view controller, we instantiate a `SuggestionsFetcher` and we update the call to the fetch method to include the current search filter and the user's coordinates:

```swift
class PlacesViewController /*...*/ {
    // ...
    fileprivate let suggestionFetcher = SuggestionsFetcher()
    // ...

    func updateSearchCompletionsFromSearchBarTextForTopArticles() {
        suggestionFetcher .fetchSearchSuggestions(searchString: searchBar?.text ?? "", filter: currentSearchFilter, userLocation: self.mapView.userLocation.coordinate) { result, done in
            // ...
        }
    }

    // ...
}
```

## Conclusion

25:46 The app builds and runs, and we see that the search suggestions work. We've pulled out independent code, and the view controller now just has to update the UI with results. As we've seen, having classes that expose clear APIs around your view controller really helps keep the view controller clean.

26:55 There's another minor improvement we could make. The `handleCompletion` method we pulled out doesn't need to be inside the fetcher class because it's a pure function that transforms a `WMFSearchResult` into a `PlaceSearch`. It would be swiftier if this function lived in an extension of `WMFSearchResult`.

But that's a detail that doesn't matter to the view controller, which we've made slightly smaller again. Let's see what else we can do next week.
