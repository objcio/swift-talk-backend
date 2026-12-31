0:07 Let's look at building an account tree. In our sample file, we have a number of transactions, and each transaction changes the balance of some accounts:

```
account Assets:Checking
account Assets:CreditCard
account Expenses:Internet
account Expenses:Internet:Hosting

2016/07/01 Internet Expense
  Expenses:Internet   300 USD
  Assets:CreditCard  -300 USD

2016/07/01 Another Internet Expense
  Expenses:Internet   100 USD
  Assets:Checking    -100 USD

2016/07/01 AWS
  Expenses:Internet:Hosting   50 USD
  Assets:Checking            -50 USD
```

0:27 In our GUI, we see a tree structure of accounts. If we look at the `Expenses:Internet:Hosting` account, it has 50 USD associated with it. The parent account, `Expenses:Internet`, has 450 USD, which is the sum of both of the Internet expenses and the hosting expenses. The total amounts then propagate upward.

0:53 In the text file, we've defined the accounts as a simple list of strings. We use colons in the account name to define the hierarchy, but the list of strings isn't a real tree structure yet: it's a list of accounts, and we have to turn this list into a tree. Once that's complete, we'll have to compute all subtotals and totals.

1:19 There are two interesting things we'll be discussing in this episode. First, we'll look at how turning a list into a tree presents some nice challenges. Later, we'll look at whether we should represent the tree as a class or as a struct.

1:41 Here we have a simplified version of our accounts, which consists of a list of accounts and a balance, though we left out multiple commodities:

```swift
let accounts = [
    Account(name: "Assets:CreditCard", balance: 100),
    Account(name: "Assets:Checking", balance: 200),
    Account(name: "Expenses:Internet", balance: 300),
    Account(name: "Expenses:Internet:Hosting", balance: 400),
]
```

1:59 We'd like to compute a tree structure from the definitions above, like this:

```
Assets
   Assets:CreditCard
   Assets:Checking
Expenses
   Expenses:Internet
      Expenses:Internet:Hosting
```

2:11 If we look at the accounts, we can add the subtotals to each tree node. The `Expenses:Internet:Hosting` node should be 400. The `Expenses:Internet` node should have the sum of `Expenses:Internet` and its child node (`Expenses:Internet:Hosting`), so it should be 700, and the `Expenses` node inherits that 700. We can do the same for the accounts under `Expenses`, and this is the tree we'd like to compute:

```
Assets 300
   Assets:CreditCard 100
   Assets:Checking 200
Expenses 700
   Expenses:Internet 700
      Expenses:Internet:Hosting 400
```

## Creating a Data Structure

2:36 First, we should create a data structure for this. We'll start with a class, and later we can do this as a struct. We'll call it `AccountTree`, and we need some properties: since it's a tree, it'll need child nodes. 

We'll also need a property for the name of the current node. However, rather than specifying it as a string, we'll specify it as an array of strings: the components of the account name (separated by colons). That will make it easier later on. We'll call this property `path`. 
Finally, we need an `amount` property for the current balance of the account:

```swift
class AccountTree {
    let children: [AccountTree]
    let path: [String]
    let amount: LedgerDouble
}
```

3:50 Now we have to add an initializer for this class, and we'll specify default values for each property:

```swift
init(children: [AccountTree] = [], path: [String] = [], amount: LedgerDouble = 0) {
    self.children = children
    self.path = path
    self.amount = amount
}
```

4:36 Now that we have the class, we can create a root node:

```swift
let root = AccountTree()
```

4:51 Even though we're in a playground, we can write a small test for this. After we insert all the accounts into the root node, we expect the root node to have an amount of 1000 (the sum of the expenses and assets).

## Test Driven Development in Playgrounds

5:23 Before we start implementing this, let's add a quick hack to make TDD a bit nicer in playgrounds. We can write a function, `check`, which takes a boolean condition and returns a color. It returns green when the condition is true; otherwise, it returns red. Using `check` gives us a nice red dot indicating that we still have to fix our test:

```swift
func check(_ condition: Bool) -> UIColor {
    return condition ? .green : .red
}

check(root.amount == 1000)
```

6:08 The first thing we need to do is insert all the children. To do this, we can simply loop over all the accounts and insert each account into the root node. Now comes the tricky part, which is writing the `insert` method:

```swift
for account in accounts {
    root.insert(account: account)
}
```

6:42 We can start by writing `insert` in an extension on `AccountTree`. The first thing we have to do here is update the amount of our current node by adding the amount of the inserted node. We also have to make `amount` a `var` property, and then our check works:

```swift
extension AccountTree {
    func insert(account: Account) {
        amount += account.balance
    }
}
```

8:01 We can easily add the next check, which will fail. For example, we could ask the root node for the `Assets` child and check whether its amount is 300:

```swift
check(root.children["Assets"]?.amount == 300)
```

9:01 We modeled our `children` as an `Array`, but we can see from the test that it would have been way more practical to model `children` as a `Dictionary`. So let's make this change in our `AccountTree`:

```swift
class AccountTree {
    let children: [String: AccountTree]
    let path: [String]
    var amount: LedgerDouble
    
    init(children: [String: AccountTree] = [:], path: [String] = [], amount: LedgerDouble = 0) {
        self.children = children
        self.path = path
        self.amount = amount
    }
}
```

9:26 Our test still fails, so we have to do a bit more work in our `insert` method. There are two cases: either there's a dictionary entry for the current account path, in which case we can recursively call `insert`, or we need to first create an entry.

9:52 To be able to call `insert` recursively, we add a helper method, which also takes a remaining path (the remaining path to be inserted). We start by looking at the first component, and if it's there, we can continue inserting. Otherwise, we return. Now that we have a first component, we can verify whether or not the node for the first component is already there. If it's there, we can recursively insert into that node by passing on the new node with the remaining path:

```swift
func insert(account: Account, remainingPath: [String]) {
    amount += account.balance
    
    guard let firstComponent = remainingPath.first else {
        return
    }
    
    if let parentNode = children[firstComponent] {
        parentNode.insert(account: account, remainingPath: Array(remainingPath.dropFirst()))
    } else {
        // TODO
    }
    
}
```

11:42 The `dropFirst` method is the most convenient method to get the array without the first element, but we could have also used range subscripts or `suffix(from:)`. 
11:56 And because `dropFirst` returns an array slice, we need to convert the result into an array.

12:10 If we don't yet have a parent node, we need to create a new parent node and insert into it. We can start with no children and an amount of zero. For the `path`, we can use the `path` of the node we're currently inserting into and append the `firstComponent` of the node that's being inserted:

```swift
let parentNode = AccountTree(path: path + [firstComponent])
```

13:17 We can copy and paste the code from the other branch of the if statement, and finally, we need to insert the `parentNode` into our `children` array. In order to do that, `children` needs to be a mutable property as well:

```swift
func insert(account: Account, remainingPath: [String]) {
    amount += account.balance
    
    guard let firstComponent = remainingPath.first else {
        return
    }
    
    if let parentNode = children[firstComponent] {
        parentNode.insert(account: account, remainingPath: Array(remainingPath.dropFirst()))
    } else {
        let parentNode = AccountTree(path: path + [firstComponent])
        parentNode.insert(account: account, remainingPath: Array(remainingPath.dropFirst()))
        children[firstComponent] = parentNode
    }
    
}
```

13:45  Because we added an extra parameter to `insert`, we need to specify that in our call to `insert` as well:

```swift
for account in accounts {
    root.insert(account: account, remainingPath: account.name.components(separatedBy: ":"))
}
```

## Refactoring

14:17 Our tests now pass, so let's refactor a bit. First, the recursive calls to `insert` are identical. We could pull the call outside of the if statement and lazily create the parent node. The type of `parentNode` will be optional, but after the if statement, we know it can no longer be `nil`, so we can safely use a force-unwrap:

```swift
func insert(account: Account, remainingPath: [String]) {
    amount += account.balance
    
    guard let firstComponent = remainingPath.first else {
        return
    }
    
    var parentNode = children[firstComponent]
    if parentNode == nil {
        parentNode = AccountTree(path: path + [firstComponent])
        children[firstComponent] = parentNode
    }
    parentNode!.insert(account: account, remainingPath: Array(remainingPath.dropFirst()))
    
}
```

15:37 This works, and our tests still pass, but it's not that nice to have the `nil` check, the reassign, and the force-unwrap. Instead, we could do the same thing we did in the [Evaluating Expressions](https://talk.objc.io/episodes/S01E11-evaluating-expressions) episode, where we had a dictionary subscript with a default value.

16:08 We'll write an extension on `Dictionary`, and we can create a custom subscript with an extra parameter for the default value. This way, the subscript doesn't need to return an optional value:

```swift
extension Dictionary {
    subscript(key: Key, or value: Value) -> Value {
        get {
            return self[key] ?? value
        }
        set {
            self[key] = newValue
        }
    }
}
```

## Custom Dictionary Subscript

17:10 The problem with using this subscript is that we also need to insert the node we just created. If we pull it out into a variable, it never gets inserted (the `setter` never gets called):

```swift
var parentNode = children[firstComponent, or: AccountTree(path: path + [firstComponent])]
parentNode.insert(account: account, remainingPath: Array(remainingPath.dropFirst()))
```

17:46 We can solve this by changing our subscript and checking whether or not the node is already there. If it's not, we insert it into the dictionary. But the compiler doesn't like this, because getters are immutable by default. So we need to mark the `getter` as mutating, but this is strange, and a bit of a code smell:

```swift
extension Dictionary {
    subscript(key: Key, orInsert value: Value) -> Value {
        mutating get {
            if self[key] == nil {
                self[key] = value
            }
            return self[key]!
        }
        set {
            self[key] = newValue
        }
    }
}
```

## Refactoring to a struct

19:21 Our test still pass. It's nice that `insert` is a bit shorter, but it would be nicer to have structs and not classes. It would also be better to change `AccountTree` into a struct, and there are several arguments for doing so. First, as a user of the API, it's much nicer if you can work with structs. With structs you have the guarantee that you're working on your private copy of the value, and no one else can mutate it.

20:05 Let's see what happens if we change `class` to `struct`. The `insert` method needs to be marked as `mutating`, and we need to change some `let`s to `var`s. Our code compiles again, but this isn't the promise of type-driven development: we managed to change a few things, the code compiles, and the type checker is happy, but our code broke.

21:01 That's not nice. If it compiles, it should work.

21:09 We have to take a look at the `insert` method, because the account tree is now a value type and it behaves like one. If we assign it to a new variable, a copy gets made. This is what we do in the `insert` method — we assign the node to the `parentNode` variable:

```swift
var parentNode = children[firstComponent, orInsert: AccountTree(path: path + [firstComponent])]
parentNode.insert(account: account, remainingPath: Array(remainingPath.dropFirst()))
```

21:42 Let's look at a simple example. If we have an array of `String`s, and if we pull out the first element, we can mutate that element. However, that doesn't change the `String` in the original array:

```swift
var array = ["one", "two"]
var firstString = array[0]
firstString.append("!")
array[0] // "one"
```

22:21 This is because of value semantics. When we assign the string to the `firstString` variable, a copy gets made. If we want to change the element in the array, we shouldn't operate on a copy. Instead, we should directly mutate it:

```swift
array[0].append("!")
```

22:47 In a way, when we had to change the `let` to a `var` in the `insert` method, this is where we should have known we were making a copy. We can fix that by not pulling the `parentNode` into a variable, but instead by calling our `insert` method directly on the result of the subscript. This makes our tests pass again:

```swift
children[firstComponent, orInsert: AccountTree(path: path + [firstComponent])].insert(account: account, remainingPath: Array(remainingPath.dropFirst()))

```

23:18 Let's refactor it a bit. Because we're modifying the dictionary subscript in place, we can use our previous subscript definition: the version that doesn't automatically insert. This allows us to make the getter immutable again.

23:57 We can also pull out the creation of the parent node. (In the future, we might optimize this by using an `@autoclosure`.)

```swift
let newNode = AccountTree(path: path + [firstComponent])
children[firstComponent, or: newNode].insert(account: account, remainingPath: Array(remainingPath.dropFirst()))
```

24:58 Additionally, we can pull out the computation of the `remainingPath`:

```swift
let remainingPath = Array(remainingPath.dropFirst())
```

## Writing `decompose`

24:57 Often, when you write recursive algorithms on arrays, it can be very useful to have a single operation that returns the first element and the remaining array. If the array is empty, it should return `nil`. We can write that as a property, `decompose`, in an extension on `Array`:

```swift
extension Array {
    var decompose: (Element, [Element])? {
        guard !isEmpty else { return nil }
        return (self[0], Array(self.dropFirst()))
    }
}
```

Using `decompose` will clean up our `insert` method:

```swift
mutating func insert(account: Account, remainingPath: [String]) {
    amount += account.balance
    
    guard let (firstComponent, remainingPath) = remainingPath.decompose else {
        return
    }
    
    let newNode = AccountTree(path: path + [firstComponent])
    children[firstComponent, or: newNode].insert(account: account, remainingPath: remainingPath)
}
```

26:35 When you're writing these kinds of algorithms on structs, it's a little trickier at first. For starters, you really have to think about mutating the struct in place. You can't make copies, and you have to get used to that. There are also other tradeoffs: with structs, we can't create cyclical data structures. For example, we couldn't have a pointer back to the parent node. With classes, this would have been easy. Also, if you're working with Cocoa, you might need to use classes, rather than structs, which could require some extra work.
