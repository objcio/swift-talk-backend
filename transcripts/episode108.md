00:06 Today we return to refactoring the large `PlacesViewController` of the Wikipedia iOS app. We've already pulled out pure functions, model and service code, and a child view controller. Now we're going to pull view code out of the view controller and into a custom view subclass. Just like in the previous episodes of this series, we won't completely finish the refactoring; our goal for now is to separate the view logic from the view controller and move it into a view. The view will be highly specific to the view controller, but it could be a next step to turning this view into a more reusable component.

01:34 The view we want to pull out is the search overlay view in the top left of the iPad version.

![](https://d2sazdeahkz1yk.cloudfront.net/images/106-search-overlay.png)

01:52 By grabbing the handle and dragging it up or down, we can resize the overlay view to its minimal or maximal height or to a middle height value. The implementation — including handling the pan gesture recognizer and animating with the correct velocity — is quite complex, so want to move all this logic out of the view controller and into an `OverlayView`.

02:46 Throughout this series, we've tried to refactor in small steps so that we break as little as possible and the code compiles again after the shortest time possible. This can be challenging if the UI is defined in a storyboard, as is the case with the `PlacesViewController`. We'll see how quickly we'll be up and running again during today's work.

## Creating OverlayView

03:01 We start by creating a new class for the overlay view. Normally we'd subclass `UIView`, but in this case, we follow the existing code and inherit from `RoundedCornerView`:

```swift
import UIKit

final class OverlayView: RoundedCornerView {

}
```

04:10 In the storyboard, we assign the new class to the overlay container view, and we update the `PlacesViewController`'s outlet with the correct type:

```swift
class PlacesViewController /*...*/ {
    // ...
    @IBOutlet weak var listAndSearchOverlayContainerView: OverlayView!
    // ...
}
```

05:17 We look for the outlets that belong to the `OverlayView`, and we move them over from the `PlacesViewController`. In the storyboard, we make sure to connect the corresponding subviews to these new outlets and remove the connections to the `PlacesViewController`:

```swift
final class OverlayView: RoundedCornerView {
    @IBOutlet weak var listAndSearchOverlaySliderSeparator: UIView!
    @IBOutlet weak var listAndSearchOverlayBottomConstraint: NSLayoutConstraint!
    @IBOutlet weak var listAndSearchOverlayHeightConstraint: NSLayoutConstraint!
    @IBOutlet weak var listAndSearchOverlaySliderHeightConstraint: NSLayoutConstraint!
    @IBOutlet weak var listAndSearchOverlaySliderView: UIView!
}
```

## Migrating View Code

06:56 At this point, the view controller is broken because we removed some outlet properties and the view controller is still trying to call these properties. If we want to refactor in small steps, we could first update all the calls to use the subview's properties instead, before migrating code into the view step by step. But we decide to work a bit faster this time, so we immediately move over the code that calculates the layout, updates the size state, and handles the pan gesture recognizer:

```swift
final class OverlayView: RoundedCornerView {
    // ...

    let overlayMidHeight: CGFloat = 388
    var overlayMinHeight: CGFloat {
        return listAndSearchOverlayFilterSelectorContainerHeightConstraint.constant + listAndSearchOverlaySearchHeightConstraint.constant + listAndSearchOverlaySliderHeightConstraint.constant
    }
    var overlayMaxHeight: CGFloat {
        return view.bounds.size.height - listAndSearchOverlayContainerView.frame.minY - listAndSearchOverlayBottomConstraint.constant
    }

    enum OverlayState {
        case min
        case mid
        case max
    }
    
    func set(overlayState: OverlayState, withVelocity velocity: CGFloat, animated: Bool) {
        // ...
    }
    
    var overlayState = OverlayState.mid
    
    
    @objc func handlePanGesture(_ panGR: UIPanGestureRecognizer) {
        // ...
    }
}
```

09:00 Since we blindly cut and pasted this code, we expect there to be missing dependencies. We build the app in order to get a list of compile errors, the first of which comes from the minimum height calculation. How small the overlay may get is determined by the minimum height of the contents and increased by the height of the resizing handle. The overlay can't know the minimum size of the content, so this information has to be passed in by the view controller. We'll use a delegate to get this information, but first we want to fix the existing errors, so we use a temporary property that throws a fatal error as a reminder:

```swift
final class OverlayView: RoundedCornerView {
    // ...
    var contentHeight: CGFloat {
        fatalError()
        // listAndSearchOverlayFilterSelectorContainerHeightConstraint.constant + listAndSearchOverlaySearchHeightConstraint.constant + 
    }

    var overlayMinHeight: CGFloat {
        return contentHeight + listAndSearchOverlaySliderHeightConstraint.constant
    }
}
```

10:12 The maximum height was defined by the view controller as well. Now we assume that the overlay view is always placed inside another view, and we directly check the superview's height to calculate the maximum height of the overlay:

```swift
final class OverlayView: RoundedCornerView {
    // ...
    var overlayMaxHeight: CGFloat {
        return superview!.bounds.size.height - frame.minY - listAndSearchOverlayBottomConstraint.constant
    }
    // ...
}
```

11:36 We find two more cases where we have to call the superview instead of the view controller's view — and we add a reminder comment to improve this code someday, because telling the superview to update its layout is arguably bad practice:

```swift
final class OverlayView: RoundedCornerView {
    // ...
    func set(overlayState: OverlayState, withVelocity velocity: CGFloat, animated: Bool) {
        let currentHeight = listAndSearchOverlayHeightConstraint.constant
        let newHeight: CGFloat
        // ...
        superview!.layoutIfNeeded() // todo
        let animations = {
            self.listAndSearchOverlayHeightConstraint.constant = newHeight
            self.superview!.layoutIfNeeded() // todo
        }
        // ...
    }
    // ...
}
```

12:12 The handler of the pan gesture recognizer needs a property, `initialOverlayHeightForPan`, which we move in from the view controller as well. We also replace the use of the old property, `listAndSearchOverlayContainerView`, by calling `self`:

```swift
final class OverlayView: RoundedCornerView {
    // ...
    var initialOverlayHeightForPan: CGFloat?
    // ...

    @objc func handlePanGesture(_ panGR: UIPanGestureRecognizer) {
        // ...
        switch panGR.state {
        // ...
        case .changed:
            let initialHeight: CGFloat
            if let height = initialOverlayHeightForPan {
                initialHeight = height
            } else {
                if (overlayState == .max) {
                    listAndSearchOverlayHeightConstraint.constant = frame.height
                }
                initialHeight = listAndSearchOverlayHeightConstraint.constant
                initialOverlayHeightForPan = initialHeight
                listAndSearchOverlayHeightConstraint.isActive = true
                listAndSearchOverlayBottomConstraint.isActive = false
            }
            // ...
        }
    }
}
```

12:54 A bit further down, the translation and velocity of the pan gesture are still read from the view controller's `view`. We could keep using that view by now calling `superview`, but we can actually use `self`, because the coordinate systems match up, and all we're interested in are relative values for the translation and velocity:

```swift
final class OverlayView: RoundedCornerView {
    // ...
    var initialOverlayHeightForPan: CGFloat?
    // ...

    @objc func handlePanGesture(_ panGR: UIPanGestureRecognizer) {
        // ...
        switch panGR.state {
        // ...
        case .changed:
            // ...
            listAndSearchOverlayHeightConstraint.constant = max(minHeight, initialHeight + panGR.translation(in: self).y)
            // ...
        case .cancelled:
            // ...
            set(overlayState: newState, withVelocity: panGR.velocity(in: self).y, animated: true)
            // ...
        }
    }
}
```

## Updating PlacesViewController

13:40 That fixes the errors in `OverlayView`, so we can move on to updating the view controller. We want to remove everything that has to do with the pan gesture recognizer, as its logic should be completely handled by the view.

13:56 The view controller checks whether the overlay is actually resizable, after which it either adds or removes the pan gesture recognizer:

```swift
class PlacesViewController /*...*/ {
    // ...
    func addSearchBarToNavigationBar(animated: Bool) {
        // ...
        
        if let panGR = overlaySliderPanGestureRecognizer {
            view.removeGestureRecognizer(panGR)
        }
    }
    
    func removeSearchBarFromNavigationBar(animated: Bool) {
        // ...
        let panGR = UIPanGestureRecognizer(target: self, action: #selector(handlePanGesture))
        panGR.delegate = self
        view.addGestureRecognizer(panGR)
        overlaySliderPanGestureRecognizer = panGR
    }
    // ...
}
```

14:37 Instead of letting the view controller create and add a gesture recognizer, we ask the overlay view to handle it, and as a result, the gesture recognizer is added to the overlay view and not to the superview:

```swift
class PlacesViewController /*...*/ {
    // ...
    func removeSearchBarFromNavigationBar(animated: Bool) {
        // ...
        listAndSearchOverlayContainerView.enablePanning()
    }
    // ...
}
```

```swift
final class OverlayView: RoundedCornerView {
    // ...
    fileprivate var overlaySliderPanGestureRecognizer: UIPanGestureRecognizer?
    
    func enablePanning() {
        let panGR = UIPanGestureRecognizer(target: self, action: #selector(handlePanGesture))
        panGR.delegate = self
        listAndSearchOverlaySliderView.addGestureRecognizer(panGR)
        overlaySliderPanGestureRecognizer = panGR
    }
    // ...
}
```

16:35 The overlay view sets itself as the delegate of the pan gesture recognizer, so we need to move over the view controller's implementation of the delegate protocol:

```swift
final class OverlayView: RoundedCornerView, UIGestureRecognizerDelegate {
    // ...

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
        guard gestureRecognizer === overlaySliderPanGestureRecognizer else {
            return false
        }

        let location = touch.location(in: view)
        let shouldReceive = location.x < listAndSearchOverlayContainerView.frame.maxX && abs(location.y - listAndSearchOverlayContainerView.frame.maxY - 10) < 32
        return shouldReceive
    }
}
```

17:29 The above method was the only delegate method the view controller implemented, so we can remove the conformance of the delegate protocol from the `PlacesViewController`.

17:42 Then we update the `gestureRecognizer(_:shouldReceive:)` method to work for the `OverlayView`. We can keep the guard statement that checks if the proposed gesture recognizer is the same one that's stored by the view. Next, the method checks that the touch happened within the bounds of the overlay's resizing handle, which was necessary because the gesture recognizer was added to the entire root view. However, now that we've added the gesture recognizer to the resizing handle specifically — meaning we only receive touches within the handle's bounds anyway — we no longer have to perform this check:

```swift
final class OverlayView: RoundedCornerView, UIGestureRecognizerDelegate {
    // ...

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
        return gestureRecognizer === overlaySliderPanGestureRecognizer
    }
}
```

18:35 Since all we do is check that we're dealing with the right gesture recognizer, and since we only have one gesture recognizer, we can remove the delegate method, as well as the delegate conformance, entirely. We also remove the assignment of `self` as the delegate in `enablePanning`.

19:11 Back in the `PlacesViewController`, we replace the removal of the gesture recognizer with a call to `disablePanning` on the `OverlayView`:

```swift
class PlacesViewController /*...*/ {
    // ...
    func addSearchBarToNavigationBar(animated: Bool) {
        // ...
        
        listAndSearchOverlayContainerView.disablePanning()
    }
    // ...
}
```

```swift
final class OverlayView: RoundedCornerView {
    // ...
    func disablePanning() {
        guard let panGR = overlaySliderPanGestureRecognizer else { return }
        listAndSearchOverlaySliderView.removeGestureRecognizer(panGR)
    }
    // ...
}
```

20:16 There are just a couple of errors left to fix before we can compile again. There's one point where the `PlacesViewController` tries to read the `overlayState` property and update it with `set(overlayState:)`, which is now part of the overlay view:

```swift
final class OverlayView: RoundedCornerView {
    // ...
    var traitBasedViewMode: ViewMode = .none {
        didSet {
            // ...
            if listAndSearchOverlayContainerView.overlayState == .min {
                listAndSearchOverlayContainerView.set(overlayState: .mid, withVelocity: 0, animated: true)
            }
            // ...
        }
    }
    // ...
}
```

20:49 Finally, the view controller wants to update some subviews when it applies a theme. We replicate how other subcomponents are styled by calling an `apply(theme:)` method to `OverlayView`:

```swift
extension PlacesViewController: Themable {
    func apply(theme: Theme) {
        // ...
        listAndSearchOverlayContainerView.apply(theme: theme)
        // ...
    }
}
```

```swift
final class OverlayView: RoundedCornerView {
    // ...
    
    func apply(theme: Theme) {
        backgroundColor = theme.colors.chromeBackground
        listAndSearchOverlaySliderView.backgroundColor = theme.colors.chromeBackground
        listAndSearchOverlaySliderView.tintColor = theme.colors.secondaryText
        listAndSearchOverlaySliderSeparator.backgroundColor = theme.colors.midBackground
    }
}
```

## Adding a Delegate

21:43 We've fixed all compiler errors, so we can build and run the app. When we try to resize the overlay, we get a fatal error, which we put in earlier as a reminder to ourselves that we still have to pass the minimal content height to the overlay view. We do this via a delegate:

```swift
protocol OverlayViewDelegate: AnyObject {
    var overlayContentHeight: CGFloat { get }
}
```

23:22 The delegate only needs one property for now. If we want to make `OverlayView` more reusable, we would do so by getting more information from the delegate through extra properties and methods.

23:33 We add a required delegate property, and we ask it the content height when we calculate the minimum overlay height:

```swift
final class OverlayView: RoundedCornerView {
    // ...
    weak var delegate: OverlayViewDelegate!
    // ...
    var overlayMinHeight: CGFloat {
        return delegate.overlayContentHeight + listAndSearchOverlaySliderHeightConstraint.constant
    }
    // ...
}
```

23:45 We previously commented out the statement that returns the minimum content height. We take this line and move it back to the view controller, where we conform to `OverlayViewDelegate`:

```swift
extension PlacesViewController: OverlayViewDelegate {
    var overlayContentHeight: CGFloat {
        return listAndSearchOverlayFilterSelectorContainerHeightConstraint.constant + listAndSearchOverlaySearchHeightConstraint.constant
    }
}
```

24:41 Finally, we set the view controller as the delegate:

```swift
class PlacesViewController /*...*/ {
    // ...
    func viewDidLoad() {
        // ...

        listAndSearchOverlayContainerView.corners = [.topLeft, .topRight, .bottomLeft, .bottomRight]
        listAndSearchOverlayContainerView.delegate = self

        // ...
    }
    // ...
}
```

25:12 In `viewDidLoad`, there's also some configuration of the overlay view as a `RoundedCornerView`. We decide to leave this line in the view controller, because the way the overlay view is styled is dependent on the context, so we don't want to hardcode it within the view.

## Conclusion

25:59 We can think of the resizable overlay we created as being similar to powerful UIKit views like a scroll view. These views handle their internal state, using their own gesture recognizers, because they have to work by themselves, optionally informing the outside world through delegation.

26:35 It's still quite a bit of work to polish the refactoring. We need to pull more properties out of the storyboard into the view class. Also, the code is still quite messy, with methods all over the place and properties with less-than-perfect names. But the foundation is there, and we can fine-tune our work later.
