00:06 Today we're back with Károly to look at some cool topics from his book, [*Optimizing Collections*](https://www.objc.io/books/optimizing-collections/). After working with binary trees last time, we'll continue by implementing red-black trees and looking at how they solve some problems that can occur with binary trees.

## Inserting Sorted Values in BinaryTree

00:38 Insertion seemed to work great for binary trees. However, we'll look at an issue that occurs when we insert values from a sorted array. We adjust a benchmark task from last time so that it inserts a sorted array of integers into the `BinaryTree` instead of a randomly ordered one. We do so by simply creating a new range based on the input array's size:


```swift
benchmark.addSimpleTask(title: "BinaryTree.insert (sorted)") { input in
    var tree = BinaryTree<Int>.empty
    for value in 0..<input.count {
        tree.insert(value)
    }
}
```

01:59 Running this benchmark, we see a big difference between the old and new versions. The new sorted variant, illustrated by the red curve, is much slower:

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-insertion-sorted-benchmark.png)

02:26 When we're inserting values into trees containing approximately 4,000 elements, there's a time difference of two orders of magnitude between the sorted and unsorted versions. Let's see why this occurs. 

02:59 Since [the last time we covered this topic](https://talk.objc.io/episodes/S01E56-binary-search-trees), we've added some visualization code that draws trees. We create a tree and render an image of it:

```swift
var tree = BinaryTree<Int>.empty
for x in 0..<10 {
    tree.insert(x)
}
tree.render()
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-unbalanced-tree.png)

03:54 This clearly shows the problem. After inserting values from a sorted array, our implementation of `BinaryTree` doesn't result in a nicely balanced tree structure, but rather a sequence of serial subtrees. To insert each next value, we have to go down the entire sequence, which explains why it takes increasingly longer.

04:36 We can shuffle the input array to illustrate the trees we got before from randomly inserting values:

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-unbalanced-tree-shuffled.png)

04:54 This tree isn't well balanced either, but at least there are some branches, which is because we've inserted values in a random order. However, when inserting sorted values, we always get the former result, without branches. We want to fix this by implementing a different kind of tree.

## Red-Black Trees

05:32 We have to prevent the tree from becoming too lopsided after inserting a new element. This means we have to reorganize the tree slightly in order to make it more balanced.

05:51 Red-black trees do exactly this by giving each node a color: either red or black. Before we go into the rules of these colors, we can already refactor our tree with a color field.

06:23 We could just use a Boolean, but to follow the tradition, we introduce a `Color` enum and we add a color field to our tree:

```swift
enum Color {
    case red
    case black
}

enum BinaryTree<Element: Comparable> {
    case empty
    indirect case node(Color, Element, BinaryTree<Element>, BinaryTree<Element>)
}
```

07:06 Red-black trees follow three rules. First, the top of the tree must be black. Second, a red node may not have any red children — in other words, no two connected nodes can be red. 

08:13 The third rule actually balances the tree and is therefore the most complicated one. It states that every possible path down the tree must contain the same number of black nodes.

08:27 If the number of black nodes is the same for all paths, the tree must be somewhat balanced. The second rule limits the number of red nodes, so together these rules enforce a better balance.

09:14 We'll implement the three rules in the `inserting` method, starting with the `empty` case. Keeping the first rule in mind (that the top of the tree must be black), we could be tempted to make the new node black, but painting a new node red will turn out to be a good way to start, since inserting a red node never breaks rule number three (requiring the same number of black nodes in all paths). The second rule is also met, since inserting into an empty tree results in a single node:

```swift
extension BinaryTree {
    func inserting(_ newElement: Element) -> BinaryTree<Element> {
        switch self {
        case .empty:
            return .node(.red, newElement, .empty, .empty)
        // ...
        }
    }
}
```

10:20 Next, we have to figure out how to insert the new element into a tree that isn't empty. To see what happens, we let the node keep its color for now:

```swift
func inserting(_ newElement: Element) -> BinaryTree<Element> {
    switch self {
    case .empty:
        return .node(.red, newElement, .empty, .empty)
    case let .node(color, element, left, right):
        if element < newElement {
            return .node(color, element, left, right.inserting(newElement))
        } else {
            return .node(color, element, left.inserting(newElement), right)
        }
    }
}
```

10:57 Before testing this out, we have to make the rest of the code compile. In the `contains` method, we don't have to worry about the color:

```swift
func contains(_ element: Element) -> Bool {
    switch self {
    // ...
    case let .node(_, member, left, right):
        // ...
    }
}
```

11:23 Even though our type is still a binary tree, we should rename it to the more descriptive name, `RedBlackTree`.

## Implementing Rules

11:39 We'll use our visualization code to see the colors of a tree's nodes. We won't go over this drawing code here, but it can be viewed in the sample code.

12:08 To see what's missing, we'll keep creating trees and work on the implementation until we're following all three red-black rules:

```swift
var tree = RedBlackTree<Int>.empty
tree.insert(5)
tree.render()
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-single-red-node2.png)

12:47 However small, this tree already breaks the first rule, because its top node is red. Inserting new elements as red nodes works well for the most complicated rule, number three (all paths must contain the same number of black nodes), so instead of adjusting the `.empty` case to return a black node, we'll wrap the insertion method in another method that fixes the color on the top of the resulting tree.

We change the name of the insertion method to `_inserting` and add a new wrapper method that switches on the newly inserted result. We have to catch the case where the result has a red node in order to paint it black. For all other cases, we return the tree unchanged:

```swift
func inserting(_ newElement: Element) -> RedBlackTree<Element> {
    switch _inserting(newElement) {
    case let .node(.red, element, left, right):
        return .node(.black, element, left, right)
    case let tree:
        return tree
    }
}
```

15:27 Now we have a black root node. We insert another element:

```swift
var tree = RedBlackTree<Int>.empty
tree.insert(5)
tree.insert(3)
tree.render()
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-tree-5-3.png)

15:47 The tree still looks good. The root node is black, there are no red nodes with red children, and each path from the root down the tree has the same number of black nodes.

16:57 After inserting `7`, we're still good:

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-tree-5-3-7.png)

17:22 But we insert `2` and now we face a problem, because we've got a red node with a red child:

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-tree-5-3-7-2-broken.png)

17:52 We have to somehow rearrange this tree. To figure out what to do, we'll look at a more abstract view of this problem. The values `x`, `y`, and `z` are non-specific, and the labels `a`, `b`, and `c` represent the possible subtrees:

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-diagram1.png)

18:44 On the right we see a solution. We've basically grabbed the tree by the `y` node and lifted it up. In addition to rearranging, we also recolored the nodes, ending up with a tree that follows the rules — except for the fact that the top node is red, but that'll be caught by the wrapper method we wrote for this case.

20:23 This graph can be transliterated into Swift using pattern matching:

```swift
case let .node(.black, z, .node(.red, y, .node(.red, x, a, b), c), d):
    return .node(.red, y, .node(.black, x, a, b), .node(.black, z, c, d))
```

21:45 This case describes a tree with a red child in the left subtree, that in turn has a red child in its left subtree as well.

22:48 We put the balancing logic in a separate method, `balanced`, which we'll call from the `_inserting` method:

```swift
func _inserting(_ newElement: Element) -> RedBlackTree<Element> {
    switch self {
    case .empty:
        return .node(.red, newElement, .empty, .empty)
    case let .node(color, element, left, right):
        if element < newElement {
            return balanced(color, element, left, right._inserting(newElement))
        } else {
            return balanced(color, element, left._inserting(newElement), right)
        }
    }
}

func balanced(_ color: Color, _ element: Element, _ left: RedBlackTree, _ right: RedBlackTree) -> RedBlackTree {
    switch (color, element, left, right) {
    case let (.black, z, .node(.red, y, .node(.red, x, a, b), c), d):
        return .node(.red, y, .node(.black, x, a, b), .node(.black, z, c, d))
    default:
        return .node(color, element, left, right)
    }
}
```

24:45 This already makes our test tree follow the rules. The root node is black, there are no two red nodes connected, and each path has the same amount of black nodes:

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-tree-5-3-7-2-corrected.png)

25:20 There are three more equivalent rule-breaking cases we can add, with a sequence of two red children in any of the left and right subtrees. This image shows the different cases that can all be rearranged to the same solution:

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-diagram2.png)

26:56 We'll quickly paste in these cases to finish our implementation:

```swift
func balanced(_ color: Color, _ element: Element, _ left: RedBlackTree, _ right: RedBlackTree) -> RedBlackTree {
    switch (color, element, left, right) {
    case let (.black, z, .node(.red, y, .node(.red, x, a, b), c), d):
        return .node(.red, y, .node(.black, x, a, b), .node(.black, z, c, d))
    case let (.black, z, .node(.red, x, a, .node(.red, y, b, c)), d):
        return .node(.red, y, .node(.black, x, a, b), .node(.black, z, c, d))
    case let (.black, x, a, .node(.red, z, .node(.red, y, b, c), d)):
        return .node(.red, y, .node(.black, x, a, b), .node(.black, z, c, d))
    case let (.black, x, a, .node(.red, y, b, .node(.red, z, c, d))):
        return .node(.red, y, .node(.black, x, a, b), .node(.black, z, c, d))
    default:
        return .node(color, element, left, right)
    }
}
```

27:33 Finally, we can insert more numbers to generate a bigger tree and see how that turns out:

```swift
var tree = RedBlackTree<Int>.empty
for x in 0..<20 {
    tree.insert(x)
}
tree.render()
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-final-tree.png)

28:17 That looks cool! We've inserted these values in a sorted manner, and this time, the tree is rather well balanced.

28:55 We bring all the code into the benchmark application and test the insertion into `RedBlackTree`:

```swift
benchmark.addSimpleTask(title: "RedBlackTree.insert (sorted)") { input in
    var tree = RedBlackTree<Int>.empty
    for value in 0..<input.count {
        tree.insert(value)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/58-red-black-tree-benchmark2.png)

29:46 Compared to `BinaryTree.insert`, inserting a sorted array of values is done much faster by `RedBlackTree`, without drifting off. There's a small increase in time compared to the unsorted insertions into `BinaryTree`, but we're also doing a bit more work by rearranging the tree.

30:18 In addition to inserting elements, trying to find out if an element is contained in the tree should also be much faster. Because the tree is more balanced, there are no big variations in the depth of the different paths down the tree. This improves the performance of `contains`.

## Further Reading

30:58 Red-black trees are the subject of just one chapter in Károly's book, [*Optimizing Collections*](https://www.objc.io/books/optimizing-collections/). He also writes a great deal about sorted arrays and B-trees. Each topic comes with lots of benchmarks that bring surprising details to light.