Sorry for the bad audio in this episode — we screwed up the audio recording of this episode and had to use camera audio for backup. 😬

00:06 Today we want to make our discrete cosine transform 2D. We start by making it work on a matrix of numbers, and later we'll try applying it to image pixels, which is the reason for making this work for 2D data. We already have encode/decode functions for the 1D case, so now we need to adapt those to work across two axes.

## Setting Up

00:41 Let's set up a new content view for this, using a state property to define a simple, square matrix as our input:

```swift
struct ContentView: View {
    @State var input = "1,2,3,4\n5,6,7,8\n9,10,11,12\n15,16,17,18"

    var body: some View {
        
    }
}
```

01:16 In the `matrix` property, we parse the text input into an array of arrays of numbers: we first split on newline characters, and then we split each line on commas, and finally, we convert each substring to a number. It's easiest if we parse everything as `Double` upfront to avoid repeated conversions later on:

```swift
struct ContentView: View {
    @State var input = "1,2,3,4\n5,6,7,8\n9,10,11,12\n15,16,17,18"

    var matrix: [[Double]] {
        input.split(separator: "\n").map {
            $0.split(separator: ",").map { Double($0)! }
        }
    }

    // ...
}
```

01:48 With that in place, we can use one text editor for editing the input string, and one text editor to show the parsed matrix in the UI:

```swift
struct ContentView: View {
    // ...

    var body: some View {
        TextEditor(text: $input)
        TextEditor(text: .constant("\(matrix)"))
    }
}
```

## Encoding in 2D

02:13 Now we need to implement encoding and decoding and verify that decoding returns the original result. We've written our 1D functions as top-level functions, so we can write a `dctEncode2D` function that uses them. We begin by mapping over the rows of the matrix, encoding each row. That gives us a matrix of coefficients:

```swift
func dctEncode2D(input: [[Double]]) -> [[Double]] {
    var output = input.map { dctEncode(input: $0) }
    return output
}
```

03:18 This is incomplete, because we're only encoding along the rows. This would work as a transform of each row independently, but it's less efficient and harder to discard higher-frequency data. So, to complete the 2D transform, we chain the encoding of the columns of coefficients.

04:12 To keep things simple, we assert that the input matrix is square and non-empty. That simplifies indexing and avoids edge cases:

```swift
func dctEncode2D(input: [[Double]]) -> [[Double]] {
    guard !input.isEmpty else { return input }
    var output = input.map { dctEncode(input: $0) }
    assert(input.count == input[0].count) // for now assume square matrix

    return output
}
```

04:38 For each column, we construct an array by taking the element at that column index from every row. We encode that column array, and then we write the resulting column coefficients back into the appropriate positions in the output matrix:

```swift
func dctEncode2D(input: [[Double]]) -> [[Double]] {
    guard !input.isEmpty else { return input }
    var output = input.map { dctEncode(input: $0) }
    let columns = input[0].count
    let rows = input.count
    assert(columns == rows) // for now assume square matrix
    for column in 0..<columns {
        let columnData = input.map { row in row[column] }
        let newColumnData = dctEncode(input: columnData)
        for row in 0..<rows {
            output[row][column] = newColumnData[row]
        }
    }
    return output
}
```

06:44 The outer loop iterates over the columns, building and encoding each column array. In the inner loop, we store the values of each encoded column back into their rows to get a fully encoded matrix.

07:07 Now we can encode the matrix and see the resulting coefficients:

```swift
struct ContentView: View {
    // ...

    var body: some View {
        TextEditor(text: $input)
        TextEditor(text: .constant("\(dctEncode2D(input: matrix))"))
    }
}
```

07:26 The output shows larger values in the beginning and smaller ones toward the bottom. To make it easier to read, we can round or truncate the coefficients for display:

```swift
struct ContentView: View {
    // ...
    
    var body: some View {
        TextEditor(text: $input)
        TextEditor(text: .constant("\(dctEncode2D(input: matrix).map { $0.map { $0.rounded() }})"))
    }
}
```

08:30 We can now see that the last two rows get close to zero for low-frequency inputs. If we input values with a higher frequency, it produces larger numbers in the bottom of the matrix.

## Decoding the 2D Matrix

09:15 Next, we implement the inverse transform. This should probably mirror the steps of the encoding: first decode the columns, and then decode the rows. But we can start by copying the function and simply replacing the encodes with decodes, so that we can test our assumption:

```swift
func dctDecode2D(input: [[Double]]) -> [[Double]] {
    guard !input.isEmpty else { return input }
    var output = input.map { dctDecode(coefficients: $0) }
    let columns = input[0].count
    let rows = input.count
    assert(columns == rows) // for now assume square matrix
    for column in 0..<columns {
        let columnData = input.map { row in row[column] }
        let newColumnData = dctDecode(coefficients: columnData)
        for row in 0..<rows {
            output[row][column] = newColumnData[row]
        }
    }
    return output
}
```

10:55 Then we want to display the decoded output in our content view. We pull a computed `encoded` property out, and we decode and display it in another text view:

```swift
struct ContentView: View {
    @State var input = "1,2,3,4\n5,6,7,8\n9,10,11,12\n15,16,17,18"

    var encoded: [[Double]] {
        dctEncode2D(input: matrix)
    }

    var matrix: [[Double]] {
        input.split(separator: "\n").map {
            $0.split(separator: ",").map { Double($0)! }
        }
    }

    var body: some View {
        TextEditor(text: $input)
        TextEditor(text: .constant("\(encoded.map { $0.map { $0.rounded() }})"))
        TextEditor(text: .constant("\(dctDecode2D(input: encoded).map { $0.map { $0 }})"))
    }
}
```

11:50 Surprisingly, the decoded values look correct already. If we change some input values, the roundtrip still reconstructs the input reasonably well. The result suggests that the transform and the inverse are working, even though the order in which we decode the rows and columns feels unintuitive.

12:44 If we get rid of the rounding, we see small fractional errors due to numeric precision. Those small errors become more noticeable when the input contains high-frequency content. If we add random large values, the reconstruction deviates more visibly. That isn't surprising though — it's impossible to 100 percent accurately depict high-frequency data with a few cosine curves.

## Discarding High Frequencies

14:02 Next, we want to experiment with zeroing out some coefficients to simulate lossy compression, like we did in 1D. We can see how setting selected coefficients to zero affects the decoded result.

14:32 To do that, we compute a `lossyEncoded` matrix derived from `encoded`, where we replace some values with zeros. Typically, we should discard values starting at the bottom-right corner and moving diagonally to the top-left corner, but perhaps we can start by simply throwing away a number of columns and rows at once.

15:31 We add a state property for the number of coefficients to keep, and we expose it with a slider. For simplicity, we type the number as a `Double`, so that we can quickly use a slider to control it:

```swift
struct ContentView: View {
    @State var input = "1,2,3,4\n5,6,7,8\n9,10,11,12\n15,16,17,18"
    @State var keep: Double = 4

    // ...

    var body: some View {
        TextEditor(text: $input)
        Slider(value: $keep, in: 0...4)
        TextEditor(text: .constant("\(encoded.map { $0.map { $0.rounded() }})"))
        TextEditor(text: .constant("\(dctDecode2D(input: encoded).map { $0.map { $0 }})"))
    }
}
```

16:50 We implement a computed property that loops over the rows and columns of a copy of `encoded`, and for each element decides whether to keep it or set it to zero based on the `throwAway` threshold. This zeros out a block of coefficients near the high-frequency corner — not perfectly diagonal, but close enough for experimentation:

```swift
struct ContentView: View {
    @State var input = "1,2,3,4\n5,6,7,8\n9,10,11,12\n15,16,17,18"
    @State var keep: Double = 4

    var encoded: [[Double]] {
        dctEncode2D(input: matrix)
    }

    var lossyEncoded: [[Double]] {
        var enc = encoded
        for row in 0..<enc.count {
            for column in 0..<enc[row].count {
                if column >= Int(keep) || row >= Int(keep) {
                    enc[row][column] = 0
                }
            }
        }
        return enc
    }

    var matrix: [[Double]] {
        input.split(separator: "\n").map {
            $0.split(separator: ",").map { Double($0)! }
        }
    }

    var body: some View {
        TextEditor(text: $input)
        Slider(value: $keep, in: 0...4)
        TextEditor(text: .constant("\(encoded.map { $0.map { $0.rounded() }})"))
        TextEditor(text: .constant("\(lossyEncoded.map { $0.map { $0.rounded() }})"))
        TextEditor(text: .constant("\(dctDecode2D(input: lossyEncoded).map { $0.map { $0 }})"))
    }
}
```

20:03 As we play with the slider, we can see values being replaced with zeros at the ends of our rows and columns. If we move the slider back up, the values come back.

20:23 When we remove one level of the coefficients, we can see zeros appearing in the decoded output. We're not sure if that's because the chosen elimination pattern is incorrect — diagonal removal from the lower-right corner may be more appropriate — or if there's an issue in the decoding. Next time, we can experiment with better removal patterns, and then maybe render some actual image data.
