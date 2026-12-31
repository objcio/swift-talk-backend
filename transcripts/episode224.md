00:06 [Last week](https://talk.objc.io/episodes/S01E223-drawing-trees-part-1), we implemented two versions of a tree-drawing algorithm, and the second one worked OK but with some issues — namely, the deeper the tree, the less symmetrical it gets. And in some cases, nodes start to overlap:

![](https://d2sazdeahkz1yk.cloudfront.net/images/224-1.png)

00:49 Because we wanted to use space more efficiently, we made the algorithm more complicated, and now where the issues come from isn't so clear.

01:05 So we're going to do things differently and draw our tree from the bottom up. We lay out each node's left and right subtrees independently, and then we move the right tree so that it doesn't overlap with the left tree. For this, we need to look at all levels of the subtrees to find the maximum `x` of the left subtree and the minimum `x` of the right subtree.

## Bottom-Up Layout

02:12 We start by setting up a method for the new algorithm. This method takes the depth of the node that's being laid out as a parameter, assigns it to the node's `y` coordinate, and recursively lays out the subtrees:

```swift
extension Tree {
    func bottomUp(depth: Int) {
        point.y = depth
        left?.bottomUp(depth: depth+1)
        right?.bottomUp(depth: depth + 1)
        
    }
}
```

03:09 Then there are four different cases to consider: the node has both a left and a right subtree, it only has a left subtree, it only has a right subtree, or it has no subtree at all. The last case is the easiest, as we only have to set `x` to `0`:

```swift
extension Tree {
    func bottomUp(depth: Int) {
        point.y = depth
        left?.bottomUp(depth: depth+1)
        right?.bottomUp(depth: depth + 1)
        
        if let l = left, let r = right {
            
        } else if let l = left {
            
        } else if let r = right {
            
        } else {
            point.x = 0
        }
    }
}
```

04:04 If we only have a left subtree, we can place the parent node one position to the right of the subtree:

```swift
extension Tree {
    func bottomUp(depth: Int) {
        point.y = depth
        left?.bottomUp(depth: depth+1)
        right?.bottomUp(depth: depth + 1)
        
        if let l = left, let r = right {
            
        } else if let l = left {
            point.x = l.point.x + 1
        } else if let r = right {
            
        } else {
            point.x = 0
        }
    }
}
```

04:23 In case of a node with both subtrees, we have to find the right contour of the left subtree and the left contour of the right subtree to calculate the distance or overlap between the subtrees. In other words, we have to collect the maximum `x` positions from every depth of the left subtree and the minimum `x` positions of the right subtree:

```swift
extension Tree {
    func bottomUp(depth: Int) {
        point.y = depth
        left?.bottomUp(depth: depth+1)
        right?.bottomUp(depth: depth + 1)
        
        if let l = left, let r = right {
            let lContour = l.contour(depth: 0, Swift.max)
            let rContour = r.contour(depth: 0, Swift.min)
            
        } else if let l = left {
            point.x = l.point.x + 1
        } else if let r = right {
            
        } else {
            point.x = 0
        }
    }
}
```

06:30 We write a helper method that traverses the tree and collects `x` coordinates into a dictionary keyed by depths. This method takes a function that combines two integers into one, for which we can pass in `Swift.min` or `Swift.max` respectively to pick the smaller or larger of the two values from corresponding depths of the left and right subtrees:

```swift
extension Tree {
    func contour(depth: Int, _ combineX: (Int, Int) -> Int) -> [Int:Int] {
        let l = left?.contour(depth: depth+1, combineX) ?? [:]
        let r = right?.contour(depth: depth+1, combineX) ?? [:]
        return [depth: point.x].merging(l.merging(r, uniquingKeysWith: combineX), uniquingKeysWith: combineX)
    }
}
```

09:25 Out of the helper method, we get two dictionaries of integers, each containing the outer `x` positions at each depth of one subtree. By subtracting values from the same depth, we find the distance between the subtrees at each depth. The smallest of these distances tells us how to move the right subtree so that it ends up next to the left subtree:

```swift
extension Tree {
    func bottomUp(depth: Int) {
        point.y = depth
        left?.bottomUp(depth: depth+1)
        right?.bottomUp(depth: depth + 1)
        
        if let l = left, let r = right {
            let lContour = l.contour(depth: 0, Swift.max)
            let rContour = r.contour(depth: 0, Swift.min)
            let overlap = lContour.merging(rContour, uniquingKeysWith: { $1 - $0 }).values.min()!
            
        } else if let l = left {
            point.x = l.point.x + 1
        } else if let r = right {
            
        } else {
            point.x = 0
        }
    }
}
```

12:43 If the distance between the subtrees is smaller than `1`, we move the right subtree to the right. And finally, we place the parent node in the center between the two children nodes:

```swift
extension Tree {
    func bottomUp(depth: Int) {
        point.y = depth
        left?.bottomUp(depth: depth+1)
        right?.bottomUp(depth: depth + 1)
        
        if let l = left, let r = right {
            let lContour = l.contour(depth: 0, Swift.max)
            let rContour = r.contour(depth: 0, Swift.min)
            let overlap = lContour.merging(rContour, uniquingKeysWith: { $1 - $0 }).values.min()!
            if overlap < 1 {
                r.moveRight(abs(overlap)+1)
            }
            point.x = (l.point.x + r.point.x) / 2
        } else if let l = left {
            point.x = l.point.x + 1
        } else if let r = right {
            
        } else {
            point.x = 0
        }
    }
}
```

13:56 For the last remaining case where we only have a right subtree, we position the parent node one position to the left. But we also have to check that this doesn't result in a negative `x` coordinate for the parent node. If it does, we move both the parent node and the right subtree to the right so that the parent node is positioned at `0`:

```swift
extension Tree {
    func bottomUp(depth: Int) {
        point.y = depth
        left?.bottomUp(depth: depth+1)
        right?.bottomUp(depth: depth + 1)
        
        if let l = left, let r = right {
            let lContour = l.contour(depth: 0, Swift.max)
            let rContour = r.contour(depth: 0, Swift.min)
            let overlap = lContour.merging(rContour, uniquingKeysWith: { $1 - $0 }).values.min()!
            if overlap < 1 {
                r.moveRight(abs(overlap)+1)
            }
            let offset = (r.point.x - l.point.x).isMultiple(of: 2) ? 0 : 1
            r.moveRight(offset)
            point.x = (offset + l.point.x + r.point.x) / 2
        } else if let l = left {
            point.x = l.point.x + 1
        } else if let r = right {
            point.x = r.point.x - 1
            if point.x < 0 {
                r.moveRight(abs(point.x))
                point.x = 0
            }
        } else {
            point.x = 0
        }
    }
}
```

## Centering the Parent Node

15:25 With all four cases covered, we can give the algorithm a try. In the tree's `layout` method, we call the new layout method and we run the app:

```swift
extension Tree {
    func layout() {
        bottomUp(depth: 0)
    }

    // ...
}
```

15:43 But we quickly run into the issue that it's sometimes impossible to center a node between its subtrees because we work with integer coordinates:

![](https://d2sazdeahkz1yk.cloudfront.net/images/224-2.png)

16:23 If a node has two subtrees and the distance between them is uneven, we have to move the right subtree over by `1`:

```swift
extension Tree {
    func bottomUp(depth: Int) {
        // ...
        if let l = left, let r = right {
            let lContour = l.contour(depth: 0, Swift.max)
            let rContour = r.contour(depth: 0, Swift.min)
            let overlap = lContour.merging(rContour, uniquingKeysWith: { $1 - $0 }).values.min()!
            if overlap < 1 {
                r.moveRight(abs(overlap)+1)
            }
            let offset = (r.point.x - l.point.x).isMultiple(of: 2) ? 0 : 1
            r.moveRight(offset)
            point.x = (offset + l.point.x + r.point.x) / 2
        }
        // ...
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/224-3.png)

The tree is now nicely balanced, with each node centered between its children.

## Distance Calculation

17:56 But there's another issue hiding in our code. We calculate the distance between two subtrees by merging the two dictionaries containing `x` coordinates at different depths of the trees:

```swift
let lContour = l.contour(depth: 0, Swift.max)
let rContour = r.contour(depth: 0, Swift.min)
let overlap = lContour.merging(rContour, uniquingKeysWith: { $1 - $0 }).values.min()!
if overlap < 1 {
    r.moveRight(abs(overlap)+1)
}
```

18:21 However, this is only correct if the dictionaries have exactly the same keys. If there's a depth in which one subtree has a node but the other doesn't, the `uniquingKeysWith` closure isn't called and we simply use the node's `x` coordinate instead of a distance between two nodes. 

Since `x` coordinates are `0` or greater and we only move the right subtree if the distance is less than `1`, we may be moving the tree by one position too many, in the worst case.

19:40 Instead of merging the dictionaries, we should loop over the keys of the left dictionary and check if there's a matching key in the right dictionary, and we should ignore the value if there isn't a matching key.

## Result

20:06 However, we're happy with the result. Our trees look good now that nodes are centered above their children and each subtree is laid out independently:

![](https://d2sazdeahkz1yk.cloudfront.net/images/224-4.png)

20:42 If we'd want to continue improving upon this, it'd be nice to support multiple children. And it'd be interesting to optimize our algorithm, because we're traversing the tree many times, repeatedly performing expensive operations.
