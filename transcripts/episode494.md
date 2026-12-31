00:06 Last week, we took a deep dive into matrix multiplication, and we still have a few more steps before our neural network can produce meaningful output. Let's continue the implementation.

00:20 We already do one-hot encoding by turning each number into a vector with a single `1` and then multiplying by the weight matrix to get logits. The next step is to apply `exp` to every logit. In the Python code, this is written as `logits.exp`, and in Swift, we can model it as a `map` over matrix elements.

00:52 Right now, each row contains 27 raw values, and the number of rows depends on how many samples we feed in. We want probabilities per row, so the values in each row must add up to `1`. To get there, we apply `exp` first so all values become positive and larger logits are emphasized. Then, we divide each value by the row total.

01:56 If we plot the `exp(x)` function in a graph, we can see that the output will always be positive for our use case, because `exp(0)` equals `1`, and values grow quickly as `x` increases beyond `1`, which is just what we need:

![](https://d2sazdeahkz1yk.cloudfront.net/images/494-1.jpg)

## Normalizing into Probabilities

02:39 We implement a generic `map` on `Matrix`:

```swift
struct Matrix<A> {
    // ...
    func map<B>(_ transform: (A) -> B) -> Matrix<B> {
        return Matrix<B>(storage: storage.map(transform), columns: columns, rows: rows)
    }
}
```

03:35 Now we can transform each element with Foundation's built-in `exp` function:

```swift
let counts = logits.map(Foundation.exp)
```

03:51 Next, we compute row totals so we can normalize the values of each row. We iterate over row indices in the `counts` matrix, pulling out each row as a vector, and reducing the vector's values into a sum:

```swift
let totals = (0..<logits.rows).map { row in
    logits[row: row].reduce(0, +)
}
```

04:32 Then we divide each element by its row total to build `probs`, a matrix of probabilities. We apply this division — which makes it so that the values of each row add up to exactly `1` — by mapping over each row and looking up the row's sum from `totals`. We use `flatMap` to flatten the per-row arrays, and we pass the resulting storage array into a new `Matrix` using the original dimensions:

```swift
let probs = Matrix(
    storage: (0..<counts.rows).flatMap { row in
        Array(counts[row: row].map { $0 / totals[row] })
    },
    columns: counts.columns,
    rows: counts.rows
)

print(Array(probs[row: 0]))
```

06:30 The output looks suspicious because the values are identical and they don't appear to sum to `1`.

06:47 Looking at our random weights initialization, we quickly spot the issue: we accidentally reuse one random value for every weight. We fix it by initializing the array with zeros and mapping each element to a fresh random number:

```swift
let weights = Array(repeating: 0, count: vocab.count * vocab.count).map { _ in Double.random(in: 0...1) }
```

07:24 We rerun after that change. Values are now different, but still too large, so normalization is still off. This happens because `totals` are computed from `logits` instead of the normalized `counts`. We switch those lines to use `counts` consistently:

```swift
let totals = (0..<counts.rows).map { row in
    counts[row: row].reduce(0, +)
}
```

08:07 The first row now looks plausible. Some values are still large, which is expected for an untrained model; we're looking at random weights and a single sample, so the exact numbers don't mean that much yet.

08:38 At this point, we at least have the correct shape: a 27-column-wide matrix with rows of probabilities for all samples.

## Computing the Loss

08:48 The next step is computing a loss factor — a number that tells us how far predictions are off from our targets. We compute the loss so we can backpropagate gradients into all weights and nudge them in the direction that decreases the loss.

09:18 To compute the loss, we pick one value per row, namely the value at the index of the value that should be `1`. We map over all rows, we index with `ys[row]`, and we select the target column. If the network is weighted perfectly, the selected probability is equal to `1`, and all other probabilities in that row are `0`.

10:08 The values we pick from the rows form an array of `Double` values. We'll then apply a `log` function on each value and compute the mean of all values. This will give us an overall indication of how far our weights are off.

10:37 We map over the probabilities, and we pick the probability from each row that corresponds with the index of the target character. This is the column where we'd expect a `1` if the network were perfect. We apply `log` inline while selecting each row's target probability:

```swift
(0..<probs.rows).map { row in
    log(probs[row: row, column: ys[row]])
}
```

11:47 Because the `log` function returns negative numbers below `1` and our values are all between `0` and `1`, we negate the end result to get a positive number out:

```swift
let loss = -(0..<props.rows).map { row in
    log(probs[row: row, column: ys[row]])
}.mean()
```

12:48 We extend `Array` with a function to calculate a mean from an array of `Double`s. We find the mean by adding up the values and dividing the sum by the number of values:

```swift
extension Array where Element == Double {
    func mean() -> Double {
        reduce(0, +) / Double(count)
    }
}
```

13:24 Printing the loss gives us a concrete scalar, around `4.559` in this run.

## Preparing for Backpropagation

13:50 We now have a forward pass and a numeric loss, but it's a plain `Double`, so we cannot call backpropagation on it. To support differentiation, we need to run the same computation with our `Value` graph type instead of plain doubles. Our setup of the graph only included addition and multiplication of simple values, so we'll have to add missing operations, including multiplication of matrices, the `exp` function, and division.

15:21 Implementing those missing pieces and then doing a full training loop — where we repeatedly run forward pass, backpropagate from loss, and update weights — will take some time, so let's pick this up next week.
