00:06 Today we continue our exploration of machine learning. And perhaps it's good to reiterate we don't have a lot of experience with this, even though one of us studied it for a year, a long time ago.

00:33 Two episodes before this one, we built a small n-gram implementation that predicts words. That version just counts occurrences in a corpus of text, and while that approach used to be common, almost everything we now call machine learning or an LLM sits on top of neural networks instead. That's what we want to start looking at today. A neural net is old technology too, but it underlies all of this, so it's the right place to begin.

01:20 In a way, a neural net is simple once we understand it. The hard part, at least for us, is the learning step that uses backpropagation. Andrej Karpathy explains it well in his [videos](https://www.youtube.com/watch?v=VMj-3S1tku0): at heart, a neural net is just a mathematical function that takes inputs and produces outputs — for example, probabilities over possible words — and we pick the highest one.

02:15 The function can be huge, but it's still made out of simple pieces. It only feels complicated because we're operating in a very high-dimensional space.

02:29 The output of the function is even deterministic; randomness only enters when we sample the next word from a distribution of probabilities. But before we can use it for anything meaningful, let's familiarize ourselves with how the function actually works.

## Representing a Neuron

03:11 A neural net typically has layers, each layer has neurons, and each neuron has a set of weights. If a neuron takes two inputs, we multiply each input by its corresponding weight, add them up, and then add a bias:

```swift
// w0*i0 + w1*i1 + b
```

04:11 We then pass the result through an activation function, which gives the network a more useful shape. `ReLU` is one example — it takes the maximum of zero and the output — and `tanh` is another. These functions massage the output into a different range or domain.

04:47 With each node added to the network, the equation becomes bigger and bigger, but it's still just computing an output value for the given input values. The learning part is where it gets interesting, because to implement it, we need to differentiate the equation to get a gradient landscape of the high-dimensional space. This is then used to tweak the weights and biases of the nodes with the goal of minimizing the network's deviation from the ideal outcome.

05:45 We can think of this like taking our network, feeding in our inputs, and computing how far off the result is. This score tells us how wrong the network is; the higher the loss, the worse the network is. To improve the network, we have to change the weights and biases, and the gradient tells us how to nudge those values so the next iteration gets closer to the target. In practice, we multiply the gradient by a learning rate — usually a small number like `0.1` or `0.01` — and check the results. If they don't improve, we step in the opposite direction. We repeat that across many training inputs and try to minimize the total loss over time.

## Building the Expression Tree

07:03 To get back to basics, this feels a lot like the other computation trees we've built before — incremental libraries, attribute graphs, and even reactive programming. We build up a tree of operators, run data through it, and then, in the neural-net case, also propagate something back up.

08:03 To start, we need a way to represent values with reference objects. At minimum, we need values, addition, and multiplication. The shortest path is to use subclassing for now, even though it isn't the prettiest design. We start with a base `Value` class, which we can subclass for constants and operators:

```swift
class Value {
    var value: Double

    init(_ value: Double) {
        self.value = value
    }
}
```

08:57 A constant is just a value, while multiplication and addition combine two values into a new expression:

```swift
class Constant: Value {
}

class Mul: Value {
    let left: Value
    let right: Value

    init(left: Value, right: Value) {
        self.left = left
        self.right = right
        super.init(left.value * right.value)
    }
}

class Add: Value {
    let left: Value
    let right: Value

    init(left: Value, right: Value) {
        self.left = left
        self.right = right
        super.init(left.value + right.value)
    }
}
```

09:59 We can make `Constant` be expressible by integer literals and float literals so that they're easy to write:

```swift
class Constant: Value, ExpressibleByIntegerLiteral, ExpressibleByFloatLiteral {
    required init(floatLiteral value: Double) {
        super.init(value)
    }

    required init(integerLiteral value: Double) {
        super.init(value)
    }
}
```

10:44 Writing `+` and `*` operators help us build the tree with simpler syntax:

```swift
func +(lhs: Value, rhs: Value) -> Value {
    Add(left: lhs, right: rhs)
}

func *(lhs: Value, rhs: Value) -> Value {
    Mul(left: lhs, right: rhs)
}
```

11:21 In a test, we can now define an expression that multiplies a weight value with an input value and then adds a bias:

```swift
@Test func example() async throws {
    let w0: Constant = -2
    let i0: Constant = 3
    let b: Constant = 2
    let exp = w0 * i0 + b
    #expect(exp.value == -4)
}
```

## Adding Gradients

12:24 Now that we can represent an expression, the next step is the backward pass. That's basically differentiating the equation to compute gradients for every node in the tree.

13:03 We store a gradient in each node, as well as the value. The gradient is the derivative of the entire expression with respect to the node we're currently looking at. Put another way, it tells us how much this node contributes to the final result. In our example, `w0` is multiplied by `3`, so the gradient for `w0` should be steeper than the gradient for `b`.

14:19 We add a `gradient` property to the base class, `Value`, and we give it a default value of zero:

```swift
class Value {
    var value: Double
    var gradient: Double = 0

    init(_ value: Double) {
        self.value = value
    }
}
```

14:53 Now we need to think about how we'll compute the gradients for all nodes. In the end, we're most interested in the weights and biases of all neurons in our network, because those are the parameters we can actually move to get closer to our target.

15:46 For this tiny expression, the derivatives are easy to work out by hand. If we differentiate it with respect to `w0`, the result is `i0`. If we differentiate with respect to `i0`, the result is `w0`:

```swift
@Test func example() async throws {
    let w0: Constant = -2
    let i0: Constant = 3
    let b: Constant = 2
    let exp = w0 * i0 + b
    #expect(exp.value == -4)

    // d_exp wrt w0 = i0
    // d_exp wrt i0 = w0
}
```

16:34 The derivative with respect to `b`, where the `w0 * i0` part falls out, is `1`:

```swift
@Test func example() async throws {
    // ...
    // d_exp wrt b = 1
}
```

16:58 So the interesting part is not the algebra itself, but rather how we compute it for any expression. We don't want to differentiate the entire expression manually every time; we want each node to know how to pass gradients to its children.

## The Chain Rule

17:20 That suggests the big idea behind automatic differentiation: when we build the expression, we also build the rules for how to differentiate it. In other words, the operations themselves know how to backpropagate. That's why the top-down approach works so well. We start at the output and walk down the tree, rather than trying to reconstruct everything from the bottom up.

18:47 It helps to first split the multiplication out into its own expression, named `w0i0`:

```swift
@Test func example() async throws {
    let w0: Constant = -2
    let i0: Constant = 3
    let b: Constant = 2
    let w0i0 = w0 * i0
    let exp = w0i0 + b
    #expect(exp.value == -4)

    // d_exp wrt w0 = i0

    // d_exp wrt w0 =

}
```

19:11 We can describe the derivative of `exp` with respect to `w0` as the derivative with respect to `w0i0` multiplied by the derivative of `w0i0` with respect to `w0`:

```swift
// d_exp wrt w0 = d_exp wrt w0i0 * d_w0i0 wrt w0
```

19:42 The first term of this multiplication is the gradient stored on `w0i0`:

```swift
// d_exp wrt w0 = w0i0.gradient * d_w0i0 wrt w0
```

20:38 The second term, the derivative of `w0i0` with respect to `w0`, is `i0`:

```swift
// d_exp wrt w0 = w0i0.gradient * i0
```

20:54 The other way around, the same logic applies when we differentiate with respect to `i0`. This time, the other factor of the multiplication is `w0.value`:

```swift
// d_exp wrt i0 = w0io.gradient * w0
```

21:38 This tells us how we should compute the gradient for a multiplication. Let's also look at addition, which is the simpler operation. If we differentiate the full expression with respect to `b`, the `+` node passes the incoming gradient to both children, so the gradient from an addition node is distributed equally to both sides:

```swift
// d_exp wrt b = d_exp wrt d_exp * d_exp wrt b
//             = exp.gradient * 1
```

24:05 Whether the `+` node is the root of the expression or buried deeper inside the tree, the same rule applies: the children receive the gradient from the parent node.

## Implementing Backpropagation

24:25 We can now write down the expected outputs in a test. If we start the backward pass with `1`, then `b.gradient` should be `1`, and the same should be true for `w0i0.gradient`. From there, `w0.gradient` should be `1 * i0.value`, and `i0.gradient` should be `1 * w0.value`, which gives us a simple way to check whether the traversal is behaving correctly:

```swift
@Test func example() async throws {
    let w0: Constant = -2
    let i0: Constant = 3
    let b: Constant = 2
    let w0i0 = w0 * i0
    let exp = w0i0 + b
    #expect(exp.value == -4)

    // d_exp wrt w0 = i0

    // d_exp wrt w0 = d_exp wrt w0i0 * d_w0i0 wrt w0
    //              = w0i0.gradient * d_w0i0 wrt w0
    //              = w0io.gradient * i0

    // d_exp wrt i0 = w0io.gradient * w0

    // d_exp wrt b = d_exp wrt d_exp * d_exp wrt b
    //             = exp.gradient * 1

    exp.gradient = 1
    exp.backprop()
    #expect(b.gradient == exp.gradient)
    #expect(w0i0.gradient == exp.gradient)
    #expect(w0.gradient == w0i0.gradient * i0.value)
    #expect(i0.gradient == w0i0.gradient * w0.value)
}
```

26:36 This obviously fails, because we aren't setting any gradients yet. To fix this, we call a recursive function to backpropagate the gradients, and we call it `backprop`:

```swift
class Value {
    var value: Double
    var gradient: Double = 0

    init(_ value: Double) {
        self.value = value
    }

    func backprop() { }
}
```

27:04 The `Add` operator passes the gradient of the parent node to both of its terms, so we have to adjust the `backprop` function to accept a `gradient` parameter:

```swift
class Value {
    // ...
    func backprop(gradient: Double) { }
}

class Add: Value {
    let left: Value
    let right: Value

    init(left: Value, right: Value) {
        self.left = left
        self.right = right
        super.init(left.value + right.value)
    }

    override func backprop(gradient: Double) {
        left.gradient = gradient
        right.gradient = gradient
    }
}
```

27:39 The `Mul` operator multiplies the gradient by the other input:

```swift
class Mul: Value {
    let left: Value
    let right: Value

    init(left: Value, right: Value) {
        self.left = left
        self.right = right
        super.init(left.value * right.value)
    }

    override func backprop(gradient: Double) {
        left.gradient = gradient * right.value
        right.gradient = gradient * left.value
    }
}
```

27:59 Constants ignore the backpropagation because they're leaf nodes. When we run the test, the first two checks pass. The remaining issue is that we weren't yet recursively calling `backprop`, so the gradients don't reach every node. After we actually propagate, the tests pass:

```swift
class Mul: Value {
    let left: Value
    let right: Value

    init(left: Value, right: Value) {
        self.left = left
        self.right = right
        super.init(left.value * right.value)
    }

    override func backprop(gradient: Double) {
        left.gradient = gradient * right.value
        right.gradient = gradient * left.value
        left.backprop(gradient: left.gradient)
        right.backprop(gradient: right.gradient)
    }
}

class Add: Value {
    let left: Value
    let right: Value

    init(left: Value, right: Value) {
        self.left = left
        self.right = right
        super.init(left.value + right.value)
    }

    override func backprop(gradient: Double) {
        left.gradient = gradient
        right.gradient = gradient
        left.backprop(gradient: left.gradient)
        right.backprop(gradient: right.gradient)
    }
}
```

29:08 It's also worth checking that the implementation doesn't just hardcode `1`; if we start with `0.8`, the propagation should still work correctly:

```swift
@Test func example() async throws {
    // ...

    exp.gradient = 0.8
    exp.backprop(gradient: 0.8)
    #expect(b.gradient == exp.gradient)
    #expect(w0i0.gradient == exp.gradient)
    #expect(w0.gradient == w0i0.gradient * i0.value)
    #expect(i0.gradient == w0i0.gradient * w0.value)
}
```

29:21 If we revert the root node's gradient back to `1` and print `w0.gradient` at the end of the test function, we get `3`, which matches the intuition that `w0` has a large effect on the output. This is where we leave the code for now, even with a few bugs hiding in it, and the next step is to build something more useful on top of this foundation.

## References

- Video: [Neural Networks: Zero to Hero](https://www.youtube.com/watch?v=VMj-3S1tku0) by Andrej Karpathy
- [micrograd](https://github.com/karpathy/micrograd) on Github
