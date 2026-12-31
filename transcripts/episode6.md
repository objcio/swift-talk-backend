0:05 In today's episode, we'll take a look at how to make table view controllers generic.
0:11 There are two main reasons for doing this.
0:13 First, the view controller will become reusable. Second, the process of making a view controller generic will help us keep the complexity in check, because we have to factor out a lot of the code that often lives in view controllers.

0:48 We start out with a boilerplate table view controller, `EpisodesViewController`.
1:01 It only contains the necessary data source methods:

```swift
final class EpisodesViewController: UITableViewController {
    var episodes: [Episode] = []
    let reuseIdentifier = "Cell"
    
    override func viewDidLoad() {
        tableView.registerClass(UITableViewCell.self, forCellReuseIdentifier: reuseIdentifier)
    }
    
    override func tableView(tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        return episodes.count
    }
    
    override func tableView(tableView: UITableView, cellForRowAtIndexPath indexPath: NSIndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCellWithIdentifier(reuseIdentifier, forIndexPath: indexPath)
        let item = episodes[indexPath.row]
        cell.textLabel?.text = item.title
        return cell
    }
}
```

## Previewing a View Controller in a Playground

1:11 We can preview this view controller directly in the playground.
1:18 To do so, we first create an instance of `EpisodesViewController` and set its `episodes` property to the `sampleEpisodes` array.
1:39 Then we can set the view controller's view to the current playground page's `liveView` property, in order to show the view in the assistant editor.
2:06 To improve legibility, we'll also set a frame on the view controller's view:

```swift
let sampleEpisodes = [
    Episode(title: "First Episode"),
    Episode(title: "Second Episode"),
    Episode(title: "Third Episode")
]

let episodesVC = EpisodesViewController()
episodesVC.episodes = sampleEpisodes
episodesVC.view.frame = CGRect(x: 0, y: 0, width: 320, height: 480)
XCPlaygroundPage.currentPage.liveView = episodesVC.view
```

## Creating a Custom Initializer

2:27 Before we start making the view controller generic, let's create a custom initializer, which takes an array of episodes as parameter. The view controller needs this data, and making it part of the initialization prevents us from forgetting to set the `episodes` property.
2:46 Our initializer needs to call `super.init`, so we call `UITableViewController`'s designated initializer with a `.Plain` table view style.
3:07 Finally, we now also need to implement the required initializer, which is taken care of for us by using the "Fix all in scope" shortcut:

```swift
init(episodes: [Episode]) {
    super.init(style: .Plain)
    self.episodes = episodes
}

required init?(coder aDecoder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
}
```

3:12 Let's change the code at the call site to make the playground compile again:

```swift
let episodesVC = EpisodesViewController(episodes: sampleEpisodes)
episodesVC.view.frame = CGRect(x: 0, y: 0, width: 320, height: 480)
XCPlaygroundPage.currentPage.liveView = episodesVC.view
```

## Making the View Controller Generic

3:38 Making this table view controller generic is almost a mechanical process.
3:44 First, we introduce a generic parameter, `Item`:

```swift
final class EpisodesViewController<Item>: UITableViewController {
```

3:52 Now we can replace all occurrences of `Episode` with `Item`.
3:58 Along the way, we also rename both the initializer's parameter and the `episodes` property to `items`:

```swift
final class EpisodesViewController<Item, Cell: UITableViewCell>: UITableViewController {
    var items: [Item] = []

    init(items: [Item]) {
        super.init(style: .Plain)
        self.items = items
    }

    override func tableView(tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        return items.count
    }
    // ...
}
```

4:10 At the point where we configure the table view cell, we run into the first problem.
4:17 Since the view controller is now generic, we don't know how to configure the cell.
4:27 One way to solve this is by passing a configure function into the view controller, which takes care of this task.
4:36 Then we can simply call `configure` in the `cellForRowAtIndexPath` method:

```swift
override func tableView(tableView: UITableView, cellForRowAtIndexPath indexPath: NSIndexPath) -> UITableViewCell {
    let cell = tableView.dequeueReusableCellWithIdentifier(reuseIdentifier, forIndexPath: indexPath)
    let item = items[indexPath.row]
    configure(cell, item)
    return cell
}
```

4:46 The `configure` property on our view controller is a function that takes a `UITableviewCell` and has no return type.
4:53 Since we need this function for the view controller to work, we pass it into the initializer:

```swift
final class EpisodesViewController<Item>: UITableViewController {
    // ...
    let configure: (Cell, Item) -> ()
    
    init(items: [Item], configure: (Cell, Item) -> ()) {
        self.configure = configure
        super.init(style: .Plain)
        self.items = items
    }
    // ...
}
```

5:12 Now we can update the call site and implement the `configure` function. We'll do that as an anonymous function that takes a cell and an episode:

```swift
let episodesVC = EpisodesViewController(items: sampleEpisodes, configure: { cell, episode in
    cell.textLabel?.text = episode.title
})
```

5:40 The result still looks very similar to what we started with, but now we can reuse it for different types, because the view controller is now generic.
5:54 Before we give that a try though, we'll also change the name of the class to reflect its generic nature.
6:09 We'll call it `ItemsViewController`.

6:20 To test our generic view controller with a different type, we'll create another struct called `Season` and immediately create some sample seasons to work with later:

```swift
struct Season {
    var number: Int
    var title: String
}

let sampleSeasons = [
    Season(number: 1, title: "Season One"),
    Season(number: 2, title: "Season Two")
]
```

6:54 Now we can use the same view controller class, `ItemsViewController`, to show seasons instead of episodes.
7:02 Since seasons also have a `title` property, this will work without any further changes:

```swift
let seasonsVC = ItemsViewController(items: sampleSeasons, configure: { (cell: SeasonCell, season) in
    cell.textLabel?.text = season.title
})
```

7:15 Instead of only showing the title, let's show the season's number, just to make it clear that the view controller works with a different type now:

```swift
let seasonsVC = ItemsViewController(items: sampleSeasons, configure: { (cell: SeasonCell, season) in
    cell.textLabel?.text = "\(season.number)"
})
```

## Making the Cell Class Configurable

7:42 Most of the time, however, we'll want to use a different kind of cell when we display different data.
7:54 Currently, the cell class `UITableViewCell` is hardcoded in the `ItemsViewController`'s `viewDidLoad` method, where we register the cell class with the table view.

8:01 One way to make this configurable is to pass the cell class into the view controller's initializer.
8:09 For this, we add a second parameter, `cellClass`, which is of type `AnyClass` and has a default value of `UITableViewCell`.
8:22 We store this value in a `cellClass` property in our view controller and use it when registering the cell class in `viewDidLoad`:

```swift
final class ItemsViewController<Item>: UITableViewController {
    // ...
    let cellClass: AnyClass
    
    init(items: [Item], cellClass: AnyClass = UITableViewCell.self, configure: (UITableViewCell, Item) -> ()) {
        self.configure = configure
        self.cellClass = cellClass
        super.init(style: .Plain)
        self.items = items
    }

    override func viewDidLoad() {
        tableView.registerClass(cellClass, forCellReuseIdentifier: reuseIdentifier)
    }
    
    // ...
}
```

8:42 To test this, we'll create a custom cell class, `SeasonCell`, to show our seasons.
8:57 `SeasonCell` overrides the initializer and calls `UITableViewCell`'s initializer with the `.Value1` style.
9:12 To make this compile, we also have to implement the required initializer. Again, we use the "Fix all in scope" shortcut to let Xcode take care of this task:

```swift
final class SeasonCell: UITableViewCell {
    override init(style: UITableViewCellStyle, reuseIdentifier: String?) {
        super.init(style: .Value1, reuseIdentifier: reuseIdentifier)
    }
    
    required init?(coder aDecoder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }
}
```

9:29 Now we pass in `SeasonCell.self` when instantiating the seasons view controller.
9:44 For a season, we configure the cell's `textLabel` with the season's title and the `detailLabel` with its number:

```swift
let seasonsVC = ItemsViewController(items: sampleSeasons, configure: { cell, season in
    cell.textLabel?.text = season.title
    cell.detailTextLabel?.text = "\(season.number)"
})
```

## Adding the Cell Class as Generic Parameter

10:03 Our current approach to make the cell type configurable still has major drawbacks. First, the cell that's passed into the `configure` function is always of type `UITableViewCell`. 
10:18 Second, the type of the `cellClass` parameter in the initializer is too loose; `cellClass` should not just be of type `AnyClass`, but rather a subclass of `UITableViewCell`.

10:31 To improve this, we'll add a second generic parameter, called `Cell`, to `ItemsViewController`. 
10:35 We'll also constrain this parameter to be a subclass of `UITableViewCell`:

```swift
final class ItemsViewController<Item, Cell: UITableViewCell>: UITableViewController {
```

10:50 Now we just have to replace all occurrences of `UITableViewCell` with `Cell`.
10:55 We can also completely remove the initializer's `cellClass` property:

```swift
final class ItemsViewController<Item, Cell: UITableViewCell>: UITableViewController {
    // ...
    let configure: (Cell, Item) -> ()
    
    init(items: [Item], configure: (Cell, Item) -> ()) {
        self.configure = configure
        super.init(style: .Plain)
        self.items = items
    }
    
    override func viewDidLoad() {
        tableView.registerClass(Cell.self, forCellReuseIdentifier: reuseIdentifier)
    }
    // ...
}
```

11:17 Lastly, we have to force cast the result of `dequeueReusableCellWithIdentifier` to `Cell`, since the result is always of type `UITableViewCell`. However, we know that the type of the cell is actually `Cell`:

```swift
override func tableView(tableView: UITableView, cellForRowAtIndexPath indexPath: NSIndexPath) -> UITableViewCell {
    let cell = tableView.dequeueReusableCellWithIdentifier(reuseIdentifier, forIndexPath: indexPath) as! Cell
    // ...
}
```

11:43 At the call site, we also remove the `cellClass` parameter, but we still have to tell the compiler what `Cell` actually is.
11:56 We can do that by, for example, specifying the type of the `cell` parameter in the `configure` function:

```swift
let seasonsVC = ItemsViewController(items: sampleSeasons, configure: { (cell: SeasonCell, season) in
    // ...
})
```

## Reacting to Selection

12:22 Another common task within table view controllers is to react to the selection of a cell, often by pushing another view controller onto the navigation stack.
12:37 To implement this, we'll start by initializing a navigation controller with the seasons view controller as its root.
13:17 We also set the frame on the navigation controller instead of on the seasons view controller, and we set the navigation controller's view on the playground page's `liveView` property.
13:28 Lastly, we set a title on the seasons view controller to make the navigation bar visible in the assistant editor:

```swift
let nc = UINavigationController(rootViewController: seasonsVC)
nc.view.frame = CGRect(x: 0, y: 0, width: 320, height: 480)
XCPlaygroundPage.currentPage.liveView = nc.view
```

13:49 To be able to react to selections, we have to add new functionality to our generic `ItemsViewController`.
13:54 We start by implementing the table view's `didSelectRowAtIndexPath` method. Just as we had to delegate cell configuration to the `configure` function, we have to delegate the task of reacting to cell selection to something outside of the generic table view controller.
14:09 To do this, we add another function property, `didSelect`, to the view controller:

```swift
override func tableView(tableView: UITableView, didSelectRowAtIndexPath indexPath: NSIndexPath) {
    let item = items[indexPath.row]
    didSelect(item)
}
```

14:31 This pattern is the same one we demonstrated in the [Connecting View Controllers](/episodes/S01E05-connecting-view-controllers) episode. 
14:36 Generic view controllers play together very well with the approach of controlling the flow of view controllers from the outside.

14:54 The `didSelect` property is of type `(Item) -> ()`, and we add a default value that does nothing:

```swift
var didSelect: (Item) -> () = { _ in }
```

15:14 Now we can set the `didSelect` property on the seasons view controller. 
15:29 The function receives the selected season as parameter so that we can push the episodes view controller onto the stack.
15:43 To create this episodes view controller, we use the same generic view controller class — `ItemsViewController` — that we did for the seasons. We initialize it with `sampleEpisodes` and implement its `configure` function. (Normally we'd configure the episodes view controller depending on the season that got selected, but we'll skip this here.)

```swift
seasonsVC.didSelect = { season in
    let episodesVC = ItemsViewController(items: sampleEpisodes, configure: { cell, episode in
        cell.textLabel?.text = episode.title
    })
    episodesVC.title = season.title
    nc.pushViewController(episodesVC, animated: true)
}
```

17:23 So why didn't we include `didSelect` as a parameter on `ItemsViewController`'s initializer?

17:32 With `didSelect` on the initializer, we'd run into a chicken-and-egg problem. We already need the seasons view controller to initialize the navigation controller (since it is its root view controller), but we can't write the `didSelect` function without a reference to the navigation controller.
17:55 We could solve this in a different way, for example by initializing an empty navigation controller and setting its root view controller later on.

18:05 It's really useful to create an abstraction, like the generic table view controller, for our specific use case. The goal is not to make it reusable in all circumstances and in all projects, because then it would become very complicated to write. However, writing it for a specific use case, even if it's just for two or three instances, is simple and cleans up the code a lot.

19:07 A side benefit of making a view controller generic is that we're almost forced to clean up view controller code. We have to factor out all the specific pieces, and often we end up with something simpler than what we started with.
