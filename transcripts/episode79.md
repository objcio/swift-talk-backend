00:06 Today we'll continue working on our CSV parser in order to learn more about string handling in Swift. More specifically, we'll try to parse CSV strings faster by measuring time and comparing the performance of various techniques.

00:27 We checked out a website that compares CSV parsing of all kinds of Java implementations, and these implementations were significantly faster than what we had in Swift, so we decided to do something about it.

## Performance Test

00:42 The first thing to do is write a performance test. For this test, we load in some sample data, which is larger than the single test line we've used up to this point. We force-unwrap the URL, its data, and the decoded string, because we know our file is valid. We then wrap the parsing of the loaded string in an XCTest measure block:

```swift
func testPerformance() {
    let bundle = Bundle(for: ParseCSVTests.self)
    let url = bundle.url(forResource: "small", withExtension: "txt")!
    let data = try! Data(contentsOf: url)
    let string = String(data: data, encoding: .isoLatin1)!

    measure {
        _ = parse(lines: string)
    }
}
```

02:42 When we run the test, we see the time it took. After accepting this time as the new baseline for the test, we'll be able to see how the changes we make to the code affect the performance when we rerun the test.

## String versus NSString

03:35 The first change is a rather obscure tip we got from [Ole Begemann](https://oleb.net). When we append an empty string to the test string, we get a performance improvement of 18 percent:

```swift
let string = String(data: data, encoding: .isoLatin1)! + ""
```

04:19 A string can be backed by a Swift `String` or an `NSString`. Because we used Foundation's `String(data:)` initializer, we got an `NSString`-backed string. By appending an empty string, we force it to be backed by a Swift `String`. By doing so, our algorithm works much faster.

05:10 We take the current time as the new baseline before we make other changes.

## Profiling

05:29 By moving the code from the test target into the `main.swift` file of a command-line project, we can profile the code using Instruments. This way, we can look for which part of the code takes up the most time. 

05:52 Running this in Instruments, we choose the Time Profiler template, we execute, and we look at the call tree:

![](https://d2sazdeahkz1yk.cloudfront.net/images/79-profiler.png)

We drill down to see that the most time — almost a third — was spent on memory management. Since we're using substrings, which contain references to the original string, the string's reference count has to be kept track of.

07:08 This is a bit of a problem, because there isn't much we can do directly in our code to fix this. We asked around, and Matt Gallagher from [Cocoa with Love](https://cocoawithlove.com) suggested an entirely different and much faster technique for parsing CSV.

## A Faster Parsing Approach

07:54 We write an alternate parse function in an extension of `String`. This returns an array of lines, which are arrays of strings. For now, we return an empty array so that we can first write the test with the result we want:

```swift
extension String {
    func parseAlt() -> [[String]] {
        return []
    }
}
```

08:24 We comment out the performance test, and we write the test for `parseAlt`, which obviously still fails:

```swift
func testParseAlt() {
    let line = "one,2,,three"
    XCTAssertEqual(line.parseAlt(), [["one", "2", "", "three"]])
}
```

09:07 The general idea is that we iterate over the whole input string, character by character, and accumulate the result. In a loop, we switch over each character and check if it's a comma. In the default case, we append the character to the `currentField`. In case of a comma, we start a new, empty field:

```swift
func parseAlt() -> [[String]] {
    var result: [[String]] = [[]]
    var currentField = ""
    for c in self {
        switch c {
        case ",":
            result[result.endIndex-1].append(currentField)
            currentField.removeAll()
        default:
            currentField.append(c)
        }
    }
    return result
}
```

11:52 Running this code, we notice that the test fails. This shows the benefit of working in a test-driven way, because it's easy to see that the last field is missing. Apparently, we forgot to append the last accumulated `currentField` after iterating:

```swift
func parseAlt() -> [[String]] {
    var result: [[String]] = [[]]
    var currentField = ""
    for c in self {
        switch c {
        case ",":
            result[result.endIndex-1].append(currentField)
            currentField.removeAll()
        default:
            currentField.append(c)
        }
    }
    result[result.endIndex-1].append(currentField)
    return result
}
```

12:40 Now that the test succeeds, we can move on to parsing multiple lines. When inserting the newline character in our test string, we expect a second array in the result:

```swift
func testParseAlt() {
    let line = "one,2,,three\nfive,six"
    XCTAssertEqual(line.parseAlt(), [["one", "2", "", "three"], ["five", "six"]])
}
```

13:01 We have to add a case for the newline character — we won't worry about carriage returns or combinations of the two today. In case we encounter a newline, we append the `currentField` like above, but we also add an empty array to the result to start a new row:

```swift
func parseAlt() -> [[String]] {
    var result: [[String]] = [[]]
    var currentField = ""
    for c in self {
        switch c {
        case ",":
            result[result.endIndex-1].append(currentField)
            currentField.removeAll()
        case "\n":
            result[result.endIndex-1].append(currentField)
            currentField.removeAll()
            result.append([])
        default:
            currentField.append(c)
        }
    }
    result[result.endIndex-1].append(currentField)
    return result
}
```

13:53 We want to support quoted fields, so we extend the test to check that commas inside quotes are interpreted as actual comma characters, and not as field separators:

```swift
func testParseAlt() {
    let line = "one,2,,three\nfive,six,\"hello,q\""
    XCTAssertEqual(line.parseAlt(), [["one", "2", "", "three"], ["five", "six", "hello,q"]])
}
```

15:03 While iterating over the string, we want to keep track of whether or not we're inside quotes, which we do using a Boolean named `inQuotes`. We then add another case for the quote character, in which we flip `inQuotes`. When we encounter a comma, we check `inQuotes` to see how we should interpret the comma. We do so by changing the switch statement to switch over a tuple that combines the current character and the `inQuotes` Boolean:

```swift
func parseAlt() -> [[String]] {
    var result: [[String]] = [[]]
    var currentField = ""
    var inQuotes = false
    for c in self {
        switch (c, inQuotes) {
        case (",", false):
            result[result.endIndex-1].append(currentField)
            currentField.removeAll()
        case ("\n", false):
            result[result.endIndex-1].append(currentField)
            currentField.removeAll()
            result.append([])
        case ("\"", _):
            inQuotes = !inQuotes
        default:
            currentField.append(c)
        }
    }
    result[result.endIndex-1].append(currentField)
    return result
}
```

16:38 In short, if we see a comma and we're not in quotes, we interpret it as a field separator. If we see a comma and we are in quotes, then it falls through to the default case and the comma gets appended to the `currentField`. The same thing happens with the newline character.

16:59 The test succeeds, so we can go back to the performance test. We update it to use the new implementation and see that the performance is 75 percent faster:

```swift
measure {
    _ = string.parseAlt()
}
```

17:21 That's a big improvement! Simply iterating over the entire string and accumulating the result makes a big difference compared to working with substrings and functions. Of course, this approach can get unwieldy quickly as the switch statement becomes more complex. The bigger the switch becomes, the more it makes sense to use our first approach.

## Unicode Scalars

18:12 Another improvement we can make is to iterate over the string's Unicode scalars instead of the characters. This is safe in our case, because we're only checking for commas, newlines, and quotes, which don't combine with any other scalars to form different characters.

18:47 We loop over `unicodeScalars` and convert `currentField` as well, in order to append to it. Before we append `currentField` to the result, we have to convert it back into a `String`:

```swift
func parseAlt() -> [[String]] {
    var result: [[String]] = [[]]
    var currentField = "".unicodeScalars
    var inQuotes = false
    for c in self.unicodeScalars {
        switch (c, inQuotes) {
        case (",", false):
            result[result.endIndex-1].append(String(currentField))
            currentField.removeAll()
        case ("\n", false):
            result[result.endIndex-1].append(String(currentField))
            currentField.removeAll()
            result.append([])
        case ("\"", _):
            inQuotes = !inQuotes
        default:
            currentField.append(c)
        }
    }
    result[result.endIndex-1].append(String(currentField))
    currentField.removeAll()
    return result
}
```

19:26 This improves the performance from 75 percent faster than the baseline to 83 percent faster.

## Cleaning Up the Code

19:49 We have duplicate code to both append and clear the `currentField`, which we can pull out into a function:

```swift
func parseAlt() -> [[String]] {
    var result: [[String]] = [[]]
    var currentField = "".unicodeScalars
    var inQuotes = false
    
    @inline(__always) func flush() {
        result[result.endIndex-1].append(String(currentField))
        currentField.removeAll()
    }
    
    for c in self.unicodeScalars {
        switch (c, inQuotes) {
        case (",", false):
            flush()
        case ("\n", false):
            flush()
            result.append([])
        case ("\"", _):
            inQuotes = !inQuotes
        default:
            currentField.append(c)
        }
    }
    flush()
    return result
}
```

20:30 Our performance test now reports an 84 percent improvement. That would seem like we made the code a little bit faster, but when we're dealing with single percent changes, we have to consider the standard deviation. XCTest runs the measure block a number of times and gives us the average time: in this case, 84 percent ± 3 percent.

21:22 Calling a function instead of using the code inline does introduce some overhead, so we could add a flag that inlines the code everywhere we wrote a call to the function (this flag isn't public, so it could break in a future update):

```swift
@inline(__always) func flush() {
    // ...
}
```

21:47 We might not see an effect on the performance of our benchmark, but it should make a difference in theory.

## Measure, Don't Assume

21:55 When we first wrote our code, we thought it would be an improvement to use the `keepingCapacity` flag when clearing the `currentField` — or that it couldn't hurt at least:

```swift
currentField.removeAll(keepingCapacity: true)
```

22:45 This brings the performance down from 83 percent faster than the baseline to 78 percent faster, so the change wasn't helpful at all. It shows you have to really benchmark to see how your code performs.

23:07 There are a few more possibilities for improvement. Instead of the Unicode scalars, we could iterate over the raw bytes using an `UnsafeBufferPointer`. This technique is very similar, but it'd be even faster.

23:26 We're currently constructing rows as arrays of strings, and afterward, we might use these arrays to construct other types, say `Person`. We could also make the parse function generic in order to immediately construct values of the desired type, which returns an array of `Person`. How much this approach improves performance depends on what we're doing with the result. If we need all the fields as strings anyway, it wouldn't make a difference, but if we don't need all fields, there could be an opportunity to optimize the performance.

24:33 At first, we didn't think our code was so bad; we could've certainly done a worse job with Swift strings. But as it turns out, if you really need the performance, improvements can often be made and benchmarking helps you find the way.
