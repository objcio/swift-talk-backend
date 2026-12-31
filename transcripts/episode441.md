00:06 Today we want to look at some `Text` view APIs for formatting various types of values. We currently display a selected `Time` value by using string interpolation, which gives us an enum's `description` by default. Let's write a `TimeView` to specifically display the value. This implementation suggested by the AI model is actually not bad — for the custom date, it uses the `Text` view initializer that has a `style` parameter:

```swift
struct TimeView: View {
    let time: Time
    
    var body: some View {
        switch time {
        case .custom(let date):
            return Text(date, style: .date)
        case .tonight:
            return Text("Tonight")
        case .tomorrow:
            return Text("Tomorrow")
        }
    }
}
```

00:53 When we add the view to our `ContentView`, we see the selected date written as "7. February 2025":

```swift
struct ContentView: View {
    @State private var selection: Time = .custom(Date.now.addingTimeInterval(24*3600*10))

    var body: some View {
        VStack {
            TimePicker(selection: $selection)
            Button("Reset") {
                selection = .custom(Date.now)
            }
            TimeView(time: selection)
                .font(.largeTitle)
        }
        .padding()
        .dynamicTypeSize(.xxxLarge)
    }
}
```

01:07 Without the `style` parameter, we can no longer pass a `Date` value into the text view directly; we have to revert to using string interpolation:

```swift
struct TimeView: View {
    let time: Time
    
    var body: some View {
        switch time {
        case .custom(let date):
            return Text("\(date)")
        case .tonight:
            return Text("Tonight")
        case .tomorrow:
            return Text("Tomorrow")
        }
    }
}
```

01:19 More specifically, we're using the string interpolation mechanism, but something smart is happening under the hood, because this describes the date for our system's locale and timezone, i.e. "Friday, 7. February 2025 at 13:16:12 Central European Standard Time." If we tell the text view to describe the `Date` value verbatim, we get a more agnostic description of the value, which doesn't take localization into account, i.e. "2025-02-07 12:16:36 +0000":

```swift
struct TimeView: View {
    let time: Time
    
    var body: some View {
        switch time {
        case .custom(let date):
            return Text(verbatim: "\(date)")
        case .tonight:
            return Text("Tonight")
        case .tomorrow:
            return Text("Tomorrow")
        }
    }
}
```

01:43 Explicitly changing the locale to German doesn't affect the verbatim description of the value. But if we now go back to passing the `Date` in as a `LocalizedStringKey` using string interpolation, the view uses the environment's locale to output "Freitag, 7. February 2025 um 13:17:08 Mitteleuropäische Normalzeit":

```swift
struct TimeView: View {
    let time: Time
    
    var body: some View {
        switch time {
        case .custom(let date):
            return Text("\(date)")
        case .tonight:
            return Text("Tonight")
        case .tomorrow:
            return Text("Tomorrow")
        }
    }
}

struct ContentView: View {
    @State private var selection: Time = .custom(Date.now.addingTimeInterval(24*3600*10))

    var body: some View {
        VStack {
            TimePicker(selection: $selection)
            Button("Reset") {
                selection = .custom(Date.now)
            }
            TimeView(time: selection)
                .font(.largeTitle)
        }
        .padding()
        .dynamicTypeSize(.xxxLarge)
        .environment(\.locale, .init(identifier: "de_DE"))
    }
}
```

02:17 This is one way to format a date, but we have very little control over it — we always get the complete, verbose description of the date. The special initializer of `Text` that takes a `Date` and a `Text.DateStyle` gives us some options to customize the style of the output. The style options, combined with the German locale, are:

- `.date` outputs the date: `7. Februar 2025`
- `.time` outputs the time: `13:18`
- `.offset` describes the offset between the date and the current time: `–9 Tage`
- `.relative` describes the difference relative to the current time: `9 Tg. 23 Std.`
- `.timer` displays an auto-updating timer counting down to (or up from) the date value: `239:59:50`.

03:46 These styles may cover some of the cases where we want to display a `Date` value, but if we want to have more control over the format, we can switch to one of two other APIs on `Text`. When we start typing the initializer of `Text`, the autocompletion options include one variant that takes a `FormatStyle` and one that takes a `Formatter`.

## Formatter

04:50 The initializer that takes a formatter as its second parameter, and it takes an `NSObject` as the subject, which already tells us these are the old formatters, as we know them from before SwiftUI. They offer a lot of freedom, but that freedom also comes with its downsides. For example, we can pass in a `Date` value as the subject and combine it with a `NumberFormatter`, and the compiler doesn't complain about the mismatch — we just don't get any text:

```swift
struct TimeView: View {
    let time: Time
    
    var body: some View {
        switch time {
        case .custom(let date):
            return Text(date, formatter: NumberFormatter()) // no output
        case .tonight:
            return Text("Tonight")
        case .tomorrow:
            return Text("Tomorrow")
        }
    }
}
```

05:28 It makes sense that no output can be generated, because we have to provide a `DateFormatter` to format a `Date`. Before passing the formatter in, we have to configure it with a date and/or time style:

```swift
struct TimeView: View {
    let time: Time
    
    var body: some View {
        switch time {
        case .custom(let date):
            let f = DateFormatter()
            f.dateStyle = .long
            return Text(date, formatter: f)
        case .tonight:
            return Text("Tonight")
        case .tomorrow:
            return Text("Tomorrow")
        }
    }
}
```

## Format Style

05:59 As we saw with the number formatter, the API above isn't strongly typed, which means the compiler doesn't help use the API correctly. However, the initializer of `Text` that takes a format style is strongly typed. This makes it so we can use a `Date` with an appropriate date format, whereas combining a `Date` with the `.number` format would throw a compiler error:

```swift
struct TimeView: View {
    let time: Time
    
    var body: some View {
        switch time {
        case .custom(let date):
            return Text(date, format: .number) // error
        case .tonight:
            return Text("Tonight")
        case .tomorrow:
            return Text("Tomorrow")
        }
    }
}
```

06:37 The reason we get an error is that this initializer constrains the subject's type to match the generic input parameter of the format type:

```swift
@available(iOS 15.0, macOS 12.0, tvOS 15.0, watchOS 8.0, *)
extension Text {
    public init<F>(_ input: F.FormatInput, format: F) where F : FormatStyle, F.FormatInput : Equatable, F.FormatOutput == String
}
```

07:14 Interestingly, we can also see that the `Text` view wants the input to be `Equatable` as well and, more obviously, the format's output needs to be a string. The last constraint is there because the `FormatStyle` API can work for any type of input and any type of output, but the `Text` view requires a string output.

07:30 More interesting than the generic parameters is how we can use the `FormatStyle` API, because it lets us make all kinds of adjustments. We can simply tack on a modifier to get a specific component out of the date value, e.g. its era:

```swift
Text(date, format: .dateTime.era()) // "n. Chr.", or "AD"
```

08:36 So we can start out with the `.dateTime` format style to get the default style, but when we specify one or more components, only those are included in the output string. We can compose these modifiers to display the exact information we want:

```swift
Text(date, format: .dateTime.day().month()) // "7. Feb."
```

09:01 The order in which we write the modifiers doesn't matter:

```swift
Text(date, format: .dateTime.month().day().year()) // "7. Feb. 2025"
```

09:22 For the German locale, this outputs the day, then the month, then the year. But if we switch back to the system's default locale, the same format style now outputs the appropriate string for US English, i.e. "Feb 7, 2025".

09:50 Some of the modifiers take parameters to further specify how each component should be described. For the `month` modifier, we can choose from formats like `.abbreviated`, `.twoDigits`, or `.wide`:

```swift
Text(date, format: .dateTime.month(.twoDigits)) // "02"
```

10:18 What's so nice about this API is that we can piece together how it works just by looking at the autocompletion.

## Other Formats

11:10 In addition to the various date format styles — `.dateTime`, `.interval`, and `.iso8601` — there are also format styles for other types of values. Let's see how we can format a `Double`:

```swift
Text(Double.pi, format: .number) // "3,141593"
```

11:58 This renders the decimal point as a comma because our locale is set to German. If we switch to US English, a period is used:

```swift
Text(Double.pi, format: .number) // "3.141593"
    // ...
    .environment(\.locale, .init(identifier: "en_US"))
```

12:11 We can change the number of decimals by specifying the precision:

```swift
Text(Double.pi, format: .number.precision(.fractionLength(2))) // "3.14"
```

12:20 If our `Double` represents a fraction, we can easily format it like a percentage:

```swift
Text(Double.pi, format: .percent) // "314.159265%"
```

12:52 Let's try the `.url` format:

```swift
Text(URL(string: "https://www.objc.io?x=foo")!, format: .url) // "https://www.objc.io"
```

13:18 This prints the base part of the URL, but by modifying the format, we can further customize the output:

```swift
Text(URL(string: "https://www.objc.io?x=foo")!, format: .url.query(.always)) // "https://www.objc.io?x=foo"
Text(URL(string: "https://www.objc.io?x=foo")!, format: .url.scheme(.omitIfHTTPFamily)) // "www.objc.io"
```

13:53 There's also a `.byteCount` format style that can be used to format a number of bytes in a human-readable form:

```swift
Text(1024 as Int64, format: .byteCount(style: .file)) // "1 kB"
Text(1024 * 1024 + 2048 as Int64, format: .byteCount(style: .file)) // "1.1 MB"
```

All these format styles are locale-sensitive, which means we can configure them to output the information we want to display, and our international users will always see something that makes sense to them.

## Text Field with a Format Style

15:02 Not only can format styles be used to format values into strings, but we can also let them parse values from strings entered by users in a text field.

15:45 There's a special version of `TextField` that takes a format. We can add one of these text fields to our `TimePicker`:

```swift
struct TimePicker: View {
    @Binding var selection: Time
    @State private var date = Date()

    var body: some View {
        VStack {
            Toggle("Tonight", isOn: $selection.isTonight)
            Toggle("Tomorrow", isOn: $selection.isTomorrow)
            Toggle("Custom", isOn: $selection[custom: date])
            if case .custom = selection {
                TextField("Title", value: $date, format: .dateTime)

                DatePicker("Custom date", selection: $date)
                    .labelsHidden()
            }
        }
        // ...
    }
}
```

17:10 Now we can change the custom date just by typing into the text field. Once we commit our changes — by pressing the return key — the text field parses the text, and it discards invalid values.

19:01 The parser is quite forgiving, because it still recognizes the correct date if we remove some of the punctuation or if we add extra spaces.

19:23 We're using the `.dateTime` format style, but we can again modify it by selecting just the hour component:

```swift
TextField("Title", value: $date, format: .dateTime).hour()
```

19:42 It doesn't make much sense in our app, because now when we change the hour value in the text value, the custom date is set to that hour on January 1, 1970, because all the other components are set to zero. But there might be use cases where we do want to define only specific date components using a text field, and the `FormatStyle` API could come in handy then.

## Conforming to the Protocol

20:40 We wonder how far we can push the API. Since `FormatStyle` is a protocol, we should be able to write our own format styles. Next time, let's try to write a conformance to format our `Time` value — and maybe we can even conform to the `ParseableFormatStyle` so that we can put the format in a text field.
