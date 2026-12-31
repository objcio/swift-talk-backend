0:05 In continuation of [last week's episode](/episodes/S01E17-ledger-gui-architecture), we'll make the search field in the Ledger GUI app work. Currently, we can filter the transactions on the right-hand side by selecting an account on the left-hand side. We also want to be able to filter the transactions using arbitrary search strings, or by things like a year:

![search.png](https://d2sazdeahkz1yk.cloudfront.net/images/search.png)

0:54 We'll have to parse the search string and differentiate year numbers from other search terms, since they apply to different fields of a transaction. A year has to match a transaction's date, whereas other search terms could appear in the transaction's title, its description, and its postings, amongst others.

1:11 Implementing the search feature will tie together topics from several previous episodes, including last week's [app architecture](/episodes/S01E17-ledger-gui-architecture) episode, but also the [parser](/episodes/S01E15-building-parser-combinators-part-1) [combinator](/episodes/S01E16-building-parser-combinators-part-2) episodes, since we have to implement a parser for the search string. So let's get started!

## Making Basic Search Work

1:43 The `LedgerDocumentController` is still in the same state we left it in during the [last episode](/episodes/S01E17-ledger-gui-architecture). The first thing we'll do is set the window controller's search callback. We do this in the `didSet` of the `windowController` property:

```swift
final class LedgerDocumentController {
	// ...
    var windowController: LedgerWindowController? {
        didSet {
            windowController?.didSearch = { search in
				// ...
            }
			// ...
        }
    }
}
```

2:33 This callback gets a `String` parameter. We store the string in a new property named `searchQuery`, which we add to the `LedgerDocumentState` struct:

```swift
struct DocumentState {
    var search: String?
	// ...
}

final class LedgerDocumentController {
	// ...
    var windowController: LedgerWindowController? {
        didSet {
            windowController?.didSearch = { search in
                self.documentState.search = search
            }
			// ...
        }
    }
}
```

2:48 The search callback on the window controller doesn't exist by default; we prepared it for this episode. Instead of a callback, you could use a delegate as well. We chose to use a callback since we've already taken this approach in a few other places.

3:15 Now we can use the `searchQuery` property in the state's `filteredTransactions`. Since we want to work the search field on top of the account filter, we add another condition to the filter function, which checks for the occurrence of the search string within a transaction:

```swift
struct DocumentState {
	// ...
    var filteredTransactions: [EvaluatedTransaction] {
        return ledger.evaluatedTransactions.filter { transaction in
            return transaction.matches(account: accountFilter) && transaction.matches(string: searchQuery)
        }
    }
}
```

3:58 Now we can already search for terms like "AWS" or "Hosting," but our implementation still has a problem: once we clear the search text, we no longer see any transactions. This occurs because our implementation expects the `searchQuery` to be `nil` if the search field is empty, but currently, an empty search field results in an empty string. So we'll add a temporary fix in the search callback:

```swift
var windowController: LedgerWindowController? {
    didSet {
        windowController?.didSearch = { search in
            self.documentState.searchQuery = search.isEmpty ? nil : search
        }
        // ...
    }
}
```

## Parsing the Search String

4:51 The next step is to differentiate search terms like "2015" from arbitrary strings like "AWS" to make searching for dates work. For this, we have to implement a small search string parser, which can distinguish year numbers from other search terms.

5:23 We'll again use a parser combinator library to write this parser. This allows us to write it with very little code — almost as if we'd just write down the grammar for this parser. We've explained before in [two](/episodes/S01E15-building-parser-combinators-part-1) [episodes](/episodes/S01E16-building-parser-combinators-part-2) how parser combinators work. On that note, a word of warning: if you're not familiar with parser combinators and haven't seen those episodes, the parser code will seem very foreign and very magical.

5:55 The first step is to write a parser for a year number. We'll use a predefined natural number parser for this, which takes `ImmutableCharacters` as input and returns an `Int` as output:

```swift
private let year: GenericParser<ImmutableCharacters, (), Int> = natural
```

`ImmutableCharacters` is just a wrapper around `String` that allows the parser to operate more efficiently on a sequence of characters.

7:07 However, in the end, we don't want to get an integer from this parser, but rather a case of a filter enum we've defined:

```swift
enum Filter {
    case account(String)
    case string(String)
    case year(Int)
}
```

7:21 This `Filter` enum is at the heart of our search functionality. Currently, it just has three cases, but in the future, we could easily add more cases to search for months, amounts, currencies, and much more.

7:54 In order to get a `.year` case from our parser, we'll change the result type from `Int` to `Filter` and then use the map combinator (`<^>`) to transform the result:

```swift
private let year: GenericParser<ImmutableCharacters, (), Filter> = { .year($0) } <^> natural
```

8:51 The second parser we need is for any other search terms. We'll just call this parser `string`. Those names, `year` and `string`, might seem too short and non-descriptive, but we can make both variables private, and in the end, we'll move them into a separate file. In such a context, the names will be unambiguous.

9:22 To write the `string` parser, we'll start with a return type of `[Characters]` and use the `noSpace` parser, as well as the `many1` combinator, to parse any sequence of characters aside from whitespace:

```swift
private let string: GenericParser<ImmutableCharacters, (), [Character]> = noSpace.many1
```

9:57 The next step is to change this parser to return a string instead of an array of characters. For this, we'll use the map combinator again:

```swift
private let string: GenericParser<ImmutableCharacters, (), String> = { String($0) } <^> noSpace.many1
```

10:07 Finally, we can change the parser to return a `Filter` value, just as we did before with the `year` parser:

```swift
private let string: GenericParser<ImmutableCharacters, (), Filter> = { .string(String($0)) } <^> noSpace.many1
```

10:16 Now we can combine the `year` and `string` parsers into a new parser that parses a sequence of year numbers and arbitrary strings. The return type of this parser is `[Filter]`, and we use the choice combinator (`<|>`) to combine `year` and `string`. To make the parser operate on a sequence of search terms, we can't just use `many1` as we did before, because we want the terms to be separated by whitespace. Instead, we use `separatedBy`:

```swift
private let parser: GenericParser<ImmutableCharacters, (), [Filter]> = 
	(year <|> string).separatedBy(spaceWithoutNewline.many1)
```

11:21 Lastly, we add an end-of-file parser to the end so that our parser always processes the entire input:

```swift
private let parser: GenericParser<ImmutableCharacters, (), [Filter]> = 
	(year <|> string).separatedBy(spaceWithoutNewline.many1) <* FastParser.eof
```

11:46 To use our new parser, we add a static convenience method to the `Filter` enum, which takes a string and returns an array of filters. To generate the result, it uses `parser.run`. However, calling this could throw an error. So instead we use `try?` to call the parser and add a default return value using the nil-coalescing operator:

```swift
extension Filter {
    static func parse(_ string: String) -> [Filter] {
        return (try? parser.run(input: ImmutableCharacters(string: string))) ?? [.string(string)]
    }
}
```

13:23 The last step is to actually use `Filter.parse` to process the contents of the search field. We'll perform the parsing within the `LedgerDocumentState` to keep the document controller clean. To do that, we add a private computed `filters` property, which we can subsequently use in `filteredTransactions`:

```swift
struct DocumentState {
	// ...
    private var filters: [Filter] {
        return Filter.parse(searchQuery ?? "")
    }
    
    var filteredTransactions: [EvaluatedTransaction] {
        return ledger.evaluatedTransactions.filter { transaction in
            return transaction.matches(account: accountFilter) && transaction.matches(filters)
        }
    }
}
```

15:19 Aside from writing the parser for the search string, we only had to make minimal changes to our code: we set the `didSearch` property on the window controller, and we added the `filters` property to our document state. Best of all though, we didn't have to touch our view controllers at all, since they simply display the data we set from outside.
