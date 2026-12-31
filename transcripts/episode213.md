00:06 In the last episode, we started scoring the results of our fuzzy matching algorithm, but it had a rather significant shortcoming. Here's what happens if we search for "string" in a small set of three strings:

![](https://d2sazdeahkz1yk.cloudfront.net/images/213-1.png)

00:32 The first result is a perfectly fine match, but the last result should score better than the second one because it contains a complete match of the "string" needle. The reason for this is that we aren't yet looking for all the possible ways a string can match the needle, and in this case, our algorithm currently only finds the match with a gap, even though a gapless match could also be found.

01:10 So we need to find all possible matches in a string and pick the one that has the highest score. We'll need to make our algorithm recursive so that we can compute and compare the scores of a string in the cases where we either accept or skip a matching character.

01:47 As a disclaimer, we want to mention we won't worry about performance yet. Once our algorithm produces good results — probably in the next episode — we'll work on speeding it up.

## Recursion

02:05 We add a variant of the fuzzy matching function that we can call recursively. And for the time being, we leave the indices for highlighting out of the return value, just to make things simpler.

02:40 Inside this function, `fuzzyMatch2`, we first check that the needle isn't empty — if it is, we've found a match and we return a score of zero. Secondly, if the needle isn't empty but the string itself is, it means the string isn't a match because it doesn't contain the needle completely, so we return `nil`:

```swift
extension String {
    func fuzzyMatch2(_ need: String) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        
    }
}
```

04:02 After passing the above preconditions, we compare the first character of the string to the first character of the needle. If they're not equal, we remove the string's first character and make a recursive call, which results in our iteration over the string:

```swift
extension Substring {
    func fuzzyMatch2(_ need: String) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        if self.first == needle.first {
            
        } else {
            return dropFirst().fuzzyMatch2(needle)
        }
    }
}
```

05:04 Since `dropFirst` returns a `Substring`, we need to make our recursive function work on that type rather than on `String`. This will also have a positive effect on performance, so we probably would've switched to working with `Substring` in the end anyway.

05:32 If the characters match, we create a score of one, and we recursively get the score of the rest of the needle:

```swift
extension Substring {
    func fuzzyMatch2(_ needle: Substring) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        if self.first == needle.first {
            var acceptScore = Score()
            acceptScore.add(1, reason: "Match \(first!)")
            acceptScore.add(dropFirst().fuzzyMatch2(needle.dropFirst()))
            
        } else {
            return dropFirst().fuzzyMatch2(needle)
        }
    }
}
```

07:09 But the recursive call will fail if the string doesn't contain all characters of the needle, so we guard against a `nil` score, and we only add up the scores if there's an actual match:

```swift
extension Substring {
    func fuzzyMatch2(_ needle: Substring) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        if self.first == needle.first {
            var acceptScore = Score()
            acceptScore.add(1, reason: "Match \(first!)")
            guard let s = dropFirst().fuzzyMatch2(needle.dropFirst())
                else { return nil }
            acceptScore.add(s)
            return acceptScore
        } else {
            return dropFirst().fuzzyMatch2(needle)
        }
    }
}
```

07:36 Note that we also need to change the needle's type to `Substring` to make a recursive call with the result from dropping the needle's first character.

07:58 And we need a version of `add` on the `Score` struct that accepts another `Score`:

```swift
struct Score {
    private(set) var value: Int = 0
    private var log: [(Int, String)] = []

    // ...
    
    mutating func add(_ other: Score) {
        value += other.value
        log.append(contentsOf: other.log)
    }
}
```

## Counting Gaps

08:31 To replicate the behavior of our old algorithm, we also have to take gaps into account. We add a gap parameter to the function so that we can keep track of it across recursive calls. In case of a non-matching character, we increase the gap with one. And when we find a matching character, we subtract the gap from the score and we pass on a gap of zero:

```swift
extension Substring {
    func fuzzyMatch2(_ needle: Substring, gap: Int) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        if self.first == needle.first {
            var acceptScore = Score()
            if gap > 0 {
                acceptScore.add(-gap, reason: "Gap \(gap)")
            }
            acceptScore.add(1, reason: "Match \(first!)")
            guard let s = dropFirst().fuzzyMatch2(needle.dropFirst(), gap: 0)
                else { return nil }
            acceptScore.add(s)
            return acceptScore
        } else {
            return dropFirst().fuzzyMatch2(needle, gap: gap + 1)
        }
    }
}
```

09:58 The guard statement that computes the rest of the needle's score can be moved to the top of the if statement, because if the rest of the needle doesn't match, we don't have to do the work of adding scores:

```swift
extension Substring {
    func fuzzyMatch2(_ needle: Substring, gap: Int) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        if self.first == needle.first {
            guard let s = dropFirst().fuzzyMatch2(needle.dropFirst(), gap: 0)
                else { return nil }
            var acceptScore = Score()
            if gap > 0 {
                acceptScore.add(-gap, reason: "Gap \(gap)")
            }
            acceptScore.add(1, reason: "Match \(first!)")
            acceptScore.add(s)
            return acceptScore
        } else {
            return dropFirst().fuzzyMatch2(needle, gap: gap + 1)
        }
    }
}
```

10:13 Now we should be able to use the new algorithm and see if it works. Since `fuzzyMatch2` only returns a score and no matching indices, we just pass on an empty array, which means the results won't have highlighted characters:

```swift
struct ContentView: View {
    @State var needle: String = ""
    
    var filtered: [(string: String, score: Score, indices: [String.Index])] {
        os_signpost(.begin, log: log, name: "Search", "%@", needle)
        defer { os_signpost(.end, log: log, name: "Search", "%@", needle) }
        let needleS = needle[...]
        return demoFiles.compactMap {
            guard let match = $0[...].fuzzyMatch2(needleS, gap: nil) else { return nil }
            return ($0, match, [])
        }.sorted { $0.score.value > $1.score.value }
    }
    
    // ...
}
```

## Ignoring Leading Gaps

11:09 When we search for the word "string" again, we see the scores are much lower than before, because the characters before the first matching character are counted as a gap, instead of ignored like in our previous algorithm:

![](https://d2sazdeahkz1yk.cloudfront.net/images/213-2.png)

11:37 In the moment we find a matching character, we don't know about what happened before because our algorithm is recursive. But we can pass a Boolean value around that tells us whether or not we're in the starting gap. Or even better, we can make the gap optional and have it be `nil` at the start of the string. We then only add to the gap if it's non-`nil`:

```swift
extension Substring {
    func fuzzyMatch2(_ needle: Substring, gap: Int?) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        if self.first == needle.first {
            guard let s = dropFirst().fuzzyMatch2(needle.dropFirst(), gap: 0)
                else { return nil }
            var acceptScore = Score()
            if let g = gap, g > 0 {
                acceptScore.add(-g, reason: "Gap \(g)")
            }
            acceptScore.add(1, reason: "Match \(first!)")
            acceptScore.add(s)
            return acceptScore
        } else {
            return dropFirst().fuzzyMatch2(needle, gap: gap.map { $0 + 1 })
        }
    }
}
```

12:36 Now we see exactly the same behavior as before (except for the highlighted characters):

![](https://d2sazdeahkz1yk.cloudfront.net/images/213-3.png)

## Skipping the Matching Character

12:51 Our algorithm is now a more complicated version of what we were doing before. But we're well prepared to look for all possible matches.

13:06 If we find a matching character, we face the choice of accepting it or skipping it. So we also need to calculate the score after skipping the character, compare it to the score we get if we accept the character, and return the higher score.

13:53 The score we get from skipping a matching character is the same as what we calculate if we don't have a matching character, so we can pull that line out of the `else` part:

```swift
extension Substring {
    func fuzzyMatch2(_ needle: Substring, gap: Int?) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        let skipScore = dropFirst().fuzzyMatch2(needle, gap: gap.map { $0 + 1 })
        if self.first == needle.first {
            // ...
        } else {
            return skipScore
        }
    }
}
```

14:06 And we wrap this calculation in a closure so that it only gets evaluated if we need it:

```swift
extension Substring {
    func fuzzyMatch2(_ needle: Substring, gap: Int?) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        let skipScore = { self.dropFirst().fuzzyMatch2(needle, gap: gap.map { $0 + 1 }) }
        if self.first == needle.first {
            // ...
        } else {
            return skipScore()
        }
    }
}
```

14:47 Now we can compare `skipScore` and `acceptScore` and return the higher one. Or if `skipScore` is `nil`, we just return `acceptScore`:

```swift
extension Substring {
    func fuzzyMatch2(_ needle: Substring, gap: Int?) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        let skipScore = { self.dropFirst().fuzzyMatch2(needle, gap: gap.map { $0 + 1 }) }
        if self.first == needle.first {
            guard let s = dropFirst().fuzzyMatch2(needle.dropFirst(), gap: 0)
                else { return nil }
            var acceptScore = Score()
            if let g = gap, g > 0 {
                acceptScore.add(-g, reason: "Gap \(g)")
            }
            acceptScore.add(1, reason: "Match \(first!)")
            acceptScore.add(s)
            
            guard let skip = skipScore() else { return acceptScore }
            return Swift.max(skip, acceptScore)
        } else {
            return skipScore()
        }
    }
}
```

16:18 To make the above work, we conform `Score` to `Comparable`:

```swift
extension Score: Comparable {
    static func < (lhs: Score, rhs: Score) -> Bool {
        lhs.value < rhs.value
    }
    
    static func == (lhs: Score, rhs: Score) -> Bool {
        lhs.value == rhs.value
    }
}
```

17:12 We search for "string" once more:

![](https://d2sazdeahkz1yk.cloudfront.net/images/213-4.png)

17:18 Our new algorithm seems to work because the result that was previously ranked third now comes in second place, as it no longer contains a needless gap. To better see what's going on, we can temporarily log the choice between accepting or skipping a matching character:

```swift
extension Substring {
    func fuzzyMatch2(_ needle: Substring, gap: Int?) -> Score? {
        guard !needle.isEmpty else { return Score() }
        guard !self.isEmpty else { return nil }
        let skipScore = { self.dropFirst().fuzzyMatch2(needle, gap: gap.map { $0 + 1 }) }
        if self.first == needle.first {
            // ...
            if skip.value > acceptScore.value {
                skip.add(0, reason: "Skipped \(first!)")
                return skip
            } else {
                skip.add(0, reason: "Accepted")
                return acceptScore
            }
        } else {
            return skipScore()
        }
    }
}
```

19:14 And now we see that an "s" was indeed skipped:

![](https://d2sazdeahkz1yk.cloudfront.net/images/213-5.png)

## Searching the File List

19:43 Searching the file list of approximately 20,000 files is very slow, as we expected. But we can see that the matched results are quite good. We could get even more results by making the algorithm case-insensitive.

20:49 And to make it faster, we could try working with the UTF-8 views of the strings. But it would still be too slow, because our recursive algorithm is actually doing more work than it needs to. Next time, we can make it more efficient by translating the logic to a non-recursive version.
