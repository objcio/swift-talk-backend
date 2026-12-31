0:06 Today let's talk about table views and continue the work from [episode #6](https://talk.objc.io/episodes/S01E06-generic-table-view-controllers). We're going to add support for multiple cells in a generic way. 
0:27 We'll show a simple solution, yet it took us a long time to come up with it. We already experimented with multiple cells during the recording of episode #6, but we weren't satisfied with the results. In the [Q&A episode](https://talk.objc.io/episodes/S01E09-q-a), we also got questions about this, but our answer was that we didn't know a nice way to support multiple cells in a generic way.
1:05 Recently, at a conference, someone asked us again, and this time we took the challenge and found a good solution after trying for a while.

1:24 Let's revisit what we built last time around. We have an `ItemsViewController` and it's generic over two parameters: the `Item` and the `Cell` types. `Cell` has to be a subclass of `UITableViewCell`. In the initializer, we can see that we pass in an array of `Item`s, and there's a `configure` function, which configures a cell given an item.
2:00 The nice thing about this view controller is that the `configure` function gets the `Item` and the `Cell` with the correct types, so you don't need to do any casting; this is all done in the implementation of the view controller, which makes the code very safe:

```swift
final class ItemsViewController<Item, Cell: UITableViewCell>: UITableViewController {
    // ...

    init(items: [Item], configure: @escaping (Cell, Item) -> ()) {
       // ...
    }

    // ...
}
```


2:20 If we look at the usage of `ItemsViewController`, we see that we can use it to make a view controller representing artists. In the `configure` function, we get a cell and an `Artist` value, and we can set the cell's `textLabel.text`. If we change `artists` to `albums`, we see that the code doesn't compile anymore. Now we need to say `item.title` because `item` is now an `Album` value:

```swift
let artists: [Artist] = [
    Artist(name: "Prince"),
    Artist(name: "Glen Hansard"),
    Artist(name: "I Am Oak")
]

let recentItemsVC = ItemsViewController(items: artists, configure: { cell, item in
    cell.textLabel?.text = item.name
})
```

2:53 This is already a big advantage of using generics: we get type safety. However, because of the generic cell, we can't handle multiple cell types; we only have a single generic parameter for the cell type. There's no obvious way to change this.

## An Enum with Multiple Values

3:25 Before we fix this, let's take a look at having different types of values. Let's say we're building a music app and we want to display a list of recently played items. A recently played item can be either an `Artist` or an `Album`. We can represent this using an enum, `RecentItem`, with a case for `Artist` and a case for `Album`:

```swift
enum RecentItem {
    case artist(Artist)
    case album(Album)
}
```

4:05 We can now create some sample data with artists and albums. By specifying the type of the array explicitly, we can use the shorthand notation for creating enum values:

```swift
let recentItems: [RecentItem] = [
    .artist(artists[0]),
    .artist(artists[1]),
    .album(albums[1])
]
```

4:42 In our view controller, we can now pass in the `recentItems`. Then we'll also have to change our `configure` function and switch over the enum value:

```swift
let recentItemsVC = ItemsViewController(items: recentItems, configure: { cell, item in
    switch item {
    case .artist(let artist):
        cell.textLabel?.text = artist.name
    case .album(let album):
        cell.textLabel?.text = album.title
    }
})
```

5:34 It's simple to do this without modifying `ItemsViewController`, but it's limited as well: we only have a single cell type.

5:58 This was just the first step. If we want to have different ways of displaying albums and artists, we need two different cell types. Implementing this is a bit trickier. As a disclaimer: the solution we came up with took us quite a while to write. Before finding this solution, we ended up with very complicated solutions that just didn't feel right. 

6:48 In the end, we realized that in order to prepare a cell, you need three pieces of information: the reuse identifier, the cell type, and a configure function. This is the approach we'll take: we'll bundle these three things in a struct, and then we'll see how to work with it.

## The `CellDescriptor` Struct

7:12 The `CellDescriptor` struct will have three properties. The first property is the `cellType`; this is a type. The second property is simple: the reuse identifier. The third property is the `configure` function. We can copy its type from our view controller. However, `configure` has two generic types, `Cell` and `Item`, which we'll need to provide somehow. In order for that to work, we need to make `CellDescriptor` generic as well, and again, we can copy that from our view controller:

```swift
struct CellDescriptor<Item, Cell: UITableViewCell> {
    let cellClass: UITableViewCell.Type
    let reuseIdentifier = "Cell"
    let configure: (Cell, Item) -> ()
}
```

8:20 Unfortunately, if we want to use our `CellDescriptor`, we need a function in our view controller that gives a `CellDescriptor` for a given `Item`. However, we can't really provide sensible types for the generic parameters of `CellDescriptor`. We can use `RecentItem` and `UITableViewCell`, but then we lose type safety. Or we can use `Artist` and `ArtistCell`, but then we can't use any other types. This is exactly the question we struggled with the most in solving our problem: what value should the generic parameter have?

```swift
let cellDescriptor: (Item) -> CellDescriptor<?, ?>
```

9:33 The key to the solution was getting rid of the generic parameters by erasing the types. Instead of making the struct generic, we'll write a generic initializer. The initializer takes two parameters: the reuse identifier and the configure function. This way, we can instantiate a new value in a type-safe way. Inside the `CellDescriptor`, we can erase the types. First, we assign the `cellClass` to `Cell.self`. Then, we store the `reuseIdentifier`. Finally, we need to store the `configure` function:

```swift
struct CellDescriptor {
    let cellClass: UITableViewCell.Type
    let reuseIdentifier = "Cell"
    let configure: (Cell, Item) -> ()
    init<Item, Cell: UITableViewCell>(reuseIdentifier: String, configure: @escaping (Cell, Item) -> ()) {
        self.cellClass = Cell.self
        self.reuseIdentifier = reuseIdentifier
        self.configure = ...
    }
}
```

10:43 We can't just simply say `self.configure = configure`, because in our property, the `Cell` and `Item` types are no longer available. We could change those types to `UITableViewCell` and `Any`, but then our types wouldn't match. This is where type erasure comes in: in the initializer, we know the types are correct. However, to erase them, we have to wrap `configure` in a new closure expression and force cast the parameters. This is safe because we know that they'll have the right types:

```swift
struct CellDescriptor {
    let cellClass: UITableViewCell.Type
    let reuseIdentifier = "Cell"
    let configure: (UITableViewCell, Any) -> ()
    init<Item, Cell: UITableViewCell>(reuseIdentifier: String, configure: @escaping (Cell, Item) -> ()) {
        self.cellClass = Cell.self
        self.reuseIdentifier = reuseIdentifier
        self.configure = { cell, item in
            configure(cell as! Cell, item as! Item)
        }
    }
}
```

## Refactoring the View Controller

12:15 In our `ItemsViewController`, we can remove the generic parameter for `Cell`, and we can remove the `reuseIdentifier` property. Instead of `configure`, we'll pass in the `cellDescriptor` function:

```swift
final class ItemsViewController<Item>: UITableViewController {
    var items: [Item] = []
    let cellDescriptor: (Item) -> CellDescriptor
    // ...
    
    init(items: [Item], cellDescriptor: @escaping (Item) -> CellDescriptor) {
        self.cellDescriptor = cellDescriptor
        ...
    }

    // ...
    }


```

13:01 In `viewDidLoad`, we registered the cell, but this will have to change. We could map over all the `items` to get all the reuse identifiers, but instead, we'll register the cells lazily just before we dequeue them.

13:28 In `tableView(_:cellForRowAt)` we'll have to make some changes. We'll start by getting the `item` for the index path. Given the item, we can get the cell descriptor. In the descriptor, we have the reuse identifier, the cell class, and the configure function. We still need to make sure to only `register` the cell once per reuse identifier:

```swift
override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
    let item = items[indexPath.row]
    let descriptor = cellDescriptor(item)
    
    tableView.register(descriptor.cellClass, forCellReuseIdentifier: descriptor.reuseIdentifier)

    let cell = tableView.dequeueReusableCell(withIdentifier: descriptor.reuseIdentifier, for: indexPath)
    descriptor.configure(cell)
    return cell
}

```

14:24 To prevent registering more than once, we'll maintain a set of reuse identifiers. We'll add a property to our view controller:

```swift
var reuseIdentifiers: Set<String> = []
```

14:46 When registering the cell, we can wrap it inside an if statement to make sure it only happens once:

```swift
if !reuseIdentifiers.contains(descriptor.reuseIdentifier) {
    tableView.register(descriptor.cellClass, forCellReuseIdentifier: descriptor.reuseIdentifier)
    reuseIdentifiers.insert(descriptor.reuseIdentifier)
}
```

## Using the New Code

15:41 To use this, we'll first need two simple cell classes. They don't look pretty, but for illustration purposes, they look different:

```swift
final class ArtistCell: UITableViewCell {
    override init(style: UITableViewCellStyle, reuseIdentifier: String?) {
        super.init(style: .value1, reuseIdentifier: reuseIdentifier)
    }
    
    required init?(coder aDecoder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }
}

final class AlbumCell: UITableViewCell {
    override init(style: UITableViewCellStyle, reuseIdentifier: String?) {
        super.init(style: .value2, reuseIdentifier: reuseIdentifier)
    }
    
    required init?(coder aDecoder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }
}
```

16:07 When we create our view controller, we need to pass in a `cellDescriptor` function instead of a `configure` function. In place of configuring the cell, we now have to return a `CellDescriptor`. In the artist case, we return a cell descriptor with a reuse identifier and a configure function. The configure function has two parameters: the cell and the item, the latter of which is of type `RecentItem`. When implementing it, we can see that we don't even need the `item` parameter:

```swift
let recentItemsVC = ItemsViewController(items: recentItems, cellDescriptor: { item in
    switch item {
    case .artist(let artist):
        return CellDescriptor(reuseIdentifier: "artist", configure: { cell, item in
            cell.textLabel?.text = artist.name
        })
    case .album(let album):
        // TODO
    })
})

```

17:19 Because we're in the `cellDescriptor` function, we already have access to the `artist` value in the scope above the closure. It would even be inconvenient to use the `item` value, because we'd have to switch over it again or somehow unwrap it. Therefore, we can remove the `item` parameter.

## Simplifying the `CellDescriptor`

17:54 In the `CellDescriptor` struct, we can remove the parameter everywhere. We can also remove the generic parameter `Item` from the initializer and the force cast from the `configure` wrapper:

```swift
struct CellDescriptor {
    let cellClass: UITableViewCell.Type
    let reuseIdentifier: String
    let configure: (UITableViewCell) -> ()
    
    init<Cell: UITableViewCell>(reuseIdentifier: String, configure: @escaping (Cell) -> ()) {
        self.cellClass = Cell.self
        self.reuseIdentifier = reuseIdentifier
        self.configure = { cell in
            configure(cell as! Cell)
        }
    }
}
```

18:20 In `tableView(:cellForRowAt)`, we can also remove the second parameter.

18:28 Finally, we can remove the parameter from the code that creates the view controller. Now we can also implement the case for albums by changing the reuse identifier, the cell type, and the `configure` function:

```swift
let recentItemsVC = ItemsViewController(items: recentItems, cellDescriptor: { item in
    switch item {
    case .artist(let artist):
        return CellDescriptor(reuseIdentifier: "artist", configure: { (cell: ArtistCell) in
            cell.textLabel?.text = artist.name
        })
    case .album(let album):
        return CellDescriptor(reuseIdentifier: "album", configure: { (cell: AlbumCell) in
            cell.textLabel?.text = album.title
        })
    }
})
```

19:26 Our `cellDescriptor` function is now very safe; registering, dequeuing, and force casting are done by the view controller in a safe way. We could still provide duplicate reuse identifiers, but everything else is type safe. In a way, it's very similar to the version of `ItemsViewController` that we started out with: from the outside, we get a type-safe interface. In the implementation of `ItemsViewController`, there's only a single force cast (and it's safe).

## Refactoring

19:57 Let's refactor our code a bit. We can move the `configure` function for an artist cell into an extension on `Artist`:

```swift
extension Artist {
    func configureCell(_ cell: ArtistCell) {
        cell.textLabel?.text = name
    }
}
```

20:52 We can do the same thing for `Album`:

```swift
extension Album {
    func configureCell(_ cell: AlbumCell) {
        cell.textLabel?.text = title
    }
}
```


20:55 This makes our `cellDescriptor` function quite simple:

```swift
let recentItemsVC = ItemsViewController(items: recentItems, cellDescriptor: { item in
    switch item {
    case .artist(let artist):
        return CellDescriptor(reuseIdentifier: "artist", configure: artist.configureCell)
    case .album(let album):
        return CellDescriptor(reuseIdentifier: "album", configure: album.configureCell)
    }
})
```


21:43 We can take another step and write `cellDescriptor` as a computed property on `RecentItem`:

```swift
extension RecentItem {
    var cellDescriptor: CellDescriptor {
        switch self {
        case .artist(let artist):
            return CellDescriptor(reuseIdentifier: "artist", configure: artist.configureCell)
        case .album(let album):
            return CellDescriptor(reuseIdentifier: "album", configure: album.configureCell)
        }
    }
}
```

22:21 This cleans it up even more. The parts are all loosely coupled: we can easily provide different `cellDescriptor`s for `RecentItem` if we want to display it in different table views. Likewise, we can have multiple `configure` methods on `Artist` and `Album` for different cell types.

22:53 Looking back at `CellDescriptor`, we can once more see that it's very simple: it stores the three properties, and the only logic in there is erasing the type of `Cell`. The view controller can come in handy if you have more than one place in your app where you have multiple cell types in a single table view. If you only need it once, you could also write it for the specific types instead of making it generic. Yet even the abstract version is still very understandable.
