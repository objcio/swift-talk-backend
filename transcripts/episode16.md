0:06 This episode builds on the [last one](https://talk.objc.io/episodes/S01E15-building-parser-combinators-part-1), in which we implemented an integer parser using the parser combinator approach. We'll extend this code to be able to parse a multiplication expression like this:

```
13 * 9
```

0:20 The result is a very dense line of code that combines an integer parser, a symbol parser, and another integer parser and computes the result. We'll build toward this step by step:

```swift
let multiplication = curriedMultiply <^> int <*> character { $0 == "*" } <*> int
```

0:37 The code we're going to write will be very foreign if you've lived in the object-oriented paradigm for a long time. It'll be challenging to follow along, but in a good way, as it'll push you out of your comfort zone!

## Combining Two Parsers

0:47 We'll start by adding the ability to combine two parsers. We want to be able to write a combined parser using the `followed(by:)` combinator, like this:

```swift
let multiplication = int.followed(by: character { $0 == "*" })
```

1:26 We'll implement `followed(by:)` in an extension on `Parser`. Its argument is another parser, which we don't know the result type of, so we use a generic parameter, `B`. The return type of `followed(by:)` is a bit trickier. We want to return the result of two parsers. The first one's result type is `A`, and the second one's is `B`. We'll combine the two results in a tuple, `(A, B)`:

```swift
extension Parser {
    func followed<B>(by other: Parser<B>) -> Parser<(A, B)> {
		// ...
    }
}
```

2:05 Now that we know the return type, we know how to start implementing the method's body. We return a new parser of type `Parser<(A, B)>`:

```swift
extension Parser {
    func followed<B>(by other: Parser<B>) -> Parser<(A, B)> {
        return Parser<(A, B)> { input in
			// ...
        }
    }
}
```

2:18 Within the parse function of the new parser, we try to use both parsers, `self` and `other`, sequentially using two guard statements. If any of them fails, we just return `nil`:

```swift
extension Parser {
    func followed<B>(by other: Parser<B>) -> Parser<(A, B)> {
        return Parser<(A, B)> { input in
            guard let (result1, remainder1) = self.parse(input) else { return nil }
            guard let (result2, remainder2) = other.parse(remainder1) else { return nil }
			// ...
        }
    }
}
```

3:10 Now that we have the results of both parsers, we can return the combination of both:

```swift
extension Parser {
    func followed<B>(by other: Parser<B>) -> Parser<(A, B)> {
        return Parser<(A, B)> { input in
            guard let (result1, remainder1) = self.parse(input) else { return nil }
            guard let (result2, remainder2) = other.parse(remainder1) else { return nil }
            return ((result1, result2), remainder2)
        }
    }
}
```

3:57 Let's try using the `followed(by:)` combinator to parse an integer and an `*` symbol:

```swift
let multiplication = int.followed(by: character { $0 == "*" })
multiplication.run("12*") // ((12, "*"), "")
```

4:10 Adding another integer parser after the multiplication operator parser is easy — we just combine the existing parser with another integer parser using `followed(by:)` again:

```swift
let multiplication = int.followed(by: character { $0 == "*" }).followed(by: int)
```

Running this parser yields a result like this:

```swift
multiplication.run("12*3") // (((12, "*"), 3), "")
```

4:36 The result is now a nested tuple, since we're combining three parsers: combining the first two results in a tuple, and combining this tuple with the result of the third parser results in a nested tuple. The more parsers we combine with each other, the deeper the nesting will become. This isn't ideal, but we'll first work with it and then improve upon it later.

## Transforming the Result Using `map`

5:43 To calculate the result of the multiplication expression we parsed, we can use `map`, just as we did to convert an array of characters into an integer when writing the `int` parser in the [previous episode](https://talk.objc.io/episodes/S01E15-building-parser-combinators-part-1). We just have to use the correct elements of the nested tuple result:

```swift
let multiplication =
    int
        .followed(by: character { $0 == "*" })
        .followed(by: int)
        .map { lhs, rhs in lhs.0 * rhs }
```

6:47 Looking at the type of the `multiplication` parser now, we see that we've actually created a parser of type `Parser<Int>`. Without the call to `map`, the type of the parser was `Parser<((Int, Character), Int)>`, representing the nested tuple we transformed into an integer using `map`.

7:10 At this point, the `multiplication` parser does exactly the same thing as the version we showed in the beginning of this episode. It's just written in a much more verbose way without custom operators:

```swift
// Without custom operators: 
let multiplication = 
	int
        .followed(by: character { $0 == "*" })
        .followed(by: int)
        .map { lhs, rhs in lhs.0 * rhs }
		
// With custom operators:
let multiplication = curriedMultiply <^> int <*> character { $0 == "*" } <*> int
```

7:24 The main problem with our current code, which also causes the result to be a nested tuple, is that we first combine the results of all the parsers, and then at the very end, use `map` to transform this result. If we could process the result of each parser individually before we go on with the next parser, we could avoid the nesting issue.

## Curried Functions

7:58 Currently, the function we use to compute the result (which we wrote as a trailing closure behind `map`) takes three arguments: the first integer, the operator symbol, and the second integer (the first two arguments are just packed up in a tuple for the function we use with `map`):

```swift
func multiply(_ x: Int, _ op: Character, _ y: Int) -> Int {
    return x * y
}
```

8:26 If we could pass only the first argument to this function, then parse the operator character and pass it in, and lastly parse the second integer and pass it into the compute function, we could avoid working on these nested tuples.

8:40 For this, we can use a technique called currying, which is a well-known concept in the world of functional programming. With currying, you take a function with multiple parameters and turn it into a function that takes each parameter one by one. This can be achieved by writing a function that only takes one parameter and returns a new function that takes the next parameter, which returns a new function... and so on. A curried version of `multiply` looks like this:

```swift
func multiply(_ x: Int) -> ((Character) -> ((Int) -> Int)) {
    return { op in
        return { y in
            return x * y
        }
    }
}
```

9:56 Let's take a look at how we would call both variants of the `multiply` function. The first non-curried version is called just like any other "normal" function:

```swift
multiply(2, "*", 3) // 6
```

10:25 Calling the curried version works a bit differently, since it first only takes one parameter. If we call it with an integer value, it returns a function:

```swift
multiply(2) // (Character) -> (Int) -> Int
```

10:40 The result of this call is a function that takes a character as its only parameter. Calling this resulting function results in another function:

```swift
multiply(2)("*") // (Int) -> Int
```

10:47 The returned function expects a single integer parameter. Calling it then finally returns the result of the multiplication:

```swift
multiply(2)("*")(3) // 6
```

10:55 The curried version of `multiply` (or any other function for that matter) is not very nice to write. Luckily, we can write a function, `curry`, that takes any function with three parameters as its input and returns the curried variant of this function. The structure of the `curry` function is the same as the structure of the curried `multiply` function. We just write it in a generic way and replace the computation of the result `x * y` with a call to the function that got passed in:

```swift
func curry<A, B, C, Result>(_ f: @escaping (A, B, C) -> R) -> (A) -> (B) -> (C) -> Result {
    return { a in { b in { c in f(a, b, c) } } }
}
```

12:14 Now we can create a curried version of the original `multiply` function, like this:

```swift
let curriedMultiply = curry(multiply)
```

12:34 The type of `curriedMultiply` is exactly the same as our handwritten curried `multiply` function: `(Int) -> (Character) -> (Int) -> Int`.

## Using a Curried Function to Calculate the Result

12:42 Let's get back to our problem of nested tuples. We can now pass the result of each parser into the curried `multiply` function one by one. Starting with the first `int` parser, we can simply use `map` to pass the result of the `int` parser to `curriedMultiply`:

```swift
let multiplication =
    int.map(curriedMultiply)
```

13:30 The result type of this parser is now a function, `(Character) -> (Int) -> Int`. So next, we can pass the result of the operator symbol parser into this function. To do that, we'll first use `followed(by:)` again to combine the current parser with the operator symbol parser:

```swift
let multiplication =
    int.map(curriedMultiply)
        .followed(by: character { $0 == "*" })
```

13:52 The type of our parser is getting a bit complicated now, but bear with us, as it's actually exactly what we want. Remember that the result type of `int.map(curriedMultiply)` was a function that takes a character? Combining this parser with the operator symbol parser results in a parser that returns a tuple — a tuple whose first element is the function that takes a character, and whose second element is a character:

```swift
let multiplication: Parser<((Character) -> (Int) -> Int, Character)> =
    int.map(curriedMultiply)
        .followed(by: character { $0 == "*" })
```

14:11 We can again use `map` to transform this result: we'll take the second element of the tuple — the character — and pass it into the first element of the tuple — the function that takes a character as parameter:

```swift
let multiplication =
    int.map(curriedMultiply)
        .followed(by: character { $0 == "*" }).map { f, op in f(op) }
```

14:32 Checking the type of our parser again shows that it's now a function, `(Int) -> Int`. Almost there! So we repeat the same process with the last integer parser:

```swift
let multiplication =
    int.map(curriedMultiply)
        .followed(by: character { $0 == "*" }).map { f, op in f(op) }
        .followed(by: int).map { f, y in f(y) }
```
		
14:50 Finally, our `multiplication` parser is of type `Parser<Int>`.

14:57 Now we can simplify writing combined parsers like `multiplication` by introducing the custom operators we showed in the beginning. The first step is to realize that both calls to `map` have exactly the same structure. Renaming their parameters makes this clear:

```swift
let multiplication =
    int.map(curriedMultiply)
        .followed(by: character { $0 == "*" }).map { f, x in f(x) }
        .followed(by: int).map { f, x in f(x) }
```

## Adding the Sequence Operator

15:28 We package up the calls to `followed(by:)` and to `map` in an operator called `<*>`. This name might seem random at first, but it's actually used in many other languages as well:

```swift
precedencegroup SequencePrecedence {
    associativity: left
    higherThan: AdditionPrecedence
}

infix operator <*>: SequencePrecedence
```

15:52 Specifying an associativity of `left` means that the operator will bind to the left. Writing some extra parentheses makes this clear:

```
(a <*> b) <*> c
```

16:14 If we would've specified `right`, then the operator would've behaved as if we'd placed parentheses, like this:

```
a <*> (b <*> c)
```

16:25 The most difficult part of implementing the `<*>` operator is figuring out the types of the parameters. We have two parameters that are of type `Parser`, but we also have to specify the generic parameter of each `Parser` argument. We know that on the left-hand side, we have a function that takes a single argument (e.g. `(Character) -> (Int) -> Int`, as we saw above). So we can write the type of the first argument as `Parser<(A) -> B>`. In our concrete example, `A` would be `Character` and `B` would be `(Int) -> Int`. Since we can only pass a single value of type `A` into this function, the second argument has to be of type `Parser<A>`. Finally, the return type is `Parser<B>`:

```swift
func <*><A, B>(lhs: Parser<(A) -> B>, rhs: Parser<A>) -> Parser<B> {
	// ...
}
```

17:24 We can copy the implementation from our `multiplication` parser, since that's what we're trying to abstract away:

```swift
func <*><A, B>(lhs: Parser<(A) -> B>, rhs: Parser<A>) -> Parser<B> {
    return lhs.followed(by: rhs).map { f, x in f(x) }
}
```

17:58 Using this operator cleans up our code a lot:

```swift
let multiplication = int.map(curriedMultiply) <*> character { $0 == "*" } <*> int
```

## Adding the `map` Operator

18:25 The only thing left to do is to fix the order in which we write the elements of the `multiplication` parser. Currently, we start with the `int` parser. Then we write `map`, and after that we use the `<*>` operator to append the symbol parser and another `int` parser. It would be nicer if we could turn the first two elements around so that all three parsers are written next to each other.

18:55 For this, we introduce another operator, `<^>`. The only difference from the `<*>` operator is that the first argument isn't `Parser<(A) -> B>`, but just `(A) -> B`. The implementation is a call to `map`, only the other way around:

```swift
infix operator <^>: SequencePrecedence
func <^><A, B>(lhs: @escaping (A) -> B, rhs: Parser<A>) -> Parser<B> {
    return rhs.map(lhs)
}
```

19:42 This allows us to write our parser like this:

```swift
let multiplication = curriedMultiply <^> int <*> character { $0 == "*" } <*> int
```

19:55 You can read the whole line as a function call to `multipliedCurry`, with the three parsers behind providing the parameters. When you start to work more with parser combinator code, you almost forget that everything is wrapped in a `Parser` struct and that you're actually building up a big parse function. You simply read the types of the parsers and the functions that transform their results, just as you would read the grammar for a parser.

20:33 The nice thing about the parser combinator approach is that you start by writing very small parsers that do very little, but combining them in various ways allows you to do very powerful things. It takes some time to get used to this approach — especially the syntax with the custom operators — but after a while, it becomes quite intuitive.

20:51 To reiterate: the point of this episode is not that you should write your own parser combinator library. But once you understand how parser combinators work, you can easily take an existing library and build a parser very quickly. Furthermore, it's also just a good mental gym session to expand your object-oriented comfort zone!
