00:06 Quite a while ago, [we wrote](https://talk.objc.io/episodes/S01E78-swift-strings-and-substrings) a CSV parser that worked by first splitting an input string on newline characters and then splitting those lines on commas. However, it was slow, and it didn't support the escaping of special characters.

00:30 Then [Matt Gallagher showed us](https://talk.objc.io/episodes/S01E79-string-parsing-performance) how to implement a faster version of the parser: by iterating over all characters using a for-loop, while keeping track of some state, such as whether or not the current character is inside a quoted field. This strategy is very fast because we process each character just once and we don't create any intermediate data structures. And we optimized the parser even further by looping, not over the string's characters, but over its Unicode scalars.

01:12 But it would be good to discuss how we would write a parser today. When we wrote those earlier two episodes, we relied heavily on state, which quickly becomes unmanageable when the parsed data is more complex than CSV (as almost everything is).

02:18 Today we'll write a whole new CSV parser, and we'll use the unit tests and performance test we already had to check and measure our improvements. Instead of maintaining the state in variables — e.g. `currentField` and `inQuotes` — the new parser uses different functions to represent different states.

03:15 We should mention that these functions aren't parser combinators, which we [explored](https://talk.objc.io/episodes/S01E15-building-parser-combinators-part-1) in the early days of Swift Talk. The reason we won't be using parser combinators today is because, while they're very expressive and easy to scale, it's hard to get great performance out of them.

## A New Parser

03:42 Since our new parser operates on Unicode scalars, we write it in an extension on the Unicode scalar view of a string:

```swift
extension Substring.UnicodeScalarView {

}
```

04:11 But the entire parsing operation is initiated with an input string, which is a `String`, so this is where we define the top-level parse method. This method operates on the Unicode scalar view of the substring of the receiver:

```swift
extension String {
    func parseCSV() -> [[String]] {
        var v = self[...].unicodeScalars
        
    }
}
```

04:53 We collect the CSV's fields, grouping them in an array for each line, and returning them as an array of arrays of strings:

```swift
extension String {
    func parseCSV() -> [[String]] {
        var v = self[...].unicodeScalars
        var result: [[String]] = []
        while !v.isEmpty {
            result.append(v.parseLine())
        }
        return result
    }
}
```

05:28 The mutating `parseLine` function eats away at the beginning of the Unicode scalar view. This is efficient because the view keeps track of an offset and a length, so removing characters from the beginning simply means increasing the offset.

05:57 Inside the `parseLine` function, we collect the fields of a single line. If we see a newline character, it means we've reached the end of the line, and we return the collected fields as an array of strings:

```swift
extension Substring.UnicodeScalarView {
    mutating func parseLine() -> [String] {
        var result: [String] = []
        while let f = first, f != "\n" {
            result.append(parseField())
        }
        return result
    }
}
```

06:41 The `parseField` function is very similar to `parseLine`, except here we iterate over the characters until we see a comma, and we return the string containing the collected characters:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func parseField() -> String {
        var result = "".unicodeScalars
        while let f = first, f != "," {
            result.append(removeFirst())
        }
        return String(result)
    }
}
```

07:35 If the field's characters are followed by a comma, we still have to consume that comma:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func parseField() -> String {
        var result = "".unicodeScalars
        while let f = first, f != "," {
            result.append(removeFirst())
        }
        if first == "," {
            removeFirst()
        }
        return String(result)
    }
}
```

08:19 Likewise, we need to check if the first character after a line is equal to a newline character and, if it is, remove it:

```swift
extension Substring.UnicodeScalarView {
    mutating func parseLine() -> [String] {
        var result: [String] = []
        while let f = first, f != "\n" {
            result.append(parseField())
        }
        if first == "\n" {
            removeFirst()
        }
        return result
    }
    // ...
}
```

08:28 The code we've written thus far already demonstrates how we're keeping track of state by using different functions: we know that we're dealing with the entire document when we're inside the `parseCSV` function. Inside the `parseLine` function, we are working on a single line. And in the `parseField` function, we're parsing a single field. Structuring the parser this way makes it much easier to reason about each component, because we're always working within a specific scope.

09:01 Let's give it a go and add a test for the new parser. We copy another test and call our new parsing function:

```swift
func testParseCSV() {
    for c in cases {
        let result = c.input.parseCSV()
        XCTAssertEqual(result, c.expected, "Case \(c.name) failed")
    }
}
```

09:35 The test fails at first, and we notice a missing condition in the `parseField` function — if we hit a newline character, we should also consider this the end of the field:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func parseField() -> String {
        var result = "".unicodeScalars
        while let f = first, f != "," && f != "\n" {
            result.append(removeFirst())
        }
        if first == "," {
            removeFirst()
        }
        return String(result)
    }
}
```

10:22 But the test also failed because we forgot to append the parsed fields to the result array in `parseLine`. After fixing that mistake, the first test case passes.

## Quoted Fields

10:39 In order to make the other two test cases pass, we have to support quoted fields. Before, if we had to add the checks for quotes around a field, we had to consider what a quote character meant in each state that the parser could be in. But with our current approach, we only have to extend the `parseField` function to look for quotes at the beginning and end of the field.

11:43 We add another method that parses a field with quotes, and in `parseField`, we determine whether we need to parse a plain field or a quoted field:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func parseField() -> String {
        if let f = first, f == "\"" {
            return parseQuotedField()
        } else {
            return parsePlainField()
        }
    }
    
    mutating func parsePlainField() -> String {
        var result = "".unicodeScalars
        while let f = first, f != "," && f != "\n" {
            result.append(removeFirst())
        }
        if first == "," {
            removeFirst()
        }
        return String(result)
    }
    
    mutating func parseQuotedField() -> String {
        var result = "".unicodeScalars
        assert(first == "\""
        removeFirst()
        while let f = first, f != "\"" {
            result.append(removeFirst())
        }
        removeFirst()
        if first == "," {
            removeFirst()
        }
        return String(result)
    }
}

```

14:35 We can simplify the code by moving the parsing of the trailing comma — which we currently do in both `parsePlainField` and `parseQuotedField` — into the `parseField` function:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func parseField() -> String {
        let result: String
        if let f = first, f == "\"" {
            result = parseQuotedField()
        } else {
            result = parsePlainField()
        }
        if first == "," {
            removeFirst()
        }
        return result
    }
    
    mutating func parsePlainField() -> String {
        var result = "".unicodeScalars
        while let f = first, f != "," && f != "\n" {
            result.append(removeFirst())
        }
        return String(result)
    }
    
    mutating func parseQuotedField() -> String {
        var result = "".unicodeScalars
        assert(first == "\""
        removeFirst()
        while let f = first, f != "\"" {
            result.append(removeFirst())
        }
        removeFirst()
        return String(result)
    }
    // ...
}
```

15:10 Another step we often repeat is checking that the string starts with the character we expect and then removing that character. We can write a helper that does this:

```swift
extension Substring.UnicodeScalarView {
    mutating func remove(when char: UnicodeScalar) {
        if first == char {
            removeFirst()
        }
    }

    mutating func parseLine() -> [String] {
        var result: [String] = []
        while let f = first, f != "\n" {
            result.append(parseField())
        }
        remove(when: "\n")
        return result
    }
    
    mutating func parseField() -> String {
        let result: String
        if let f = first, f == "\"" {
            result = parseQuotedField()
        } else {
            result = parsePlainField()
        }
        remove(when: ",")
        return result
    }
    // ...
}
```

16:19 When we're parsing a quoted field, we expect the leading and trailing quotes to really be there. And we want to check that this is in fact true, because otherwise we've made a programming error. So we write a second helper that asserts that the expected character is present:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func remove(expecting char: UnicodeScalar) {
        assert(first == char)
        removeFirst()
    }

    // ...

    mutating func parseQuotedField() -> String {
        var result = "".unicodeScalars
        remove(expecting: "\"")
        while let f = first, f != "\"" {
            result.append(removeFirst())
        }
        remove(expecting: "\"")
        return String(result)
    }
}
```

## Checking Performance

17:36 Before we make any other changes, we update the performance test to use our new parser:

```swift
func testPerformance() {
    let bundle = Bundle(for: ParseCSVTests.self)
    let url = bundle.url(forResource: "stops", withExtension: "txt")!
    let data = try! Data(contentsOf: url)
    let string = String(data: data, encoding: .utf8)! + ""
    measure {
        // _ = string.parseAlt()
        _ = string.parseCSV()
    }
}
```

18:22 Then we see that we're performing a little bit slower than before (the test reports "27% worse"). It's not an order of magnitude worse, so we can consider it a tradeoff of having more maintainable and understandable code.

## Another Helper

18:44 Another pattern we can pull out into a helper function is that of looping over characters as long as a certain condition holds. We do this in a couple of places: in `parseLine`, for example, we loop over characters to collect strings using `parseField`. In `parsePlainField`, we loop and call `removeFirst` to collect characters. These operations are slightly different, but we can try to find an abstraction that works for both of them.

19:21 We start writing a helper that takes as its condition a function that takes a character and returns a `Bool`:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func remove(while condition: (Unicode.Scalar) -> Bool) {

    }
    // ...
}
```

19:57 The problem is that we need to start building up a result, but what type should this result have? We can start with an array and make the array's element type generic:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func remove<R>(while condition: (Unicode.Scalar) -> Bool) -> [R] {
        var result: [R] = []
        while let f = first, condition(f) {
            result.append(/* ??? */)
        }
    }
    // ...
}
```

22:00 In order to append to the result array, we need another function to be passed in as a parameter. This function should parse and mutate the Unicode scalar view we're working on and return the result, an `R`, that we can append to the result array:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func remove<R>(while condition: (Unicode.Scalar) -> Bool, do parse: (inout Substring.UnicodeScalarView) -> R) -> [R] {
        var result: [R] = []
        while let f = first, condition(f) {
            result.append(parse(&self))
        }
        return result
    }
    // ...
}
```

23:59 Now that the code compiles, let's try to use the new helper, first in `parseLine`:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func parseLine() -> [String] {
        let result = remove(while: { $0 != "\n" }, do: { $0.parseField() })
        remove(when: "\n")
        return result
    }
    // ...
}
```

24:47 And again we try it in `parsePlainField`, where we create a `UnicodeScalarView` from the resulting array of Unicode scalars before turning that into the `String` we return:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func parsePlainField() -> String {
        let result = remove(while: { $0 != "," && $0 != "\n" }, do: { $0.removeFirst() })
        return String(String.UnicodeScalarView(result))
    }
    // ...
}
```

26:05 When we run the tests, the performance test fails. The code just became 200 percent slower. Let's try using a non-generic variant of the `remove(while:)` helper:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func remove(while condition: (Unicode.Scalar) -> Bool) -> [Unicode.Scalar] {
        var result: [Unicode.Scalar] = []
        while let f = first, condition(f) {
            result.append(removeFirst())
        }
        return result
    }
    // ...
    mutating func parsePlainField() -> String {
        let result = remove(while: { $0 != "," && $0 != "\n" })
        return String(String.UnicodeScalarView(result))
    }
    // ...
}
```

## Profiling

27:58 That doesn't help much: the performance is still down by approximately the same amount. Another step we can take is profiling our code using the Time Profiler instrument.

28:36 When we look at the calls resulting from `parseCSV`, we see that a lot of time is spent on both `String.UnicodeScalarView.append<A>(contentsOf:)` and the copying, retaining, and releasing of arrays. 

This makes sense, because we're creating a lot of intermediate arrays of Unicode scalars that we immediately discard after creating a `UnicodeScalarView`. Perhaps we can avoid this work by building up a `UnicodeScalarView` directly, instead of storing the scalars in an array first:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func remove(while condition: (Unicode.Scalar) -> Bool) -> String.UnicodeScalarView {
        var result = "".unicodeScalars
        while let f = first, condition(f) {
            result.append(removeFirst())
        }
        return result
    }
    // ...
}
```

30:21 This lets us skip the extra step of creating a `UnicodeScalarView` where we call the helper:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func parsePlainField() -> String {
        let result = remove(while: { $0 != "," && $0 != "\n" })
        return String(result)
    }
    // ...
}
```

30:50 Now the performance test reports "32% worse" — a big improvement. We finish the refactoring by also updating `parseQuotedField`:

```swift
extension Substring.UnicodeScalarView {
    // ...
    mutating func parseQuotedField() -> String {
        remove(expecting: "\"")
        let result = remove(while: { $0 != "\"" })
        remove(expecting: "\"")
        return String(result)
    }
}
```

31:37 Now we're at "46% worse." We wonder if it will improve if we tell the compiler to always inline the helper:

```swift
extension Substring.UnicodeScalarView {
    // ...
    @inline(__always)
    mutating func remove(while condition: (Unicode.Scalar) -> Bool) -> String.UnicodeScalarView {
        // ...
    }
    // ...
}
```

32:11 This unfortunately results in "56% worse." In conclusion, it's nice to have helpers, but anything we write seems to make the code slower.

## Conclusion

32:25 The fastest solution will probably always be to write everything out in a plain loop, but this makes the code difficult to read. Today we learned that we have to be careful not to end up with terrible performance because of the helpers we introduce. But if we manage to work with a minimal set of helpers, we can improve the readability of our code and write parsers that we wouldn't be able to write in a single switch statement.

33:11 We can explore many other options to make our CSV parser faster. In a later episode, we could work with the sample data's raw bytes in order to very quickly find the commas.
