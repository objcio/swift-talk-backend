00:06 Today we want to switch our ThumbHash reimplementation to the LPQ color space. The L stands for luminance, and the other two channels encode the color information. The idea is that we can discard more color information than luminance. If we were to throw away more red than blue in RGB space, the result would look strange, but ThumbHash avoids that by prioritizing luminance. In theory, this should result in better optical results with fewer bytes.

## Converting Between RGB and LPQ

01:06 We'll need the ability to both transform our RGB values into LPQ before encoding and then transform them back into RGB after decoding. The ThumbHash [documentation](https://evanw.github.io/thumbhash/#details) gives us the exact formulas for this.

01:28 We create a struct, `LPQ`, that stores all three components as `Double`s. We add an initializer that converts from `RGB` to `LPQ` by first changing the RGB components to doubles and then applying the formula:

```swift
struct LPQ {
    var l, p, q: Double
}

extension LPQ {
    init(_ rgb: RGB) {
        let r = Double(rgb.red)
        let g = Double(rgb.green)
        let b = Double(rgb.blue)

        l = (r + g + b) / 3
        p = (r + g) / 2 - b
        q = r - g
    }
}
```

In the real ThumbHash implementation, these values aren't stored as doubles, but as very compact bit representations.

02:25 For the reverse direction, we write a computed property in which we clamp the components to the valid 0–255 range to be safe:

```swift
extension LPQ {
    var rgb: RGB {
        let b = l - 2 / 3 * p
        let r = (3 * l - b + q) / 2
        let g = r - q
        return RGB(
            red: .init(Swift.min(255, (Swift.max(0, r )))),
            green: .init(Swift.min(255, (Swift.max(0, g )))),
            blue: .init(Swift.min(255, (Swift.max(0, b )))),
        )
    }
}
```

03:02 If we simply convert RGB to LPQ and back without a compression step in between, this clamping won't be necessary. But once we start encoding and discarding coefficients, values can drift outside the valid byte range, so clamping becomes necessary to avoid crashes.

# Integrating LPQ

04:09 In `ContentView`, we duplicate `lossyRGBImage` and adapt it to compute a `lossyLPQImage`. The first step for this is converting the RGB pixels into `LPQ` values:

```swift
struct ContentView: View {
    // ...
    var lossyLPQImage: NSImage {
        let (_, rgb) = inputImage.downscaledRGB(size: size)
        let lpq = rgb.map { LPQ($0) }

        // ...
        let cg = CGImage.from(rgb: newRGB, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }
    // ...
}
```

04:45 Instead of extracting red, green, and blue components, we now extract `l`, `p`, and `q`. We then apply the lossy encode/decode process to each of those channels. Finally, we reconstruct `LPQ` values and convert them back to `RGB` values:

```swift
struct ContentView: View {
    // ...
    var lossyLPQImage: NSImage {
        let (_, rgb) = inputImage.downscaledRGB(size: size)
        let lpq = rgb.map { LPQ($0) }

        let l = lpq.map { $0.l }.lossyEncodeAndDecodeTest(keep: keep)
        let p = lpq.map { $0.p }.lossyEncodeAndDecodeTest(keep: keep)
        let q = lpq.map { $0.q }.lossyEncodeAndDecodeTest(keep: keep)
        let newRGB = zip(l, zip(p, q)).map { l, pq in
            LPQ(l: l, p: pq.0, q: pq.1).rgb
        }

        let cg = CGImage.from(rgb: newRGB, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }
    // ...
}
```

06:39 Now we also need to update `lossyEncodeAndDecode`, because it currently operates on `[UInt8]`, and we need it to work with doubles.

07:20 Normally, encoding and decoding would happen in different places — e.g. a server could encode an image and transmit the data, and a client could decode the hash. Here we do both immediately so we can visualize the result.

07:46 We implement a new variant of the encode/decode method for doubles, and we return the matrix of doubles:

```swift
extension [Double] {
    func lossyEncodeAndDecodeTest(keep: Double) -> [[Double]] {
        let doubles = self.asMatrix()
        let encoded = dctEncode2D(input: doubles)
        let lossyEncoded = lossy(input: encoded, keep: keep)
        return dctDecode2D(input: lossyEncoded)
    }
}
```

08:39 Now we can simplify the original method on `[UInt8]` by making it call the new one:

```swift
extension [UInt8] {
    func lossyEncodeAndDecodeTest(keep: Double) -> [UInt8] {
        let doubles = self.map { Double($0) }
        let decoded = doubles.lossyEncodeAndDecodeTest(keep: keep)
        let bytes = decoded.flatMap { $0.map { UInt8(Swift.max(0, Swift.min(255, $0))) } }
        return bytes
    }
}
```

09:24 In `lossyLPQImage`, we flatten the decoded `l`, `p`, and `q` matrices back into arrays before reconstructing `LPQ` values:

```swift
struct ContentView: View {
    // ...
    var lossyLPQImage: NSImage {
        let (_, rgb) = inputImage.downscaledRGB(size: size)
        let lpq = rgb.map { LPQ($0) }

        let l = lpq.map { $0.l }.lossyEncodeAndDecodeTest(keep: keep).flatMap { $0 }
        let p = lpq.map { $0.p }.lossyEncodeAndDecodeTest(keep: keep).flatMap { $0 }
        let q = lpq.map { $0.q }.lossyEncodeAndDecodeTest(keep: keep).flatMap { $0 }
        let newRGB = zip(l, zip(p, q)).map { l, pq in
            LPQ(l: l, p: pq.0, q: pq.1).rgb
        }

        let cg = CGImage.from(rgb: newRGB, size: size)
        return NSImage(cgImage: cg, size: .init(width: size, height: size))
    }
    // ...
}
```

## Comparing Results

10:08 Now we can display the `lossyLPQImage` alongside the RGB version. Initially, with no coefficients discarded, both images look the same. As we drag the slider to reduce the `keep` value, we see more compressed images, but they're visually very similar.

11:04 To really see the benefit of LPQ, we try different compression levels for luminance versus the two color components. A simple experiment is to discard twice as many coefficients for P and Q as for L. It's a bit of a hack, but it's enough to demonstrate the effect:

```swift
struct ContentView: View {
    // ...
    var lossyLPQImage: NSImage {
        let (_, rgb) = inputImage.downscaledRGB(size: size)
        let lpq = rgb.map { LPQ($0) }

        let l = lpq.map { $0.l }.lossyEncodeAndDecodeTest(keep: keep).flatMap { $0 }
        let p = lpq.map { $0.p }.lossyEncodeAndDecodeTest(keep: keep*0.5).flatMap { $0 }
        let q = lpq.map { $0.q }.lossyEncodeAndDecodeTest(keep: keep*0.5).flatMap { $0 }
        // ...
    }
    // ...
}
```

11:44 It'll be easier to see this if we can bring the `keep` factor down to a tiny percentage. So, in addition to the slider, we display a text field for entering specific factors:

```swift
struct ContentView: View {
    // ...
    var body: some View {
        HStack {
            TextField("Keep", value: $keep, format: .number)
                .frame(width: 150)
            Slider(value: $keep, in: 0...1)
        }
        Image(nsImage: inputImage).resizable().aspectRatio(contentMode: .fit)
        HStack {
            Image(nsImage: rgbImage)
            Image(nsImage: lossyRGBImage)
            Image(nsImage: lossyLPQImage)
        }
    }
}
```

12:53 This number value represents a percentage of the sum of the width and height of the image. For a 100×100 image, a `keep` value of 0.02 means we preserve about 4 values in total. We can add some debug output that counts how many coefficients remain after filtering:

```swift
extension [Double] {
    func lossyEncodeAndDecodeTest(keep: Double, debug: Bool = false) -> [[Double]] {
        let doubles = self.asMatrix()
        let encoded = dctEncode2D(input: doubles)
        let lossyEncoded = lossy(input: encoded, keep: keep)
        if debug {
            print(lossyEncoded.flatMap { $0 }.filter { $0 != 0 }.count, "values")
        }
        return dctDecode2D(input: lossyEncoded)
    }
}
```

13:59 If we test this for `l` and debug `true`, now we can see how many L values will have that — and the P and the Q values will be half of that:

```swift
// ...
let l = lpq.map { $0.l }.lossyEncodeAndDecodeTest(keep: keep, debug: true).flatMap { $0 }
let p = lpq.map { $0.p }.lossyEncodeAndDecodeTest(keep: keep*0.5).flatMap { $0 }
let q = lpq.map { $0.q }.lossyEncodeAndDecodeTest(keep: keep*0.5).flatMap { $0 }  
// ...
```

14:14 If we go down to 0.01, we can still make out the beach and the sky in the RGB image. But the LPQ image has lost most of its color information because there are only three values for L and only one or two for P and Q:

![](https://d2sazdeahkz1yk.cloudfront.net/images/473-1.jpg)

15:05 However, at 1.5% of the coefficients kept, the LPQ image still looks surprisingly good. We now have 12 bytes left, and we could package these up even smaller by not using the full 8 bits per value:

![](https://d2sazdeahkz1yk.cloudfront.net/images/473-2.jpg)

## Conclusion

15:29 If we were to take this further, our next steps would be optimizing both performance and storage size, since the entire point is to transmit a visually useful thumbnail in just a few bytes.

15:49 It's impressive how much structure we can recover using the DCT, even with such aggressive compression. We usually take this for granted in formats like JPEG, but building it up step by step is great insight into how compression works.

16:33 That wraps up this series of episodes. Anyone who wants to dig deeper into the math and file format details can check out [ThumbHash's documentation](https://evanw.github.io/thumbhash/).
