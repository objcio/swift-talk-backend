0:07 Let's continue to work on the code from the [previous episode](https://talk.objc.io/episodes/S01E11-evaluating-expressions), where we dealt with expression evaluation. We have to evaluate more than just expressions: we have to evaluate entire transactions. In order to do that, we first evaluate postings. In the transaction evaluation, we need to check things as well: all postings have to balance out, and postings without an amount need to be computed.

0:42 As a first step, we take a `Posting` struct. This contains an optional `Expression`, which we want to transform into an `EvaluatedPosting`. In `EvaluatedPosting`, we have an `amount` that's an `Amount` and not an `Expression`, and it's non-optional:

```swift
struct Posting {
    var account: String
    var amount: Expression?
}

struct EvaluatedPosting: Equatable {
    var account: String
    var amount: Amount
}
```

1:05 We have to find a way to transform one into the other, and for that we can leverage the code from the last episode.
1:23 We'll start by adding an extension on `Posting` and adding a method called `evaluate`. This method will return an `EvaluatedPosting`. The first thing we'll have to check is whether or not our `Posting` has a non-nil `amount`, because the `amount` is optional. We'll `assert` this, because if we call `evaluate` on a posting without an amount, it's our fault, since it's a programming error. In case the `amount` is `nil`, we stop execution.

2:11 Once we know we have a non-`nil` amount, we can force-unwrap it and call `evaluate` on the amount. This method takes a context, which we introduced last time; this means our `evaluate` method on `Posting` also needs this context. Additionally, we have to call `amount!.evaluate` with `try`, because it's marked as `throws`. Finally, we need to add the `context` parameter:

```swift
func evaluate(context: [String: Amount]) throws -> EvaluatedPosting {
        assert(amount != nil, "Cannot call evaluate on posting without amount")
        let evaluatedAmount = try amount!.evaluate(context: context)
        // ....
    }
```

## The `ExpressionContext`

2:55 We can pull the context type out into a `typealias`, because we'll be using it over and over again. We call it `ExpressionContext`:


```swift
typealias ExpressionContext = [String: Amount]
```

3:22 We now have an `evaluatedAmount`, and we only need to return an `EvaluatedPosting` with the computed values.
3:38 This compiles, so we'll test this implicitly later on once we test `evaluate` on `Transaction`:


```swift
extension Posting {
    func evaluate(context: ExpressionContext) throws -> EvaluatedPosting {
        assert(amount != nil, "Cannot call evaluate on posting without amount")
        let evaluatedAmount = try amount!.evaluate(context: context)
        return EvaluatedPosting(account: account, amount: evaluatedAmount)
    }
}
```

3:51 Let's continue with evaluating transactions.
3:54 We can start with the first transaction — the simplest possible transaction — which is balanced and has two postings. One posting has an amount of `10 EUR`, and the other has an amount of `-10 EUR`:

```
2016/07/25 Lunch
    Expenses:Food     10 EUR
    Assets:Checking  -10 EUR
```

4:18 Let's write a test for evaluating the above.
4:22 In order to test the transaction, we first need to create a sample `Transaction`, as well as a sample `EvaluatedTransaction` to compare against.
4:30 The `Transaction` has two postings that we predefined, and the `EvaluatedTransaction` has matching postings, but they're evaluated:

```swift
class TransactionEvaluationTests: XCTestCase {

    let food10 = Posting(account: "Expenses:Food", amount: .amount(10.eur))
    let checkingMinus10 = Posting(account: "Assets:Checking", amount: .amount((-10).eur))
    // ...

    let evaluatedFood10 = EvaluatedPosting(account: "Expenses:Food", amount: 10.eur)
    let evaluatedCheckingMinus10 = EvaluatedPosting(account: "Assets:Checking", amount: (-10).eur)
    // ...

    func testTransaction() {
        let transaction = Transaction(postings: [food10, checkingMinus10])
        XCTAssertEqual(try! transaction.evaluate(context: [:]), EvaluatedTransaction(postings: [evaluatedFood10, evaluatedCheckingMinus10]))
    }
}
```

5:47 Now we need to write the `evaluate` method to make this work.
5:54 We'll write it as an extension on `Transaction`. The method takes a context, is marked as `throws`, and returns an `EvaluatedTransaction`.
6:16 As the first step, we evaluate each posting with a `map`:

```swift
extension Transaction {
    func evaluate(context: ExpressionContext) throws -> EvaluatedTransaction {
        let evaluatedPostings = try postings.map { try $0.evaluate(context: context) }
        return EvaluatedTransaction(postings: evaluatedPostings)
    }
}
```

## Detecting Non-Balanced Transactions

7:04 This was an easy transaction. The next transaction will be non-balanced, and we want our tests to detect that it's not balanced. In double-entry bookkeeping, all values need to add up to zero, but we have two postings that don't:


```swift
2016/07/26 Non-balanced lunch ; throws an error!
   Expenses:Food  5 EUR
   Assets:Checking  -10 EUR
```


7:31 In this instance, we want to test that it throws an error. We take the previous test and modify the second posting. Instead of testing it against an evaluated transaction, we test that it returns an error by using `try?`:

```swift
func testUnbalancedTransaction() {
    let transaction = Transaction(postings: [Posting(account: "Expenses:Food", amount: .amount(5.eur)), checkingMinus10])
    XCTAssertNil(try? transaction.evaluate(context: [:]))
}
```

8:49 To fix our code, we can change our `evaluate` method. We need to check that all evaluated postings add up to zero. What complicates this is that we can have multiple commodities in a single transaction. We can't simply calculate a running total, but instead have to calculate a running total per currency. To do this, we create a dictionary with type `[Commodity:LedgerDouble]`:

```swift
extension Transaction {
    func evaluate(context: ExpressionContext) throws -> EvaluatedTransaction {
        let evaluatedPostings = try postings.map { try $0.evaluate(context: context) }
        
        var total: [Commodity: LedgerDouble] = [:]
        // ...
    }
}
```

9:36 Now we can loop over all our evaluated postings. In the loop, we have to add each amount to the running total for the corresponding commodity. First we get the current total out of the dictionary. Then we can add the new value to it. Finally, we have to update our dictionary. Because the current total might not yet be initialized, we'll start with a default value of zero:

```swift
func evaluate(context: ExpressionContext) throws -> EvaluatedTransaction {
    let evaluatedPostings = try postings.map { try $0.evaluate(context: context) }
    
    var total: [Commodity: LedgerDouble] = [:]
    for posting in evaluatedPostings {
        var commodityTotal = total[posting.amount.commodity] ?? 0
        commodityTotal += posting.amount.value
        total[posting.amount.commodity] = commodityTotal
    }

    // TODO
    
    return EvaluatedTransaction(postings: evaluatedPostings)
}
```

11:37 Now that we have all the totals, we can simply loop over the dictionary and check whether each commodity has a total of zero. Otherwise, we throw an error:

```swift
func evaluate(context: ExpressionContext) throws -> EvaluatedTransaction {
    let evaluatedPostings = try postings.map { try $0.evaluate(context: context) }
    
    var total: [Commodity: LedgerDouble] = [:]
    for posting in evaluatedPostings {
        var commodityTotal = total[posting.amount.commodity] ?? 0
        commodityTotal += posting.amount.value
        total[posting.amount.commodity] = commodityTotal
    }
    
    for (_, value) in total {
        guard value == 0 else { throw "Transaction does not balance" }
    }
    
    return EvaluatedTransaction(postings: evaluatedPostings)
}
```

12:22 The test succeeds, but we can see that our evaluate method has become quite complicated. It's important that the code is correct and that it's understandable, as it contains typical business logic. However, business logic easily gets out of hand unless you constantly refactor.

## Refactoring `evaluate`

13:01 To fix this, we could pull out the balancing check and put it into a separate method that's on `EvaluatedTransaction`. Our `evaluate` method now looks like this:

```swift
extension Transaction {
    func evaluate(context: ExpressionContext) throws -> EvaluatedTransaction {
        let evaluatedPostings = try postings.map { try $0.evaluate(context: context) }
        let evaluatedTransaction = EvaluatedTransaction(postings: evaluatedPostings)
        
        try evaluatedTransaction.verify()
        return evaluatedTransaction
    }
}
```

13:49 Our `verify` method contains all the verification logic that we previously had in `evaluate`:

```swift
extension EvaluatedTransaction {
    func verify() throws {
        var total: [Commodity: LedgerDouble] = [:]
        for posting in postings {
            var commodityTotal = total[posting.amount.commodity] ?? 0
            commodityTotal += posting.amount.value
            total[posting.amount.commodity] = commodityTotal
        }
        
        for (_, value) in total {
            guard value == 0 else { throw "Transaction does not balance" }
        }
    }
}
```

14:09 We could have chosen to return a boolean value, but by marking the method as `throws`, we can also provide a detailed error message. Let's continue with the next transaction.

14:50 The next transaction, a multi-commodity transaction, should already work because we already wrote all the code for it. Here, we want to verify that all the different commodities add up to zero:

```swift
// 2016/07/27 International lunch
//    Expenses:Food  10 EUR
//    Expenses:Food  20 USD
//    Assets:Checking  -10 EUR
//    Assets:Checking  -20 USD
func testMultiCommodityTransaction() {
    let transaction = Transaction(postings: [food10, food20USD, checkingMinus10, checkingMinus20USD])
    XCTAssertEqual(try! transaction.evaluate(context: [:]), EvaluatedTransaction(postings: [evaluatedFood10, evaluatedCheckingMinus10]))
}
```

## Implicit Postings

15:59 We left the hardest part for last: transactions with implicit postings. In Ledger, transactions need to add up to zero. If we have a posting without an amount, Ledger should sum up all the other postings and create an evaluated posting with an amount that balances out the sum.

16:28 We'll start by writing a test. We create a transaction that has a regular posting, along with a new posting with a `nil` amount. In the `EvaluatedPosting`, nothing changes, as we still want to have a posting with an evaluated amount:

```swift
// 2016/07/25 Implicit lunch
//    Expenses:Food  10 EUR
//    Assets:Checking
func testImplicitTransaction() {
    let transaction = Transaction(postings: [food10, Posting(account: "Assets:Checking", amount: nil)])
    XCTAssertEqual(try! transaction.evaluate(context: [:]), EvaluatedTransaction(postings: [evaluatedFood10, evaluatedCheckingMinus10]))
}
```

17:16 We get stuck on the `assert` we wrote before because we call `evaluate` on a posting that doesn't have a value. It's good that the `assert` is there.

17:29 In our `evaluate` method on `Transaction`, we'll have to change things around a bit. To avoid crashing on the `assert`, we start by creating an array for all the postings with an amount, and also by creating an array with all the postings that don't have an amount.

18:34 We need to add a condition, too: we can only accept a maximum of one posting without an amount. Otherwise, it's undefined how the money should be distributed between the accounts:

```swift
extension Transaction {
    func evaluate(context: ExpressionContext) throws -> EvaluatedTransaction {
        let postingsWithAmount = postings.filter { $0.amount != nil }
        let postingsWithoutAmount = postings.filter { $0.amount == nil }
        guard postingsWithoutAmount.count <= 1 else { throw "Transaction can only contain one posting without amount" }
        // ...
    }
}
```

19:09 Now we can use `postingsWithAmount` in order to compute our `evaluatedTransaction`. This way, we're no longer crashing:

```swift
let evaluatedPostings = try postings.map { try $0.evaluate(context: context) }
```

19:30 In order to balance the transaction, we'll need to insert postings for each commodity. We already have most of the logic there: when we wrote `verify`, we computed the balance. We can reuse that to add the corresponding postings for an implicit posting. We can then pull the balance out into a separate computed property:

```swift
extension EvaluatedTransaction {
    var balance: [Commodity: LedgerDouble] {
        var total: [Commodity: LedgerDouble] = [:]
        for posting in postings {
            var commodityTotal = total[posting.amount.commodity] ?? 0
            commodityTotal += posting.amount.value
            total[posting.amount.commodity] = commodityTotal
        }
        return total
    }
    
    func verify() throws {
        for (_, value) in balance {
            guard value == 0 else { throw "Transaction does not balance" }
        }
    }
}
```

20:38 It might not be immediately obvious that one implicit posting might end up as multiple evaluated postings. If we have a multi-commodity balance, we'll need to add one evaluated posting for each non-zero total.

20:57 If we have an implicit posting, then we loop over each commodity in the `balance`, and for each commodity, we create an `EvaluatedPosting`. We can construct an amount out of the commodity and the current total, but we have to negate the `value` so that everything will add up to zero:

```swift
extension Transaction {
    func evaluate(context: ExpressionContext) throws -> EvaluatedTransaction {
        let postingsWithAmount = postings.filter { $0.amount != nil }
        let postingsWithoutAmount = postings.filter { $0.amount == nil }
        guard postingsWithoutAmount.count <= 1 else { throw "Transaction can only contain one posting without amount" }
        
        let evaluatedPostings = try postingsWithAmount.map { try $0.evaluate(context: context) }
        var evaluatedTransaction = EvaluatedTransaction(postings: evaluatedPostings)
        
        if let posting = postingsWithoutAmount.first {
            for (commodity, value) in evaluatedTransaction.balance {
                evaluatedTransaction.postings.append(EvaluatedPosting(account: posting.account, amount: Amount(value: -value, commodity: commodity)))
            }
        }
        
        try evaluatedTransaction.verify()
        return evaluatedTransaction
    }
}
```

23:02 Our `evaluate` method still ended up complicated, and it's far from complete. We're missing support for automated transactions and many other things. But pulling out the balancing really helped.

## More Refactoring

23:20 As a final step, we'll do another refactoring of the `balance` computed property. The code that handles the dictionary is a bit hard to read, but we can solve this with an extension on dictionary. We could add a custom subscript that takes not only a `Key` but also a default value. In doing so, the return type doesn't need to be optional:

```swift
extension Dictionary {
    subscript(key: Key, or value: Value) -> Value {
        get {
            return self[key] ?? value
        }
        set {
            self[key] = newValue
        }
    }
}
```

24:35 This allows us to refactor our `balance` property, and we won't need to introduce the intermediate value anymore. It's a bit of an obscure feature, but it works well and cleans up our code:

```swift
var balance: [Commodity: LedgerDouble] {
    var total: [Commodity: LedgerDouble] = [:]
    for posting in postings {
        total[posting.amount.commodity, or: 0] += posting.amount.value
    }
    return total
}
```

25:27 As we continue working on this, we'll have to keep pulling out more and more things to keep our business logic readable.
