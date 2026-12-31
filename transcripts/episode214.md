00:06 In this episode, we'll take some steps to make our fuzzy matching algorithm fast. Last week, we implemented a recursive variant of the algorithm that finds the best possible score of a string. We could try to make it faster, but the recursion means we're actually doing too much work.

00:31 It's not so easy to optimize the recursive algorithm, because it's doing some work twice. To find the best possible score in a string, we consider two cases for every matching character we find: we compute the score we'd get if we accept the matching character, along with the score we'd get if we skip the character.

01:16 What we can do today is move to a different model in which we build up a matrix of scores. We do so using two nested for loops instead of the recursion from the current version of the algorithm. After we've written this new algorithm, we can optimize it.

01:59 Our goal is to get close to 60 frames per second when we're searching through the list of 20,000 files in the Swift codebase. This means finding a match should take around 16 ms.

## Matrix Algorithm

02:17 Let's start by looking at how the matrix-based algorithm works. We set up a matrix with a height equal to the needle's size and a width equal to the test string's size. Starting in the first row, we loop over the columns, and we add a score of 1 for each of the matching characters:

![](https://d2sazdeahkz1yk.cloudfront.net/images/214-1.png)

03:12 Then we go to the next row. Because we only want complete matches of the needle, we can ignore the columns up to and including the one that contains the first match in the row above. Every matching character in the remaining columns gets a score of 1 plus the previous row's score, minus a gap penalty, which is the size of the gap between the current match and the previous row's match.

04:12 But there can be multiple matches in the previous row. So we loop over the matches of the previous row and we see how the current match would score if we add 1 and subtract the gap penalty. We take the highest of these scores and assign it to our current match. In this case, both preceding matches have a score of 1, so the nearest match wins because it has the smallest gap penalty:

![](https://d2sazdeahkz1yk.cloudfront.net/images/214-2.png)

05:27 The second row contains another match, which gets a score of 1 plus the score of the best match in the previous row (1), minus the gap size (3), resulting in −1:

![](https://d2sazdeahkz1yk.cloudfront.net/images/214-3.png)

05:56 Then we look for an "r" in the third row. We ignore the matching character in the fifth column because it comes before the first match of the previous row. There's only one "r" in the columns to the right of the previous row's first match, and it has no gap:

![](https://d2sazdeahkz1yk.cloudfront.net/images/214-4.png)

06:38 There are two occurrences of "i" in the next row following the first "r." Again, both get a score of 1, plus the score of the previous row's best match, minus the gap size. For the last match, that means we calculate the score as 1 + 3 − 6 = −2:

![](https://d2sazdeahkz1yk.cloudfront.net/images/214-5.png)

07:15 It might be obvious where this is leading and that we could maybe optimize by only looking at matches around the highest score. But depending on the remainder of the needle, a higher score could still emerge from the match with the score of −2.

07:53 It can get even more difficult to pinpoint the best match once we start scoring in a more sophisticated way. For example, we may give a higher score to capital letters or to letters following a dash. Also, the way we compute the gap has a big influence on the final result — instead of a linear penalty, we could decide to subtract a constant value plus half the gap size.

08:30 This is what the matrix looks like after we go over the remaining rows:

![](https://d2sazdeahkz1yk.cloudfront.net/images/214-6.png)

08:46 If we don't find a matching character in one of the rows, it means the string isn't a match. But if we have a match in every row, the highest score in the last row of the matrix is the string's final score. So, in this case, the score for the `/source/string.swift` string is 6.

## Building the Matrix

09:07 In preparing for this episode, we wrote a `Matrix` data structure — which is basically just an array — as well as a `MatrixView` for displaying a matrix.

09:28 We write a new method on `String` to implement the algorithm. The method takes a needle and it returns a tuple containing both the score and — for debugging purposes — the matrix it used for computing the score. The matrix's generic type parameter is an optional integer, `Int?`, as not every position inside the matrix holds a score. Finally, the tuple returned from the method is optional so that it can return `nil` if the string isn't a match:

```swift
extension String {
    func fuzzyMatch3(_ needle: String) -> (score: Int, matrix: Matrix<Int?>)? {
        
    }
}
```

10:30 We start by creating a new matrix whose width is the character count of the string we're searching in, i.e. `self`, and whose height is the needle's character count. The initial value in each position is `nil`:

```swift
extension String {
    func fuzzyMatch3(_ needle: String) -> (score: Int, matrix: Matrix<Int?>)? {
        var matrix = Matrix<Int?>(width: self.count, height: needle.count, initialValue: nil)
        
    }
}
```

11:01 If the needle is empty, we can immediately return a 0 score and the empty matrix:

```swift
extension String {
    func fuzzyMatch3(_ needle: String) -> (score: Int, matrix: Matrix<Int?>)? {
        var matrix = Matrix<Int?>(width: self.count, height: needle.count, initialValue: nil)
        if needle.isEmpty { return (score: 0, matrix: matrix) }
        
    }
}
```

11:27 If the needle is not empty, we'll loop over the rows and then over the columns. Because we need to know the character and its index for both the string and the needle, we loop over enumerations of both, as calling `enumerated` gives us tuples of characters and zero-based indices:

```swift
extension String {
    func fuzzyMatch3(_ needle: String) -> (score: Int, matrix: Matrix<Int?>)? {
        var matrix = Matrix<Int?>(width: self.count, height: needle.count, initialValue: nil)
        if needle.isEmpty { return (score: 0, matrix: matrix) }
        for (row, needleChar) in needle.enumerated() {
            for (column, char) in self.enumerated() {
                
            }
        }
        
    }
}
```

12:47 If the characters of the string and the needle don't match, we skip the combination and we continue with the loop. Otherwise, we assign a score of 1 to the combination:

```swift
extension String {
    func fuzzyMatch3(_ needle: String) -> (score: Int, matrix: Matrix<Int?>)? {
        var matrix = Matrix<Int?>(width: self.count, height: needle.count, initialValue: nil)
        if needle.isEmpty { return (score: 0, matrix: matrix) }
        for (row, needleChar) in needle.enumerated() {
            var didMatch = false
            let prevMatchIdx: Int
            if row == 0 {
                prevMatchIdx = -1
            } else {
                prevMatchIdx = matrix[row: row-1].firstIndex { $0 != nil }!
            }
            for (column, char) in self.enumerated().dropFirst(prevMatchIdx + 1) {
                guard needleChar == char else {
                    continue
                }
                matrix[column, row] = 1
            }
        }
    }
}
```

13:21 This gives us a score of 1 for every matching character, and we're not yet considering previous matches or gaps, but we'll get to that in a bit.

13:35 After the loop, we take the highest score in the last row of the matrix, and we return it as the string's score. If the last row contains nothing but `nil`, we don't have a match, and in that case, we return `nil`:

```swift
extension String {
    func fuzzyMatch3(_ needle: String) -> (score: Int, matrix: Matrix<Int?>)? {
        var matrix = Matrix<Int?>(width: self.count, height: needle.count, initialValue: nil)
        if needle.isEmpty { return (score: 0, matrix: matrix) }
        for (row, needleChar) in needle.enumerated() {
            for (column, char) in self.enumerated() {
                guard needleChar == char else {
                    continue
                }
                matrix[column, row] = 1
            }
        }
        guard let score = matrix[row: needle.count-1].compactMap({ $0 }).max() else {
            return  nil
        }
        return (score, matrix)
    }
}
```

14:31 In the last guard statement above, we get the last row by subscripting into the matrix, and this is actually the reason we have to check that the needle is not empty in the beginning. Without that check, we could subscript with `-1` as the index, which would cause a crash.

## Displaying Matrices

14:52 Let's get the returned matrix on the screen so that we can see how our algorithm works. We update the `filtered` property in our view to call the new search method, `fuzzyMatch3`, and we include each result's matrix in the return value:

```swift
struct ContentView: View {
    @State var needle: String = ""
    
    var filtered: [(string: String, score: Int, matrix: Matrix<Int?>)] {
        os_signpost(.begin, log: log, name: "Search", "%@", needle)
        defer { os_signpost(.end, log: log, name: "Search", "%@", needle) }
        return demoFiles.compactMap {
            guard let match = $0.fuzzyMatch3(needle) else { return nil }
            return ($0, match.score, match.matrix)
        }.sorted { $0.score > $1.score }
    }
    
    // ...
}
```

16:01 And we add a matrix view to each result's `HStack`:

```swift
struct ContentView: View {
    // ...
    
    func resultCell(_ result: (string: String, score: Int, matrix: Matrix<Int?>)) -> some View {
        HStack {
            Text(String(result.score))
            Text(result.string)
            MatrixView(matrix: result.matrix) { score in
                Text(score.map { String($0) } ?? ".")
                    .frame(width: 20, height: 15)
            }
        }
    }
}
```

17:32 If we search, we now see the scoring matrix of each result. But it would be easier to read this matrix if we show the string's characters in the top row of the matrix view. For this, we can pull the conversion of each matrix cell's value into a `Text` view out to a local variable. This gives us a matrix of text views into which we can insert a row of text views containing the characters of the search result:

```swift
struct ContentView: View {
    // ...
    
    func resultCell(_ result: (string: String, score: Int, matrix: Matrix<Int?>)) -> some View {
        var textMatrix = result.matrix.map { score in
            Text(score.map { String($0) } ?? ".")
        }
        textMatrix.insert(row: result.string.map { Text(String($0)).bold() }, at: 0)
        return HStack {
            Text(String(result.score))
            MatrixView(matrix: textMatrix) { t in
                t.frame(width: 20, height: 15)
            }
        }
    }
}
```

20:06 We make the characters in the matrix's top row bold. And now that the search result is included in the matrix view, we can remove the label containing the same string.

![](https://d2sazdeahkz1yk.cloudfront.net/images/214-7.png)

## Eliminating Non-Matching Rows

20:18 Our algorithm still returns results that don't include every character of the needle. If we type extra characters before or after the word "string," we still get the same results, and we need to fix this.

20:44 Inside our iteration over each row, we create a Boolean value that starts out as `false`. We set it to `true` if one of the columns contains a match. After we finish looping over the columns, we return `nil` if no matches are found:

```swift
extension String {
    func fuzzyMatch3(_ needle: String) -> (score: Int, matrix: Matrix<Int?>)? {
        // ...
        for (row, needleChar) in needle.enumerated() {
            var didMatch = false
            for (column, char) in self.enumerated() {
                guard needleChar == char else {
                    continue
                }
                didMatch = true
                matrix[column, row] = 1
            }
            guard didMatch else { return nil }
        }
        // ...
    }
}
```

21:30 Now we only get matches that contain all characters of the needle.

21:39 We also shouldn't be matching with characters before the previous row's first match. For example, searching for "stru" shouldn't return any results because no strings contain a "u" following an "r:"

![](https://d2sazdeahkz1yk.cloudfront.net/images/214-8.png)

22:28 We need to ignore columns to the left of the previous row's first match. So we find the index of the first match in the previous row. We know that this index exists because we break out of the loop if a row doesn't contain a match. And then we loop over the columns after that index:

```swift
extension String {
    func fuzzyMatch3(_ needle: String) -> (score: Int, matrix: Matrix<Int?>)? {
        // ...
        for (row, needleChar) in needle.enumerated() {
            var didMatch = false
            let prevMatchIdx: Int
            if row == 0 {
                prevMatchIdx = -1
            } else {
                prevMatchIdx = matrix[row: row-1].firstIndex { $0 != nil }!
            }
            for (column, char) in self.enumerated().dropFirst(prevMatchIdx + 1) {
                // ...
            }
            guard didMatch else { return nil }
        }
        // ...
    }
}
```

## Scoring

25:22 We're almost there; we just have to finish scoring the matching characters. For each match, we need to adjust its score with the score of the previous row, while also taking gaps into account.

25:57 If we find a matching character in the inner for loop, we loop over the columns in the previous row that are to the left of the current character. We then pick the highest non-`nil` score after subtracting the gap penalty, and we add it to the score of the matching character:

```swift
extension String {
    func fuzzyMatch3(_ needle: String) -> (score: Int, matrix: Matrix<Int?>)? {
        // ...
        for (row, needleChar) in needle.enumerated() {
            var didMatch = false
            // ...
            for (column, char) in self.enumerated().dropFirst(prevMatchIdx + 1) {
                guard needleChar == char else {
                    continue
                }
                didMatch = true
                var score = 1
                if row > 0 {
                    var maxPrevious = Int.min
                    for prevColumn in 0..<column {
                        guard let s = matrix[prevColumn, row-1] else { continue }
                        let gapPenalty = (column-prevColumn) - 1
                        maxPrevious = max(maxPrevious, s - gapPenalty)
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

29:07 When we try searching again, we see the same scores we expected when we manually filled out the matrix at the start of this episode:

![](https://d2sazdeahkz1yk.cloudfront.net/images/214-9.png)

30:19 Now that we have the scoring correct, we should take a look at how our algorithm performs. We replace the three test strings with the actual list of 20,000 files. Then we launch Instruments, we perform our search, and we find the logged signpost measurements, which are still in our code. 

31:37 We see that searching for the word "string" takes around 400 ms. Our goal is to get this down to 16 ms, so let's see how we can go about doing this in the next episode.
