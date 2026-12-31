00:06 Today we want to make our neural network faster. We could switch from debug to release mode, use built-in matrix multiplication, and simplify a few expressions, but even then we'd still have a toy implementation.

00:37 So instead, we move to a proper framework with real optimizations. We'll use [MLX](https://mlx-framework.org/) and repeat the exact steps we already built by hand so we can directly compare the performance.

01:08 We already added MLX as a dependency to our Swift package, so we can now import it and start to mirror our first example in a new test. We keep the same dataset and the same task: from a dictionary of names, we want to predict the next character from the previous one.

## Initializing Weights in MLX

01:52 We start by creating weights. In MLX, `MLXArray` is the core type for arrays, matrices, and higher-dimensional arrays. There's also `MLXRandom`, which can help us create random weight values to start out with. We initialize a random weight matrix using a uniform distribution with the shape `vocab.count` by `vocab.count` — i.e. 27 rows by 27 columns:

```swift
let weights = MLXRandom.uniform(0..<1, [vocab.count, vocab.count])
```

03:02 We can print the array and its `shape` to confirm we get multiple rows of random values with the expected dimensions:

```swift
print(weights) // array([[0.507029, 0.927657, ..., 0.191534, 0.0561572], ... [0.78616, 0.56623, ... 0.841619, 0.756091]], dtype=float32)
print(weights.shape) // [27, 27]
```

03:45 With the weights in place, we can move on to the for loop.

## One-Hot Encoding

03:51 In the loop, we need one-hot encoding of our samples, which are stored in the `xs` array. We want a matrix with one row per sample and one column per vocabulary character. Per row, there's a single `1` at the character index corresponding to the input sample and `0` in every other position.

04:24 For example, if the sequence is `[5, 0, 2]`, we expect a matrix of 3 rows and 27 columns. The first row has a `1` at column 5, the second row has a `1` at column 0, and so on.

04:55 Before, we built this matrix manually, but since it's such a common task in the world of machine learning, MLX provides an API for it. We first create an `MLXArray` from `xs`:

```swift
let xenc = MLXArray(xs)
print(xenc) // array([0, 5, 13, ..., 12, 12, 5], dtype=int32)
print(xenc.shape) // [2085]
```

05:44 By default, `xenc` becomes a one-dimensional vector. To turn it into a matrix of 2,085 rows and 1 column, we call `expandedDimensions` on it, specifying axis `1`. This gives us the shape `[2085, 1]`. If we'd turn this around and expand on axis `0`, we'd get the transposed layout: `[1, 2085]`, or 1 row and 2,085 columns, which isn't what we want.

07:28 Next, we have to produce one-hot values. We compare each row value against `MLXArray.arange(vocab.count)`, which implicitly broadcasts the single index in each row across all `27` columns. Before, we had a single element in each row, and `arange` copies the value `vocab.count` times so that we can compare the expanded row to the vocabulary array. The framework has an operator, `.==`, to do this comparison:

```swift
let xenc = MLXArray(xs).expandedDimensions(axis: 1) .== MLXArray.arange(vocab.count)
print(xenc) // array([[true, false, false, ... false, false, false], ... [false, false, false, ... false, false, false]], dtype=bool)
print(xenc.shape) // [2085, 27]
```

09:27 The result is a matrix of 2,085 by 27, and each row is mostly `false` with one `true` at the matching index — in the first row, we see the first position is `true` because it encodes the `.` character at the start of the first name. If we skip `expandedDimensions`, broadcasting fails because arrays of `2085` and `27` elements don't align in the way this comparison expects. MLX reports a broadcasting error, which confirms we do need that extra dimension.

11:31 Keeping all these shapes in our head is hard, but that's probably because we aren't used to working with matrices.

## Logits, Softmax, and Efficient Loss

11:52 Next, we compute the logits by multiplying the encoded inputs with the weights. We can't use the times operator, `*`, but there's a `matmul` method for matrix multiplication:

```swift
let logits = xenc.matmul(weights)
```

12:56 This method requires a combination of matrices in shapes that match up. With shapes `2085×27` and `27×27`, this gives `2085×27`: one output row per input sample and one score per vocabulary symbol (representing the next character).

13:40 To convert these scores to probabilities, we apply the Softmax algorithm. The first try doesn't sum to `1` per row, so we specify the axis explicitly, because we want probabilities across columns within each row:

```swift
let probs = logits.softmax(axis: 1)
print(probs[0].asArray(Float.self)) // [0.055112675, 0.030957382, 0.031124435, ...]
print(probs[0].sum()) // array(1, dtype=float32)
```

15:57 Then we need the loss. For each row, we have to pick the element at the index where we expect a `1`. From these collected probabilities, we can compute the loss. This is how we implemented the computation before in Swift:

```swift
let loss = -MLXArray((0..<probs.dim(0)).map { row in
    log(probs[row, ys[row]].item()) as Float
}).mean()
```

We index each row at the expected target, convert values, apply `log`, wrap back into an `MLXArray`, and take the `mean`. It works numerically, but it's inefficient because we leave the MLX world.

18:55 The better approach is to stay in MLX and use its highly optimized, built-in operations. Instead of doing all the above, we can call the `takeAlong` function with `probs` and the target indices, `ys`, and apply vectorized `log` and `mean` directly:

```swift
let targetIndices = MLXArray(ys)
let loss = -takeAlong(probs, targetIndices).log().mean()
```

20:07 To reiterate, the `xs` and `ys` arrays have the same length, where each `x` is an input character and each `y` is a character we've seen following the `x`. For example, if we trained the model with the word `hello`, we'd have combinations like `.` and `h`, `h` and `e`, `e` and `l`, and so on.

20:38 The `log` function isn't a map. It runs in parallel, probably on the GPU, which is much more efficient than looping over the elements one by one. After applying `mean`, we get the loss as a single scalar — around `3.36` again.

## Training Loop

22:10 The only thing missing now is the training loop. MLX provides us with `valueAndGrad`, which takes a closure that computes the loss, and it builds a new function for which MLX keeps track of the gradients and the loss for us. The closure takes an `MLXArray` of parameters, and it also returns an `MLXArray` of results. In our case, we only read the weights from `params[0]` and we only return the loss wrapped in an array:

```swift
var weights = MLXRandom.uniform(0..<1, [vocab.count, vocab.count])

let run = valueAndGrad { params in
    let weights = params[0]
    let xenc = MLXArray(xs).expandedDimensions(axis: 1) .== MLXArray.arange(vocab.count)
    let logits = xenc.matmul(weights)
    let probs = softmax(logits, axis: 1)
    let targetIndices = MLXArray(ys)
    let loss = -takeAlong(probs, targetIndices).log().mean()
    return [loss]
}
```

23:48 The key point is that the returned `run` function is generated by MLX. That's where automatic differentiation and backpropagation happen, so we no longer implement gradient propagation manually.

24:10 In the training loop, we call `run` with the weights, and then we adjust the weights with the gradients and a learning rate. We print the loss to monitor how it changes after each epoch:

```swift
for epoch in 0..<100 {
    let (loss, gradients) = run([weights])
    let learningRate: Float = 0.2
    weights = weights - gradients[0] * learningRate
    print("Epoch \(epoch), loss: \(loss[0].item as Float.self)")
}
```

25:01 The result is immediate. What took minutes in our toy setup now runs almost instantly, and the code is much shorter. The print statements are probably the most expensive parts now. As we clean up debug output, we can clearly see loss decreasing.

26:06 With more iterations and a larger learning rate, optimization moves faster at first and then levels off, which matches expected training behavior.

## Sampling the Model

26:52 Once training works, we can try predicting a few characters. We keep an array of vocabulary indices starting with the start token, `.`, to represent the word we're typing:

```swift
var word: [Int] = [0]
```

28:50 For each sampling step, we take the last character from `word` in a Swift array, convert it to `MLXArray`, turn it into a matrix by expanding the dimensions, and compute logits and probabilities:

```swift
while true {
    let xenc = MLXArray([word.last!]).expandedDimensions(axis: 1) .== MLXArray.arange(vocab.count)
    let logits = xenc.matmul(weights)
    let probs = softmax(logits, axis: 1)

}
```

29:19 Instead of following a deterministic pattern and taking the character with the highest probability, we sample proportionally to the probabilities. If one character has `50%`, another `40%`, and another `10%`, repeated draws follow those frequencies over time. In code, this means we use `MLXRandom.categorical` to pick the next character, and we can get rid of the `probs` calculation. We also keep the loop running until we encounter a closing token:

```swift
while true {
    let xenc = MLXArray([word.last!]).expandedDimensions(axis: 1) .== MLXArray.arange(vocab.count)
    let logits = xenc.matmul(weights)
//    let probs = softmax(logits, axis: 1)
    word.append(MLXRandom.categorical(logits, count: 1).item())
    print(String(word.map { vocab[$0] }))
    if word.last == 0 {
        fatalError()
    }
}
```

31:18 After mapping indices back to characters and joining them into a string, we can read the words generated by our trained model. Sometimes we immediately sample the end token and get an empty name, which is still a valid draw from the model. Other runs produce words with a few to a dozen characters.

33:09 At this stage, we don't expect meaningful output from letter-by-letter predictions, so it's hard to tell from a few samples whether the model or architecture is ideal. But the performance jump compared to our vanilla Swift version is huge, and the implementation effort is much lower.

33:21 We still struggle with the mental model for matrices and dimensions — they feel less intuitive than the SwiftUI code we usually see. Luckily, MLX gives fast feedback when shapes are wrong, because a mismatch immediately causes a crash.

33:55 That gives us a practical, high-performance baseline we can actually use. Let's leave it at that for today.
