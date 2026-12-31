00:06 Today we'll use our previously built reactive data structures, `RList` and `RArray`, to drive a table view controller. Up to this point, it's been a somewhat theoretical exercise to build these types, but we finally get to do something practical with them.

00:31 Back in [episode #64](https://talk.objc.io/episodes/S01E64-driving-table-view-animations), we made a data structure that served as an alternative to `NSFetchedResultsController` — without the reliance on Core Data — and we used it to easily drive table view animations. It becomes more complicated when we want to transform the array behind a table view; when we filter and sort the table view, we have to figure out how changes to the original array affect the table view. 

01:02 For example, when a table view is displaying a filtered array and a new element is inserted into the original, unfiltered array, we have to calculate either whether a new row needs to be inserted in the table and at which position, or whether the element needs to be ignored according to the filter settings. Our reactive array, `RArray`, solves this problem.

## Table View Controller with a Simple Array

01:35 We start out with a generic table view controller that takes a simple array for its data and a method to configure a cell. The rest is pretty standard boilerplate code:

```swift
final class TableViewController<A>: UITableViewController {
    let configure: (A, UITableViewCell) -> ()
    let items: [A]
    
    init(_ items: [A], configure: @escaping (A, UITableViewCell) -> ()) {
        self.items = items
        self.configure = configure
        super.init(style: .plain)
    }
    
    // ...
    
    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "Identifier", for: indexPath)
        let item = items[indexPath.row]
        configure(item, cell)
        return cell
    }
}
```

02:06 We initialize an array and a table view controller:

```swift
let arr = ["one", "two", "three", "four"]

let vc = TableViewController(arr, configure: { item, cell in
    cell.textLabel?.text = "\(item)"
})
```

## Reactive Array

02:19 To change the array displayed in this table view, we'd have to replace the array and reload the data, but we want to insert and remove individual rows. The first step is refactoring the table view controller to take a reactive array. We change the sample data; calling the static convenience method `RArray.mutable` returns a reactive array and a method to change this array:

```swift
let (arr, change) = RArray.mutable(["one","two","three","four"])
```

03:21 `TableViewController` now has to take an `RArray` and store the initial value as its data:

```swift
final class TableViewController<A>: UITableViewController {
    let configure: (A, UITableViewCell) -> ()
    private(set) var items: [A]
    
    init(_ items: RArray<A>, configure: @escaping (A, UITableViewCell) -> ()) {
        self.items = items.initial
        self.configure = configure
        super.init(style: .plain)
    }

    // ...
}
```

03:46 In order to test the changing of the array, we asynchronously insert an element after one second:

```swift
DispatchQueue.main.asyncAfter(.now() + .seconds(1)) {
    change(.insert("five", at: 4))
}
```

04:41 Nothing happens yet, because we aren't observing the `changes` property of the reactive array, and `RArray` doesn't really have a way to observe the latest changes. However, because we know we're only appending to the list of changes, we can abuse the `reduce` method to observe `changes`. The `reduce` method calls us with every change, which we'll then apply to the table view:

```swift
init(_ items: RArray<A>, configure: @escaping (A, UITableViewCell) -> ()) {
    self.items = items.initial
    self.configure = configure
    super.init(style: .plain)
    items.changes.signal.observeValues { list in
        _ = list.reduce((), { _, change in
            self.apply(change)
        })
    }
}
```

06:51 We said we're abusing the `reduce` method because we're not actually returning anything to a reduced result, but rather only applying the changes as a side effect. Next, we write the `apply` method. Before calling the corresponding table view methods to insert and remove rows, we have to apply each change to our local array using our previously written `apply` method for arrays:

```swift
func apply(_ change: ArrayChange<A>) {
    items.apply(change)
    switch change {
    case let .insert(_, at: idx):
        tableView.insertRows(at: [IndexPath(row: idx, section: 0)], with: .automatic)
    case let .remove(at: idx):
        tableView.deleteRows(at: [IndexPath(row: idx, section: 0)], with: .automatic)
    }
}
```

09:57 We need to hold on to the `Disposable` returned by `observeValues` in order to keep the observer alive:

```swift
final class TableViewController<A>: UITableViewController {
    // ...
    var disposables: [Any] = []
    
    init(_ items: RArray<A>, configure: @escaping (A, UITableViewCell) -> ()) {
        // ...
        disposables.append(items.changes.signal.observeValues { list in
            _ = list.reduce((), { _, change in
                self.apply(change)
            })
        })
    }

    // ...
}
```

10:33 This works: a new row with "five" appears in the table view. This means we can move on to the fun part and try out the filter functionality of `RArray`. 

## Filtering and Sorting

10:57 In the place where we pass in the array to the table view controller, we chain a filter operation that only allows strings longer than three characters:

```swift
let vc = TableViewController(arr.filter { $0.count > 3 } , configure: {/*...*/})
```

11:24 Now we only see the words three, four, and — a second later — five in the table. We inserted "five" into the original array, but the change is funneled through the filter for us. Between the last episode and this one, we also added `sort` so that we can compose these operations:

```swift
let vc = TableViewController(arr.filter { $0.count > 3 }.sort(>) , configure: {/*...*/})
```

## Pros and Cons

12:21 We ended up with a very declarative way to feed a filtered and sorted array to a table view. Any changes to the original array are translated through these operations. So thanks to the reactive array, we no longer need a results controller.

12:58 This approach makes it easy to, for example, load in data from the web and add it to an already configured table view; any filtering and sorting is done automatically. When loading in a new data set, we just have to calculate a diff in order to add the necessary changes to the reactive array.

13:52 The downside is we had to write a lot of infrastructure before we could ultimately call on it in a very simple way. Adding more methods is possible, and although it might be a lot of work to implement, once new functionality is in place, it's very easy to use.

14:13 Our reactive data structure is more transparent than a results controller, because the functionality is integrated into the data type itself. Its operations are also more composable: we can chain them however we want.

14:27 The reactive array doesn't have to be combined with a table view. Another use case could be to display a sum in a label by reducing a filtered array of integers. A collection view is an obvious alternative to the table view, but we could also show some sorted and filtered views in a stack view.

15:10 The technique is very experimental, but it's also promising. Let's see how we can push it even further in the future.
