00:06 We found a [paper](https://arxiv.org/abs/1902.08318) that discusses a very fast method of parsing JSON using SIMD and branchless code, and we want to see how we can apply this method to parse CSV.

00:29 SIMD — Single Instruction, Multiple Data — is a way to execute the same vector computation on multiple chunks of data. This is comparable to `Array.map`, which is optimized to execute a task for every element of an array.

01:01 The paper's authors first use SIMD instructions to efficiently find special characters, and then they use a series of bitwise operations to pick out the control characters. When we parse CSV, for example, that means we first find all commas, and then we use various bitwise operations to filter out the non-control characters, i.e. escaped commas and commas within quoted fields.

02:02 We stumbled upon this approach while recording the previous episode about CSV parsing, and we thought it would be interesting to recreate it for our use case. The same algorithm in Swift won't be as efficient as it is in C or C++, but it's still a really fun experiment.

## Getting Started

02:37 We'll start out with a sample CSV string that we encoded into a `Data` value. We've also prepared a helper that prints out a string with extra padding in order to align multiple print statements:

```swift
extension String {
    var key: String {
        return padding(toLength: 20, withPad: " ", startingAt: 0)
    }
}

let sample = #"""
"Plain Field","Field,with comma","With """"escaped"" quotes","Another field",without quotes
"""#

let data = sample.data(using: .utf8)!
print("CSV".key, sample.prefix(64))

/*
CSV                  "Plain Field","Field,with comma","With """"escaped"" quotes","An
*/
```

03:07 The first thing we can do is write an extension on `Data` for a `parseCSV` method that parses the data in chunks of 64 bytes. We will operate on the raw bytes, so we call `withUnsafeBytes` to get access to the buffer pointer:

```swift
extension Data {
    func parseCSV() {
        assert(count >= 64)
        let chunk = self[0..<64]
        chunk.withUnsafeBytes { buf in
            buf.parseCSVChunk()
        }
    }
}
```

04:43 The parsing method on the buffer pointer again asserts that there are 64 bytes before proceeding to parse those bytes:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        assert(count == 64)
        // todo
    }
}
```

## Algorithm

05:10 Before we start writing bitwise operations, let's first look at an abstraction of what we'll be doing. Again: we didn't come up with any of this. We're simply following the instructions and trying to understand what this paper lays out.

05:45 This is a chunk of our example string:

![](https://d2sazdeahkz1yk.cloudfront.net/images/171-1@2x.png)

This CSV string has three fields that are all delimited by quotes. The second field contains a comma, at position 20, and this comma is not a control character, but a character in the field's string. And the third field contains some double quote characters, which are considered escaped quotes.

06:26 Our algorithm will first extract all control commas to determine where the fields are. Whether or not those fields are valid strings can be determined later.

06:48 In order to find the control commas, we have to first find all the quotes that delimit fields:

![](https://d2sazdeahkz1yk.cloudfront.net/images/171-2@2x.png)

These are the quotes that appear in odd-length sequences. Sequences of quotes of an even length are considered escaped quotes. 

07:30 If we encounter a sequence of three quotes, for example, it means that the first one is a control quote that opens a field, and the other two quotes are within the field. Or, if this sequence occurs at the end of a field, it means that the first two quote characters are inside the field, and the last quote closes the field.

08:00 Once we have the odd sequences, we know where the quoted fields are, and all comma characters outside of these quoted fields are control commas:

![](https://d2sazdeahkz1yk.cloudfront.net/images/171-3@2x.png)

08:40 Before we start implementing the bitwise operations, we first have to use SIMD to turn our sample data into a bitmask that contains all the quotes. You can access the `simd` module in Swift, but we won't be using that. Instead, we've wrapped up everything we need into a few lines of C code, and we'll import that.

09:41 One of the C functions we wrote is `cmp_mask_against_input`, which takes both a chunk of input, which will be our 64-byte chunk, and a `UInt8` mask, for which we'll use a quote character in order to find all the quotes in the input.

10:10 For our convenience, we write a small extension on `UInt8`. This extension has static properties that provide the `UInt8` character representations of a quote, a comma, and a newline, all of which we can use as masks:

```swift
extension UInt8 {
    static let quote: UInt8 = "\"".utf8.first!
    static let comma: UInt8 = ",".utf8.first!
    static let newline: UInt8 = "\n".utf8.first!
}
```

10:55 Our input chunk is of type `UnsafeRawBufferPointer`. We take the base address — of type `UnsafeRawPointer` — from it, and we cast that to a pointer of `UInt8`s by calling `assumingMemoryBound(to:)` on it:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        assert(count == 64)
        let input = self.baseAddress!.assumingMemoryBound(to: UInt8.self)
        let quotes = cmp_mask_against_input(input, .quote)
        print(quotes)
    }
}

// ...

data.parseCSV()

/*
2885689718312292353
*/
```

11:53 When we print the result, we get a large number consisting of 64 bits, where each bit at a position of a quote is set to `1`, and everything else is set to `0`.

12:41 In other words, the `cmp_mask_against_input` compares the 64 bytes of the input data to the mask byte, and it creates a bitmask of 64 bits, where the positions that matched are marked with `1`, and positions that didn't match are marked with `0`. And it does this very efficiently using SIMD. We could easily write the same operation in Swift without SIMD, but it would be much slower.

13:15 For debugging, it would be helpful if we could read these bits as ones and zeros, so we conform `UInt64` to `Collection`, and we make the subscript return a `Bool` that is `true` for every bit that's set to `1` and `false` for every `0`. 

To find the `Bool` value, we shift `1` to the left by `index`, and we use the bitwise AND operator (`&`) to check if `self` has a `1` at the `index` position:

```swift
extension UInt64: Collection {
    public var startIndex: Int { 0 }
    public var endIndex: Int { 64 }
    public func index(after i: Int) -> Int {
        return i + 1
    }
    public subscript(index: Int) -> Bool {
        return (self & (1 << index)) > 0
    }
}
```

14:55 Then we add a helper that turns the collection of `Bool`s into a string of ones and zeros:

```swift
extension UInt64: Collection {
    // ...
    var bits: String {
        map { $0 ? "1" : "0" }.joined(separator: "")
    }
}
```

15:23 Now we can print out the `quotes` bitmask in a way that makes it easy to verify its correctness, and we use the helper that pads the label strings in order to align the printed values:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        assert(count == 64)
        let input = self.baseAddress!.assumingMemoryBound(to: UInt8.self)
        let quotes = cmp_mask_against_input(input, .quote)
        print("quotes".key, quotes.bits)
    }
}

/*
CSV                  "Plain Field","Field,with comma","With """"escaped"" quotes","An
quotes               1000000000001010000000000000000101000001111000000011000000010100
*/
```

15:57 We've tried to do the same thing using the Swift wrappers that expose SIMD functionality, but they aren't yet complete, and we were missing the piece that lets us convert the mask into a bitmask, so that's why we included the C code that does this for us. This code is just a few lines in length, and it can be found in the sample code.

16:37 Now that we have a bitmask containing the positions of quotes, we can begin to figure out which of those quotes are control characters, i.e. the ones that appear in a sequence of odd length. Our first step now is to find all the starts of quote sequences.

17:23 To do so, we first shift the bits one position to the left. In our visualization, this looks like shifting to the right, but that's because of how we build up the output string: with the least significant bit on the left. And then we invert the result and perform a bitwise AND with the bitmask itself:

![](https://d2sazdeahkz1yk.cloudfront.net/images/171-4@2x.png)

18:05 This results in a bitmask that only has ones where a quote sequence starts. For example, there are only single `1`s around the word "escaped," marking only the first quote characters of each sequence.

18:37 This is what that looks like in code:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        assert(count == 64)
        let input = self.baseAddress!.assumingMemoryBound(to: UInt8.self)
        let quotes = cmp_mask_against_input(input, .quote)
        print("quotes".key, quotes.bits)
        
        let quoteStarts = ~(quotes << 1) & quotes
        print("quoteStarts".key, quoteStarts.bits)
    }
}

/*
CSV                  "Plain Field","Field,with comma","With """"escaped"" quotes","An
quotes               1000000000001010000000000000000101000001111000000011000000010100
quoteStarts          1000000000001010000000000000000101000001000000000010000000010100
*/
```

20:01 The next step is to filter out the sequences of even length, because those sequences don't delimit a field. Without using any conditions, we can find even-length sequences by looking for sequences that start at an even position and end at an odd position, or that start at an odd position and end at an even position. Let's first look for sequences that start at an even position.

21:32 We take a bitmask whose even positions are all on, and we perform a bitwise AND to get all even starting positions of the quote sequences:

![](https://d2sazdeahkz1yk.cloudfront.net/images/171-5@2x.png)

22:16 We create the bitmask of even positions as a constant on `UInt64` by reducing a range of 64-bit indices. Inside the reducer, we check whether the bit at the given index is even. If it is, we perform a bitwise OR to set the bit at that index to `1`. Otherwise, we return the result unchanged:

```swift
extension UInt64 {
    static let evens: UInt64 = (0..<64).reduce(0, { result, bit in
        (bit % 2 == 0) ? result | (1 << bit) : result
    })
}
```

23:42 And we can immediately define an `odds` constant by negating `evens`. This simply flips each `0` to `1` and each `1` to `0`:

```swift
extension UInt64 {
    // ...
    static let odds = ~evens
}
```

23:51 Then we get the even starting positions of the quote sequences by bitmasking with `evens`:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        // ...
        
        let quoteStarts = ~(quotes << 1) & quotes
        print("quoteStarts".key, quoteStarts.bits)
        let evenStarts = quoteStarts & .evens
        print("evenStarts".key, evenStarts.bits)
    }
}
```

24:27 We now have all the even starting positions of the quote sequences, and we need to find the ending positions of these sequences in order to determine whether or not they have an even length.

25:05 To do that, we first take the original `quotes` bitmask and perform an addition with the `evenStarts` bitmask. By adding `1` to a sequence of `1`s, all the `1`s are carried over to the bit directly after the sequence:

![](https://d2sazdeahkz1yk.cloudfront.net/images/171-6@2x.png)

26:20 But the result is polluted with the `1`s that we had already filtered out because they're not at an even position. We clean it up by inverting the original `quotes` bitmask, and we use that to perform an AND operation:

![](https://d2sazdeahkz1yk.cloudfront.net/images/171-7@2x.png)

26:54 This clears the bits that are set in the `quotes` bitmask. We now only have a `1` at each ending position of a quote sequence that starts at an even position.

27:33 Let's see how we make this work in code. We left off with `evenStarts`, and we add the `quotes` bitmask to it:

```swift
var endsOfEvenStarts = evenStarts + quotes
```

28:16 The problem with adding two `UInt64`s is that it's possible to create an overflow, which traps in Swift. So instead, we should use the non-trapping addition operator:

```swift
var endsOfEvenStarts = evenStarts &+ quotes
```

28:40 And for the cleanup step, we perform AND with the negated `quotes` bitmask:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        // ...
        let evenStarts = quoteStarts & .evens
        print("evenStarts".key, evenStarts.bits)
        var endsOfEvenStarts = evenStarts &+ quotes
        endsOfEvenStarts &= ~quotes
        print("endsOfEvenStarts".key, endsOfEvenStarts.bits)
    }
}

/*
CSV                  "Plain Field","Field,with comma","With """"escaped"" quotes","An
quotes               1000000000001010000000000000000101000001111000000011000000010100
quoteStarts          1000000000001010000000000000000101000001000000000010000000010100
evenStarts           1000000000001010000000000000000000000000000000000010000000000000
endsOfEvenStarts     0100000000000101000000000000000000000000000000000000100000000000
*/
```

29:17 Next, we only want to keep the ends of sequences with odd lengths. Since our end positions point to the bit *after* each sequence, we are only interested in the ends that occur at an odd position. So we have to do a bitwise AND with the `odds` bitmask:

![](https://d2sazdeahkz1yk.cloudfront.net/images/171-8@2x.png)

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        // ...
        let evenStarts = quoteStarts & .evens
        print("evenStarts".key, evenStarts.bits)
        var endsOfEvenStarts = evenStarts &+ quotes
        endsOfEvenStarts &= ~quotes
        print("endsOfEvenStarts".key, endsOfEvenStarts.bits)
        let oddEndsOfEvenStarts = endsOfEvenStarts & .odds
        print("oddEndsOfEvenStarts".key, oddEndsOfEvenStarts.bits)
    }
}

/*
CSV                  "Plain Field","Field,with comma","With """"escaped"" quotes","An
quotes               1000000000001010000000000000000101000001111000000011000000010100
quoteStarts          1000000000001010000000000000000101000001000000000010000000010100
evenStarts           1000000000001010000000000000000000000000000000000010000000000000
endsOfEvenStarts     0100000000000101000000000000000000000000000000000000100000000000
oddEndsOfEvenStarts  0100000000000101000000000000000000000000000000000000000000000000
*/
```

32:06 We've now found the starts and ends of odd-length quote sequences that start at an even index. We follow the same steps to find the odd-length sequences that start at an odd index:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        // ...
        let oddStarts = quoteStarts & .odds
        var endsOfOddStarts = oddStarts &+ quotes
        endsOfOddStarts &= ~quotes
        let evenEndsOfOddStarts = endsOfOddStarts & .evens
    }
}
```

33:56 And we combine the two into a bitmask that contains all end positions of odd-length sequences:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        // ...
        let endsOfOddLength = oddEndsOfEvenStarts | evenEndsOfOddStarts
        print("endsOfOddLength".key, endsOfOddLength.bits)
    }
}
```

34:39 The escaped quotes are now gone from the bit sequence:

```
CSV                  "Plain Field","Field,with comma","With """"escaped"" quotes","An
quotes               1000000000001010000000000000000101000001111000000011000000010100
endsOfOddLength      0100000000000101000000000000000010100000000000000000000000001010
```

It's kind of amazing that we can find these positions without using any counters or conditions, but only by performing a series of bitwise operations. We are certainly not used to this.

35:42 The last step for today is creating a mask of all the bits between the `1`s in the last bitmask; these are positions of characters that are inside fields. By combining that mask with a bitmask of all commas, we can decide which of the commas are part of a string and which commas are control commas.

36:29 We create the mask of characters inside fields by doing something kind of magical. There's an operation called carryless multiplication, and it's available on most modern architectures. The effect of performing this operation with a mask of all `1`s is that we start walking from the least significant bit, and when we encounter a `1`, we start writing `1`s until the next `1`:

![](https://d2sazdeahkz1yk.cloudfront.net/images/171-9@2x.png)

37:32 We go back to our code and use another C function that performs the instruction:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        // ...
        
        let stringMask = carryless_multiply(endsOfOddLength, ~0)
        print("stringMask".key, stringMask.bits)
    }
}
```

38:35 The first `1` in a sequence is the first character of a string, and the last `1` is the closing quote:

```
CSV                  "Plain Field","Field,with comma","With """"escaped"" quotes","An
quotes               1000000000001010000000000000000101000001111000000011000000010100
endsOfOddLength      0100000000000101000000000000000010100000000000000000000000001010
stringMask           0111111111111001111111111111111100111111111111111111111111110011
```

## Control Commas

38:53 We invert the last bitmask to get zeros where string characters appear, and we perform an AND with the `commas` bitmask to find the control commas:

```swift
extension UnsafeRawBufferPointer {
    func parseCSVChunk() {
        // ...
        
        let commas = cmp_mask_against_input(input, .comma)
        let controlCommas = commas & ~stringMask
        print("controlCommas".key, controlCommas.bits)
    }
}
```

39:59 We now only see the three commas that separate fields and not the comma that's part of the second field:

```
CSV                  "Plain Field","Field,with comma","With """"escaped"" quotes","An
quotes               1000000000001010000000000000000101000001111000000011000000010100
endsOfOddLength      0100000000000101000000000000000010100000000000000000000000001010
stringMask           0111111111111001111111111111111100111111111111111111111111110011
controlCommas        0000000000000100000000000000000010000000000000000000000000001000
```

40:31 That's a lot of work to find a few commas, but the resulting code runs very efficiently.

Later, we'll have to run this operation for all chunks of the input data and then combine the results with some carry-over logic to determine whether a chunk ends inside or outside a field. After that, we can know the ranges of fields within the CSV file. Let's continue next time.
