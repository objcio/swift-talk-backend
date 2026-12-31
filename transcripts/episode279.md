00:06 Today we'll continue working on our large scrolling graph. The first thing we need to do is draw the missing lines between days. Later, we'll look at scrolling the graph programmatically.

## Connecting the Days

00:26 We want to draw a line from the last point of one day to the first point of the next day. We add a property to `DayView` so that we can pass the next point to it. This property is an optional `DataPoint?` because there might not be a next day:

```swift
struct DayView: View {
    var day: Day
    var firstPointOfNextDay: DataPoint?

    // ...
}
```

00:46 When drawing a line, we calculate each point's horizontal position within the day view by looking at its date in relation to the day's `startOfDay`. Doing this for `firstPointOfNextDay` — i.e. finding its offset from the current day's start — gives us the point's position outside the day view's frame, which is exactly what we need. So, all we have to do is add the point to the `zipped` array:

```swift
// ...
let zipped = Array(zip(day.values, day.values.dropFirst()))
zipped.append((day.values.last!, firstPointOfNextDay))
ForEach(pointsWithNext, id: \.0.id) { (value, next) in
    Line(from: value.point(in: day), to: next.point(in: day))
        .stroke(lineWidth: 1)
}
// ...
```

01:28 But SwiftUI doesn't let us `append` to the array directly in the view builder, so we need to pull this out into a computed property. This also gives us the opportunity to guard against the `day.values` array being empty by safely unwrapping the `last` element:

```swift
struct DayView: View {
    var day: Day
    var firstPointOfNextDay: DataPoint?

    var pointsWithNext: [(DataPoint, DataPoint)] {
        var zipped = Array(zip(day.values, day.values.dropFirst()))
        if let l = day.values.last, let f = firstPointOfNextDay {
            zipped.append((l, f))
        }
        return zipped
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
        }
    }
}
```

02:52 We add a method to the model for getting the first point after a given day, and we call it from `ContentView`, where we pass the result to each `DayView`:

```swift
final class Model {
    var days: [Day] = []
    
    // ...
    
    func firstPointOfNextDay(_ day: Day) -> DataPoint? {
        guard let ix = days.firstIndex(where: { $0.id == day.id }), ix + 1 < days.endIndex else {
            return nil
        }
        
        return days[ix+1].values.first
    }
}
```

```swift
struct ContentView: View {
    var model = Model.shared

    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: 0) {
                ForEach(model.days) { day in
                    DayView(day: day, firstPointOfNextDay: model.firstPointOfNextDay(day))
                        .frame(width: 300)
                        .border(Color.blue)
                }
            }
        }
    }
}
```

04:27 Now lines are drawn across day boundaries:

![](https://d2sazdeahkz1yk.cloudfront.net/images/279-1.png)

## Scrolling to the End

04:48 Next, we want to automatically scroll the graph to the last day when the app launches so that the most recent data is immediately visible.

05:20 We can tell a scroll view where to scroll by using a `ScrollViewReader`, whose content view builder receives a `ScrollViewProxy`. This proxy exposes a `scrollTo` method that can be called with the identifier of a child view of the scroll view. For the identifier of each day view, we use its day's `startOfDay` value:

```swift
struct ContentView: View {
    var model = Model.shared

    var body: some View {
        ScrollView(.horizontal) {
            ScrollViewReader { proxy in
                LazyHStack(spacing: 0) {
                    ForEach(model.days) { day in
                        DayView(day: day, firstPointOfNextDay: model.firstPointOfNextDay(day))
                            .frame(width: 300)
                            .border(Color.blue)
                            .id(day.startOfDay)
                    }
                }
            }
        }
    }
}
```

06:03 Then, we call `scrollTo`, specifying the last day's `startOfDay` in an `onAppear` block on the `LazyHStack`, which is inside the scroll view reader. Besides the view identifier, we specify a `.center` anchor to scroll the identified view to the center of the scroll view:

```swift
struct ContentView: View {
    var model = Model.shared

    var body: some View {
        ScrollView(.horizontal) {
            ScrollViewReader { proxy in
                LazyHStack(spacing: 0) {
                    // ...
                }
                .onAppear {
                    proxy.scrollTo(model.days.last?.startOfDay, anchor: .center)
                }
            }
        }
    }
}
```

07:03 The graph now shows up automatically scrolled to the end, but it takes a long time to launch the app. This is because, to scroll to the last day view, the `ForEach` loops through all the days. We can see this by adding a print statement to the `ForEach`:

```swift
struct ContentView: View {
    var model = Model.shared

    var body: some View {
        ScrollView(.horizontal) {
            ScrollViewReader { proxy in
                LazyHStack(spacing: 0) {
                    ForEach(model.days) { day in
                        let _ = print(day.startOfDay)
                        DayView(day: day, firstPointOfNextDay: model.firstPointOfNextDay(day))
                            .frame(width: 300)
                            .border(Color.blue)
                            .id(day.startOfDay)
                    }
                }
                .onAppear {
//                    proxy.scrollTo(model.days.last?.startOfDay, anchor: .center)
                }
            }
        }
    }
}
```

08:00 Without the `scrollTo` call, just the first three days are printed, demonstrating that the `ForEach` is executed lazily. By making the scroll view scroll to the end, SwiftUI needs to initialize `DayView`s for all days. This shouldn't necessarily be a problem, because view structs are lightweight, but our call to `firstIndex` increases the complexity of initializing a `DayView` to O(n).

08:42 Instead of looking up the first point of the next day for each day individually, it's better to do this all at once by zipping pairs of days:

```swift
struct ContentView: View {
    var model = Model.shared

    var body: some View {
        ScrollView(.horizontal) {
            ScrollViewReader { proxy in
                LazyHStack(spacing: 0) {
                    let zipped = Array(zip(model.days, model.days.dropFirst()))
                    ForEach(zipped, id: \.0.id) { (day, nextDay) in
                        DayView(day: day, firstPointOfNextDay: nextDay.values.first)
                            .frame(width: 300)
                            .border(Color.blue)
                            .id(day.startOfDay)
                    }
                }
                .onAppear {
                    proxy.scrollTo(model.days.last?.startOfDay, anchor: .center)
                }
            }
        }
    }
}
```

10:13 Now the app launches instantly, but the graph is no longer scrolled to the last day. The problem is we're not adding the last day to the scroll view — since we're creating tuples of non-optional days, the last tuple contains the last two days, but there's no tuple that has the last day as its first element. Therefore, the scroll view can't find a view with the given identifier. To fix this, we have to both create tuples whose second element is optional and include a tuple of the last day and a `nil`:

```swift
struct ContentView: View {
    var model = Model.shared

    var daysWithNext: [(Day, Day?)] {
        var zipped: [(Day, Day?)] = Array(zip(model.days, model.days.dropFirst()))
        if let last = model.days.last {
            zipped.append((last, nil))
        }
        return zipped
    }

    var body: some View {
        ScrollView(.horizontal) {
            ScrollViewReader { proxy in
                LazyHStack(spacing: 0) {
                    ForEach(daysWithNext, id: \.0.id) { (day, nextDay) in
                        DayView(day: day, firstPointOfNextDay: nextDay?.values.first)
                            .frame(width: 300)
                            .border(Color.blue)
                            .id(day.startOfDay)
                    }
                }
                .onAppear {
                    proxy.scrollTo(model.days.last?.startOfDay, anchor: .center)
                }
            }
        }
    }
}
```

12:24 Now everything works smoothly.

## Adding a Day Picker

12:47 Finally, we want to add a day picker so that we can scroll to a day by selecting it:

```swift
struct ContentView: View {
    var model = Model.shared

    @State var date = Date()

    // ...

    var body: some View {
        VStack {
            ScrollView(.horizontal) {
                // ...
            }
            DatePicker("Date", selection: $date, displayedComponents: [.date])
                .datePickerStyle(.graphical)
                .labelsHidden()
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/279-2.png)

14:02 When we click on a date in the picker, we want the scroll view to scroll to that day. We can do this by observing the `date` property with `onChange(of:perform:)`:

```swift
struct ContentView: View {
    var model = Model.shared

    @State var date = Date()

    // ...

    var body: some View {
        VStack {
            ScrollView(.horizontal) {
                ScrollViewReader { proxy in
                    LazyHStack(spacing: 0) {
                        // ...
                    }
                    .onAppear {
                        proxy.scrollTo(model.days.last?.startOfDay, anchor: .center)
                    }
                    .onChange(of: date, perform: { newValue in
                        proxy.scrollTo(newValue, anchor: .center)
                    })
                }
            }
            DatePicker("Date", selection: $date, displayedComponents: [.date])
                .datePickerStyle(.graphical)
                .labelsHidden()
        }
    }
}
```

14:39 Nothing happens when we select a date in the picker, because the time of the returned date value isn't equal to zero. We have to explicitly use the start of the selected date using the same `startOfDay` helper we use in our model:

```swift
.onChange(of: date, perform: { newValue in
    let dest = Calendar.current.startOfDay(date)
    proxy.scrollTo(dest, anchor: .center)
})
```

15:31 As a final touch, we wrap the `scrollTo` call in a `withAnimation` block so that the programmatic scroll to the selected date is animated:

```swift
.onChange(of: date, perform: { newValue in
    let dest = Calendar.current.startOfDay(date)
    withAnimation {
        proxy.scrollTo(dest, anchor: .center)
    }
})
```

15:54 It'd be nice to also look at doing this in the other direction: as we scroll through the graph, the date should be selected in the picker. This requires a bit more work, so let's look at it next time.
