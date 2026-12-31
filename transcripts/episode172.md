00:06 This week, we're picking up where we left off with our CSV parser, which uses SIMD and bitwise operations to find commas.

00:41 [Last week](https://talk.objc.io/episodes/S01E171-a-parser-using-simd-and-bitwise-operations-part-1)'s work will be the core functionality of the parser, but we'll continue without worrying too much about efficiency, and instead we'll focus on getting something useful out of the parser.

## Extracting Indices

01:09 So far, we've just printed out a bitmask that contains the control commas of a 64-byte chunk of data, but now we want the `parseCSVChunk` function to return that bitmask as a result:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() -> UInt64 {
        assert(count == 64)
        let input = self.baseAddress!.assumingMemoryBound(to: UInt8.self)
        let quotes = cmp_mask_against_input(input, .quote)
        
        let quoteStarts = ~(quotes << 1) & quotes
        let evenStarts = quoteStarts & .evens
        var endsOfEvenStarts = evenStarts &+ quotes
        endsOfEvenStarts &= ~quotes
        let oddEndsOfEvenStarts = endsOfEvenStarts & .odds
        
        let oddStarts = quoteStarts & .odds
        var (endsOfOddStarts, overflow) = oddStarts.addingReportingOverflow(quotes)
        endsOfOddStarts &= ~quotes
        let evenEndsOfOddStarts = endsOfOddStarts & .evens
        let endsOfOddLength = oddEndsOfEvenStarts | evenEndsOfOddStarts
        
        let stringMask = carryless_multiply(endsOfOddLength, ~0)
        
        let commas = cmp_mask_against_input(input, .comma)
        let controlCommas = commas & ~stringMask
        
        return controlCommas
    }
}
```

01:52 In the place where we're calling the function, we can now use the comma mask and transform it into an array of indices of commas. Since we've already conformed `UInt64` to `Collection`, we can write this in a simple (albeit inefficient) way.

03:00 By converting the bitmask to an array, we get an `Array<Bool>`, because our subscript method on `UInt64` returns a `Bool` that is `true` for each bit that is set, and `false` for the bits that are off. We enumerate this array and only take the offsets that are paired with a `true` value:

```swift
extension Data {
    func parseCSV() {
        assert(count >= 64)
        let chunk = self[0..<64]
        chunk.withUnsafeBytes { buf in
            let commaMask = buf.parseCSVChunk()
            let indices = Array(commaMask).enumerated().filter { $0.element }.map { $0.offset } // todo: too many allocations
            print(indices) // [13, 32, 60]
        }
    }
}
```

03:43 We're creating an array and immediately destroying it, which is very inefficient. If we wanted to make this Swift code fast, we'd have to avoid unnecessary allocations like this, but we're sticking with it to keep the code readable.

04:18 The printed indices look correct, so we move on to the next step of iterating over all the chunks and combining the results.

## Parsing All the Chunks

04:46 Using `stride`, we iterate over all the chunks:

```swift
extension Data {
    func parseCSV() {
        assert(count >= 64)
        withUnsafeBytes { buf in
            for chunkStart in stride(from: 0, to: count, by: 64) {
                let chunkEnd = chunkStart + 64
                
            }
        }
    }
}
```

05:20 The problem is that the final chunk may not be exactly 64-bytes large, and our code currently doesn't deal with that possibility. So for the time being, we just skip the last chunk if it's not 64 bytes:

```swift
extension Data {
    func parseCSV() {
        assert(count >= 64)
        withUnsafeBytes { buf in
            for chunkStart in stride(from: 0, to: count, by: 64) {
                let chunkEnd = chunkStart + 64
                guard chunkEnd <= count else { print("TODO: final chunk"); continue }
                // ...
            }
        }
    }
}
```

06:12 With `chunkStart` and `chunkEnd`, we've defined the chunk's range within the buffer pointer, but we can't simply use the range subscript to access the chunk, because this gives us an `UnsafeRawBufferPointer.SubSequence`, and we need an `UnsafeRawBufferPointer` to call the parsing method:

```swift
buf[chunkStart..<chunkEnd].parseCSVChunk() // x
```

06:51 We also don't want to move the parsing method onto the subsequence type, because we don't have access to the pointer's base address there. So instead, we create a new pointer by rebasing the subsequence:

```swift
extension Data {
    func parseCSV() {
        assert(count >= 64)
        withUnsafeBytes { buf in
            for chunkStart in stride(from: 0, to: count, by: 64) {
                let chunkEnd = chunkStart + 64
                guard chunkEnd <= count else { print("TODO: final chunk"); continue }
                let chunk = UnsafeRawBufferPointer(rebasing: buf[chunkStart..<chunkEnd])
                let commaMask = chunk.parseCSVChunk()
                let indices = Array(commaMask)
                    .enumerated()
                    .filter { $0.element }
                    .map { $0.offset } // todo: too many allocations
                print(indices)
            }
        }
    }
}
```

07:29 We duplicate the sample CSV so that it's larger than a single chunk of 64 bytes. The printed comma index found in the second chunk, `48`, doesn't look correct, because it's smaller than the chunk's start index, `64`. This is because we still have to add the chunk start to comma indices as an offset:

```swift
extension Data {
    func parseCSV() {
        assert(count >= 64)
        withUnsafeBytes { buf in
            for chunkStart in stride(from: 0, to: count, by: 64) {
                // ...
                let indices = Array(commaMask)
                    .enumerated()
                    .filter { $0.element }
                    .map { $0.offset + chunkStart } // todo: too many allocations
                // ...
            }
        }
    }
}
```

08:42 We also make sure that we're using the correct overload of `stride` — `stride(from:to:by:)` — which is the one that doesn't include the end value passed as the second parameter, as this would result in an index out of bounds error.

09:11 Only correct indices are being printed now, but we aren't finding enough indices for the amount of commas in our sample string. If we look at the printout of the first chunk, we see that it ends with a character that's within a string:

```
CSV                  "Plain Field","Field,with comma","With """"escaped"" quotes","An
```

09:42 In the next iteration, where we try to parse the second 64-byte chunk, we are ignoring the fact that the first character is part of a string. Therefore, we're not using the correct string mask to find control characters. To fix it, we need to carry over the parser's state from one chunk to the next.

## Carrying Over State

10:10 The `parseCSVChunk` method has to return information about its state: whether or not it ended within a string. Or rather, instead of returning this state, we can update an in-out `Bool` parameter:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk(inQuotes: inout Bool) -> UInt64 {
        // ...
    }
}
```

10:40 To apply the state from the previous chunk, we flip the string mask if we ended within a string:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk(inQuotes: inout Bool) -> UInt64 {
        // ...
        
        var stringMask = carryless_multiply(endsOfOddLength, ~0)
        if inQuotes {
            stringMask = ~stringMask
        }
        
        let commas = cmp_mask_against_input(input, .comma)
        let controlCommas = commas & ~stringMask
        
        // ...
    }
}
```

11:19 Including an if statement here goes against what we did in the previous episode, because we wanted this part of the parser to be branchless. It's possible to write this operation without a condition, e.g. by passing in another bitmask, but we're keeping the "normal" Swift code for the sake of brevity.

11:55 We declare a Boolean variable outside the iteration to keep track of the state, and we pass it into the chunk parsing method as the in-out parameter:

```swift
extension Data {
    func parseCSV() {
        assert(count >= 64)
        withUnsafeBytes { buf in
            var inQuotes = false
            for chunkStart in stride(from: 0, to: count, by: 64) {
                // ...
                let commaMask = chunk.parseCSVChunk(inQuotes: &inQuotes)
                // ...
            }
        }
    }
}
```

12:18 And finally, we have to update the state when we are done with the current chunk. Before we return the result, we set `inQuotes` to `true` if the last bit of the string mask is set:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk(inQuotes: inout Bool) -> UInt64 {
        // ...

        inQuotes = stringMask[63]
        
        return controlCommas
    }
}
```

13:06 More indices are printed out now, but there are still some edge cases to consider. For example, what would happen if the last byte of a chunk is the closing quote of a string? Then the addition step results in an overflow:

```swift
var endsOfOddStarts = oddStarts &+ quotes
```

14:50 We want to know if this operation overflows, because it has consequences for the next chunk. Instead of performing a simple addition, we can use a method that reports whether or not an overflow happened:

```swift
var (endsOfOddStarts, overflow) = oddStarts.addingReportingOverflow(quotes)
```

15:43 Each sequence of `1`s in the string mask starts at the first character after the opening quote and stops at the closing quote. This means that if the addition overflows, the last character of the chunk is the closing quote character of a string. In other words, even though the last bit of the string mask is a `1`, we aren't within a string at the end of the chunk. Therefore, we only flip `inQuotes` if the last bit is a string character and no overflow happened:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk(inQuotes: inout Bool) -> UInt64 {
        // ...

        inQuotes = stringMask[63] && !overflow
        
        return controlCommas
    }
}
```

16:32 The reverse situation is also a test case we need to consider: if the last byte of the chunk isn't a string character (i.e. the last bit of the string mask is clear) and an overflow occurs, then it means that the chunk's last byte is an opening quote character and we carried its `1` to the outside of the chunk. In that case, we also need to start the next chunk within a field:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk(inQuotes: inout Bool) -> UInt64 {
        // ...

        inQuotes = stringMask[63] && !overflow || !stringMask[63] && overflow
        
        return controlCommas
    }
}
```

18:09 It's hard to check if we're doing everything correctly, because we aren't yet seeing any results from our parsing. So let's assume that the carrying over works for now and go on to the next step.

18:50 Instead of printing the found comma indices, we accumulate them in an array:

```swift
extension Data {
    func parseCSV() {
        assert(count >= 64)
        withUnsafeBytes { buf in
            var inQuotes = false
            var commas: [Int] = []
            for chunkStart in stride(from: 0, to: count, by: 64) {
                let chunkEnd = chunkStart + 64
                guard chunkEnd <= count else { print("TODO final chunk"); continue }
                let chunk = UnsafeRawBufferPointer(rebasing: buf[chunkStart..<chunkEnd])
                let commaMask = chunk.parseCSVChunk(inQuotes: &inQuotes)
                let commaIndices = commaMask.indices(offset: chunkStart)
                commas.append(contentsOf: commaIndices)
            }
            print(commas)
        }
    }
}
```

19:40 Again, we're creating and discarding an array in each iteration, which is a wasteful operation. If speed is important, we could, for example, refactor this by passing in the result array as an in-out parameter.

## Finding Newlines

20:15 We are collecting the indices of all control commas in a single array, but what we're still missing are the newline characters that separate lines. It's easy to also collect newlines, because this can be done in exactly the same way as collecting commas.

20:36 Instead of returning a single bitmask from the chunk parsing method, we'll now return two: one for the commas and one for the newlines. And we create the newlines bitmask by first finding all newline characters and then using the string mask to filter out the newlines within strings:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk(inQuotes: inout Bool) -> (commas: UInt64, newlines: UInt64) {
        // ...
        let commas = cmp_mask_against_input(input, .comma)
        let newlines = cmp_mask_against_input(input, .newline)
        let controlCommas = commas & ~stringMask
        let controlNewlines = newlines & ~stringMask

        inQuotes = stringMask[63] && !overflow || !stringMask[63] && overflow
        
        return (controlCommas, controlNewlines)
    }
}
```

21:18 Back in the `parseCSV` method, we'll also accumulate the newline indices in an array of integers, just like we do with the comma indices.

21:45 We don't want to duplicate the code that extracts the indices from the `UInt64`, so we pull out a method that we can call for both the comma and newline indices:

```swift
extension UInt64 {
    func indices(offset: Int) -> [Int] {
        return Array(self)
            .enumerated()
            .filter { $0.element }
            .map { $0.offset + offset } // todo: too many allocations
    }
}

extension Data {
    func parseCSV() -> [[Range<Int>]] {
        assert(count >= 64)
        return withUnsafeBytes { buf in
            var inQuotes = false
            var commas: [Int] = []
            var newlines: [Int] = []
            for chunkStart in stride(from: 0, to: count, by: 64) {
                let chunkEnd = chunkStart + 64
                guard chunkEnd <= count else { print("TODO final chunk"); continue }
                let chunk = UnsafeRawBufferPointer(rebasing: buf[chunkStart..<chunkEnd])
                let (commaMask, newlineMask) = chunk.parseCSVChunk(inQuotes: &inQuotes)
                let commaIndices = commaMask.indices(offset: chunkStart)
                let newlineIndices = newlineMask.indices(offset: chunkStart)
                commas.append(contentsOf: commaIndices)
                newlines.append(contentsOf: newlineIndices)
            }
            print(commas)
            print(newlines)
        }
    }
}
```

23:02 After we add a second line to our sample CSV, we see that the newline character is found and its index gets printed to the console:

```swift
let sample = #"""
"Plain Field","Field,with comma","With """"escaped"" quotes","Another field",without quotes
"Plain Field","Field,with comma","With """"escaped"" quotes","Another field",without quotes
"""#

let data = sample.data(using: .utf8)!
print("CSV".key, sample.prefix(64))
data.parseCSV()

/*
[13, 32, 60, 76, 105, 124]
[91]
*/
```

## Ranges

23:29 The parsing method should return index ranges that point to the fields in the CSV data. We'll use an array of arrays of ranges as the return type so that we can return an array of fields for each line:

```swift
extension Data {
    func parseCSV() -> [[Range<Int>]] {
        // ...
    }
}
```

23:59 The way we construct the result is very familiar, because we've written code like this many times before. If we first ignore newlines, we simply loop over the comma indices to build up an array of fields. After the last comma, we append the rest of the data to the current line as a field, append the current line to the result, and return the result:

```swift
extension Data {
    func parseCSV() -> [[Range<Int>]] {
        assert(count >= 64)
        return withUnsafeBytes { buf in
            // ...
            var result: [[Range<Int>]] = []
            var currentLine: [Range<Int>] = []
            var previousOffset = 0
            for comma in commas {
                while let n = newlines.first, comma > n {
                    newlines.removeFirst() // todo inefficient
                    currentLine.append(previousOffset..<n)
                    result.append(currentLine)
                    currentLine = []
                    previousOffset = n + 1
                }
                currentLine.append(previousOffset..<comma)
                previousOffset = comma + 1
            }
            currentLine.append(previousOffset..<count)
            result.append(currentLine)
            return result
        }
    }
}
```

25:52 While looping over the commas, we keep an eye on the newline indices; if the first newline index is smaller than the current comma, we have to finish off the current line and start on the next one.

28:00 After the last iteration of the loop, we add a final range that runs from the last comma to the end of the input data to the current line.

28:37 And we remove each newline index after we've processed it, because we're only checking the first index of the array to see whether or not we can progress to a next line. This is another step that should be optimized for performance, but we want to first focus on getting our program to work correctly.

29:42 This runs, and we get an array of ranges out of the parser. We can map these ranges back to strings from the input data and print out those strings:

```swift
let data = sample.data(using: .utf8)!
print("CSV".key, sample.prefix(64))
let lines = data.parseCSV()
dump(lines.map { line in
    line.map { range in
        String(data: data[range], encoding: .utf8)!
    }
})
```

30:48 We're using `dump` instead of `print` so that the output is formatted more clearly:

```
▿ 2 elements
  ▿ 5 elements
    - "\"Plain Field\""
    - "\"Field,with comma\""
    - "\"With \"\"\"\"escaped\"\" quotes\""
    - "\"Another field\""
    - "without quotes"
  ▿ 3 elements
    - "\"Plain Field\""
    - "\"Field,with comma\""
    - "\"With \"\"\"\"escaped\"\" quotes\",\"Another field\",without quotes"
``` 

30:57 We see that we have two top-level elements — one for each line — and they both contain fields. And we also see that the last field contains multiple strings, which makes sense because we aren't parsing the final chunk of data, so that chunk gets added to the last string in its entirety.

31:42 If we run the other two test cases, which have quote characters on the first and last bytes of chunks, we see that their fields get parsed correctly as well.

## To Do

32:59 But to know for sure that our code doesn't contain any mistakes, we should still write a proper test suite containing many more cases. We also still have to validate strings, remove enclosing quote characters, and transform escaped quotes into normal ones. But the core of our parser is there!

33:27 And to really benefit from the fast performance of the core chunk parsing functionality, we have to run our parser through the profiler and optimize some of the steps we added today to make them fast as well.
