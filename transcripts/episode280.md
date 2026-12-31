00:06 In the [previous episode](https://talk.objc.io/episodes/S01E279-large-scrolling-graph-part-2), we added a date picker to our large, scrolling graph. When we select a day in the date picker, the graph automatically scrolls to it. Today we want to turn this into a two-way binding: as we scroll the graph, the date picker's selection should be updated to the day in the center of the scroll view.

## Measuring the Scroll View

00:48 So we have to find out which day views are currently onscreen, and which of those views is closest to the center.

01:30 We want to use a helper method to measure the X coordinate of the center of the scroll view's frame and store this coordinate in a state variable:

```swift
struct ContentView: View {
    var model = Model.shared

    @State var date = Date()
    @State var scrollViewMidX: CGFloat?

    // ...

    var body: some View {
        VStack {
            ScrollView(.horizontal) {
                // ...
            }
            .measureMidX {
                scrollViewMidX = $0
            }
            // ...
        }
    }
}
```

02:20 In the `measureMidX` method on `View`, we overlay a geometry reader on the view, and we store the measured frame's `midX` in a preference. For this, we define a preference key that can store a `CGFloat?`, defaulting to `nil` because not every view will set this preference:

```swift
struct MidXKey: PreferenceKey {
    static var defaultValue: CGFloat? = nil
    static func reduce(value: inout CGFloat?, nextValue: () -> CGFloat?) {
        value = value ?? nextValue()
    }
}

extension View {
    func measureMidX(_ onChange: @escaping (CGFloat) -> ()) -> some View {
        overlay(GeometryReader { proxy in
            Color.clear.preference(key: MidXKey.self, value: proxy.frame(in: .global).midX)
        })
        // ...
    }
}
```

03:41 We then read the preference in an `onPreferenceChange` closure outside the overlay view. Here, we can force unwrap the preference value, because we know that we set it inside the overlay. We call the `onChange` closure with the unwrapped X coordinate:

```swift
extension View {
    func measureMidX(_ onChange: @escaping (CGFloat) -> ()) -> some View {
        overlay(GeometryReader { proxy in
            Color.clear.preference(key: MidXKey.self, value: proxy.frame(in: .global).midX)
        })
        .onPreferenceChange(MidXKey.self) {
            onChange($0!)
        }
    }
}
```

04:17 To test that this measurement works, we temporarily display `scrollViewMidX` in a text view:

```swift
struct ContentView: View {
    var model = Model.shared

    @State var date = Date()
    @State var scrollViewMidX: CGFloat?

    // ...

    var body: some View {
        VStack {
            ScrollView(.horizontal) {
                // ...
            }
            .measureMidX {
                scrollViewMidX = $0
            }
            DatePicker("Date", selection: $date, displayedComponents: [.date])
                .datePickerStyle(.graphical)
                .labelsHidden()
            Text("\(scrollViewMidX ?? -1)")
        }
    }
}
```

## Finding the Visible Days

04:36 Next, we want to find the middle X coordinate of each day view currently visible in the scroll view. We again use the preference system to collect these coordinates, but we need a different type of key this time — to find the date whose view is closest to the center, we need to store a dictionary of dates and coordinates:

```swift
struct DayMidXKey: PreferenceKey {
    static var defaultValue: [Date: CGFloat] = [:]
    // ...
}
```

06:12 The key's `reduce` method merges dictionaries from the various day views. The `merge` method wants us to handle duplicate keys, but there won't be any since each day view has a unique date, so it doesn't matter which of the two values we pick. We return the second value, just so that the compiler understands that the closure receives two parameters:

```swift
struct DayMidXKey: PreferenceKey {
    static var defaultValue: [Date: CGFloat] = [:]
    static func reduce(value: inout [Date : CGFloat], nextValue: () -> [Date : CGFloat]) {
        value.merge(nextValue(), uniquingKeysWith: { $1 })
    }
}
```

06:59 Now we can use `DayMidXKey` to store each day view's middle X coordinate. For this, we write a second overload of `measureMidX` — this one doesn't take an `onChange` closure, but instead, it takes the date to associate with the given coordinate:

```swift
extension View {
    func measureMidX(for date: Date) -> some View {
        overlay(GeometryReader { proxy in
            Color.clear.preference(key: DayMidXKey.self, value: [date: proxy.frame(in: .global).midX])
        })
    }

    func measureMidX(_ onChange: @escaping (CGFloat) -> ()) -> some View {
        // ...
    }
}
```

08:11 At the scroll view's level, we read the `DayMidXKey` preference value — i.e. a dictionary that maps dates to screen coordinates — and we store it in a state variable. To check if these values make sense, we display the dictionary's date keys, sorted chronologically, in a text view:

```swift
struct ContentView: View {
    // ...
    @State var visibleDays: [Date: CGFloat] = [:]

    var body: some View {
        VStack {
            ScrollView(.horizontal) {
                ScrollViewReader { proxy in
                    LazyHStack(spacing: 0) {
                        let zipped = daysWithNext
                        ForEach(zipped, id: \.0.id) { (day, nextDay) in
                            DayView(day: day, firstPointOfNextDay: nextDay?.values.first)
                                .frame(width: 300)
                                .border(day.startOfDay == centerMostDate ? Color.red : Color.blue))
                                .id(day.startOfDay)
                                .measureMidX(for: day.startOfDay)
                        }
                    }
                    // ...
                }
            }
            .measureMidX {
                scrollViewMidX = $0
            }
            .onPreferenceChange(DayMidXKey.self) { dict in
                visibleDays = dict
            }

            // ...

            let s = "\(visibleDays.keys.sorted())"
            Text(s)
        }
    }
}
```

10:12 It's looking good; what's listed are the three or four dates that are visible in the graph, and these dates are updated as we scroll.

## The Centermost Day

10:40 The date picker is bound to the `date` property, so by assigning one of the dates from the `visibleDays` dictionary to this property, we can update the date picker's selection. Let's first see what happens when we pick the earliest visible date:

```swift
// ...
.onPreferenceChange(DayMidXKey.self) { dict in
    visibleDays = dict
    date = visibleDays.keys.sorted().first!
}
// ...
```

11:08 Now the date picker is updated when we scroll the graph. But the graph also automatically scrolls back all the way to the left. This is a funny side effect of the date picker constantly being updated to the leftmost day and the date picker responding by scrolling that day to the center.

11:48 Instead of taking the first date, we should find the date of the day view closest to the center. In a computed property, we convert the X coordinates of `visibleDays` to distances to the center. We then sort the key-value pairs from shortest to longest distance, and we take the first pair's key, i.e. the date with the shortest distance to the center:

```swift
struct ContentView: View {
    var model = Model.shared

    @State var date = Date()
    @State var scrollViewMidX: CGFloat?
    @State var visibleDays: [Date: CGFloat] = [:]

    // ...

    var centerMostDate: Date? {
        guard let midX = scrollViewMidX else { return nil }
        return visibleDays
            .mapValues { abs($0 - midX) }
            .sorted(by: { $0.value < $1.value })
            .first?.key
    }

    var body: some View {
        VStack {
            ScrollView(.horizontal) {
                // ...
            }
            .measureMidX {
                scrollViewMidX = $0
            }
            .onPreferenceChange(DayMidXKey.self) { dict in
                visibleDays = dict
                if let d = centerMostDate {
                    date = d
                }
            }
            // ...
        }
    }
}
```

14:01 To make it clearer which day view is currently closest to the center, we highlight it with a red border:

```swift
// ...
ForEach(zipped, id: \.0.id) { (day, nextDay) in
    DayView(day: day, firstPointOfNextDay: nextDay?.values.first)
        .frame(width: 300)
        .border(day.startOfDay == centerMostDate ? Color.red : Color.blue))
        .id(day.startOfDay)
        .measureMidX(for: day.startOfDay)
}
// ...
```

## The Problem with Two-Way Bindings

15:00 The graph and the date picker are now kept in sync, but the scrolling stutters a bit. This is a tricky aspect of the two-way binding we constructed: when we scroll the graph, the `date` changes, which updates the date picker, which in turn also triggers an animated scroll to that date. These two scrolling animations interfere with each other.

16:00 We can try to prevent this in part by only programmatically scrolling to `date` if this value is different from `centerMostDate`:

```swift
// ...
.onChange(of: date, perform: { newValue in
    guard newValue != centerMostDate else { return }
    let dest = Calendar.current.startOfDay(date)
    withAnimation {
        proxy.scrollTo(dest, anchor: .center)
    }
})
// ...
```

16:37 Scrolling the graph now seems smoother. But we still have an issue with the other direction: when we select a day in the date picker, the graph scrolls to that date, and during this scroll animation, the date picker is automatically updated to each day that passes the center of the scroll view. This means that the date picker's selection jumps back to the old date, and to every date in between the old one and the newly selected one, until the scroll view arrives at its destination.

18:13 We can think of two possible solutions. We could either refrain from updating the date picker while the scroll view is scrolling, or we could suspend updates to the `date` property when we call `scrollTo`. But it's also kind of nice to see the scroll reflected in the date picker. And besides that, SwiftUI doesn't have a built-in mechanism for detecting when a scroll view ends scrolling, nor can we pass a completion callback to `scrollTo`.

## Better Styling

19:39 Before we finish, we want to improve the graph's look. Instead of a red border, we can highlight the central day with a different background color:

```swift
// ...
DayView(day: day, firstPointOfNextDay: nextDay?.values.first)
    .frame(width: 300)
    .background(Color.primary.opacity(day.startOfDay == centerMostDate ? 0.05 : 0))
    .id(day.startOfDay)
    .measureMidX(for: day.startOfDay)
// ...
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/280-1.png)

20:21 It'd also be nice to have vertical lines to separate the days. We can add a line to each `DayView` for this — we add an overlay to the outermost `VStack`, which contains a one-point-wide gray color view that's aligned to the leading edge. We also add some padding to the leading side of the date label to push it away from the separator line:

```swift
struct DayView: View {
    var day: Day
    var firstPointOfNextDay: DataPoint?

    var pointsWithNext: [(DataPoint, DataPoint)] {
        // ...
    }

    var body: some View {
        VStack(alignment: .leading) {
            GeometryReader { proxy in
                ZStack(alignment: .topLeading) {
                    ForEach(pointsWithNext, id: \.0.id) { (value, next) in
                        Line(from: value.point(in: day), to: next.point(in: day))
                            .stroke(lineWidth: 1)
                    }
                    ForEach(day.values) { dataPoint in
                        let point = dataPoint.point(in: day)
                        Circle()
                            .frame(width: 5, height: 5)
                            .offset(x: -2.5, y: -2.5)
                            .offset(x: point.x * proxy.size.width, y: point.y * proxy.size.height)
                    }
                }
            }
            Text(day.startOfDay, style: .date)
                .padding(.leading)
        }
        .overlay(Color.gray.frame(width: 1), alignment: .leading)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/280-2.png)

22:02 We'll leave it as an exercise for the viewer to create a custom shape for these separator lines. Depending on the available width, each day view could then be divided into one-hour slices or six-hour slices by drawing 24 lines or 4 lines.
