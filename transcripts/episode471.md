00:06 Today we want to finally test our DCT encoding and decoding with a real image. Before we do that, though, we need to fix how we discard coefficients in the matrix, because our current approach still produces some strange results. Instead of discarding whole rows and columns, we should discard coefficients diagonally from the bottom-right corner upward.

## Discarding Coefficients Diagonally

00:41 The easiest way to compute which values to discard based on a threshold, is to add up the row index and column index of each value in the matrix. If a value's sum of its indices exceeds the threshold, we should discard it.

01:24 Let's try that. We update our `lossyEncoded` implementation, which is where we handle dropping coefficients. The previous `keep` value represented how many coefficients to keep, but now we interpret it as a value between 0 and 1, i.e. a percentage of coefficients to preserve:

```swift
struct ContentView: View {
    @State var input = "1,2,3,4\n5,6,7,8\n9,10,11,12\n15,16,17,18"
    @State var keep: Double = 0.5

    // ...
}
```

01:59 We update the slider so its range goes from 0 to 1:

```swift
// ...
Slider(value: $keep, in: 0...1)
// ...
```

02:18 Next, in `lossyEncoded`, we compute the threshold by adding up the number of rows and columns and subtracting 2 to account for both indices being 0-based:

```swift
struct ContentView: View {
    // ...
    var lossyEncoded: [[Double]] {
        var enc = encoded
        let threshold = enc.count + enc[0].count - 2
        // ...
    }
    // ...
}
```

03:05 Now we convert this maximum diagonal index into a `Double`, and we multiply it by our `keep` factor. We convert the result back into an integer so that we can easily compare it to value indices:

```swift
struct ContentView: View {
    // ...
    var lossyEncoded: [[Double]] {
        var enc = encoded
        let threshold = Int(Double(enc.count + enc[0].count - 2) * keep)
        // ...
    }
    // ...
}
```

03:34 For each value, we compare its `row + column` to the threshold. If the sum exceeds the threshold, we zero out that coefficient:

```swift
struct ContentView: View {
    // ...
    var lossyEncoded: [[Double]] {
        var enc = encoded
        let threshold = Int(Double(enc.count + enc[0].count - 2) * keep)
        for row in 0..<enc.count {
            for column in 0..<enc[row].count {
                if row + column > threshold {
                    enc[row][column] = 0
                }
            }
        }
        return enc
    }
    // ...
}

```

03:49 Given a 10×10 matrix with a threshold of 9, for example, we discard the last element of the first row, the first element of the last row, and everything below that diagonal.

04:28 Let's test the new approach. With the slider at 1, the lossy matrix matches the full coefficient matrix. Sliding downward removes values starting at the bottom-right corner and going up diagonally. And the decoded results already look better. We still get zeros sometimes, but the overall structure is much more consistent.

## Preparing Image Data

05:42 Now we want to apply all this to an image. To keep things manageable, we'll convert the image to grayscale first. That reduces the data to a simple matrix of byte values, and we won't have to deal with RGB components.

06:05 The idea is: load an image, convert it to grayscale, downscale it to a small square of 100×100 pixels, and extract its data as a simple array of bytes; one byte per pixel. In an extension of `CGImage`, we'll write a method that returns a downscaled grayscale version and its bytes:

```swift
extension CGImage {
    func downscaled(size: Int) -> (image: CGImage, bytes: [UInt8]) {


    }
}
``` 

06:55 We choose the `CGContext` initializer that gives us access to the raw data. We create an array of `UInt8` with the correct number of elements for our downscaled image, filling the array with zeros. We pass a pointer to the array into the context initializer:

```swift
extension CGImage {
    func downscaled(size: Int) -> (image: CGImage, bytes: [UInt8]) {
        var data: [UInt8] = Array(repeating: 0, count: size*size)
        let context = CGContext(
            data: &data,
            // ...
        )!


    }
}
```

07:54 Then we fill out the rest of the initializer's parameters. The width and height are both `size`, the number of bits per component is 8, the bytes per row is `size`, and the color space is device gray. We set the alpha information to `.none` because we don't need the image to be transparent:

```swift
extension CGImage {
    func downscaled(size: Int) -> (image: CGImage, bytes: [UInt8]) {
        var data: [UInt8] = Array(repeating: 0, count: size*size)
        let context = CGContext(
            data: &data,
            width: size,
            height: size,
            bitsPerComponent: 8,
            bytesPerRow: size,
            space: CGColorSpaceCreateDeviceGray(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue)
        )!


        return (img, data)
    }
}
```

08:44 After creating the context, we still need to draw the image in it, so we call `context.draw` with `self`. We can also set the interpolation quality to `.high`. We should now be able to use this function to get a downsampled, grayscale version of an image:

```swift
extension CGImage {
    func downscaled(size: Int) -> (image: CGImage, bytes: [UInt8]) {
        var data: [UInt8] = Array(repeating: 0, count: size*size)
        let context = CGContext(
            data: &data,
            width: size,
            height: size,
            bitsPerComponent: 8,
            bytesPerRow: size,
            space: CGColorSpaceCreateDeviceGray(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue)
        )!
        context.interpolationQuality = .high
        context.draw(self, in: .init(x: 0, y: 0, width: size, height: size))
        return (context.makeImage()!, data)
    }
}
```

10:16 We extend `NSImage` with a function that wraps the `downscaled` method on `CGImage`:

```swift
extension NSImage {
    func downscaled(size: Int) -> (image: NSImage, bytes: [UInt8]) {
        let cgImage = self.cgImage(forProposedRect: nil, context: nil, hints: nil)!
        let (out, bytes) = cgImage.downscaled(size: size)
        return (NSImage(cgImage: out, size: NSSize(width: size, height: size)), bytes)
    }
}
```

11:17 In our view, we define the input image in a state property, and we assign the "beach" image we previously added to our asset catalog. We can now remove the text editors from before. We display the original image and the downscaled version:

```swift
struct ContentView: View {
    // ...
    @State var keep: Double = 0.5

    // ...

    @State private var inputImage = NSImage(named: "beach")!

    var downscaled: NSImage {
        inputImage.downscaled(size: 100).image
    }

    var body: some View {
        Slider(value: $keep, in: 0...1)
        Image(nsImage: inputImage).resizable().aspectRatio(contentMode: .fit)
        Image(nsImage: downscaled)
    }
}
```

12:33 All of this lives in computed properties, which is far from optimal, but it works well enough for testing. The original image and the downscaled image show up below each other.

![](https://d2sazdeahkz1yk.cloudfront.net/images/471-1.jpg)

To show a lossy encoded version of the image, we now need the ability to decode bytes back into an image. Then we'll be able to run the whole DCT pipeline: take the bytes from an image, convert the bytes array into a matrix, encode it, optionally discard some coefficients, decode, and finally, produce an image from the decoded bytes.

## From Bytes to Image

13:57 We're already converting a `CGImage` to bytes, but now we have to implement the reverse: creating a `CGImage` from a byte array. We write a static method using the initializer of `CGImage` that takes a data provider. The parameters for width, height, bits per component, bits per pixel, color space, and alpha information are all set similarly to the downscaling context:

```swift
extension CGImage {
    static func from(bytes: [UInt8], size: Int) -> CGImage {
        let data = CGDataProvider(data: Data(bytes) as CFData)!
        return CGImage(
            width: size,
            height: size,
            bitsPerComponent: 8,
            bitsPerPixel: 8,
            bytesPerRow: size,
            space: CGColorSpaceCreateDeviceGray(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue),
            provider: data,
            decode: nil,
            shouldInterpolate: true,
            intent: .defaultIntent
        )!
    }
}
```

18:16 Now we can test going from bytes back to an image. We add another computed property to our view. In it, we take the downscaled image's bytes, we create a new image by calling `CGImage.fromBytes`, and we wrap it in an `NSImage`:

```swift
struct ContentView: View {
    // ...

    @State var inputImage = NSImage(named: "beach")!

    // ...

    var imageFromBytes: NSImage {
        let size = 100
        let bytes = inputImage.downscaled(size: size).bytes
        let cg = CGImage.from(bytes: bytes, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }

    // ...
}
```

20:01 We wrap the downscaled image in an `HStack`, and we add the `imageFromBytes` to it. We're not doing any encoding or decoding yet, but we can now see that we're correctly reproducing an image from the bytes:

```swift
struct ContentView: View {
    // ...

    var body: some View {
        Slider(value: $keep, in: 0...1)
        Image(nsImage: inputImage).resizable().aspectRatio(contentMode: .fit)
        HStack {
            Image(nsImage: downscaled)
            Image(nsImage: imageFromBytes)
            Image(nsImage: encodedAndDecodedImage)
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/471-2.jpg)

20:30 With that working, we're ready to integrate encoding and decoding. First we move size into a state property so we can reuse it and possibly modify it at runtime:

```swift
struct ContentView: View {
    // ...

    @State private var size = 100

    var imageFromBytes: NSImage {
        let bytes = inputImage.downscaled(size: size).bytes
        let cg = CGImage.from(bytes: bytes, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }

    // ...
}
```

## Encoding, Decoding, and Discarding

21:08 The next missing piece is converting a flat byte array into a 2D matrix of doubles. We implement an `asMatrix` helper on arrays. It asserts that the input array can be made into a square matrix before converting it into a nested array:

```swift
extension Array {
    func asMatrix() -> [[Element]] {
        let size = Int(sqrt(Double(count)))
        assert(size*size == count)
        var result = [[Element]]()
        for i in 0..<size {
            let start = i*size
            let end = start + size
            result.append(Array(self[start..<end]))
        }
        return result
    }
}
```

22:08 With that, we create an `imageDataAsDoubles` property by taking the downscaled bytes, mapping them to doubles, and calling `asMatrix`:

```swift
struct ContentView: View {
    // ...

    var imageDataAsDoubles: [[Double]] {
        let bytes = inputImage.downscaled(size: size).bytes
        return bytes.map { Double($0) }.asMatrix()
    }

    // ...
}
```

22:56 We compute the encoded matrix and decode it, and then flatten the decoded matrix again into a flat array of bytes. We pass that array into `CGImage.fromBytes` to reconstruct an image:

```swift
struct ContentView: View {
    // ...

    var encodedAndDecodedImage: NSImage {
        let encoded = dctEncode2D(input: imageDataAsDoubles)
        let decoded = dctDecode2D(input: encoded)
        let bytes = decoded.flatMap { $0.map { UInt8($0) } }
        let cg = CGImage.from(bytes: bytes, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }

    var body: some View {
        Slider(value: $keep, in: 0...1)
        Image(nsImage: inputImage).resizable().aspectRatio(contentMode: .fit)
        HStack {
            Image(nsImage: downscaled)
            Image(nsImage: imageFromBytes)
            Image(nsImage: encodedAndDecodedImage)
        }
    }
}
```

24:23 Without applying any lossy compression yet, the reconstructed image looks nearly identical to the downscaled original:

![](https://d2sazdeahkz1yk.cloudfront.net/images/471-3.jpg)

24:47 Now we can start discarding some bytes. We pull the diagonal-based `lossyEncoded` logic out to a top-level function, `lossy`. It takes an input matrix and the keep-percentage, and it returns a modified matrix:

```swift
func lossy(input: [[Double]], keep: Double) -> [[Double]] {
    var enc = input
    let threshold = Int(Double(enc.count + enc[0].count - 2) * keep)
    for row in 0..<enc.count {
        for column in 0..<enc[row].count {
            if row + column > threshold {
                enc[row][column] = 0
            }
        }
    }
    return enc
}
```

25:49 Between the encoding and decoding of the image, we call `lossy` to discard values based on the `keep` factor controlled by the slider:

```swift
struct ContentView: View {
    // ...

    var encodedAndDecodedImage: NSImage {
        let encoded = dctEncode2D(input: imageDataAsDoubles)
        let lossyEncoded = lossy(input: encoded, keep: keep)
        let decoded = dctDecode2D(input: lossyEncoded)
        let bytes = decoded.flatMap { $0.map { UInt8($0) } }
        let cg = CGImage.from(bytes: bytes, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }

    // ...
}
```

26:17 With the slider halfway, the image is still mostly recognizable. Moving it left initially causes a crash due to values outside the `UInt8` range, so we have to clamp the values before converting back to bytes:

```swift
struct ContentView: View {
    // ...

    var encodedAndDecodedImage: NSImage {
        let encoded = dctEncode2D(input: imageDataAsDoubles)
        let lossyEncoded = lossy(input: encoded, keep: keep)
        let decoded = dctDecode2D(input: lossyEncoded)
        let bytes = decoded.flatMap { $0.map { UInt8(max(0, min(255, $0))) } }
        let cg = CGImage.from(bytes: bytes, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }

    // ...
}
```

28:36 Now lowering the slider works, but we start seeing a black region on the right side when many coefficients are removed, as well as a gradual blur toward the right:

![](https://d2sazdeahkz1yk.cloudfront.net/images/471-4.jpg)

29:11 This means something is wrong in our implementation. After investigating off-camera, we've found there's a mistake in our 2D encode/decode functions: in the column-processing stage, we were still reading from the input matrix instead of the encoded rows matrix. The fix is simply to replace `input` with `output` in both functions:

```swift
func dctEncode2D(input: [[Double]]) -> [[Double]] {
    guard !input.isEmpty else { return input }
    var output = input.map { dctEncode(input: $0) }
    let columns = input[0].count
    let rows = input.count
    assert(columns == rows) // for now assume square matrix
    for column in 0..<columns {
        let columnData = output.map { row in row[column] }
        let newColumnData = dctEncode(input: columnData)
        for row in 0..<rows {
            output[row][column] = newColumnData[row]
        }
    }
    return output
}

func dctDecode2D(input: [[Double]]) -> [[Double]] {
    guard !input.isEmpty else { return input }
    var output = input.map { dctDecode(coefficients: $0) }
    let columns = input[0].count
    let rows = input.count
    assert(columns == rows) // for now assume square matrix
    for column in 0..<columns {
        let columnData = output.map { row in row[column] }
        let newColumnData = dctDecode(coefficients: columnData)
        for row in 0..<rows {
            output[row][column] = newColumnData[row]
        }
    }
    return output
}
```

29:47 With the fix, everything behaves correctly. The image stays accurate when keeping many coefficients, and it smoothly degrades as we discard more. The image can be reduced to very few bytes while still looking quite representable of the original image:

![](https://d2sazdeahkz1yk.cloudfront.net/images/471-5.jpg)

30:30 Next week, we'll implement the additional steps used in ThumbHash: converting RGB into a different color space and applying the DCT separately to the different components of that color space.
