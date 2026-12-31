00:06 Last week, we implemented the forward pass of our neural network for training digrams. We now have a lot of code that we need to port to make it differentiable. We have a matrix of doubles that will need to become a matrix of `Constant` values. Another vital piece is the weights matrix, which we'll want to adjust to train our network. Our matrix multiplication currently relies on `Numeric`s — something our `Value` type doesn't conform to. And finally, there are `exp` and `log`, which we use in the loss function.

01:05 The operations we need are clear: division, `log`, and `exp`. They're all similar to what we already have — just minor variations on the same pattern.

## Implementing Division, Log, and Exp

01:27 Let's start with the simplest operation to convert: the prefix minus operator used for the loss calculation. This is the same as a multiplication by `-1`, so we implement it using a `Constant` with value `-1`:

```swift
prefix func -(lhs: Value) -> Value {
    lhs * Constant(-1)
}
```

01:42 Note that the name `Constant` isn't ideal — it's not really a constant in the programming sense, just a plain scalar number — but it's fine for now.

01:53 For division, we copy the `Mul` subclass and we rename it to `Div`. Then we need to work out the gradients. If we have `A / B`, which is the same as `A * (1/B)`, then the derivative with respect to `A` is `gradient * (1 / B)`. With that in mind, we can set the gradient for the left value of the division in the `backprop` method:

```swift
func /(lhs: Value, rhs: Value) -> Value {
    Div(left: lhs, right: rhs)
}

class Div: Value {
    let left: Value
    let right: Value
    init(left: Value, right: Value) {
        self.left = left
        self.right = right
        super.init(left.value / right.value)
    }

    override func backprop() {
        left.gradient += gradient * 1/right.value
        right.gradient += // ?
        left.backprop()
        right.backprop()
    }

    override func resetGradient() {
        gradient = 0
        left.resetGradient()
        right.resetGradient()
    }
}
```

02:55 For the derivative with respect to the denominator, we can rewrite `A / B` as `A * B^(-1)` and apply the power rule. The derivative of `B^(-1)` is `-1 * B^(-2)`, so the full expression becomes:

```swift
class Div: Value {
    // ...
    override func backprop() {
        left.gradient += gradient * 1/right.value
        right.gradient += -gradient / (right.value * right.value)
        left.backprop()
        right.backprop()
    }
    // ...
}
```

04:51 Next, we need `Log` and `Exp`. Both take a single input rather than two, so we copy the structure of one of our binary operation subclasses and remove the `right` property, renaming the single input to `input`:

```swift
class Log: Value {
    let input: Value

    init(input: Value) {
        self.input = input
        super.init(Foundation.log(input.value))
    }

    // ...

    override func resetGradient() {
        gradient = 0
        input.resetGradient()
    }
}
```

06:28 The derivative of `log(x)` is `1/x`, which informs us how to compute the gradient of the input node in `backprop`:

```swift
class Log: Value {
    // ...
    override func backprop() {
        input.gradient += gradient * 1/value
        input.backprop()
    }
    // ...
}
```

06:57 For `Exp`, the derivative of `e^x` is `e^x` itself, so we can use `value` — the node's output, which we already compute in the initializer:

```swift
class Exp: Value {
    let input: Value

    init(input: Value) {
        self.input = input
        super.init(exp(input.value))
    }

    override func backprop() {
        input.gradient += gradient * value
        input.backprop()
    }

    override func resetGradient() {
        gradient = 0
        input.resetGradient()
    }
}
```

08:20 We add free functions so we can call `exp` and `log` without constructing the node classes directly:

```swift
func exp(_ input: Value) -> Value {
    Exp(input: input)
}

func log(_ input: Value) -> Value {
    Log(input: input)
}
```

## Switching from Double to Value

08:58 Let's go back to our test code, where we need to switch from a `Matrix<Double>` to a `Matrix<Value>`. For this, we just need to initialize the storage array by repeating `Constant(0)` instead of `Double(0)`:

```swift
@Test func digrams() async throws {
    // ...
    let xenc: Matrix<Value> = Matrix(storage: xs.flatMap { x in
        var v = Array(repeating: Constant(0), count: vocab.count)
        v[x] = 1
        return v
    }, columns: vocab.count, rows: xs.count)
    // ...
}
```

09:57 We initialize the `weights` array with a `Constant(0)`, and we wrap the generated random value in a `Constant` as well:

```swift
@Test func digrams() async throws {
    // ...
    let weights = Array(repeating: 0, count: vocab.count * vocab.count).map { _ in Constant(Double.random(in: 0...1)) }
    let w = Matrix<Value>(storage: weights, columns: vocab.count, rows: vocab.count)
    // ...
}
```

10:25 To make the compiler happy, we need to add an unlabeled initializer to `Constant`:

```swift
class Constant: Value, ExpressibleByIntegerLiteral, ExpressibleByFloatLiteral {
    required init(floatLiteral value: Double) {
        super.init(value)
    }

    required init(integerLiteral value: Double) {
        super.init(value)
    }

    override init(_ value: Double) {
        super.init(value)
    }
}
```

11:05 For the computation of the `logits` variable, we have to update the matrix multiplication operator to work with `Value` instead of `Numeric` types. For that, we first have to specialize the operator function for `Vector<Value>`. The only thing we need to change is the starting value of the `reduce` operation, which needs to be a `Constant`:

```swift
func *(lhs: Vector<Value>, rhs: Vector<Value>) -> Value {
    assert(lhs.count == rhs.count)
    return zip(lhs, rhs).map { $0 + $1 }.reduce(0 as Constant, +)
}
```

12:41 It's interesting that we can write `0 as Constant`. This works because we conformed `Constant` to `ExpressiblyByIntegerLiteral`.

12:51 Now we can also add a specialized version of the multiplication function for `Matrix<Value>`. We just have to change the types in the signature and the type of the `result` array:

```swift
func *(lhs: Matrix<Value>, rhs: Matrix<Value>) -> Matrix<Value> {
    assert(lhs.columns == rhs.rows)
    var result: [Value] = []
    for row in 0..<lhs.rows {
        for column in 0..<rhs.columns {
            result.append(lhs[row: row] * rhs[column: column])
        }
    }
    return Matrix(storage: result, columns: rhs.columns, rows: lhs.rows)
}
```

13:10 For `counts`, we switch from Foundation's `exp` to our own `Value`-compatible version:

``swift
let counts = logits.map(exp)

````

13:34 For the `loss` variable, we have to convert our `mean` function to work with an array of `Value` instead of `Double`:

```swift
extension [Value] {
    func mean() -> Value {
        reduce(0 as Constant, +) / Constant(Double(count))
    }
}
````

## Running the Training Loop

14:14 The remarkable thing about this setup is that all the arithmetic — the matrix multiplication, the activation, the loss — now builds up a computational graph. Every operation creates a new node connected to its inputs, so by the time we compute the loss, we have the entire graph ready for backpropagation.

14:22 We run the code to check it works. It prints a result, and after switching to `print(last.value)`, we see an actual numeric loss. If we use `prefix` to limit the number of input samples to 300, it keeps the computation fast enough to iterate on.

15:29 Next, we add a training loop of 100 iterations — also called 100 epochs in machine learning. In each epoch, we want to adjust the weights based on the computed loss. Before each backward pass, we need to reset the weight gradients. Rather than resetting the entire graph, we reset only the weights, since the rest of the graph gets rebuilt on each forward pass:

```swift
@Test func digrams() async throws {
    // ...
    let weights = Array(repeating: 0, count: vocab.count * vocab.count).map { _ in Constant(Double.random(in: 0...1)) }
    for epoch in 0..<100 {
        let xenc: Matrix<Value> = Matrix(storage: xs.flatMap { x in
            var v = Array(repeating: Constant(0), count: vocab.count)
            v[x] = 1
            return v
        }, columns: vocab.count, rows: xs.count)
        let w = Matrix<Value>(storage: weights, columns: vocab.count, rows: vocab.count)
        let logits = xenc * w
        let counts = logits.map(exp)
        let totals = (0..<counts.rows).map { row in
            counts[row: row].reduce(0 as Constant, +)
        }
        let probs = Matrix(storage: (0..<counts.rows).flatMap { row in
            Array(counts[row: row].map { $0 / totals[row] })
        }, columns: counts.columns, rows: counts.rows)
        let loss = -(0..<probs.rows).map { row in
            log(probs[row: row, column: ys[row]])
        }.mean()
        print("Epoch \(epoch)", loss.value)

    }
}
```

17:06 Calling `backprop` populates the gradients of all nodes in our computational network, including the gradients of the weights. After backpropagation runs, we print the first 20 weights and we see that their gradients are non-zero. They're all very small and different numbers, which confirms the graph is computing real gradient information and propagating it through the entire network.

17:58 The weight gradients currently point in the direction that increases the loss, so we want to subtract the gradients, scaled by a learning rate initially set to `1.0`. This should move the weights in the direction that reduces the loss:

```swift
@Test func digrams() async throws {
    // ...
    let weights = Array(repeating: 0, count: vocab.count * vocab.count).map { _ in Constant(Double.random(in: 0...1)) }
    for epoch in 0..<100 {
        // ...
        let loss = // ...
        print("Epoch \(epoch)", loss.value)
        loss.gradient = 1
        for w in weights { w.gradient = 0 }
        loss.backprop()
        let learningRate = 1.0
        for w in weights {
            w.value -= w.gradient * learningRate
        }
    }
}
```

18:23 Running the loop, something is clearly happening — but the loss doesn't decrease quickly, which tells us there are bugs to fix.

## Debugging the Backpropagation

18:37 Let's go through the implementation. The first bug is in the vector multiplication: we're adding elements instead of multiplying them before accumulating. The `*` operator body needs to multiply each pair, then sum. We have the same typo in the matrix version, so we fix both:

```swift
func *<A: Numeric>(lhs: Vector<A>, rhs: Vector<A>) -> A {
    assert(lhs.count == rhs.count)
    return zip(lhs, rhs).map { $0 * $1 }.reduce(0, +)
}

func *(lhs: Vector<Value>, rhs: Vector<Value>) -> Value {
    assert(lhs.count == rhs.count)
    return zip(lhs, rhs).map { $0 * $1 }.reduce(0 as Constant, +)
}
```

19:03 We find a second bug in the `Add` class. The gradient update should use `+=` rather than `=`, just like in `Mul`. If `left` and `right` happen to be the same node, we need to accumulate both gradient contributions rather than overwriting with the second one:

```swift
class Add: Value {
    // ...
    override func backprop() {
        left.gradient += gradient
        right.gradient += gradient
        left.backprop()
        right.backprop()
    }
    // ...
}
```

19:39 There's also a mistake in the gradient backpropagation of `Div`. The `right` gradient should include `left.value`:

```swift
class Div: Value {
    let left: Value
    let right: Value
    init(left: Value, right: Value) {
        self.left = left
        self.right = right
        super.init(left.value / right.value)
    }

    override func backprop() {
        left.gradient += gradient * 1/right.value
        right.gradient += gradient * (-left.value) / (right.value*right.value)
        left.backprop()
        right.backprop()
    }

    override func resetGradient() {
        gradient = 0
        left.resetGradient()
        right.resetGradient()
    }
}
```

20:15 We also double-check that we correctly use `input.value` for the input node's gradient in `Log`:

```swift
class Log: Value {
    let input: Value
    init(input: Value) {
        self.input = input
        super.init(Foundation.log(input.value))
    }

    override func backprop() {
        input.gradient += gradient * 1/input.value
        input.backprop()
    }

    override func resetGradient() {
        gradient = 0
        input.resetGradient()
    }
}
```

20:28 After these fixes, we run again. The loss now goes in the right direction for a while before climbing back up. Reducing the learning rate to `0.1` produces smaller steps and lets the loss decrease for longer. Pushing the sample count to 400 still crashes — the recursive graph traversal hits a limit — so there may be additional subtle bugs lurking.

21:34 All the arithmetic and the graph size together make this a different debugging challenge than UI programming, where a mistake produces an obvious, visible artefact. We'll take a fresh look next week.
