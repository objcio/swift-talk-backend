00:06 We've talked about generic table view controllers a lot in the past, and when it concerned the subject of applying model changes to the table view, we always took a shortcut by calling `reloadData`. Today we'll look at how to update a table view in a smarter and animated way by looking at individual changes and calling the appropriate methods of the table view.

00:48 Core Data provides the behavior we're looking for in `NSFetchedResultsController`. We'll implement something similar to this controller but without the reliance on Core Data.

## Setup

01:19 We've built a simple table view controller with a `Store`, providing names as strings. We've subscribed to the store's changes, but we're ignoring the reported changes — we simply reload the entire table view whenever a change occurs:

```swift
let store = Store()

final class TableViewController: UITableViewController {
    var names: [String] = []
    
    override func viewDidLoad() {
        super.viewDidLoad()
        tableView.register(UITableViewCell.self, forCellReuseIdentifier: "cell")
        store.subscribeMultiple { [weak self] _ in
            guard let strongSelf = self else { return }
            strongSelf.names = store.items.sorted()
            strongSelf.tableView.reloadData()
        }
    }
    
    // ...
}
```

01:37 Because we're sorting the store's items, it's hard to figure out what exactly changed. For example, if a new name is added, we have to find the position at which the name was inserted into the sorted array and update the table view using that index. Additionally, if there are multiple changes, we have to process them in the correct order.

02:18 The store tells us about the elements that were inserted or deleted. We're going to translate this into index paths that the table view can use to insert and remove rows.

02:44 For this, we'll write a `SortedArrayController`. It'll sort an initial array and, as changes come in, update the array and report back the inserted and deleted indices. We'll use `SortedArray`, like we've seen before in a couple of previous episodes, as the backing store.

## SortedArrayController

03:28 `SortedArrayController` is generic over its element type. For now, we'll constrain the element type to be `Comparable` — in production code, we'd actually provide custom ways to sort elements (using sort descriptors or a sorting closure), in order to support elements of any type. We initialize the controller with an unsorted array of elements:

```swift
final class SortedArrayController<Element: Comparable> {
    let sortedArray: SortedArray<Element>
    
    init(unsorted: [Element]) {
        sortedArray = SortedArray(unsorted: unsorted)
    }
}
```

05:10 Back in the `TableViewController`, we replace the property holding an array of names with a `SortedArrayController`. We have to update the rest of the view controller to use this names controller's sorted array. We initialize the names controller in `viewDidLoad`, where we're sure we can access the contents of the `Store`:

```swift
final class TableViewController: UITableViewController {
    var namesController: SortedArrayController<String>!

    override func viewDidLoad() {
        super.viewDidLoad()
        namesController = SortedArrayController(unsorted: store.items)
        // ...
    }
    
    // ...
}
```

07:17 As a first step of implementing the store subscription, we'll subscribe to single changes (and we'll handle multiple simultaneous changes again later). When we get a change from the store, we want to apply that change to the `SortedArrayController` and get back changes for the table view:

```swift
final class TableViewController: UITableViewController {
    var namesController: SortedArrayController<String>!
    
    override func viewDidLoad() {
        super.viewDidLoad()
        namesController = SortedArrayController(unsorted: store.items)
        tableView.register(UITableViewCell.self, forCellReuseIdentifier: "cell")
        store.subscribe { [weak self] change in
            guard let strongSelf = self else { return }
            strongSelf.namesController.apply(change)
        }
    }
    
    // ...
}
```

08:05 To `apply` the change, we switch over it. In this demo, we only have insertions and deletions, but it'd be easy to expand this to other possible changes, like moves and data updates:

```swift
final class SortedArrayController<Element: Comparable> {
    // ...
    
    func apply(_ change: Store.Change<Element>) {
        switch change {
        case .insert(let element):
            // TODO
        case .delete(let element):
            // TODO
        }
    }
}
```

09:06 Before we can update the sorted array, we have to make it variable. Now we can insert and remove elements. We make the `apply` method return the index that the table view can use to update, and it's wrapped in a `TableViewChange` enum. The insert method of `SortedArray` returns the index we need, but when we remove an element from `SortedArray`, we have to first look up the index:

```swift
final class SortedArrayController<Element: Comparable> {
    var sortedArray: SortedArray<Element>
    
    enum TableViewChange {
        case insert(Int)
        case delete(Int)
    }
    
    // ...
    
    func apply(_ change: Store.Change<Element>) -> TableViewChange {
        switch change {
        case .insert(let element):
            return .insert(sortedArray.insert(element))
        case .delete(let element):
            let deletedIndex = sortedArray.index(of: element)!
            sortedArray.remove(at: deletedIndex)
            return .delete(deletedIndex)
        }
    }
}
```

11:12 When we look up the index of the element to delete, an optional integer is returned. We'll follow the same behavior as `Array`, which crashes when you want to delete a non-existing element. Developers expect this to happen, so we can force-unwrap the index.

## Applying Changes to Table View

11:47 The next step is to apply the table view changes. We add a new method to the view controller that applies changes from the store and updates the table view. We use the table view's standard methods, for which we have to create an array of index paths with the single changed index:

```swift
final class TableViewController: UITableViewController {
    var namesController: SortedArrayController<String>!
    
    override func viewDidLoad() {
        // ...
        store.subscribe { [weak self] change in
            self?.update(with: change)
        }
    }
    
    func update(with change: Store.Change<String>) {
        let tableViewChange = namesController.apply(change)
        switch tableViewChange {
        case .insert(let index):
            tableView.insertRows(at: [IndexPath(row: index, section: 0)], with: .automatic)
        case .delete(let index):
            tableView.deleteRows(at: [IndexPath(row: index, section: 0)], with: .automatic)
        }
    }

    // ...
}
```

14:44 Running this code, we see the table view perform animated updates for the first time, but we're still only handling single updates. Next, we'll expand to handle multiple updates. That can be quite tricky, so it's a good thing we're writing this generic `SortedArrayController` that we can use over and over again.

## Multiple Changes

15:21 Following the documentation of `UITableView`, we have to perform multiple updates to the table view in a block, enclosed by calls to `beginUpdates` and `endUpdates`. Within that block, we tell the table view which rows to insert and which rows to delete. The insertions have indices that describe the positions after updates have been applied. The deletions are indices describing positions before any updates. It makes sense when you think about it, but it's easy to make mistakes, so let's do this once and for all.

16:34 We subscribe to multiple changes, we let the `update(with:)` method take an array of changes, and we update `SortedArrayController` to handle an array of changes as well:

```swift
final class SortedArrayController<Element: Comparable> {
    // ...
    func apply(_ changes: [Store.Change<Element>]) -> TableViewChange {
        // TODO
    }
}

final class TableViewController: UITableViewController {
    // ...
    override func viewDidLoad() {
        // ...
        store.subscribeMultiple { [weak self] changes in
            self?.update(with: changes)
        }
    }
    
    func update(with changes: [Store.Change<String>]) {
        let tableViewChanges = namesController.apply(changes)
        // TODO
    }
    // ...
}
```

17:13 In `SortedArrayController.apply`, we can separate all the insertions and deletions by looping over the array of changes. We collect the items to be inserted and the indices of elements that should be removed:

```swift
func apply(_ changes: [Store.Change<Element>]) -> TableViewChange {
    var itemsToBeInserted: [Element] = []
    var indicesToBeDeleted: [Int] = []
    for change in changes {
        switch change {
        case .insert(let element):
            itemsToBeInserted.append(element)
        case .delete(let element):
            let deletedIndex = sortedArray.index(of: element)!
            indicesToBeDeleted.append(deletedIndex)
        }
    }
    
    // ...
}
```

19:11 We can't loop over the changes array and remove elements immediately, because we need to collect all the element's indices as they are before performing any updates. For the same reason, we can't yet insert the new elements, but we have to go over the data a couple of times to collect all the indices and perform the changes.

20:10 The return type of the `apply` method should change because we want to return information about all inserted and removed indices. We change the `TableViewChange` enum into a struct that holds all the info:

```swift
struct TableViewChanges {
    var inserts: [Int]
    var deletes: [Int]
}
```

21:00 The next step is to deal with the indices to be deleted. When we remove an element from the array, all indices following that element change. So we should remove elements starting with the last one and traversing backward toward the beginning of the array:

```swift
func apply(_ changes: [Store.Change<Element>]) -> TableViewChanges {
    // ...

    for index in indicesToBeDeleted.sorted().reversed() {
        sortedArray.remove(at: index)
    }

    // ...
}
```

22:15 On a side note: `reversed()` is an O1 operation, meaning it doesn't actually reverse the array. Rather it's just a different view on the data.

22:42 To handle the elements to be inserted, we have a similar situation as with the deletions. We have to insert the elements in order, starting with the element that has the lowest index and ending with the element that will come last in the array, so we sort the new elements before we insert them. As we go, we collect the indices where elements are inserted:

```swift
func apply(_ changes: [Store.Change<Element>]) -> TableViewChanges {
    // ...
    
    var insertedIndices: [Int] = []
    for element in itemsToBeInserted.sorted() {
        let index = sortedArray.insert(element)
        insertedIndices.append(index)
    }
    
    // ...
}
```

24:18 This operation might seem like a good candidate for using `map`, but we like to follow the unwritten rule that `map` shouldn't be used for side effects (like inserting elements into an array).
 
24:46 We complete the `apply` method by returning the two arrays of indices wrapped in the new `TableViewChanges` struct:

```swift
func apply(_ changes: [Store.Change<Element>]) -> TableViewChanges {
    // ...
    
    return TableViewChanges(inserts: insertedIndices, deletes: indicesToBeDeleted)
}
```

25:42 In the view controller, we have to apply the returned `TableViewChanges` to the table view in a block of updates. We map over the arrays of indices to turn them into arrays of index paths:

```swift
func update(with changes: [Store.Change<String>]) {
    let tableViewChanges = namesController.apply(changes)
    tableView.beginUpdates()
    let inserts = tableViewChanges.inserts.map { IndexPath(row: $0, section: 0) }
    tableView.insertRows(at: inserts, with: .automatic)
    let deletes = tableViewChanges.deletes.map { IndexPath(row: $0, section: 0) }
    tableView.deleteRows(at: deletes, with: .automatic)
    tableView.endUpdates()
}
```

## Discussion

27:57 We run the app and see the table view animating with multiple updates at once. We could ask ourselves if we've done everything correctly or if the app could crash at any point. One idea to test the code is to look at the actual content of the data model and check that the table view always shows the same content. Alternatively, we could compare the results of our `SortedArrayController` to an `NSFetchedResultsController`.

28:36 There are some aspects of the `SortedArrayController` we could improve upon in the future. One of them is the name: we're not sure if it's actually a controller, even though we're following the example of Cocoa's array controller.

We could also consider making `SortedArrayController` into a struct. This would work in the current use case, but we'd need a class if we want to conform to protocols like `UITableViewDataSource`. Finally, as mentioned before, it would be good to allow a custom sorting function rather than relying on the `Comparable` protocol.

29:17 The code comes with some disclaimers too. We're not handling all possible data changes like moves and pure updates, nor do we support the use of sections. The `SortedArrayController` also has some implicit expectations, e.g. elements should be unique. And some combined updates, like inserting an element and immediately removing that element, wouldn't work. Maybe we can get rid of these limitations another time.