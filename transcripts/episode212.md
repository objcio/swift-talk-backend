00:06 Today we'll continue working on our fuzzy matching algorithm. In the previous episode, we filtered strings by whether or not they contained all characters of the search string in sequence — while still allowing gaps. 

00:23 By adding scoring to the found matches, we can rank the results based on where the needle's characters are found in a string, how big the gaps are, etc. While we develop the algorithm, we want to display the score of each result in our interface, because it'll be handy to see what's going on.

01:11 As we analyze strings, we'll be adding to and subtracting from the score, and being able to see how a score is calculated will be useful when debugging. So, to keep track of changes to the score, we'll use a `Score` struct rather than a simple integer:

```swift
struct Score {
    private(set) var value: Int = 0
    private var log: [(Int, String)] = []
    
    mutating func add(_ amount: Int, reason: String) {
        value += amount
        log.append((amount, reason))
    }
}
```

03:42 The `fuzzyMatch` method now returns a tuple of both a score value and an array of matched indices:

```swift
extension String {
    func fuzzyMatch(_ needle: String) -> (score: Score, indices: [String.Index])? {
        var ixs: [Index] = []
        if needle.isEmpty { return (Score(), []) }
        var remainder = needle[...].utf8
        for idx in utf8.indices {
            let char = utf8[idx]
            if char == remainder[remainder.startIndex] {
                ixs.append(idx)
                remainder.removeFirst()
                if remainder.isEmpty { return (Score(), ixs) }
            } else {
                gap += 1
            }
        }
        return nil
    }
}
```

04:19 To make the UI work, we let the `filtered` property forward the score:

```swift
struct ContentView: View {
    @State var needle: String = ""
    
    var filtered: [(string: String, score: Score, indices: [String.Index])] {
        os_signpost(.begin, log: log, name: "Search", "%@", needle)
        defer { os_signpost(.end, log: log, name: "Search", "%@", needle) }
        return files.compactMap {
            guard let match = $0.fuzzyMatch(needle) else { return nil }
            return ($0, match.score, match.indices)
        }
    }
    // ...
}
```

04:42 In the spot where we display the search results, we place a score label beside the matched string:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                // ...
            }
            List(filtered.prefix(30), id: \.string) { result in
                HStack {
                    Text("\(result.score.value)")
                    highlight(string: result.string, indices: result.indices)
                }
            }
        }
    }
}
```

## Scoring

05:19 Let's start calculating the score of each search result. We add one to the score if we find a matching character, and we subtract one if we have to skip a non-matching character:

```swift
extension String {
    func fuzzyMatch(_ needle: String) -> (score: Score, indices: [String.Index])? {
        var ixs: [Index] = []
        var score = Score()
        if needle.isEmpty { return (score, []) }
        var remainder = needle[...].utf8
        for idx in utf8.indices {
            let char = utf8[idx]
            if char == remainder[remainder.startIndex] {
                score.add(1, reason: "Match \(char)")
                ixs.append(idx)
                remainder.removeFirst()
                if remainder.isEmpty { return (score, ixs) }
            } else {
                score.add(-1, reason: "Skip")
            }
        }
        return nil
    }
}
```

06:06 This makes searching slower, but we already get to see a score for each result.

06:37 If we sort the results by their scores, the best matches (according to our current algorithm) are shown at the top of the list:

```swift
struct ContentView: View {
    // ...
    var filtered: [(string: String, score: Score, indices: [String.Index])] {
        os_signpost(.begin, log: log, name: "Search", "%@", needle)
        defer { os_signpost(.end, log: log, name: "Search", "%@", needle) }
        return files.compactMap {
            guard let match = $0.fuzzyMatch(needle) else { return nil }
            return ($0, match.score, match.indices)
        }.sorted { $0.score.value > $1.score.value }
    }
    // ...
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/212-1.png)

## Debug Info

07:19 Next, we want to add a column that shows an explanation of the score. We add a computed property, called `explanation`, which outputs the score's log as a single string:

```swift
struct Score {
    private(set) var value: Int = 0
    private var log: [(Int, String)] = []
    var explanation: String {
        log.map { "\($0.0):\t\($0.1)"}.joined(separator: "\n")
    }
    
    mutating func add(_ amount: Int, reason: String) {
        value += amount
        log.append((amount, reason))
    }
}
```

08:09 And we display the explanation in another `Text` view:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                // ...
            }
            List(filtered.prefix(30), id: \.string) { result in
                HStack {
                    Text("\(result.score.value)")
                    highlight(string: result.string, indices: result.indices)
                    Text(result.score.explanation)
                }
            }
        }
    }
}
```

08:18 Running this, we can see how each result's score is calculated:

![](https://d2sazdeahkz1yk.cloudfront.net/images/212-2.png)

08:52 From here on, our choices in improving our algorithm become specific to our use case of matching file names. We can take inspiration from how symbol names of classes, methods, and functions are matched during code completion.

## Small Tweaks

09:30 We currently have the problem that searching is very slow. But we want to improve our algorithm before focusing on performance again, so we replace the long list of 20,000 file names with a short array:

```swift
let demoFiles: [String] = [
    "module/string.swift",
    "str/testing.swift"
]

struct ContentView: View {
    // ...
    var filtered: [(string: String, score: Score, indices: [String.Index])] {
        os_signpost(.begin, log: log, name: "Search", "%@", needle)
        defer { os_signpost(.end, log: log, name: "Search", "%@", needle) }
        return demoFiles.compactMap {
            guard let match = $0.fuzzyMatch(needle) else { return nil }
            return ($0, match.score, match.indices)
        }.sorted { $0.score.value > $1.score.value }
    }
    // ...
}
```

10:50 Another small issue is that we're showing the numeric representation of a character in the score explanation. We fix it by decoding the UTF-8 code unit — which is a `UInt8` — into a human-readable string:

```swift
score.add(1, reason: "Match \(String(decoding: [char], as: UTF8.self))")
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/212-3.png)

## Improving Gaps

11:57 In the above example, we actually prefer the second result over the first one because it contains the complete search string as consecutive characters. Currently, it's demoted to the second place because we're subtracting points for the skipped leading characters. But any skipped character positioned before the first matching character shouldn't count as a gap.

13:05 Rather than subtracting one from the score immediately, we keep track of the gap size as we skip characters. When we find a matching character, and if the indices array is not empty — meaning we already found another matching character — we subtract the gap size from the score:

```swift
extension String {
    func fuzzyMatch(_ needle: String) -> (score: Score, indices: [String.Index])? {
        var ixs: [Index] = []
        var score = Score()
        if needle.isEmpty { return (score, []) }
        var remainder = needle[...].utf8
        var gap = 0
        for idx in utf8.indices {
            let char = utf8[idx]
            if char == remainder[remainder.startIndex] {
                if gap > 0, !ixs.isEmpty {
                    score.add(-gap, reason: "Gap \(gap)")
                }
                score.add(1, reason: "Match \(String(decoding: [char], as: UTF8.self))")
                gap = 0
                ixs.append(idx)
                remainder.removeFirst()
                if remainder.isEmpty { return (score, ixs) }
            } else {
                gap += 1
            }
        }
        return nil
    }
}
```

14:25 Only after trying the same search again and seeing the scores with their explanations do we realize we forgot to reset the `gap` variable back to zero after finding a matching character. So the score's debug information is already useful!

15:06 Now the results are in the correct order and the score explanation makes sense:

![](https://d2sazdeahkz1yk.cloudfront.net/images/212-4.png)

## Plan for Better Scoring

15:18 Let's see how our current algorithm works when we switch back to the long list of files. Searching for the word "string" gives us two relevant results on top, but the third result doesn't have anything to do with strings:

![](https://d2sazdeahkz1yk.cloudfront.net/images/212-5.png)

16:11 And in fact, when we look at the first two results more closely, we can see that their individual scores should actually be higher: they contain the word "string," but by too eagerly matching the first "s" character, we're counting unnecessary gaps.

16:48 We could try to match from the back of the string, and it would solve this specific case. But we'd have the same problem again if one of these results had a "g" after the occurrence of the substring "string."

17:04 The only way to solve it is to consider all possible matches of a string: when we encounter a matching character, we have to find out and compare the scores for the case where we accept the character as a match, and the case where we reject it and move on to find it later in the string. We'll give this a shot next time and see if this approach will lead to better results.
