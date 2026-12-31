00:06 This is the second episode in a series in which we refactor a large view controller, the `PlacesViewController` of the Wikipedia iOS app. In the previous episode, we were able to easily pull out some pure functions. Today we'll pull some model code out.

00:25 One of the things the `PlacesViewController` allows us to do is search for places, and it stores our most recent searches. When we tap into the search field without typing anything, our recent searches appear, and we can select one to search for it again. We can also delete single items or clear the entire history at once.

00:59 The searches are stored in Core Data, and this is managed by a lot of code in the view controller itself. We want to move this logic out of the view controller because it belongs more in the model layer.

## Clearing Search History

01:14 We start with the `clearSearchHistory` method, which takes the managed object context, configures a predicate and sort descriptor to fetch recent searches, and then deletes the searches:

```swift
func clearSearchHistory() {
    let moc = dataStore.viewContext
    do {
        let request = WMFKeyValue.fetchRequest()
        request.predicate = NSPredicate(format: "group == %@", currentSearchHistoryGroup())
        request.sortDescriptors = [NSSortDescriptor(keyPath: \WMFKeyValue.date, ascending: false)]
        let results = try moc.fetch(request)
        for result in results {
            moc.delete(result)
        }
        try moc.save()
    } catch let error {
        DDLogError("Error clearing recent place searches: \(error)")
    }

}
```

Since these are all operations on the managed object context, we can move most of this code to an extension of `NSManagedObjectContext`. The view controller only needs to fetch the context and call the custom delete method, passing in a search history group string needed by the method:

```swift
func clearSearchHistory() {
    let moc = dataStore.viewContext
    moc.clearSearchHistory(group: currentSearchHistoryGroup())
}
```

02:31 Inside the extension, we replace all occurrences of the `moc` instance by calling `self` — it's usually a good sign that an extension isn't a bad place for a method if you can remove a couple of instances, like this:

```swift
import Foundation
import CoreData

extension NSManagedObjectContext {
    func clearSearchHistory(group: String) {
        do {
            let request = WMFKeyValue.fetchRequest()
            request.predicate = NSPredicate(format: "group == %@", group)
            request.sortDescriptors = [NSSortDescriptor(keyPath: \WMFKeyValue.date, ascending: false)]
            let results = try fetch(request)
            for result in results {
                delete(result)
            }
            try save()
        } catch let error {
            DDLogError("Error clearing recent place searches: \(error)")
        }
    }
}
```

## History Group Identifier

03:53 The search history group parameter is an internal identifier to differentiate searches within the "Top Read" or "Saved Articles" filters. The method called to produce the group string uses the current filter setting:

```swift
fileprivate func searchHistoryGroup(forFilter: PlaceFilterType) -> String {
    let searchHistoryGroup = "PlaceSearch"
    return "\(searchHistoryGroup).\(forFilter.stringValue)"
}

fileprivate func currentSearchHistoryGroup() -> String {
    return searchHistoryGroup(forFilter: currentSearchFilter)
}
```

04:45 Both building up the history group identifier and using it are actually implementation details of the model layer, so the view controller shouldn't need to know about these things. In terms of the API, we want to simply pass in the current search filter, like so:

```swift
func clearSearchHistory() {
    let moc = dataStore.viewContext
    moc.clearSearchHistory(group: currentSearchFilter)
}
```

05:22 We convert the method `searchHistoryGroup(forFilter:)` to a computed property on `PlaceFilterType`. The `clearSearchHistory` method in our extension then asks the passed-in filter for the identifier:

```swift
extension PlaceFilterType {
    var searchHistoryGroup: String {
        let searchHistoryGroup = "PlaceSearch"
        return "\(searchHistoryGroup).\(stringValue)"
    }
}

extension ManagedObjectContext {
    func clearSearchHistoryGroup(for filter: PlaceFilterType) {
        do {
            let request = WMFKeyValue.fetchRequest()
            request.predicate = NSPredicate(format: "group == %@", filter.searchHistoryGroup)
            // ...
        }
    }
}
```

## Saving to History

06:42 Next, we do the same thing with a method called `saveToHistory` so that the controller just calls a method on the model layer:

```swift
func saveToHistory(search: PlaceSearch) {
    let moc = dataStore.viewContext
    moc.saveToHistory(search)
}
```

07:19 We move the biggest part of the method into the `ManagedObjectContext` extension, replacing `moc` with `self`:

```swift
extension NSManagedObjectContext {
    func saveToHistory(_ search: PlaceSearch) {
        guard search.origin == .user else {
            DDLogDebug("not saving system search to history")
            return
        }
        
        do {
            if let keyValue = keyValue(forPlaceSearch: search) {
                keyValue.date = Date()
            } else if let entity = NSEntityDescription.entity(forEntityName: "WMFKeyValue", in: self) {
                let keyValue =  WMFKeyValue(entity: entity, insertInto: self)
                keyValue.key = search.key
                keyValue.group = search.filter.searchHistoryGroup
                keyValue.date = Date()
                keyValue.value = search.dictionaryValue as NSCoding
            }
            try save()
        } catch let error {
            DDLogError("error saving to place search history: \(error.localizedDescription)")
        }

    }
    // ...
}
```

08:00 We can now see the pattern that errors are being caught in the managed object context. We could also decide to throw them and let the controller layer handle them. This decision generally depends upon both personal style and what needs to be done with errors. In this case, we only log errors, so we can leave the error handling in the model layer.

08:16 The `saveToHistory` method also depends on the `keyValue` method, so we move it in as well, with some minor changes. We remove the context parameter because we can use `self` now. We need the search history group identifier, which we can actually recover from the `PlaceSearch` parameter, here as well:

```swift
extension NSManagedObjectContext {
    // ...
    private func keyValue(forPlaceSearch placeSearch: PlaceSearch) -> WMFKeyValue? {
        var keyValue: WMFKeyValue?
        do {
            let key = placeSearch.key
            let request = WMFKeyValue.fetchRequest()
            request.predicate = NSPredicate(format: "key == %@ && group == %@", key, placeSearch.filter.searchHistoryGroup)
            request.fetchLimit = 1
            let results = try fetch(request)
            keyValue = results.first
        } catch let error {
            DDLogError("Error fetching place search key value: \(error.localizedDescription)")
        }
        return keyValue
    }
    // ...
}
```

## Deleting a Single Item

10:14 Next we find a delegate method in the view controller that's called when the user deletes a single search item. We move the Core Data part of this method into the model layer:

```swift
func placeSearchSuggestionController(_ controller: PlaceSearchSuggestionController, didDeleteSearch search: PlaceSearch) {
    let moc = dataStore.viewContext
    moc.delete(search)
    updateSearchSuggestions(withCompletions: [], isSearchDone: false)
}
```

```swift
extension NSManagedObjectContext {
    // ...
    func delete(_ search: PlaceSearch) {
        guard let kv = keyValue(forPlaceSearch: search) else {
            return
        }
        delete(kv)
        do {
            try save()
        } catch let error {
            DDLogError("Error removing kv: \(error.localizedDescription)")
        }
    }
    // ...
}
```

## Retrieving Recent Searches

11:44 The `keyValue` method isn't used anywhere else anymore, so we can make it private to the `ManagedObjectContext` extension. We should also be able to remove the `currentSearchHistoryGroup` helper methods from the view controller. When we do so, the compiler points us to the last place where the methods are still used:

```swift
// ...
var recentSearches: [PlaceSearch] = []
do {
    let moc = dataStore.viewContext
    let request = WMFKeyValue.fetchRequest()
    request.predicate = NSPredicate(format: "group == %@", currentSearchHistoryGroup())
    request.sortDescriptors = [NSSortDescriptor(keyPath: \WMFKeyValue.date, ascending: false)]
    let results = try moc.fetch(request)
    let count = results.count
    if count > searchHistoryCountLimit {
        for result in results[searchHistoryCountLimit..<count] {
            moc.delete(result)
        }
    }
    // ...
}
// ...
```

12:51 This is part of a method that populates the table section with our recent searches. In the process, some housekeeping is done by removing searches over a certain limit. This is another piece of code we can pull out:

```swift
// ...
let moc = dataStore.viewContext
let recentSearches = moc.recentSearches(for: currentSearchFilter)
// ...
```

```swift
extension NSManagedObjectContext {
    // ...
    func recentSearches(for filter: PlaceFilterType) -> [PlaceSearch] {
        let searchHistoryCountLimit = 15
        do {
            let request = WMFKeyValue.fetchRequest()
            request.predicate = NSPredicate(format: "group == %@", filter.searchHistoryGroup)
            request.sortDescriptors = [NSSortDescriptor(keyPath: \WMFKeyValue.date, ascending: false)]
            let results = try fetch(request)
            let count = results.count
            if count > searchHistoryCountLimit {
                for result in results[searchHistoryCountLimit..<count] {
                    delete(result)
                }
            }
            let limit = min(count, searchHistoryCountLimit)
            return try results[0..<limit].map({ (kv) -> PlaceSearch in
                guard let ps = PlaceSearch(object: kv.value) else {
                    throw PlaceSearchError.deserialization(object: kv.value)
                }
                return ps
            })
        } catch let error {
            DDLogError("Error fetching recent place searches: \(error)")
            return []
        }
    }
    // ...
}
```

14:49 After having replaced the `moc` parameter with `self`, we notice this method also needs the view controller's constant `searchHistoryCountLimit`. It's the only place where we need the constant, so we make it private to the method.

## Testing

16:06 Ideally, we would have had tests in place for all these changes. In the last episode, where we pulled code out into helper functions, we were very confident that everything kept working the same way. Today's refactoring is somewhat of an intermediate case. 

For a production environment, it would be wise to run automated UI tests to ensure nothing breaks while we're refactoring. For now, we just do a quick manual walkthrough and see that nothing is obviously broken.

## Conclusion

17:00 We've managed to remove another 100 lines of code from the view controller. And the model layer's API exposes exactly the pieces of functionality the controller needs: adding, retrieving, and deleting recent searches. As a bonus effect, the controller no longer needs to know that the data is stored in Core Data — it still uses a managed object context, but this could easily be swapped out for something else.

17:58 By separating the model code from the view controller, we know for sure that this code doesn't depend on any state of the view controller. It also became easier to test the model layer methods without having to instantiate a view controller.

18:28 We'll continue this series by pulling networking code out and by splitting off child view controllers.
