00:06 Today we want to upgrade our ThumbHash algorithm to work for an RGB image. We've been using grayscale data so far to test our discrete cosine transform encoding and decoding, and now we need to handle multiple channels at once.

00:27 The basic idea is that for an RGB image, we encode the R values, the G values, and the B values separately. Eventually we'll move to a perceptual color space with luminance, because that's how ThumbHash works, but that should be comparable to RGB: we'll still be handling multiple channels per pixel.

## Moving to RGB Channels

00:55 To get started, we copy our grayscale pipeline and modify it to return `RGB` values instead of a single grayscale byte. The `RGB` struct represents one pixel as three `UInt8` values — red, green, and blue:

```swift
struct RGB {
    var red, green, blue: UInt8
}

extension CGImage {
    func downscaled(size: Int) -> (image: CGImage, bytes: [RGB]) {
        // ...
    }
}
```

01:22 Now we adapt the rest of the function line by line. Our output size becomes three times larger because each pixel now has three components, but the width and height of the image remain the same. Each component still uses 8 bits, but `bytesPerRow` is now three times wider, and the color space changes to RGB. We still ignore alpha:

```swift
extension CGImage {
    func downscaled(size: Int) -> (image: CGImage, bytes: [RGB]) {
        var data: [UInt8] = Array(repeating: 0, count: size * size * 3)
        let context = CGContext(
            data: &data,
            width: size,
            height: size,
            bitsPerComponent: 8,
            bytesPerRow: size * 3,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue)
        )!
        context.interpolationQuality = .high
        context.draw(self, in: .init(x: 0, y: 0, width: size, height: size))
        return (context.makeImage()!, data.asRGB())
    }
}
```

02:10 The returned array contains three bytes per pixel, so we need to convert that `[UInt8]` sequence into an array of `RGB` structs. We add a helper extension to iterate through the byte array in chunks of three. We create a `remainder` slice from which we remove three bytes at a time, constructing and appending an `RGB` value for each pixel:

```swift
extension [UInt8] {
    func asRGB() -> [RGB] {
        var result: [RGB] = []
        var remainder = self[...]
        while !remainder.isEmpty {
            result.append(
                RGB(
                    red: remainder.removeFirst(),
                    green: remainder.removeFirst(),
                    blue: remainder.removeFirst()
                )
            )
        }
        return result
    }
}
```

03:21 The compiler complains that it doesn't know which function to call to downscale the image, so we give the new function a more descriptive name. We also add an `NSImage` function to wrap the RGB `CGImage`:

```swift
extension CGImage {
    func downscaledRGB(size: Int) -> (image: CGImage, bytes: [RGB]) {
        // ...
    }
}

extension NSImage {
    func downscaledRGB(size: Int) -> (image: NSImage, rgb: [RGB]) {
        let cgImage = self.cgImage(forProposedRect: nil, context: nil, hints: nil)!
        let (out, rgb) = cgImage.downscaledRGB(size: size)
        return (NSImage(cgImage: out, size: NSSize(width: size, height: size)), rgb)
    }
}
```

04:14 Next we add an `onAppear` to load an image, downscale it into RGB, and print the number of `RGB` values to verify correctness:

```swift
struct ContentView: View {
    @State var keep: Double = 0.5
    @State var inputImage = NSImage(named: "beach")!
    @State var size = 100

    // ...

    var body: some View {
        Slider(value: $keep, in: 0...1)
        Image(nsImage: inputImage).resizable().aspectRatio(contentMode: .fit)
        HStack {
            Image(nsImage: downscaled)
            Image(nsImage: imageFromBytes)
            Image(nsImage: encodedAndDecodedImage)
        }
        .onAppear {
            let (img, rgb) = inputImage.downscaledRGB(size: size)
            print(rgb.count)
        }
    }
}
```

04:45 For a downscaled 100×100 image, we'd expect 10,000 RGB values. But instead, we get a crash. The system reports that our parameter combination for the graphics context is unsupported:

```
CGBitmapContextCreate: unsupported parameter combination:
    RGB | 8 bits/component, integer | 300 bytes/row.
    kCGImageAlphaNone | CGImageByteOrderDefault | kCGImagePixelFormatPacked
```

05:33 We can't create an image without alpha values, so we should switch to a four-byte-per-pixel format and simply ignore the alpha channel. That lets the context create a valid bitmap. We try again with four bytes per pixel and `CGImageAlphaInfo.noneSkipLast`, keeping RGB in the first three channels, and ignoring the fourth byte:

```swift
extension CGImage {
    func downscaledRGB(size: Int) -> (image: CGImage, bytes: [RGB]) {
        var data: [UInt8] = Array(repeating: 0, count: size * size * 4)
        let context = CGContext(
            data: &data,
            width: size,
            height: size,
            bitsPerComponent: 8,
            bytesPerRow: size * 4,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue)
        )!
        context.interpolationQuality = .high
        context.draw(self, in: .init(x: 0, y: 0, width: size, height: size))
        return (context.makeImage()!, data.asRGB())
    }
}
```

06:36 Now our extraction step must also skip the alpha byte. We drop one more byte in each iteration of the array slice:

```swift
extension [UInt8] {
    func asRGB() -> [RGB] {
        var result: [RGB] = []
        var remainder = self[...]
        while !remainder.isEmpty {
            result.append(
                RGB(
                    red: remainder.removeFirst(),
                    green: remainder.removeFirst(),
                    blue: remainder.removeFirst()
                )
            )
            _ = remainder.removeFirst() // skip alpha
        }
        return result
    }
}
```

07:17 This time it builds and prints the correct pixel count: 10,000.

## Converting RGB Into an Image

07:30 Now we need the reverse operation: going from an array of `RGB` values back into a `CGImage`. We duplicate our earlier `fromBytes` code and adapt it so that `fromRGB` flattens the struct values into bytes. We also update `bitsPerPixel` and `bytesPerRow`, and we set the color space to RGB using the same four-byte format with the alpha channel skipped:

```swift
extension CGImage {
    static func from(rgb: [RGB], size: Int) -> CGImage {
        let bytes: [UInt8] = rgb.flatMap { [$0.red, $0.green, $0.blue] }
        let data = CGDataProvider(data: Data(bytes) as CFData)!
        return CGImage(
            width: size,
            height: size,
            bitsPerComponent: 8,
            bitsPerPixel: 8 * 4,
            bytesPerRow: size * 4,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue),
            provider: data,
            decode: nil,
            shouldInterpolate: true,
            intent: .defaultIntent
        )!
    }
}
```

09:00 With this in place, we can test the full roundtrip: from the input image to a downscaled RGB representation, and back to an image.

09:18 To display the reconstructed image, we take the original `inputImage`, we call our `downscaledRGB` method to get the `RGB` array, and then we pass that array into `CGImage.fromRGB`. From the resulting `CGImage`, we create a new `NSImage`, which we can display in our view. We aren't dropping any data yet, so this should look exactly the same as the original image:

```swift
struct ContentView: View {
    // ...
    var rgbImage: NSImage {
        let (_, rgb) = inputImage.downscaledRGB(size: size)
        let cg = CGImage.from(rgb: rgb, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }

    var body: some View {
        Slider(value: $keep, in: 0...1)
        Image(nsImage: inputImage).resizable().aspectRatio(contentMode: .fit)
        HStack {
            Image(nsImage: downscaled)
            Image(nsImage: imageFromBytes)
            Image(nsImage: encodedAndDecodedImage)
            Image(nsImage: rgbImage)
        }
    }
}

```

11:12 This crashes, because we forgot to add an alpha byte during the reconstruction. So, in the `flatMap`, we add `255` as an opaque alpha value for each pixel:

```swift
extension CGImage {
    static func from(rgb: [RGB], size: Int) -> CGImage {
        let bytes: [UInt8] = rgb.flatMap { [$0.red, $0.green, $0.blue, 255] }
        // ...
    }
}
```

11:54 Now it looks correct: we see a small version of the original image.

## Lossy Encoding Per Channel

12:03 We duplicate our computed property and prepare a lossy RGB image version that follows the same workflow as the grayscale case. We'll map the `RGB` values into separate matrices per channel, discard the high-frequency coefficients diagonally, decode, and then convert back to bytes:

```swift
struct ContentView: View {
    // ...
    var lossyRGBImage: NSImage {
        let (_, rgb) = inputImage.downscaledRGB(size: size)


        let cg = CGImage.from(rgb: rgb, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }
    // ...
}
```

13:23 We can extract a method into an extension of `[UInt8]` to avoid repeating this pipeline three times manually. This method performs the lossy encoding and decoding:

```swift
extension [UInt8] {
    func lossyEncodeAndDecodeTest(keep: Double) -> [UInt8] {
        let doubles = self.map { Double($0) }.asMatrix()
        let encoded = dctEncode2D(input: doubles)
        let lossyEncoded = lossy(input: encoded, keep: keep)
        let decoded = dctDecode2D(input: lossyEncoded)
        let bytes = decoded.flatMap { $0.map { UInt8(Swift.max(0, Swift.min(255, $0))) } }
        return bytes
    }
}
```

14:28 We update `encodedAndDecodedImage` to use the helper function:

```swift
struct ContentView: View {
    // ...
    var encodedAndDecodedImage: NSImage {
        let inputBytes = inputImage.downscaled(size: size).bytes
        let bytes = inputBytes.lossyEncodeAndDecodeTest(keep: keep)
        let cg = CGImage.from(bytes: bytes, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }
    // ...
}
```

14:56 And we call the same function to encode and decode the red, green, and blue channels independently:

```swift
struct ContentView: View {
    // ...
    var lossyRGBImage: NSImage {
        let (_, rgb) = inputImage.downscaledRGB(size: size)
        let red = rgb.map { $0.red }.lossyEncodeAndDecodeTest(keep: keep)
        let green = rgb.map { $0.green }.lossyEncodeAndDecodeTest(keep: keep)
        let blue = rgb.map { $0.blue }.lossyEncodeAndDecodeTest(keep: keep)
        // ...
    }
    // ...
}
```

15:24 Then we recombine the lossy red, green, and blue channels using `zip` to produce an array of `RGB` structs:

```swift
struct ContentView: View {
    // ...
    var lossyRGBImage: NSImage {
        let (_, rgb) = inputImage.downscaledRGB(size: size)
        let red = rgb.map { $0.red }.lossyEncodeAndDecodeTest(keep: keep)
        let green = rgb.map { $0.green }.lossyEncodeAndDecodeTest(keep: keep)
        let blue = rgb.map { $0.blue }.lossyEncodeAndDecodeTest(keep: keep)
        let newRGB = zip(red, zip(green, blue)).map { r, gb in
            RGB(red: r, green: gb.0, blue: gb.1)
        }
        let cg = CGImage.from(rgb: newRGB, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }
    // ...
}
```

16:14 The result is our lossy RGB image. It's very slow in debug mode because we recompute everything for every slider update, but it works. Switching to release mode gives us better performance:

![](https://d2sazdeahkz1yk.cloudfront.net/images/472-1.jpg)

16:52 With the slider almost all the way down to discard most frequencies, we get the visual result we expect: a very smooth, low-frequency version of the image.

## Cleaning Up

17:24 Now we can remove the old grayscale code and keep only the RGB-based pipeline. After deleting the obsolete helpers and computed properties, the app still works correctly.

18:35 We're now ready for the next big step. ThumbHash doesn't operate in RGB directly — it converts to a perceptual color space with luminance and chroma channels before applying the DCT. Let's take a look at that next week.
