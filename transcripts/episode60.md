00:06 In this episode, we'll continue looking at productivity tips in Xcode. [Last time](https://talk.objc.io/episodes/S01E59-refactoring-with-xcode-9) we looked at refactoring, but today we'll get into other small yet handy features of Xcode 9.

## Swift Toolchains

00:19 It's surprisingly simple to download and play around with the latest open source Swift version. We go to [swift.org/download](https://swift.org/download/) and choose the Xcode version we want to try out. After downloading and running the installer, we open the Components tab in Xcode's preferences. Under Toolchains, we can now switch between the normal Xcode 9 version of Swift and any other versions we've installed:

![](https://d2sazdeahkz1yk.cloudfront.net/images/60-preferences-toolchain.jpg)

01:32 We can also quickly switch back and forth between Swift versions directly from the Xcode menu. This option is located under Toolchains:

![](https://d2sazdeahkz1yk.cloudfront.net/images/60-toolchains-menu.jpg)

01:44 This gives us an easy way to try out new Swift stuff and to prepare our code for upcoming releases.

## GitHub Integration

01:52 Xcode 9 makes it easy to clone from GitHub. To make this work, we have to set up our GitHub account in Xcode. Then we open the Source Control menu and choose Clone. In the search window, we start typing keywords like "red black trees swift talk," and then we select the repository we want to clone:

![](https://d2sazdeahkz1yk.cloudfront.net/images/60-search-on-github.jpg)

## Selectable Error Messages

02:27 When we open our cloned Playground, we get a bunch of compiler errors because we've switched to a newer version of Swift, and — to our delight — we can now select the text of the error messages. It's a tiny feature, but an extremely helpful one. After selecting the error, we can also right click to directly search for this error with Google:

![](https://d2sazdeahkz1yk.cloudfront.net/images/60-error-selection.jpg)

03:03 We're so used to typing errors into Google and that just got really easy. It doesn't matter if we just see a small part of the error message; we can triple click to select an entire sentence, as always.

## Copy Symbol Name

03:31 There's a new useful shortcut to copy symbol names, for example that of a method. With the cursor on the method name, we press Cmd+Ctrl+Shift+C:

```swift
func renderNode(color: UIColor = .black, label: String) -> UIImage {
    // ...
}
```

This puts the full symbol name with labels and colons, `renderNode(color:label:)`, in our clipboard to paste into whatever we're writing, like documentation or a blogpost. 

Sometimes we want to pass a method's symbol name, and not an entire closure, into a function. In those cases, this shortcut is helpful too, because we can use the symbol name to reference exactly the right method.

## Adding Protocol Stubs

04:26 Xcode can now automatically add missing protocol stubs. Let's say we write a new view controller extension to conform to `UITableViewDataSource`. The compiler complains if the type doesn't yet conform to the protocol, and now we can let Xcode fix it:

![](https://d2sazdeahkz1yk.cloudfront.net/images/60-protocol-stubs-fix-it.jpg)

04:57 This inserts the two required method stubs for us:

```swift
extension ViewController: UITableViewDataSource {
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        
    }
    
    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        
    }
}
```

05:15 This works for all kinds of protocols. We can also state conformance to `Comparable` and the fix-it will add the static compare method:

```swift
extension ViewController: Comparable {
    static func <(lhs: ViewController, rhs: ViewController) -> Bool {
        
    }
}
```

05:35 Since `Comparable` objects are also `Equatable`, the fix-it would normally add an `==` function too, but because we're dealing with an `NSObject` in this example, there's already a default implementation.

## Documentation Browser

05:51 In Xcode's documentation browser, there's a now a Jump Bar at the top of the page we're looking at. From this bar, we can open up a long list of frameworks and, for example, check out the Swift standard library to see all of its contents:

![](https://d2sazdeahkz1yk.cloudfront.net/images/60-doc-browser.jpg)

06:41 This is a good way to check out a new framework and its protocols.

06:58 On the documentation page of a specific class, like `UITableView`, we can go to the Editor menu and choose Reveal in Navigator. This selects the class in the navigator column on the left-hand side. There we can twirl open `UITableView` to get an overview of its contents.

07:27 Because the menu item Reveal in Navigator is a very handy way to browse through the documentation, we could consider assigning a custom keyboard shortcut.

## Adding Documentation

07:37 There's a new shortcut to add documentation to our own methods. With the cursor on the `viewDidLoad` method, we press Cmd+Option+/ to add a documentation comment:

```swift
class ViewController: UIViewController {
    /// Description
    override func viewDidLoad() {
        super.viewDidLoad()
    }
}
```

07:57 The method above doesn't have any parameters, so the comment is also pretty simple. If we try a more complicated method, we can see how much time this shortcut will save us, as it adds stubs for all parameters and the return value. All that's left is to provide the descriptions:

```swift
extension ViewController: UITableViewDataSource {
    /// Description
    ///
    /// - Parameters:
    ///   - tableView: tableView description
    ///   - section: section description
    /// - Returns: return value description
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        // ...
    }
}
```

08:14 We can use the same shortcut for individual properties. With the cursor on a variable's declaration, we can press Cmd+Option+/ to add a documentation comment for that variable.

08:55 In Xcode's Assistant Editor, we can open the generated interface of any file. This shows us our public interface without the implementation code and private methods and properties. This can be helpful to get a quick overview of our own file, but it's also helpful for users of our API:

![](https://d2sazdeahkz1yk.cloudfront.net/images/60-generated-interface.jpg)

## Previewing New Build System

09:47 Xcode's new build system should speed up the building of a project. We can try this out via the File menu by selecting Project Settings and setting the build system to New Build System (Preview). A little icon appears in the status bar and we can now try the new build system.

10:32 The new build system allegedly works well with large projects by doing smaller, incremental builds.

## Source Control Navigator

10:58 Xcode's source control system is now faster. The new Source Control Navigator shows all remotes, branches, and commits with clear diffs:

![](https://d2sazdeahkz1yk.cloudfront.net/images/60-source-control.jpg)

11:56 We can right click a branch or a specific commit and choose to view the code directly on GitHub.

## Color Sets

12:25 The last feature we want to look at is Color Sets. When we open an Asset Catalog, we can now add a new Color Set from the bottom bar. We give the Color Set a name and set the color value, and in the Inspector we can work with the usual options we know from Asset Catalogs, like differentiating the color's value per device.

13:16 After we've defined the Color Set, we can use it in code and in storyboards by selecting our named color from the pop-up menu for any color property:

![](https://d2sazdeahkz1yk.cloudfront.net/images/60-asset-catalogue-colors.jpg)

13:37 With this feature, we can define our app's colors in a central place and then use them in Interface Builder. If we want to later change a color, we can do so once in the Asset Catalog without having to update each use of the color throughout our storyboard.

## Roundup

13:55 It can pay off to invest a little time to learn about these new features, because they might speed up your workflow. Please tell us about any cool features we've missed. We'd love to hear from you, and maybe with enough input we can do another one of these episodes.
