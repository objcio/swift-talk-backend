00:06 There are still a few bugs in the back-propagation we implemented last time. Let's look at how to fix that and then take steps toward using our new infrastructure for something real.

## Fixing Gradient Back-Propagation

00:24 We write a test for the failing case. We create a constant with value `3` and then use that in an expression in which we multiply the constant by itself, set the gradient to `1`, and run `backprop`. The derivate of the expression `c²` is `2c`. That means the gradient of `c` should become `6`:

```swift
@Test func broken0() async throws {
    let c = Constant(3)
    let exp = c * c
    exp.gradient = 1
    exp.backprop(gradient: exp.gradient)
    #expect(c.gradient == 6)
}
```

00:49 However, when we run the test, we get `3` instead. Looking at `backprop` for the multiplication operator, we see we're effectively writing the value `3` to the same node twice instead of accumulating both contributions. We didn't catch this last time because we never used the same constant on both sides of the multiplication:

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
```

01:42 This is easily fixed using the `+=` operator instead of a simple assignment:

```swift
class Mul: Value {
    // ...
    override func backprop(gradient: Double) {
        left.gradient += gradient * right.value
        right.gradient += gradient * left.value
        left.backprop(gradient: left.gradient)
        right.backprop(gradient: right.gradient)
    }
}
```

01:48 But now a second issue arises if we run `backprop` twice — gradients keep adding up across runs:

```swift
@Test func broken0() async throws {
    let c = Constant(3)
    let exp = c * c
    exp.gradient = 1
    exp.backprop(gradient: exp.gradient)
    #expect(c.gradient == 6)

    exp.gradient = 1
    exp.backprop(gradient: exp.gradient)
    #expect(c.gradient == 6) // Expectation failed: c.gradient → 12
}
```

02:06 We need to reset gradients before each new back-propagation. We add a `resetGradient` method to the base type, `Value`, and we make recursive calls in the operation subclasses for multiplication and addition. The code isn't very beautiful yet, but tests now pass again:

```swift
class Value {
    var value: Double
    var gradient: Double = 0

    init(_ value: Double) {
        self.value = value
    }

    func backprop(gradient: Double) { }

    func resetGradient() {
        gradient = 0
    }
}

class Mul: Value {
    let left: Value
    let right: Value
    // ...

    override func resetGradient() {
        gradient = 0
        left.resetGradient()
        right.resetGradient()
    }
}

class Add: Value {
    let left: Value
    let right: Value
    // ...

    override func resetGradient() {
        gradient = 0
        left.resetGradient()
        right.resetGradient()
    }
}
```

## A Simpler API

03:56 Further, we can simplify `backdrop` by removing the gradient parameter. We don't need it, because we already have a gradient property:

```swift
class Value {
    var value: Double
    var gradient: Double = 0

    // ...
    func backprop() { }
    // ...
}

class Mul: Value {
    // ...
    override func backprop() {
        left.gradient += gradient * right.value
        right.gradient += gradient * left.value
        left.backprop()
        right.backprop()
    }
    // ...
}

class Add: Value {
    // ...
    override func backprop() {
        left.gradient = gradient
        right.gradient = gradient
        left.backprop()
        right.backprop()
    }
    // ...
}
```

04:43 We make the test work again by skipping the parameter in `backprop` calls:

```swift
@Test func broken0() async throws {
    let c = Constant(3)
    let exp = c * c
    exp.gradient = 1
    exp.backprop()
    #expect(c.gradient == 6)

    exp.resetGradient()
    exp.gradient = 1
    exp.backprop()
    #expect(c.gradient == 6)
}
```

## Moving to Character-Level Modeling

05:02 Next, we want to use this infrastructure to build digrams. Earlier, we built token-based trigrams over words to predict a next word; now we want to move to a character model. We'll follow [Andrej Karpathy's neural-network approach](https://karpathy.ai/zero-to-hero.html), but implement everything in Swift from scratch. This will involve slightly more work than doing it in PyTorch, which has built-in matrix operations, but it should be doable to build the pieces ourselves.

06:07 We copy Andrej's corpus, a `names.txt` file containing first names, into the package folder, so we can use it as training data for predicting the next character. In `package.swift`, we add the file as a resource to our test target:

```swift
let package = Package(
    // ...
    targets: [
        .target(
            name: "Micrograd"
        ),
        .testTarget(
            name: "MicrogradTests",
            dependencies: ["Micrograd"],
            resources: [.copy("names.txt")]
        ),
    ],
    // ...
)
```

06:58 Now we can load the resource in tests and split it by newlines to get an array of names:

```swift
import Testing
import Foundation
@testable import Micrograd

// ...

@Test func digrams() async throws {
    let url = Bundle.module.url(forResource: "names", withExtension: "txt")!
    let names = try String(contentsOf: url, encoding: .utf8).split(separator: "\n")
    print(names.prefix(10))

}
```

07:59 From this array, we want to get pairs of adjacent characters. Besides the actual characters, we also use periods as sentinel characters at the start and end of a name. To do this, we loop over the names, we add a period before and after each name, and we use `zip` to create a sequence of character pairs:

```swift
@Test func digrams() async throws {
    let url = Bundle.module.url(forResource: "names", withExtension: "txt")!
    let names = try String(contentsOf: url, encoding: .utf8).split(separator: "\n")
    for name in names.prefix(10) {
        let word = ".\(name)."
        for (l,r) in zip(word, word.dropFirst()) {
            print(l, r)
        }
    }

}
```

08:52 We then split the pairs into training inputs and targets by sorting them into two arrays. The `xs` array contains possible input characters, and `ys` contains expected next characters:

```swift
@Test func digrams() async throws {
    // ...
    var xs: [Character] = []
    var ys: [Character] = []
    for name in names {
        let word = ".\(name)."
        for (l,r) in zip(word, word.dropFirst()) {
            xs.append(l)
            ys.append(r)
        }
    }

}
```

## Vocabulary and Integer Encoding

09:26 Storing characters isn't optimal, though. Operating on characters is expensive, and it doesn't allow us to perform calculations like a numeric representation would. So, we need to encode each character to a number.

09:50 It helps to think about the intended output to understand why we want numbers. The goal is to compute a probability for each possible next character. This will be in the shape of an output vector with exactly the same size as our entire vocabulary, i.e. our list of characters. Each position in the vector represents the probability of the corresponding character.

10:40 In larger models, token vocabularies are much bigger, but in this names dataset, the vocabulary size is quite small — around 27 characters, including the dot. We collect the individual characters into an array by flat-mapping the name strings, putting them in a `Set` to eliminate duplicates, and adding the dot:

```swift
let vocab = Array(".") + Set(names.flatMap { $0 }).sorted()
print(vocab) // [".", "a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p", "q", "r", "s", "t", "u", "v", "w", "x", "y", "z"]
```

12:20 We write a helper that maps any `Character` to its vocabulary index:

```swift
let charToInt: (Character) -> Int = { vocab.firstIndex(of: c)! }
```

13:15 Now we can change the type of both `xs` and `ys` to `[Int]` and encode the character using the `charToInt` function:

```swift
@Test func digrams() async throws {
    let url = Bundle.module.url(forResource: "names", withExtension: "txt")!
    let names = try String(contentsOf: url, encoding: .utf8).split(separator: "\n")
    let vocab = Array(".") + Set(names.flatMap { $0 }).sorted()
    let charToInt: (Character) -> Int = { vocab.firstIndex(of: $0)! }
    var xs: [Int] = []
    var ys: [Int] = []
    for name in names {
        let word = ".\(name)."
        for (l,r) in zip(word, word.dropFirst()) {
            xs.append(charToInt(l))
            ys.append(charToInt(r))
        }
    }

}
```

## Vector Encoding

13:40 Let's again think about the structure of our neural network. We've established that we want 27 output values, one for each character in our vocabulary. But what should be the shape of the input? If we feed a character in as a single number, we'd have to create one input node connected to 27 output nodes. It's possible, but we choose a more standard representation.

14:20 A more common way to represent the input character is by creating a so-called sparse vector of the same length as the output, i.e. 27 positions, with just one position being `1`, and the rest `0`. This will help us later on with vector multiplications.

15:00 So, we now have to convert the `xs` array into an input matrix with one column per vocabulary character and one row per pair of characters from the training data. To do this, we map each `xs` element to a sparse vector, i.e. an array of 27 elements in total, all `0` except for a `1` at the given index:

```swift
@Test func digrams() async throws {
    // ...
    let oneHotEncoded = xs.map { x in
        var v = Array(repeating: Double(0), count: vocab.count)
        v[x] = 1
        return v
    }

}
```

17:21 We now have our inputs for the neural network, but we also need weights to multiply the inputs with. In order to build the weight matrix, it makes sense to write a small abstraction.

17:58 We write a generic `Matrix` type backed by a flat storage array. Along with this array, we store a number of columns represented by this array. The number of rows can be derived from the number of elements in the array and the number of columns. We add an initializer that takes the storage array as well as the number or columns and rows, and we make it assert that the storage array has the correct size for the given dimensions:

```swift
struct Matrix<A> {
    var storage: [A]
    var columns: Int

    var rows: Int {
        storage.count / columns
    }

    init(storage: [A], columns: Int, rows: Int) {
        self.storage = storage
        self.columns = columns
        assert(storage.count == columns * rows)
    }
}
```

18:34 Now we can convert `oneHotEncoded` into a `Matrix<Double>` by calling `flatMap` instead of `map` on `xs`, and passing in the vocabulary size as the number of columns and the number of elements in `xs` as the rows. To mirror the example Python code more closely, we also rename the variable to `xenc`:

```swift
@Test func digrams() async throws {
    // ...
    let xenc: Matrix<Double> = Matrix(storage: xs.flatMap { x in
        var v = Array(repeating: Double(0), count: vocab.count)
        v[x] = 1
        return v
    }, columns: vocab.count, rows: xs.count)

}
```

19:56 Then we create a weights matrix, `w`, whose rows and columns both match the vocabulary size. We initialize the weights with random values between zero and one:

```swift
@Test func digrams() async throws {
    // ...
    let weights = Array(repeating: Double.random(in: 0..<1), count: vocab.count * vocab.count)
    let w = Matrix(storage: weights, columns: vocab.count, rows: vocab.count)

}
```

20:48 We use a square `vocab.count` × `vocab.count` matrix because both the input width and the output width are 27 values.

21:08 In the sample Python code, a seeded random number generator is used, which generates the same sequence of values every time it runs. We're not doing that, so we'll get different results each time.

21:35 Next, we need to multiply the inputs matrix with the weights matrix to get the `logits` variable, which — in a sense — will be our result. We'll need to implement multiplication before this line compiles:

```swift
let logits = xenc * w
```

## Implementing Matrix Multiplication with Vectors

22:03 Multiplying two matrices means we have to loop over the rows of the left matrix, multiplying their values with those from the columns of the right matrix, adding up the products of each row/column combination. Before we start doing this, we add an assertion about the dimensions: the number of columns in the left matrix (i.e. the size of one row) must match the number of rows in the right matrix (the size of one column):

```swift
func *<A: Numeric>(lhs: Matrix<A>, rhs: Matrix<A>) -> Matrix<A> {
    assert(lhs.columns == rhs.rows)

}
```

23:38 Then we loop over the rows and columns of the left matrix. Inside the inner for loop, we multiply the value of the current position in the left matrix with the value from the right matrix that has the reversed row and column indices:

```swift
func *<A: Numeric>(lhs: Matrix<A>, rhs: Matrix<A>) -> Matrix<A> {
    assert(lhs.columns == rhs.rows)
    for row in 0..<lhs.rows {
        for column in 0..<rhs.columns {
            lhs[row: row] * rhs[column: column] // todo: store result
        }
    }

}
```

26:45 To look up a value in a `Matrix, we add a subscript that takes a row index and a column index. We decided to lay out values in our flat storage array from left to right, then top to bottom, so to find the element, we multiply the `row` index with the number of columns and then add the `column` index:

```swift
struct Matrix<A> {
    var storage: [A]
    var columns: Int
    var rows: Int { storage.count / columns }

    // ...

    subscript(row row: Int, column column: Int) -> A {
        storage[row * columns + column]
    }
}
```

27:47 We still need to store the multiplication results in a new matrix. We do this by creating an empty storage array, and appending each result to it. Finally, we create a `Matrix` from the array, passing in the number of columns from the right matrix and the number of rows from the left matrix:

```swift
func *<A: Numeric>(lhs: Matrix<A>, rhs: Matrix<A>) -> Matrix<A> {
    assert(lhs.columns == rhs.rows)
    var result: [A] = []
    for row in 0..<lhs.rows {
        for column in 0..<lhs.columns {
            result.append(lhs[row: row] * rhs[column: column])
        }
    }
    return Matrix(storage: result, columns: rhs.columns, rows: lhs.rows)
}
```

29:32 It's tricky to get the shape right. If we multiply a 2×3 matrix (each row contains 2 elements) with a 3×2 matrix (each column contains 2 elements), then we should get a result matrix of 2×2, so using the number of columns from the first matrix and the number of rows from the second matrix.

29:59 We inspect whether it compiles and runs. It compiles, but the test crashes at runtime, so multiplication is still incomplete. We spot that the inner loop should iterate over `rhs.columns` for output positions:

```swift
func *<A: Numeric>(lhs: Matrix<A>, rhs: Matrix<A>) -> Matrix<A> {
    assert(lhs.columns == rhs.rows)
    var result: [A] = []
    for row in 0..<lhs.rows {
        for column in 0..<rhs.columns {
            result.append(lhs[row: row] * rhs[column: column])
        }
    }
    return Matrix(storage: result, columns: rhs.columns, rows: lhs.rows)
}
```

30:41 We also still need to multiply vectors with each other, not single values. To make this easier, we introduce row/column vector views. These views can be returned by new subscripts on `Matrix`: one for a row vector, and one for a column vector.

31:02 The row vector is straightforward, because it's a slice from the flat storage array:

```swift
struct Matrix<A> {
    var storage: [A]
    var columns: Int
    var rows: Int { storage.count / columns }

    init(storage: [A], columns: Int, rows: Int) {
        self.storage = storage
        self.columns = columns
        assert(storage.count == columns * rows)
    }

    subscript(row row: Int, column column: Int) -> A {
        storage[row * columns + column]
    }

    subscript(row row: Int) -> [A] {
        let start = row * columns
        return Array(storage[start..<start+columns])
    }
}
```

31:34 For column slices, we'd need to explicitly gather elements in an intermediate array, because they aren't next to each other in the storage array. But rather than creating that extra array, we want to write an abstraction of both row and column vectors that can serve as a view on an existing storage array.

31:56 We define a `Vector` struct with a `Kind` enum and a `base` matrix. The `kind` case specifies whether this vector is a row or a column, and it stores an index as its associated value. This index tells us which row or column is described by the vector:

```swift
struct Vector<A> {
    var base: Matrix<A>
    var kind: Kind

    enum Kind {
        case row(Int)
        case column(Int)
    }
}
```

32:22 The `Matrix` type can now produce `Vector` values instead of arrays:

```swift
struct Matrix<A> {
    // ...
    subscript(row row: Int) -> Vector<A> {
        Vector(base: self, kind: .row(row))
    }
    subscript(column column: Int) -> Vector<A> {
        Vector(base: self, kind: .column(column))
    }
}
```

32:59 To iterate over values of a `Vector`, we make it conform to `Collection`. We first implement `count` by getting the correct dimension from the `base` matrix — if the vector is a row, we return the matrix' number of columns, and vice versa:

```swift
struct Vector<A>: Collection {
    var base: Matrix<A>
    var kind: Kind

    enum Kind {
        case row(Int)
        case column(Int)
    }

    var count: Int {
        switch kind {
        case .column: base.rows
        case .row: base.columns
        }
    }

}
```

33:32 The remaining requirements of the `Collection` protocol will enable us to index into a `Vector`. We need to implement `startIndex`, `endIndex`, a subscript that returns a value, and `index(after:)`. In the subscript, we can make use of the subscript on `Matrix` to look up the correct value:

```swift
struct Vector<A>: Collection {
    var base: Matrix<A>
    var kind: Kind

    enum Kind {
        case row(Int)
        case column(Int)
    }

    var count: Int {
        switch kind {
        case .column: base.rows
        case .row: base.columns
        }
    }

    var startIndex: Int { 0 }
    var endIndex: Int { count }

    subscript(position: Int) -> A {
        switch kind {
        case .column(let c): base[row: position, column: c]
        case .row(let r): base[row: r, column: position]
        }
    }

    func index(after i: Int) -> Int {
        i + 1
    }
}
```

34:48 That completes the `Collection` conformance. Next, we want to multiply two vectors, like `lhs[row: row] * rhs[column: column]`, in the multiplication algorithm of `Matrix`:

```swift
func *<A: Numeric>(lhs: Matrix<A>, rhs: Matrix<A>) -> Matrix<A> {
    assert(lhs.columns == rhs.rows)
    var result: [A] = []
    for row in 0..<lhs.rows {
        for column in 0..<rhs.columns {
            result.append(lhs[row: row] * rhs[column: column])
        }
    }
    return Matrix(storage: result, columns: rhs.columns, rows: lhs.rows)
}
```

35:04 Two vectors can be multiplied if their value type conforms to `Numeric`. The implementation is a pair-wise multiplication, followed by a sum of the products:

```swift
func *<A: Numeric>(lhs: Vector<A>, rhs: Vector<A>) -> A {
    assert(lhs.count == rhs.count)
    return zip(lhs, rhs).map { $0 + $1 }.reduce(0, +) // note: we'll discover the bug on this line next week
}
```

36:54 The code runs, but it's very slow. We can speed up iteration by limiting the input temporarily, for example with `prefix(100)` on names:

```swift
let names = try String(contentsOf: url, encoding: .utf8).split(separator: "\n").prefix(100)
```

37:38 At this point, we can compute `logits` so we have a working forward pass. The remaining steps are converting the output to probabilities and then doing back-propagation. Let's pick up there next week.

38:24 Looking back at the Python version highlights how much less code we have to write if matrix operations are built into a language or can come from a library. But as we get further with our Swift implementation of the basics, it should go faster.

## Reference

- [Neural Networks: Zero To Hero](https://karpathy.ai/zero-to-hero.html) by Andrej Karpathy
