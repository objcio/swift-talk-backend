00:06 Today we'll add lap times to our stopwatch. There are a couple of steps involved in adding laps: we'll first need to add the button that starts a new lap while the stopwatch is running. Then we'll need to store lap times in our model. And finally, we'll show a list of lap times in our app.

## Adding the Lap Button

00:32 Let's start with the lap button, which replaces the reset button if the stopwatch is running:

```swift
struct ContentView: View {
    @ObservedObject var stopwatch = Stopwatch()
    
    var body: some View {
        VStack {
            Text(stopwatch.total.formatted)
                .font(Font.system(size: 64, weight: .thin).monospacedDigit())
            HStack {
                if stopwatch.isRunning {
                    Button(action: { self.stopwatch.lap() }) {
                        Text("Lap")
                    }
                    .foregroundColor(.gray)
                } else {
                    Button(action: { self.stopwatch.reset() }) {
                        Text("Reset")
                    }
                    .foregroundColor(.gray)
                }
                Spacer()
                // ...
            }
            // ...
        }
    }
}

final class Stopwatch: ObservableObject {
    // ...
    func lap() {
        
    }
    // ...
}
```

01:10 We run the app, we start the stopwatch, and we verify that the lap button appears. It does, but something weird is going on with our layout because of how we implemented the circular buttons. 

01:28 We wrote the `equalSizes` modifier to give buttons the same size — large enough to fit around the largest button label. But this modifier only takes currently rendered buttons into account. Now that we're swapping out the "Reset" button for the "Lap" button, the size needed to fit the largest label becomes smaller, so both visible buttons shrink slightly.

01:59 What we really want is the buttons to have the size of the largest possible button, including the two that are currently invisible. So we need a way to render them all but still keep some invisible.

02:42 We wrap each button pair in a `ZStack` to place the buttons over each other, and instead of conditionally rendering the buttons, we change their opacity to show or hide the button:

```swift
struct ContentView: View {
    @ObservedObject var stopwatch = Stopwatch()
    
    var body: some View {
        VStack {
            Text(stopwatch.total.formatted)
                .font(Font.system(size: 64, weight: .thin).monospacedDigit())
            HStack {
                ZStack {
                    Button(action: { self.stopwatch.lap() }) {
                        Text("Lap")
                    }
                    .foregroundColor(.gray)
                    .opacity(stopwatch.isRunning ? 1 : 0)
                    Button(action: { self.stopwatch.reset() }) {
                        Text("Reset")
                    }
                    .foregroundColor(.gray)
                    .opacity(stopwatch.isRunning ? 0 : 1)
                }
                Spacer()
                ZStack {
                    Button(action: { self.stopwatch.stop() }) {
                        Text("Stop")
                    }
                    .foregroundColor(.red)
                    .opacity(stopwatch.isRunning ? 1 : 0)
                    Button(action: { self.stopwatch.start() }) {
                        Text("Start")
                    }
                    .foregroundColor(.green)
                    .opacity(stopwatch.isRunning ? 0 : 1)
                }
            }
            .padding(.horizontal)
            .equalSizes()
            .buttonStyle(CircleStyle())
        }
    }
}
```

03:53 Running the app, we can see that the buttons now keep the same (correct) size. 

04:17 It's easy to make a mistake with all these conditions and ones and zeros. To clean things up, we can write a helper method on `View` that sets the view's opacity based on a Boolean parameter:

```swift
extension View {
    func visible(_ v: Bool) -> some View {
        self.opacity(v ? 1 : 0)
    }
}
```

05:07 This makes our code read a bit more declaratively:

```swift
ZStack {
    Button(action: { self.stopwatch.lap() }) {
        Text("Lap")
    }
    .foregroundColor(.gray)
    .visible(stopwatch.isRunning)
    Button(action: { self.stopwatch.reset() }) {
        Text("Reset")
    }
    .foregroundColor(.gray)
    .visible(!stopwatch.isRunning)
}
```

05:33 We could even write a view that wraps the two buttons in a `ZStack` and toggles their visibility, but we're already happy with the current setup.

## Storing Laps

05:49 Next up is adding laps to our data struct. We don't need to know the absolute start and end times of a lap; we just want to know the total time for each lap. So we'll be storing the exact times that will eventually be made visible as a list of lap times:

```swift
struct StopwatchData {
    var absoluteStartTime: TimeInterval?
    var currentTime: TimeInterval = 0
    var additionalTime: TimeInterval = 0
    var laps: [TimeInterval] = []
    // ...
}
```

06:29 We add a mutating func, `lap`, that appends the current lap time. The first time this method is called, the lap time is equal to `totalTime`. But for each following lap, we have to subtract the previous lap's end time from the total time. For that, we need to know what the total time was when `lap` was last called, and we subtract this from `totalTime` when storing the current lap:

```swift
struct StopwatchData {
    var absoluteStartTime: TimeInterval?
    var currentTime: TimeInterval = 0
    var additionalTime: TimeInterval = 0
    var lastLapEnd: TimeInterval = 0
    var laps: [TimeInterval] = []
    
    // ...
    
    mutating func lap() {
        laps.append(totalTime - lastLapEnd)
        lastLapEnd = totalTime
    }
}
```

08:18 From the `Stopwatch` class, we call `lap` on the data struct, and we expose the data's lap times for the view:

```swift
final class Stopwatch: ObservableObject {
    @Published private var data = StopwatchData()
    private var timer: Timer?
    
    var total: TimeInterval {
        data.totalTime
    }
    
    var isRunning: Bool {
        data.absoluteStartTime != nil
    }
    
    var laps: [TimeInterval] { data.laps }
    
    // ...
    
    func lap() {
        data.lap()
    }
    
    // ...
}
```

08:45 We've been writing a lot of methods and properties twice on both the class and the struct. The benefit of keeping the business logic in the struct is that it makes it easier to test. Since the struct doesn't depend on a `Timer`, we can simply throw some time values at the struct and assert that the expected results come out.

09:31 On the other hand, if we were to write everything in the `Stopwatch` class directly, our code would be much more compact. But we still prefer separating the class and the struct, even though it's a little bit more work.

## Displaying Laps

09:46 Next, we'll add a `List` that shows the laps in reverse order, with the newest lap on top.

10:13 By enumerating the array of laps, we can make use of each lap's array offset for two things. We pass it to `List` as the list item identifier — `\.offset` is the key path into the tuple that `enumerated` returns — and we also use it to display the lap number in the interface:

```swift
List {
    ForEach(stopwatch.laps.enumerated().reversed(), id: \.offset) { value in
        HStack {
            Text("Lap \(value.offset)")
            Spacer()
            Text(value.element.formatted)
        }
    }
}
```

11:19 In the `List`, we use `HStack`s to place the lap's number and time, with a spacer in between, in a horizontal row.

11:53 When we start the stopwatch and press the lap button a few times, we see lap times get added to the list.

12:12 By using a monospaced font for the time labels, the digits are aligned better. And we increment the lap offsets by one to make the list of laps start with the number `1`:

```swift
List {
    ForEach(stopwatch.laps.enumerated().reversed(), id: \.offset) { value in
        HStack {
            Text("Lap \(value.offset + 1)")
            Spacer()
            Text(value.element.formatted)
                .font(Font.body.monospacedDigit())
        }
    }
}
```

## Current Lap

12:40 To follow the built-in stopwatch app, we should not only show the stored laps, but also add the currently running lap to the top of the list. We'll add the current lap to the laps array of the data struct. By implementing this piece of logic in the struct instead of in the `Stopwatch` class, we make it easily testable.

13:28 We make the laps array private and we add a computed property that returns the laps with the current lap appended to it, but only if the stopwatch has ever run. If it hasn't run yet — i.e. when `totalTime` is zero — we return an empty array:

```swift
struct StopwatchData {
    var absoluteStartTime: TimeInterval?
    var currentTime: TimeInterval = 0
    var additionalTime: TimeInterval = 0
    var lastLapEnd: TimeInterval = 0
    var _laps: [TimeInterval] = []
    
    var laps: [TimeInterval] {
        guard totalTime > 0 else { return [] }
        return _laps + [totalTime - lastLapEnd]
    }
    
    // ...
}
```

14:55 We already did the same calculation of the current lap time in the `lap` method, so we can pull this out into a property we can reuse in both places:

```swift
struct StopwatchData {
    // ...

    var laps: [TimeInterval] {
        guard totalTime > 0 else { return [] }
        return _laps + [currentLapTime]
    }
    
    var currentLapTime: TimeInterval {
        totalTime - lastLapEnd
    }

    // ...
    
    mutating func lap() {
        laps.append(currentLapTime)
        lastLapEnd = totalTime
    }
}
```

15:36 When we start the app, the lap list is empty at first. After starting the stopwatch, the lap list immediately shows the current time, which is the same as the total time, until we hit the lap button again.

## Shortest and Longest Laps

16:11 There's one piece the built-in stopwatch app has that's still missing from ours, and that is that the shortest and longest lap are highlighted in green and red, respectively.

16:22 To prepare these different ways of presentation, we define an enum with the three possible lap types:

```swift
enum LapType {
    case regular
    case shortest
    case longest
}
```

16:35 And we could compute each lap's type in the `laps` property, but it's more efficient to store the types in the private `_laps` array. We can store the types along with the previous lap times like this because we don't have to consider the current lap for finding the shortest and longest times.

17:08 So, each time we append a lap to the array, we compute the shortest and longest lap times, and we assign types to all laps:

```swift
struct StopwatchData {
    // ...
    var _laps: [(TimeInterval, LapType)] = []
    
    // ...
    
    mutating func lap() {
        let lapTimes = _laps.map { $0.0 } + [currentLapTime]
        if let shortest = lapTimes.min(), let longest = lapTimes.max(), shortest != longest {
            _laps = lapTimes.map { ($0, $0 == shortest ? .shortest : ($0 == longest ? .longest : .regular ))}
        } else {
            _laps = lapTimes.map { ($0, .regular) }
        }
        lastLapEnd = totalTime
    }
}
```

18:51 For the current lap that we append to the stored lap times, we always use the `.regular` type:

```swift
struct StopwatchData {
    // ...
    
    var laps: [(TimeInterval, LapType)] {
        guard totalTime > 0 else { return [] }
        return _laps + [(currentLapTime, .regular)]
    }
    
    // ...
}
```

19:36 We also update the type of the `laps` property on the `Stopwatch` class:

```swift
final class Stopwatch: ObservableObject {
    // ...
    var laps: [(TimeInterval, LapType)] { data.laps }
    // ...
}   
```

20:00 Now we have the information to highlight the shortest and longest laps in the UI. We assign the foreground color to the `HStack` so that both labels change color:

```swift
struct ContentView: View {
    @ObservedObject var stopwatch = Stopwatch()
    
    var body: some View {
        VStack {
            // ...
            List {
                ForEach(stopwatch.laps.enumerated().reversed(), id: \.offset) { value in
                    HStack {
                        Text("Lap \(value.offset + 1)")
                        Spacer()
                        Text(value.element.0.formatted)
                            .font(Font.body.monospacedDigit())
                    }.foregroundColor(value.element.1.color)
                }
            }
        }
    }
}
```

20:27 We define the color in an extension of `LapType`, which serves as a helper for our view only:

```swift
extension LapType {
    var color: Color {
        switch self {
        case .regular:
            return .black
        case .shortest:
            return .green
        case .longest:
            return .red
        }
    }
}
```

21:15 We aren't yet happy with the syntax we used — especially declarations like `value.element.0.formatted` — because it makes the code more difficult to read. This would improve if we were to introduce a `Lap` struct that combines a time interval and a lap type, but we will do that offscreen.
