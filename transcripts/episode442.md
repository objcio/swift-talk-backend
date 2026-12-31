00:06 Today, we'll write our own type in conformance to the `FormatStyle` protocol. But first, we can remove some of the mess we made earlier.

00:23 We no longer need `TimeView`, which we used to display a `Time` value, because we'll write a format that enables us to use a simple `Text` view to display the value. So, we'll repurpose the switch statement from `TimeView` by moving it into a new `TimeFormatter` struct. To conform to `FormatStyle`, this struct needs to implement the `format` method, which converts a `Time` value into a string:

```swift
struct TimeFormatter: FormatStyle {
    func format(_ value: Time) -> String {


    }
}
```

01:18 Inside the method, we switch over the passed-in `Time` value. In case of the `.custom` date, we use the `formatted` method on `Date` to create the string:

```swift
struct TimeFormatter: FormatStyle {
    func format(_ value: Time) -> String {
        switch value {
        case .custom(let date):
            date.formatted(.dateTime)
        case .tonight:
            "Tonight"
        case .tomorrow:
            "Tomorrow"
        }
    }
}
```

02:10 Now we can use our new formatter to format the selected `Time` value in a `Text` view:

```swift
struct ContentView: View {
    @State private var selection: Time = .custom(Date.now.addingTimeInterval(24*3600*10))
    @State private var date = Date.now

    var body: some View {
        VStack {
            TimePicker(selection: $selection)
            Button("Reset") {
                selection = .custom(Date.now)
            }
            Text(selection, format: TimeFormatter())
                .font(.largeTitle)
        }
        .padding()
        .dynamicTypeSize(.xxxLarge)
        .environment(\.locale, .init(identifier: "en_US"))
    }
}
```

## Locale

02:32 Our `Time` value is now formatted into a string, but the environment's locale isn't taken into account. `TimeFormatter` has no access to the environment, so instead it uses the `.current` locale.

03:10 If we look more closely at the API of `FormatStyle`, we can see it's possible to call a `locale` modifier on it. If we implement this method, which is part of the protocol, then SwiftUI will call it for us:

```swift
struct TimeFormatter: FormatStyle {
    func format(_ value: Time) -> String {
        switch value {
        case .custom(let date):
            date.formatted(.dateTime)
        case .tonight:
            "Tonight"
        case .tomorrow:
            "Tomorrow"
        }
    }

    func locale(_ locale: Locale) -> TimeFormatter {
        
    }
}
```

03:38 In this method, we receive a `Locale`, and we need to return a new `TimeFormatter`. We add a property to store the locale so that we can create a copy of the formatter, update its locale, and return the copy:

```swift
struct TimeFormatter: FormatStyle {
    var locale: Locale = .current

    func format(_ value: Time) -> String {
        switch value {
        case .custom(let date):
            date.formatted(.dateTime)
        case .tonight:
            "Tonight"
        case .tomorrow:
            "Tomorrow"
        }
    }

    func locale(_ locale: Locale) -> TimeFormatter {
        var copy = self
        copy.locale = locale
        return copy
    }
}
```

04:19 And then we pass the locale on to the `.dateTime` format style, which is used in the `.custom` case of the switch statement:

```swift
struct TimeFormatter: FormatStyle {
    var locale: Locale = .current

    func format(_ value: Time) -> String {
        switch value {
        case .custom(let date):
            date.formatted(.dateTime.locale(locale))
        case .tonight:
            "Tonight"
        case .tomorrow:
            "Tomorrow"
        }
    }

    func locale(_ locale: Locale) -> TimeFormatter {
        var copy = self
        copy.locale = locale
        return copy
    }
}
```

04:45 Our output now changes when we change to a different locale in the environment.

05:25 Before, when we were using `Text` views in `TimeView`, we got the localization for free, because `Text` picks up the environment's locale and passes it to the format style. But now that we're writing our own format style, we have to pay attention to supporting different locales.

## Parsing

06:25 Let's talk about the inverse operation of formatting a value into a string — i.e. parsing a `Time` value from a string. By changing our conformance to `ParseableFormatStyle`, we get a chance to implement the `parseStrategy` property, which returns a custom struct that conforms to `ParseStrategy`:

```swift
struct TimeFormatter: ParseableFormatStyle {
    // ...

    var parseStrategy: TimeParseStrategy {
        TimeParseStrategy()
    }
}

struct TimeParseStrategy: ParseStrategy {
    func parse(_ value: String) throws -> Time {


    }
}
```

08:01 There are various ways to parse the incoming string, but we could begin with a switch statement. If the string matches either of the static cases — "tonight" or "tomorrow" — we can return the appropriate `Time` value:

```swift
struct TimeParseStrategy: ParseStrategy {
    func parse(_ value: String) throws -> Time {
        switch value.lowercased() {
        case "tonight":
            return .tonight
        case "tomorrow":
            return .tomorrow
        default:


        }
    }
}
```

08:43 Otherwise, we'll try to parse the string as a `Date` value and return it wrapped in the `.custom` case. The date parsing might fail and throw an error, but that's OK, because the `parse` method we're implementing is also throwing:

```swift
struct TimeParseStrategy: ParseStrategy {
    func parse(_ value: String) throws -> Time {
        switch value.lowercased() {
        case "tonight":
            return .tonight
        case "tomorrow":
            return .tomorrow
        default:
            let d = try Date.FormatStyle().parseStrategy.parse(value)
            return .custom(d)
        }
    }
}
```

11:50 `TimeFormatter` now conforms to `ParseableFormatStyle`, which means we can use it in a `TextField` to parse the user's input:

```swift
struct TimePicker: View {
    @Binding var selection: Time
    @State private var date = Date()

    var body: some View {
        VStack {
            TextField("Text Version", value: $selection, format: TimeFormatter())
            // ...
        }
        // ...
    }
}
```

12:15 We can now type in the string "tomorrow" or "tonight" and we get the correct `Time` values. If our input fails to be parsed correctly, the text field reverts to the last valid value.

13:04 Again, we have to pay attention to the environment's locale, because our parsing should match our formatter's output. To do so, we pass the locale from `TimeFormatter` into our `TimeParseStrategy`, and we pass it on to the date format style that's used for parsing the custom date case:

```swift
struct TimeFormatter: ParseableFormatStyle {
    var locale: Locale = .current

    // ...

    var parseStrategy: TimeParseStrategy {
        TimeParseStrategy(locale: locale)
    }
}

struct TimeParseStrategy: ParseStrategy {
    var locale: Locale

    func parse(_ value: String) throws -> Time {
        switch value.lowercased() {
        case "tonight":
            return .tonight
        case "tomorrow":
            return .tomorrow
        default:
            let d = try Date.FormatStyle().locale(locale).parseStrategy.parse(value)
            return .custom(d)
        }
    }
}
```

13:33 Now we can edit the custom date directly in the text field. If we enter an invalid date, the text field rejects the input. This includes a date without a time, because the `.dateTime` format we use expects a time. However, we can be quite flexible with other components — e.g. the input still gets parsed correctly even if we omit some of the interpunction, like the comma between the date and the time.

14:10 If we need more control over the parsing and what exactly happens if the input is invalid, we could wrap `TextField` and implement our own logic using `onChange(of:)`. But if the text field's default behavior is all we need, then it's very convenient that we only have to provide the parsing strategy.

15:08 And even within that strategy, we can try to influence what happens with invalid input. For example, we could write a try-catch block and fall back to using `.tonight` if a date can't be parsed:

```swift
struct TimeParseStrategy: ParseStrategy {
    var locale: Locale
    func parse(_ value: String) throws -> Time {
        switch value.lowercased() {
        case "tonight":
            return .tonight
        case "tomorrow":
            return .tomorrow
        default:
            do {
                let d = try Date.FormatStyle().locale(locale).parseStrategy.parse(value)
                return .custom(d)
            } catch {
                return .tonight
            }
        }
    }
}
```

16:15 Given the specific behavior of `TextField`, we're quickly forced to write our own component that does parsing whenever we want to do more complex things than inputting a small value. Say we want to write a Markdown editor. Then the way a parsing failure is handled by `TextField` quickly becomes unusable. There are also a lot of use cases where we'd want to provide autocomplete for the user's input, which isn't supported by `ParseableFormatStyle`.

17:46 But the format style APIs are definitely a useful tool to get up and running with formatting and parsing. The formatting side is especially powerful, as it comes with a lot of building blocks, like formatting dates.

## More Formats

18:16 One more thing we can look at before we call it an episode is formatting lists. Let's say we have an array of numbers and we want to describe it in text. We can use the `.list` format style and specify whether we want to combine the elements with "and" or "or":

```swift
Text([20, 30, 40], format: .list(memberStyle: .number, type: .and))
Text(["Apples", "Bananas"], format: .list(type: .and))
```

19:15 This formats the array into a natural sentence in the correct language for our locale. The other direction doesn't work: we can't parse an array of elements from a string.

19:52 Finally, `FormatStyle` also integrates well with the `Measurement` API. We've never really looked into this API, but it lets us do all kinds of conversions between different units. It's nothing groundbreaking, but it's good to know that these APIs exist and how convenient they are to use.
