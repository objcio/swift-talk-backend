00:06 We're going to continue working on our matrix-based fuzzy matching algorithm, and it's time to make it fast!

00:20 At the end of the [previous episode](https://talk.objc.io/episodes/S01E214-quick-open-from-recursion-to-loops), we took an initial benchmark: it took around 400 ms to search for the word "string" in the list of 20,000 file names from the Swift file base. Let's see what we can do to improve upon this.

## Performance Test

00:41 Rather than having to launch Instruments and find the signpost measurement, we'll use a performance test to measure and keep track of our optimizations.

01:12 We don't include the sorting of the results in our test because we don't control the code behind that operation. We also don't have to construct a tuple inside the `compactMap`, so we just return the optional match itself. And we use a constant needle to search:

```swift
import XCTest
import QuickOpen

var options: XCTMeasureOptions {
    let o = XCTMeasureOptions()
    o.iterationCount = 10
    return o
}

class QuickOpenTests: XCTestCase {
    func testPerformance() throws {
        let needle = "string"
        measure(options: options) {
            return files.compactMap {
                return $0.fuzzyMatch3(needle)
            }
        }
    }
}
```

01:18 The file names array, the `fuzzyMatch3` function, and the `Matrix` type all have to be accessible from the test module, so we make them public to make the test compile.

03:03 On a side note: we aren't yet testing for correctness. It'd be smart to have those kinds of tests in place, but to save some time, we'll just hope our algorithm keeps working correctly with the refactoring we're about to do.

03:25 When we first run the test, we notice it takes a long time to execute, and that's because we're running in debug mode. But we should be measuring the performance in release mode, so we change the scheme and we run the test again. Now the test finishes in five seconds, and we accept the result as our baseline.

04:37 The test currently runs 10 iterations. Once the algorithm gets faster, we can increase the number of iterations to get more reliable results.

## Working with UTF-8 Views

04:50 The first thing we'll do is move the fuzzy match method from `String` to `String.UTF8View`. And we'll update the test to use the UTF-8 views of both the needle and the string we're matching on:

```swift
extension String.UTF8View {
    public func fuzzyMatch3(_ needle: String.UTF8View) -> (score: Int, matrix: Matrix<Int?>)? {
        // ...
    }
}
```

```swift
class QuickOpenTests: XCTestCase {
    func testPerformance() throws {
        let needle = "string"
        measure(options: options) {
            return files.compactMap {
                return $0.utf8.fuzzyMatch3(needle.utf8)
            }
        }
    }
}
```

05:38 Now that we're working with this new data type, the compiler gets confused about which `max` function we intend to call, so we have to make the Swift namespace explicit by calling `Swift.max`:

```swift
maxPrevious = Swift.max(maxPrevious, s - gapPenalty)
```

06:50 The test now has mixed results: it's gotten 71 percent faster, which is good, but the standard deviation exceeds the allowed maximum of 10 percent. We've seen this before and we're not sure what causes it, but it might have to do with recording the screen for this episode. After we increase the maximum to 20 percent, we're able to accept a new baseline of 100 ms.

07:55 By extracting the needle's UTF-8 view outside the measure block, we speed up by another 7 percent:

```swift
class QuickOpenTests: XCTestCase {
    func testPerformance() throws {
        let needle = "string".utf8
        measure(options: options) {
            return files.compactMap {
                return $0.utf8.fuzzyMatch3(needle)
            }
        }
    }
}
```

08:13 However, that last improvement could also be a measuring error due to the high standard deviation. There's simply no way of telling until our algorithm is fast enough to increase the number of iterations of the performance test.

## Working with Collection

08:34 Another thing we can try to increase efficiency is to switch from working on `String.UTF8View`s to working on `Collection`s of UTF-8 code units. We can, in fact, go even more generic and only constrain the collection's element type to be `Equatable`. The needle's type then needs to be a collection with the same element type:

```swift
extension Collection where Element: Equatable {
    public func fuzzyMatch3<N>(_ needle: N) -> (score: Int, matrix: Matrix<Int?>)? where N: Collection, N.Element == Element {
        // ...
    }
}
```

10:22 We don't need to change anything inside the function; the build already succeeds. We only have to update the test to work with an array of UTF-8 code units:

```swift
class QuickOpenTests: XCTestCase {
    func testPerformance() throws {
        let needle = Array("string".utf8)
        measure(options: options) {
            return files.compactMap {
                return Array($0.utf8).fuzzyMatch3(needle)
            }
        }
    }
}

```

10:51 We run the test again, but it fails to return in a reasonable time. We might be hitting an issue that exists in Swift with the specialization of generic functions across module boundaries: `fuzzyMatch3` is not specialized for arrays of UTF-8 units, and calling it from the test module causes too much indirection in the compiler. 

We can work around this issue by either pulling the generic function into the test module or moving the specialization into the `QuickOpen` module. We choose to do the latter, and we write a function that runs the code we want to measure:

```swift
extension Array where Element == String {
    public func testFuzzyMatch(_ needle: String) -> [(String, Int)] {
        let n = Array<UInt8>(needle.utf8)
        return self.compactMap {
            guard let match = Array<UInt8>($0.utf8).fuzzyMatch3(n) else { return nil }
            return ($0, match.score)
        }
    }
}
```

14:21 Back in the test module, we call the above function:

```swift
class QuickOpenTests: XCTestCase {
    func testPerformance() throws {
        measure(options: options) {
            files.testFuzzyMatch("string")
        }
    }
}
```

14:51 The performance is now 26 percent better. We accept this as the new baseline, and we can also up the iteration count to 50 times.

15:52 One more optimization of how we run the test is to convert the entire array of strings to UTF-8 code units before we do the fuzzy matching. This isn't exactly an optimization of the algorithm itself, but preparing the data in the most efficient way is definitely a more realistic scenario:

```swift
public let utf8Files = files.map { Array($0.utf8) }

extension Array where Element == [UInt8] {
    public func testFuzzyMatch(_ needle: String) -> [([UInt8], Int)] {
        let n = Array<UInt8>(needle.utf8)
        return self.compactMap {
            guard let match = $0.fuzzyMatch3(n) else { return nil }
            return ($0, match.score)
        }
    }
}
```

17:23 When we think about it, it makes sense to minimize the amount of work we do in the performance test of the algorithm. Converting the results back into strings and highlighting the matching characters really isn't part of the matching algorithm; we don't want to do this work for all matches, but only for the top few results we display in our UI.

## Optimizing the Algorithm

18:26 Having optimized the data we're working with, let's now look at the matching algorithm itself. There are quite a few possibilities for improvement.

18:34 For each row of the matrix, we compute the previous match index — i.e. the first match in the row above — by using a subscript on the matrix, which constructs a new array of values from the previous row. We then loop over the columns and set `didMatch` to `true` when we find the row's first match:

```swift
extension Collection where Element: Equatable {
    public func fuzzyMatch3<N>(_ needle: N) -> (score: Int, matrix: Matrix<Int?>)? where N: Collection, N.Element == Element {
        // ...
        for (row, needleChar) in needle.enumerated() {
            var didMatch = false
            let prevMatchIdx: Int
            if row == 0 {
                prevMatchIdx = -1
            } else {
                prevMatchIdx = matrix[row: row-1].firstIndex { $0 != nil }
            }
            for (column, char) in self.enumerated().dropFirst(prevMatchIdx + 1) {
                guard needleChar == char else {
                    continue
                }
                didMatch = true
                // ...
            }
            guard didMatch else { return nil }
        }
        // ...
    }
}
```

18:53 But we can do these things all at once. When we find the first match, we can store its index for the next iteration. This way, we don't have to allocate an array, and we avoid a repeated iteration over the columns:

```swift
extension Collection where Element: Equatable {
    public func fuzzyMatch3<N>(_ needle: N) -> (score: Int, matrix: Matrix<Int?>)? where N: Collection, N.Element == Element {
        // ...
        var prevMatchIdx: Int = -1
        for (row, needleChar) in needle.enumerated() {
            var didMatch = false
            for (column, char) in self.enumerated().dropFirst(prevMatchIdx + 1) {
                guard needleChar == char else {
                    continue
                }
                if !didMatch {
                    didMatch = true
                    prevMatchIdx = column
                }
                // ...
            }
            guard didMatch else { return nil }
        }
        // ...
    }
}
```

21:09 Performance is now 43 percent better, which shows we were doing a lot of unnecessary work before. 

## Computing Score

21:47 When we find a match in a certain row, we loop over the preceding columns of the previous row to find the highest score we can add to the current match. This innermost for loop is the part that gets executed the most:

```swift
extension Collection where Element: Equatable {
    public func fuzzyMatch3<N>(_ needle: N) -> (score: Int, matrix: Matrix<Int?>)? where N: Collection, N.Element == Element {
        // ...
        var prevMatchIdx: Int = -1
        for (row, needleChar) in needle.enumerated() {
            var didMatch = false
            for (column, char) in self.enumerated().dropFirst(prevMatchIdx + 1) {
                guard needleChar == char else {
                    continue
                }
                if !didMatch {
                    didMatch = true
                    prevMatchIdx = column
                }
                var score = 1
                if row > 0 {
                    var maxPrevious = Int.min
                    for prevColumn in 0..<column {
                        guard let s = matrix[prevColumn, row-1] else { continue }
                        let gapPenalty = (column-prevColumn) - 1
                        maxPrevious = Swift.max(maxPrevious, s - gapPenalty)
                    }
                    score += maxPrevious
                }
                matrix[column, row] = score
            }
            guard didMatch else { return nil }
        }
        // ...
    }
}
```

22:25 Instead of looking at all columns to the left of the current one, we can actually ignore the columns to the left of the previous row's first match. We can't use the `prevMatchIdx` variable to determine which column to start with because it might be overwritten with the index of a match in the current row. So instead we create a new variable in the outer for loop that holds an optional index of the first match in the current row. This optional index replaces the `didMatch` Boolean:

```swift
extension Collection where Element: Equatable {
    public func fuzzyMatch3<N>(_ needle: N) -> (score: Int, matrix: Matrix<Int?>)? where N: Collection, N.Element == Element {
        // ...
        var prevMatchIdx: Int = -1
        for (row, needleChar) in needle.enumerated() {
            var firstMatchIdx: Int? = nil
            for (column, char) in self.enumerated().dropFirst(prevMatchIdx + 1) {
                guard needleChar == char else {
                    continue
                }
                if firstMatchIdx == nil {
                    firstMatchIdx = column
                }
                var score = 1
                if row > 0 {
                    var maxPrevious = Int.min
                    for prevColumn in prevMatchIdx..<column {
                        guard let s = matrix[prevColumn, row-1] else { continue }
                        let gapPenalty = (column-prevColumn) - 1
                        maxPrevious = Swift.max(maxPrevious, s - gapPenalty)
                    }
                    score += maxPrevious
                }
                matrix[column, row] = score
            }
            guard let firstIx = firstMatchIdx else { return nil }
            prevMatchIdx = firstIx
        }
        // ...
    }
}
```

24:22 After the loop, we no longer check `didMatch`. Instead, we unwrap the first match index, and if it's non-`nil`, we assign it to the previous match index for the next row's iteration.

25:14 The performance test tells us we're doing 4 percent worse (the search now takes 47 ms on average), but we actually don't believe that result. Based on prior experimentation, we're confident we've improved performance. And the algorithm is definitely doing less work than before. We suspect that the high standard deviation of our measurements led us to accept the result of an incidentally fast iteration as the baseline.

## Working with Array Indices

26:12 As a last quick improvement, we want to see what we can do about our use of `dropFirst` and determine if that makes a difference in performance. If we move `fuzzyMatch3` to an extension on `Array` rather than `Collection`, we know the index type is an integer. This allows us to loop over index ranges instead of enumerating and calling `dropFirst`:

```swift
extension Array where Element: Equatable {
    public func fuzzyMatch3(_ needle: [Element]) -> (score: Int, matrix: Matrix<Int?>)? {
        // ...
        for row in 0..<needle.count {
            let needleChar = needle[row]
            var firstMatchIdx: Int? = nil
            for column in (prevMatchIdx+1)..<count {
                let char = self[column]
                // ...
            }
            guard let firstIx = firstMatchIdx else { return nil }
            prevMatchIdx = firstIx
        }
        // ...
    }
}
```

28:30 While we're at it, we can eliminate some more columns at the end of the range. For example, if the remainder of the needle is five characters, we can ignore the last five columns:

```swift
extension Array where Element: Equatable {
    public func fuzzyMatch3(_ needle: [Element]) -> (score: Int, matrix: Matrix<Int?>)? {
        // ...
        for row in 0..<needle.count {
            let needleChar = needle[row]
            var firstMatchIdx: Int? = nil
            let remainderLength = needle.count - row - 1
            for column in (prevMatchIdx+1)..<(count-remainderLength) {
                // ...
            }
            guard let firstIx = firstMatchIdx else { return nil }
            prevMatchIdx = firstIx
        }
        // ...
    }
}
```

30:26 The last two changes made the test 14 percent and 5 percent faster, respectively. Ultimately this dropped the average duration to 37 ms.

## More Optimizations

30:54 Earlier, we said we wanted to get down to roughly 16 ms, so we have another factor of two to go. We might be able to use the fact that a lot of strings have large chunks in common. If we look at a random section of our input array, we see that adjacent elements often have the same prefix. If we know that a part of the string is equal to a string we already analyzed, we can reuse part of the matrix that we built up for that previous string.

31:39 Other things we haven't looked at yet are parallelization and some excess index math happening inside the `Matrix` type. We also allocate a `Matrix` value each time we call `fuzzyMatch3`. In short, there are still some possibilities for improving the algorithm's performance.
