00:06 Today we'll factor out the search bar overlay of the `PlacesViewController` of the Wikipedia iOS app and turn it into a child view controller. The contents of the overlay already look a lot like a separate view controller that's embedded inside a resizable container.

![](https://d2sazdeahkz1yk.cloudfront.net/images/106-search-overlay.png)

00:53 The search view in and of itself has a lot of functionality, so by pulling this out into a child view controller, we'll be able to remove a big chunk of code from the `PlacesViewController`.

01:10 Not only do we have to pull the right code out of the view controller, but we also have to take the correct views out of the single storyboard scene currently containing the entire view hierarchy. Our goal for today is to set up the child view controller and get the app running again as soon as possible in such a way that we can move code over step by step.

## Refactoring the Storyboard

01:48 Looking at the storyboard, we find the container view with all the subviews relating to the search overlay, like the filter selector dropdown, the search bar, and a content view. Currently, the handle to resize the overlay is placed somewhere inside the content view. We have to move the handle up in the view hierarchy because we want to keep the resizing behavior in the main view controller.

03:08 We drill down to find both the handle view and its separator, move them to the top level of the search overlay container, and constrain them to the leading, trailing, and bottom edges of the container.

04:19 We add a new container view as a subview to the search overlay container. This automatically adds a new view controller scene, which is connected to the container view by an embed segue. We move the three subviews we want to pull out — the filter selector, the search bar, and the content area — to the new scene, and we lay them out in a vertically stacked manner.

07:00 Inside the content view, we also have to fix the layout of a few subviews, which have lost some constraints in the process of moving to the new scene. After we add some missing bottom constraints, the errors go away.

08:08 We can now create a new view controller subclass, assign it to the new scene in the storyboard, and move over the outlets that belong to it:

```swift
import UIKit

final class PlacesSearchViewController: UIViewController {
    @IBOutlet weak var listAndSearchOverlayFilterSelectorContainerView: UIView!
    @IBOutlet weak var listAndSearchOverlaySearchContainerView: UIView!
    @IBOutlet weak var listAndSearchOverlaySearchBar: UISearchBar!
    @IBOutlet weak var listAndSearchOverlaySearchSeparator: UIView!
    @IBOutlet weak var listAndSearchOverlayFilterSelectorContainerHeightConstraint: NSLayoutConstraint!
    @IBOutlet weak var listAndSearchOverlaySearchHeightConstraint: NSLayoutConstraint!
    @IBOutlet weak var listAndSearchOverlaySearchCancelButtonHideConstraint: NSLayoutConstraint!
    @IBOutlet weak var listAndSearchOverlaySearchCancelButtonShowConstraint: NSLayoutConstraint!
    @IBOutlet weak var listContainerView: UIView!
    @IBOutlet weak var searchSuggestionView: UITableView!
}
```

11:13 Next, we go through the mechanical process of connecting the outlets to the subviews in the storyboard. Since we copied the views from the old scene, they're still connected to the old view controller's outlets, and, as such, they're also still named after these outlets. This makes it easy to connect each outlet to the correct view before removing its old outlet connection.

## Replacing Outlets with Computed Properties

13:07 By moving the outlets of the search overlay subviews to the new view controller, we obviously broke the app. It will be a long process to pull out all the logic of the search overlay and make everything work again, and we don't want to build and run the app only after we're completely done. For this reason, we'll add temporary computed properties that forward to the outlets of the child view controller. And we'll remove these properties again when we've moved over all the code accessing the search overlay subviews.

13:52 First, we name the embed segue in Interface Builder so that we can store a reference to the child view controller when we prepare for the segue:

```swift
class PlacesViewController: UIViewController /*...*/ {
    // ...
    var searchViewController: PlacesSearchViewController!
    // ...

    override func prepare(for segue: UIStoryboardSegue, sender: Any?) {
        switch segue.identifier ?? "" {
        // ...
        case "embedSearchViewController":
            searchViewController = segue.destination as! PlacesSearchViewController
        // ...
        }
    }
    // ...
}
```

15:02 We copy the outlets of the `PlacesSearchViewController` and turn them into computed properties returning the child view controller's outlets:

```swift
class PlacesViewController /*...*/ {
    // ...
    var listAndSearchOverlayFilterSelectorContainerView: UIView! {
        return searchViewController.listAndSearchOverlayFilterSelectorContainerView
    }
    // ...
}
```

16:04 After we do this for each of the search overlay's subviews, the code compiles again. The only difference is that the `PlacesViewController` is now reaching through to the child view controller's outlets.

16:56 Ultimately, we want to get rid of these properties again. A nice trick is to mark the properties as deprecated; the compiler then shows a warning on each line where we use one of the properties. This makes it easy to see which pieces of code we still have to refactor:

```swift
class PlacesViewController: UIViewController /*...*/ {
    // ...
    @available(*, deprecated) var listAndSearchOverlayFilterSelectorContainerView: UIView! {
        return searchViewController.listAndSearchOverlayFilterSelectorContainerView
    }
    // ...
}
```

17:59 Before we proceed with our refactoring, we have to fix one thing. The search bar's cancel button no longer works because it's still hooked up to the `closeSearch` action of the `PlacesViewController`. We create a new `IBAction` in the `PlacesSearchViewController` and hook up the button. 

In order to let the `PlacesViewController` know that the search is canceled, we create a delegate protocol, which we'll also be using for various other actions later on:

```swift
protocol PlacesSearchViewControllerDelegate: AnyObject {
    func placesSearchViewControllerDidCancelSearch(_ vc: PlacesSearchViewController)
}

final class PlacesSearchViewController: UIViewController {
    // ...

    weak var delegate: PlacesSearchViewControllerDelegate!
    
    @IBAction func cancelSearch(_ sender: Any) {
        delegate.placesSearchViewControllerDidCancelSearch(self)
    }
}
```

20:14 We make the delegate an implicitly unwrapped optional, because the view controller requires a delegate. This makes the app crash if we forget to assign a delegate. We then add a conformance extension of `PlacesViewController`, in which we call the original cancel action, `closeSearch`:

```swift
extension PlacesViewController: PlacesSearchViewControllerDelegate {
    func placesSearchViewControllerDidCancelSearch(_ vc: PlacesSearchViewController) {
        closeSearch(self)
    }
}
```

21:16 By running the app, we indeed see a crash if the delegate is missing. After we assign the `PlacesViewController` as the delegate when we prepare for the embed segue, the cancel button should work again:

```swift
class PlacesViewController: UIViewController /*...*/ {
    // ...
    override func prepare(for segue: UIStoryboardSegue, sender: Any?) {
        switch segue.identifier ?? "" {
        // ...
        case "embedSearchViewController":
            searchViewController = segue.destination as! PlacesSearchViewController
            searchViewController.delegate = self
        // ...
        }
    }
    // ...
}
```

## Pulling Code Out

22:10 We've now set up a skeleton for refactoring. The easiest thing to move over is some theming logic. In the `PlacesViewController`, we see some compiler warnings about deprecated outlets in the `apply(theme:)` method:

![](https://d2sazdeahkz1yk.cloudfront.net/images/106-deprecation-warnings.png)

The child view controller, and not the `PlacesViewController`, should update its subviews. We add conformance to `Themeable`, copying some of the logic we find in the original view controller, as well as all lines with deprecation warnings:

```swift
extension PlacesSearchViewController: Themeable {
    func apply(theme: Theme) {
        guard viewIfLoaded != nil else {
            return
        }
        view.backgroundColor = theme.colors.baseBackground
        
        listAndSearchOverlaySearchBar.backgroundColor = theme.colors.chromeBackground
        listAndSearchOverlaySearchBar.barTintColor = theme.colors.chromeBackground
        listAndSearchOverlaySearchBar.isTranslucent = false
        listAndSearchOverlaySearchBar.wmf_enumerateSubviewTextFields{ (textField) in
            textField.textColor = theme.colors.primaryText
            textField.keyboardAppearance = theme.keyboardAppearance
            textField.font = UIFont.systemFont(ofSize: 14)
        }
        listAndSearchOverlaySearchBar.setSearchFieldBackgroundImage(theme.searchBarBackgroundImage, for: .normal)
        listAndSearchOverlaySearchBar.searchTextPositionAdjustment = UIOffset(horizontal: 7, vertical: 0)

        listAndSearchOverlaySearchContainerView.backgroundColor = theme.colors.chromeBackground
        listAndSearchOverlayFilterSelectorContainerView.backgroundColor = theme.colors.chromeBackground
        listAndSearchOverlaySearchSeparator.backgroundColor = theme.colors.midBackground

    }
}
```

24:27 Finally, we call `apply` on the child view controller at the end of the original `apply` method:

```swift
extension PlacesViewController: Themeable {
    func apply(theme: Theme) {
        // ...
        searchViewController.apply(theme: theme)
    }
}
```

24:51 In just 20 minutes of work, we've created a child view controller and moved the first bit of code into it, and the app still runs. At least, it seems to work — if we were doing this in a production app, we'd definitely have to set up a test suite, including some UI tests, to make sure we don't break anything while refactoring.

26:08 We're now ready to further slim down the `PlacesViewController` by moving all search logic into the child view controller. We look forward to picking this up next time!
