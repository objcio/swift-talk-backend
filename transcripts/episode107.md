00:06 [Last week](https://talk.objc.io/episodes/S01E106-refactoring-large-view-controllers-child-view-controllers) we pulled the contents of the search overlay out into a child view controller. More precisely, we moved the outlets and the theming into the child view controller, but the configuration and control of the views is still done by the old, large view controller. Today we want to move over more logic that belongs to the child view controller.

## Moving a Property

00:51 The collection view with search results is backed by another view controller. This view controller really belongs to the child view controller, and moving it there is an easy first step for today's refactoring.

We move over the list view controller property, along with its setup code in `viewDidLoad`:

```swift
final class PlacesSearchViewController: UIViewController {
    // ...
    weak var delegate: PlacesSearchViewControllerDelegate!
    var dataStore: MWKDataStore!
    var listViewController: ArticleLocationCollectionViewController!
    
    override func viewDidLoad() {
        super.viewDidLoad()
        
        listViewController = ArticleLocationCollectionViewController(articleURLs: [], dataStore: dataStore)
        addChildViewController(listViewController)
        listViewController.view.frame = listContainerView.bounds
        listViewController.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        listContainerView.addSubview(listViewController.view)
        listViewController.didMove(toParentViewController: self)
        listViewController.automaticallyAdjustsScrollViewInsets = true
        if #available(iOS 11.0, *) {
            listViewController.collectionView.contentInsetAdjustmentBehavior = .automatic
        }
    }

    // ...
}
```

02:21 The list view controller is initialized with a reference to the data store, so we have to pass on the `dataStore` property from the `PlacesViewController` when we embed the child view controller:

```swift
final class PlacesSearchViewController: UIViewController {
    // ...
    var dataStore: MWKDataStore!
    // ...
}
```

```swift
class PlacesViewController /*...*/ {
    // ...
    override func prepare(for segue: UIStoryboardSegue, sender: Any?) {
        switch segue.identifier ?? "" {
        // ...
        case "embedSearchViewController":
            searchViewController = segue.destination as! PlacesSearchViewController
            searchViewController.delegate = self
            searchViewController.dataStore = dataStore
        // ...
        }
    }
    // ...
}
```

03:06 Back in the `PlacesViewController`, we turn the old `listViewController` property into a computed one that forwards to the child view controller, and we mark it as deprecated — just like we did with the outlets we moved over in the [previous episode](https://talk.objc.io/episodes/S01E106-refactoring-large-view-controllers-child-view-controllers). Doing so has two advantages. First, the code we haven't yet migrated doesn't break while we're in the middle of refactoring, and second, we get deprecation warnings about the lines of code we still might want to clean up:

```swift
class PlacesViewController /*...*/ {
    // ...
    @available(*, deprecated) var listViewController: ArticleLocationCollectionViewController! {
        return searchViewController.listViewController
    }
    // ...
}
```

## Configuring View Controllers

03:46 We can improve the code we wrote in `prepare(for:sender:)`. Right now, we're assigning the delegate and the data store of the child view controller. It's important that we set both these properties, because the app would crash if we forgot to do so. We can make this required configuration more explicit by using a `configure` method. And as a bonus, by exposing the `configure` method, we can make the properties private to the child view controller:

```swift
final class PlacesSearchViewController: UIViewController {
    // ...
    private weak var delegate: PlacesSearchViewControllerDelegate!
    private var dataStore: MWKDataStore!
    // ...
    
    func configure(delegate: PlacesSearchViewControllerDelegate, dataStore: MWKDataStore) {
        self.delegate = delegate
        self.dataStore = dataStore
    }

    // ...
}
```

05:04 In `prepare(for:sender:)`, we now call the `configure` method instead of separately setting each property. If we later decide to add other properties that need to be set from the outside, we can add them as parameters to this method, and the compiler will force us to update the configuration:

```swift
class PlacesViewController /*...*/ {
    // ...
    override func prepare(for segue: UIStoryboardSegue, sender: Any?) {
        switch segue.identifier ?? "" {
        // ...
        case "embedSearchViewController":
            searchViewController = segue.destination as! PlacesSearchViewController
            searchViewController.configure(delegate: self, dataStore: dataStore)
        // ...
        }
    }
    // ...
}
```

## Migrating More Code

05:39 It was relatively easy to pull out the `listViewController` reference, because it's almost independent of everything else in the view controller. Let's try making a bigger change now. 

The `PlacesViewController` has a method to populate the search suggestions: `updateSearchSuggestions(withCompletions:)`. We cut it out and paste it into the `PlacesSearchViewController`, and we go through the method to see what else it needs to work.

06:50 Already, at the top of the method, we need access to the `currentSearchString` property. We can't simply move this property into the child view controller, because it in turn depends on a second search bar in the parent navigation bar, which is used in case the app is running in a compact size.

We also don't want to duplicate the search string property in the `PlacesSearchViewController`, because then we'd introduce the risk that these two properties get out of sync at some point.

Instead, we choose to add a property to the delegate:

```swift
protocol PlacesSearchViewControllerDelegate: AnyObject {
    func placesSearchViewControllerDidCancelSearch(_ vc: PlacesSearchViewController)
    
    var currentSearchString: String { get }
}

final class PlacesSearchViewController: UIViewController {
    // ...
   func updateSearchSuggestions(withCompletions completions: [PlaceSearch], isSearchDone: Bool) {
        guard delegate.currentSearchString != "" || completions.count > 0 else {
            // ...
        }
        // ...
    }
    // ...
}
```

08:45 This might feel like we're tightly coupling the parent and child view controllers, which is arguably a bad pattern. However, these two view controllers will always be linked together; they need each other to do their jobs. By using the delegate pattern, we're still able to pull them apart and have a well-defined interface between the two.

09:30 We could also split the protocol up into a delegate and a view state, which more clearly divides the responsibilities. The `PlacesViewController` would then still implement both protocols, but that would no longer be a requirement of the child view controller.

09:50 The next compiler error tells us we're missing the current search filter, which is exactly the same issue as with the current search string. We add it as a property to the delegate protocol as well:

```swift
protocol PlacesSearchViewControllerDelegate: AnyObject {
    func placesSearchViewControllerDidCancelSearch(_ vc: PlacesSearchViewController)
    
    var currentSearchString: String { get }
    var currentSearchFilter: PlaceFilterType { get }
}
```

10:18 The `updateSearchSuggestions` method also has a lot of code related to the `emptySearchOverlayView` property, which we'll move into the view controller later, so we comment these lines out for now.

11:05 We get a couple of errors about the missing `searchSuggestionController`, which is the data source for the table view with recent searches and search suggestions. This controller really belongs in the `PlacesSearchViewController`, so we move it over as well:

```swift
final class PlacesSearchViewController: UIViewController {
    // ...
    /*fileprivate*/ var searchSuggestionController: PlaceSearchSuggestionController!
    // ...
}
```

11:53 We make it visible to the outside in order to forward to it from the `PlacesViewController`:

```swift
class PlacesViewController /*...*/ {
    // ...
    @available(*, deprecated) var searchSuggestionController: PlaceSearchSuggestionController { return searchViewController.searchSuggestionController }
    // ...
}
```

12:27 We then move the `searchSuggestionController` setup code into `viewDidLoad`:

```swift
final class PlacesSearchViewController: UIViewController {
    // ...
    /*fileprivate*/ var searchSuggestionController: PlaceSearchSuggestionController!
    // ...

    override func viewDidLoad() {
        super.viewDidLoad()
        
        // ...
        
        // Setup search suggestions
        searchSuggestionController = PlaceSearchSuggestionController()
        searchSuggestionController.tableView = searchSuggestionView
        searchSuggestionController.delegate = self
    }

    // ...
}
```

13:08 We're assigning `self` as the delegate of the `searchSuggestionController`, so we need to pull the conformance in to that delegate protocol:

```swift
extension PlacesSearchViewController: PlaceSearchSuggestionControllerDelegate {
    func placeSearchSuggestionController(_ controller: PlaceSearchSuggestionController, didSelectSearch search: PlaceSearch) {
        searchBar?.endEditing(true)
        currentSearch = search
    }
    
    func placeSearchSuggestionControllerClearButtonPressed(_ controller: PlaceSearchSuggestionController) {
        clearSearchHistory()
        updateSearchSuggestions(withCompletions: [], isSearchDone: false)
    }
    
    func placeSearchSuggestionController(_ controller: PlaceSearchSuggestionController, didDeleteSearch search: PlaceSearch) {
        let moc = dataStore.viewContext
        moc.delete(search)
        updateSearchSuggestions(withCompletions: [], isSearchDone: false)
    }
}
```

14:03 The delegate methods still require a few other things from the old view controller. The second one calls `clearSearchHistory`, which we actually already pulled out into the model layer in a [previous episode](https://talk.objc.io/episodes/S01E104-refactoring-large-view-controllers-extracting-model-code) in this series. Back then, we moved the functionality of `clearSearchHistory` into an extension of the managed object context, and in order to not break any code, we kept the view controller's method that's being called here. However, all this method does is call the managed object context, so we can use the data store's context directly to clear the search history:

```swift
extension PlacesSearchViewController: PlaceSearchSuggestionControllerDelegate {
    // ...
    
    func placeSearchSuggestionControllerClearButtonPressed(_ controller: PlaceSearchSuggestionController) {
        dataStore.viewContext.clearSearchHistory(for: delegate.currentSearchFilter)
        updateSearchSuggestions(withCompletions: [], isSearchDone: false)
    }
    
    // ...
}
```

15:40 The first delegate method tries to access `searchBar` and `currentSearch`. It's called when a search suggestion is selected, which is something that should actually be handled by the `PlacesViewController`. As such, we add a method to our own delegate:

```swift
protocol PlacesSearchViewControllerDelegate: AnyObject {
    func placesSearchViewControllerDidCancelSearch(_ vc: PlacesSearchViewController)
    func placesSearchViewController(_ vc: PlacesSearchViewController, didSelect search: PlaceSearch)
    
    var currentSearchString: String { get }
    var currentSearchFilter: PlaceFilterType { get }
}
```

16:34 Then we call the new delegate method:

```swift
extension PlacesSearchViewController: PlaceSearchSuggestionControllerDelegate {
    func placeSearchSuggestionController(_ controller: PlaceSearchSuggestionController, didSelectSearch search: PlaceSearch) {
        delegate.placesSearchViewController(self, didSelect: search)
    }
    
    // ...
}
```

16:43 We move the two original lines back to the delegate implementation of the `PlacesViewController`:

```swift
extension PlacesViewController: PlacesSearchViewControllerDelegate {
    // ...
    
    func placesSearchViewController(_ vc: PlacesSearchViewController, didSelect search: PlaceSearch) {
        searchBar?.endEditing(true)
        currentSearch = search
    }
}
```

18:54 There are a few compiler errors left. We're still calling the `updateSearchSuggestions` method in some places, but that's moved to the `PlacesSearchViewController`, so we update these calls to `searchViewController.updateSearchSuggestions`.

19:47 The code builds again, and we do a manual test to see if everything still works. The only thing missing is the empty search overlay view, which should show up when we tap into the search bar without typing anything.

## Fixing the Empty Overlay View

20:40 The empty placeholder view is defined in the storyboard. We move it to the `PlacesSearchViewController` scene, and we hook it up to the outlet we move over as well:

```swift
final class PlacesSearchViewController: UIViewController {
    // ...
    @IBOutlet var emptySearchOverlayView: PlaceSearchEmptySearchOverlayView!
    // ...
}
```

22:06 We reenable the code related to the empty overlay view, which we commented out before, in the `updateSearchSuggestions` method:

```swift
final class PlacesSearchViewController: UIViewController {
    // ...
    func updateSearchSuggestions(withCompletions completions: [PlaceSearch], isSearchDone: Bool) {
        guard delegate.currentSearchString != "" || completions.count > 0 else {
            // ...
            
            if (recentSearches.count == 0) {
                setupEmptySearchOverlayView()
                emptySearchOverlayView.frame = searchSuggestionView.frame
                searchSuggestionView.superview?.addSubview(emptySearchOverlayView)
            } else {
                emptySearchOverlayView.removeFromSuperview()
            }
            
            return
        }
        
        emptySearchOverlayView.removeFromSuperview()
        
        // ...
    }
    // ...
}
```

22:16 We also need to pull in a method that sets up the empty overlay view:

```swift
final class PlacesSearchViewController: UIViewController {
    // ...
    func setupEmptySearchOverlayView() {
        emptySearchOverlayView.mainLabel.text = WMFLocalizedString("places-empty-search-title", value:"Search for Wikipedia articles with geographic locations", comment:"Title text shown on an overlay when there are no recent Places searches. Describes that you can search Wikipedia for articles with geographic locations.")
        emptySearchOverlayView.detailLabel.text = WMFLocalizedString("places-empty-search-description", value:"Explore cities, countries, continents, natural landmarks, historical events, buildings and more.", comment:"Detail text shown on an overlay when there are no recent Places searches. Describes the kind of articles you can search for.")
    }
    // ...
}
```

22:47 The `PlacesViewController` still uses the empty overlay view in a method called when the keyboard changes. Whether the keyboard opens or closes is relevant only to the search overlay, so we can move the entire observer method into the child view controller, along with the setup and teardown of the observation:

```swift
final class PlacesSearchViewController: UIViewController {
    // ...

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardChanged), name: NSNotification.Name.UIKeyboardWillShow, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardChanged), name: NSNotification.Name.UIKeyboardWillHide, object: nil)
    }
    
    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        NotificationCenter.default.removeObserver(self, name: NSNotification.Name.UIKeyboardWillShow, object: nil)
        NotificationCenter.default.removeObserver(self, name: NSNotification.Name.UIKeyboardWillHide, object: nil)
    }

    // ...
    
    @objc func keyboardChanged(notification: NSNotification) {
        guard let userInfo = notification.userInfo,
            let frameValue = userInfo[UIKeyboardFrameEndUserInfoKey] as? NSValue else {
                return
        }
        let keyboardScreenFrame = frameValue.cgRectValue
        var inset = searchSuggestionView.contentInset
        inset.bottom = keyboardScreenFrame.size.height
        searchSuggestionView.contentInset = inset
        
        let keyboardViewFrame = emptySearchOverlayView.convert(keyboardScreenFrame, from: (UIApplication.shared.delegate?.window)!)
        
        switch (notification.name) {
        case NSNotification.Name.UIKeyboardWillShow:
            let overlap = keyboardViewFrame.intersection(emptySearchOverlayView.frame)
            var newFrame = emptySearchOverlayView.frame
            newFrame.size.height -= overlap.height
            emptySearchOverlayView.frame = newFrame
            
        case NSNotification.Name.UIKeyboardWillHide:
            // reset the frame
            emptySearchOverlayView.frame = searchSuggestionView.frame
            
        default:
            DDLogWarn("unexpected notification \(notification.name)")
        }
        
        self.view.setNeedsLayout()
    }
}
```

24:39 We also move over some lines that apply a theme to the empty search overlay:

```swift
extension PlacesSearchViewController: Themeable {
    func apply(theme: Theme) {
        // ...
        
        emptySearchOverlayView.backgroundColor = theme.colors.midBackground
        emptySearchOverlayView.mainLabel.textColor = theme.colors.primaryText
        emptySearchOverlayView.detailLabel.textColor = theme.colors.secondaryText
    }
}
```

25:14 There's one last compiler error caused by the missing `emptySearchOverlay` property where the `PlacesViewController` updates the UI based on the current view mode. The view controller supports being used in various display modes, like list mode, map mode, and search mode. The layout and visibility of some UI elements depends on this view mode.

We could do another refactoring to move some of this logic into the `PlacesSearchViewController` so that it can respond to mode changes on its own, but for now, we'll simply expose a way for the `PlacesViewController` to hide the empty overlay specifically:

```swift
final class PlacesSearchViewController: UIViewController {
    // ...
    
    func hideEmptySearchOverlay() {
        emptySearchOverlayView.removeFromSuperview()
    }
}
```

26:49 This shouldn't be the final solution, but sometimes it can be better to use a quick workaround if it helps you to focus on finishing the refactoring you're currently doing.

## Conclusion

27:47 We've moved around 200 lines from the `PlacesViewController` into a child view controller. More can be done to clean up the large view controller by repeating the same steps we've now seen.

28:24 There's a rather tight coupling between the `PlacesViewController` and the child view controller. Even though we connect the two view controllers through a protocol, the `PlacesViewController` is really the only candidate to implement that protocol. Nevertheless, it makes a lot of sense to separate off everything that deals with search.

28:46 What we like about our usage of a protocol is that we're not duplicating any memory. For example, we use the delegate to access the current search filter instead of duplicating the logic and having to make sure everything stays in sync, which can be really tricky.

29:03 We don't want to conclude by saying we've separated the code in the best way possible. The search overlay still has a container view into which the filter selection dropdown is installed from the outside. And there are other instances like this, where the main view controller accesses views of the child view controller. But we departed in a direction that made the most sense from the starting point. And now that some separation of responsibilities has been established, we've made it really easy to figure out what else can be done to refactor the large view controller.
