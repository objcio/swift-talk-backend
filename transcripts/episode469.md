00:06 Last week we implemented a discrete cosine transform, and the overall shape looked fine: the encoded and decoded signals matched in form, but their actual values were still off. We want to start using the magic scale constants we find in other DCT implementations, and then work out why they're needed.

00:45 When encoding, we have to apply one scale factor to the first value — i.e. the square root of 1 over the number of input values. But then we have to use a different factor for every value but the first — the 1 becomes a 2:

```swift
func dctEncode(input: [Double]) -> [Double] {
    var output: [Double] = []
    for coefficientIdx in 0..<input.count {
        var sum: Double = 0
        for (idx, value) in input.enumerated() {
            sum += value * cos(.pi/Double(input.count) * (Double(idx) + 0.5) * Double(coefficientIdx))
        }
        let scale = coefficientIdx == 0 ? sqrt(1/Double(input.count)) : sqrt(2/Double(input.count))
        output.append(sum * scale)
    }
    return output
}
```

01:30 And then we have to do the same thing when decoding. Only this time, we have to apply the scale factor in the inner loop, because that's where we iterate over the coefficients:

```swift
func dctDecode(coefficients: [Double]) -> [Double] {
    var output: [Double] = []
    for idx in 0..<coefficients.count {
        var sum: Double = coefficients[0] * 0.5
        for (coefficientIdx, coefficient) in coefficients.enumerated() {
            let scale = coefficientIdx == 0 ? sqrt(1/Double(coefficients.count)) : sqrt(2/Double(coefficients.count))
            sum += scale * coefficient * cos(.pi/Double(coefficients.count) * (Double(idx) + 0.5) * Double(coefficientIdx))
        }
        output.append(sum)
    }
    return output
}
```

02:03 Let's run it and see what happens. The result looks better, but we still have an offset. That's because in decoding, we start the sum with an initial value, which we have to remove now that we apply the scale factors:

```swift
func dctDecode(coefficients: [Double]) -> [Double] {
    var output: [Double] = []
    for idx in 0..<coefficients.count {
        var sum: Double = 0
        for (coefficientIdx, coefficient) in coefficients.enumerated() {
            let scale = coefficientIdx == 0 ? sqrt(1/Double(coefficients.count)) : sqrt(2/Double(coefficients.count))
            sum += scale * coefficient * cos(.pi/Double(coefficients.count) * (Double(idx) + 0.5) * Double(coefficientIdx))
        }
        output.append(sum)
    }
    return output
}
```

02:26 Now we see a single line, because the input values and the decoded values are perfectly aligned. When we tweak the numbers a bit, the orange curve stays exactly on top of the blue one:

![](https://d2sazdeahkz1yk.cloudfront.net/images/469-1.jpg)

## Scaling Factors

02:56 The question is: what are these scale factors? Conceptually, each coefficient corresponds to a cosine curve at a particular frequency. Some are low frequency, some higher. We sample those cosine curves at as many points as the length of our data — eight in this example. Each sampled cosine curve forms a vector, and we want to normalize that vector to a length of 1 so that the transform is symmetrical. This ensures that encoding and decoding use the same rules. The lengths of these vectors are where the scale factors come from.

04:02 This length is different for the first coefficient than for the others. That's because the result of the first cosine curve is a flat line, since we pass the index of `0` into the cosine:

```swift
// ...
sum += value * cos(.pi/Double(input.count) * (Double(idx) + 0.5) * Double(coefficientIdx))
// ...
```

04:16 Passing in 0 makes the whole expression evaluate to 0, and `cosine(0)` equals 1. And if we'd set the scale to 1 — which is wrong, but just to demonstrate the point — the first coefficient becomes the sum of all numbers. We can see it's 36 for the initial input, and if we add 10, it becomes 46:

![](https://d2sazdeahkz1yk.cloudfront.net/images/469-2.jpg)

05:28 For the first coefficient, the vector is simply eight copies of 1. That means its length is the square root of 8, and the scaling factor we're computing is the square root of 1 divided by the number of values.

## Computing Scale Factors Dynamically

06:10 We can also compute the scaling factor without using any magic numbers. Hardcoding them is faster, which is why optimized implementations use constants, but computing them is fine for us. So let's try generating them on the fly.

06:35 We need the sampled values from the cosine function to compute the vector length, so let's create a `multipliers` array. We pull out the cosine computation into a local variable, `multiplier`, so that we can append it to the array. Once the loop finishes, we compute the vector length by squaring the multipliers, adding them all up, and taking the square root from the sum.

08:02 For each coefficient, we print the index, the vector length, and the computed scale to the console to check what we get:

```swift
func dctEncode(input: [Double]) -> [Double] {
    var output: [Double] = []
    for coefficientIdx in 0..<input.count {
        var sum: Double = 0
        var multipliers: [Double] = []
        for (idx, value) in input.enumerated() {
            let multiplier = cos(.pi/Double(input.count) * (Double(idx) + 0.5) * Double(coefficientIdx))
            multipliers.append(multiplier)
            sum += value * multiplier
        }
        let length = sqrt(multipliers.map { $0 * $0 }.reduce(0, +))
        let scale = coefficientIdx == 0 ? sqrt(1/Double(input.count)) : sqrt(2/Double(input.count))
        print(coefficientIdx, length, scale)
        output.append(sum * scale)
    }
    return output
}
```

08:21 At the first index, the length is 2.828, and the scale is 0.35. These values are each other's inverse — meaning 1 divided by one value is equal to the other value. So, we could divide by this length instead of multiplying by the scale factor, and we should get the same results:

```swift
// ...
output.append(sum / length)
// ...
```

09:20 The curves still match indeed, proving that the scaling constants are correct. We remove the computed lengths again, and we stick with the scale factors for efficiency.

10:57 One interesting observation is that the multiplier expression doesn't depend on the actual input value, so we could precompute all these multipliers. That's how high-performance implementations work: they use lookup tables for the number of values that need to be encoded or decoded.

11:23 And now we can clearly see that encoding and decoding apply identical scaling. The whole transform is symmetrical.

11:40 Something else we noticed: the algorithm also works if we don't scale during both encoding and decoding. If we scale only once, we could simplify to `1 / input.count` and skip the square roots entirely, because multiplying the square root of X with the square root of X gives X.

## Lossy Compression

12:11 Now that encoding and decoding both work, it gets more interesting. Currently, we always reconstruct a nearly perfect signal because we keep all the coefficients. But let's experiment with lossy encoding by discarding some of the later coefficients.

12:38 We can add a slider that controls how many coefficients we throw away. We start with throwing away zero values:

```swift
struct ContentView: View {
    @State var input = "1,2,3,4,5,6,7,8"
    @State var throwAway = 0

    // ...
}
```

12:58 Then we modify the decoding step to drop coefficients. We compute the number of coefficients we want to keep, we take a prefix of that size from the encoded array, and we pad with zeros until we have the same length as before:

```swift
struct ContentView: View {
    // ...

    var decoded: [Double] {
        let e = encoded
        let keep = e.count - throwAway
        return dctDecode(coefficients: e.prefix(keep) + Array(repeating: 0, count: throwAway))
    }

    // ...
}
```

14:01 We add a stepper to play with the number of coefficients to throw away:

```swift
struct ContentView: View {
    // ...

    var body: some View {
        VStack {
            TextField("Values", text: $input)
            Stepper(value: $throwAway, label: { Text("Throw away \(throwAway) values")})
            Text("Keeping: \(values.count - throwAway) values")
            // ...
        }
        .padding()
    }
}
```

14:33 We run the app and we increment the number of values we throw away. We can see the decoded curve shifting. This hits on the core idea — we sample the input data and we throw away the high-frequency data to get a compressed version that hopefully still resembles the original.

15:32 The reconstruction remains reasonable when we represent eight numbers with four or even two coefficients:

![](https://d2sazdeahkz1yk.cloudfront.net/images/469-3.jpg)

15:58 If we go all the way down to one coefficient, we see the flat line representing the average input value:

![](https://d2sazdeahkz1yk.cloudfront.net/images/469-4.jpg)

16:20 If we input higher-frequency data and throw away coefficients, the result degrades more quickly. The sharp spike disappears because we don't have a cosine curve that captures that detail:

![](https://d2sazdeahkz1yk.cloudfront.net/images/469-5.jpg)

## Next Steps

16:57 Next, we want to extend this to 2D and apply DCT to each color component. That way, we can visualize what discarding coefficients does to the fidelity of the output. Our current version works for a single row of pixels, but upgrading it to 2D will require more steps. Let's tackle that next time.
