00:06 In this episode, the third of the stopwatch series, we'll add some actual functionality to the buttons we've already built.

00:24 One of our challenges is triggering view updates to show the running time, even though the user doesn't do anything after pressing the start button. We'll need another way to trigger a rerender every millisecond — or rather with every screen update, which is only 60 times a second.

00:58 So, after working on the UI for quite some time, we can now focus on some good old data model code again.

## Preparing the UI

01:17 Before we dive into the stopwatch logic, let's prepare a few things in our UI first. We add a spacer between the start and stop buttons, and we add some padding so that the buttons don't touch against the edge of the screen:

```swift
struct ContentView: View {
    var body: some View {
        HStack {
            Button(action: {}) {
                Text("Reset")
            }
            .foregroundColor(.red)
            Spacer()
            Button(action: {}) {
                Text("Start")
            }
            .foregroundColor(.green)
        }
        .padding(.horizontal)
        .equalSizes()
        .buttonStyle(CircleStyle())
    }
}
```

02:01 We also wrap the buttons in a `VStack`, and we add a label to show the running time above the buttons:

```swift
struct ContentView: View {
    var body: some View {
        VStack {
            Text("Time")
                .font(Font.system(size: 64, weight: .thin).monospacedDigit())
            HStack {
                Button(action: {}) {
                    Text("Reset")
                }
                .foregroundColor(.gray)
                Spacer()
                Button(action: {}) {
                    Text("Start")
                }
                .foregroundColor(.green)
            }
            .padding(.horizontal)
            .equalSizes()
            .buttonStyle(CircleStyle())
        }
    }
}
```

02:52 The time label uses a monospaced font — whose characters have equal widths — so that the digits don't move around when the time updates.

## The Model

03:03 Eventually we'll need an observable object that holds the model, but we start out by writing a struct, and we try to put as much of the model logic as possible in this struct, because this is easier to test.

03:43 The first piece of information we need to store is the absolute time at which the user starts the stopwatch. We store this as an optional `TimeInterval?`, which will be `nil` if the stopwatch hasn't been started, and non-`nil` if it is running. As a second property, we store the current time:

```swift
struct StopwatchData {
    var absoluteStartTime: TimeInterval?
    var currentTime: TimeInterval = 0
}
```

04:30 We add a computed property that returns the total time that the stopwatch has run. If the stopwatch hasn't been started — meaning the start time is `nil` — this property simply returns zero time:

```swift
struct StopwatchData {
    var absoluteStartTime: TimeInterval?
    var currentTime: TimeInterval = 0
    var additionalTime: TimeInterval = 0
    
    var totalTime: TimeInterval {
        guard let start = absoluteStartTime else { return 0 }
        return currentTime - start
    }
}
```

04:58 The start and current time properties hold absolute times, while the total time represents the relative time between the start time and the current time.

05:25 Next, we create a class that drives the `StopwatchData` struct. We make this class observable for SwiftUI by publishing the `data` property, meaning view updates can be triggered whenever the struct changes:

```swift
final class Stopwatch: ObservableObject {
    @Published private var data = StopwatchData()
}
```

06:09 We also add a `Timer`, along with `start` and `stop` methods that control the timer. We keep a reference to the timer in `Stopwatch`, so to prevent introducing a reference cycle, we make sure to pass `unowned self` to the timer's block:

```swift
final class Stopwatch: ObservableObject {
    @Published private var data = StopwatchData()
    private var timer: Timer?
    
    func start() {
        timer = Timer.scheduledTimer(withTimeInterval: 0.01, repeats: true, block: { [unowned self] timer in
            // todo
        })
    }
    
    func stop() {
        
    }
    
    deinit {
        stop()
    }
}
```

07:23 In the `stop` function, we invalidate and remove the timer:

```swift
final class Stopwatch: ObservableObject {
    @Published private var data = StopwatchData()
    private var timer: Timer?
    
    func start() {
        timer = Timer.scheduledTimer(withTimeInterval: 0.01, repeats: true, block: { [unowned self] timer in
            // todo
        })
    }
    
    func stop() {
        timer?.invalidate()
        timer = nil
    }
    
    deinit {
        stop()
    }
}
```

07:39 The moment the stopwatch gets started, we set the start time and current time on the data struct. Then, with each call from the timer, we update the current time stored in the data struct:

```swift
final class Stopwatch: ObservableObject {
    @Published private var data = StopwatchData()
    private var timer: Timer?
    
    func start() {
        timer = Timer.scheduledTimer(withTimeInterval: 0.01, repeats: true, block: { [unowned self] timer in
            self.data.currentTime = Date().timeIntervalSinceReferenceDate
        })
        self.data.currentTime = Date().timeIntervalSinceReferenceDate
        self.data.absoluteStartTime = self.data.currentTime
    }
    
    func stop() {
        timer?.invalidate()
        timer = nil
    }
    
    deinit {
        stop()
    }
}
```

09:37 With all that in place, we should be able to start the stopwatch and receive updates that can be used to render the running time. We add an instance of `Stopwatch` to our view, and we call `start` on the stopwatch from the start button's action:

```swift
struct ContentView: View {
    @ObservedObject var stopwatch = Stopwatch()
    
    var body: some View {
        VStack {
            Text("Time")
                .font(Font.system(size: 64, weight: .thin).monospacedDigit())
            HStack {
                Button(action: {}) {
                    Text("Reset")
                }
                .foregroundColor(.red)
                Spacer()
                Button(action: { self.stopwatch.start() }) {
                    Text("Start")
                }
                .foregroundColor(.green)
            }
            .padding(.horizontal)
            .equalSizes()
            .buttonStyle(CircleStyle())
        }
    }
}
```

10:31 Before we can see any results, we need to display the total time of the stopwatch. The data property of the `Stopwatch` class is private, so we need to expose the total time as a new property:

```swift
final class Stopwatch: ObservableObject {
    @Published private var data = StopwatchData()
    private var timer: Timer?
    
    var total: TimeInterval {
        data.totalTime
    }

    // ...
}
```

10:54 Now we can output the total time, and we just put the raw number in the label without yet worrying about the formatting:

```swift
struct ContentView: View {
    @ObservedObject var stopwatch = Stopwatch()
    
    var body: some View {
        VStack {
            Text("\(stopwatch.total)")
                .font(Font.system(size: 64, weight: .thin).monospacedDigit())
            // ...
        }
    }
}
```

11:17 We run the app, we start the stopwatch, and we see the running time. In order to make it possible to stop the stopwatch, we replace the start button with a stop button if the stopwatch is running:

```swift
struct ContentView: View {
    @ObservedObject var stopwatch = Stopwatch()
    
    var body: some View {
        VStack {
            Text(stopwatch.total.formatted)
                .font(Font.system(size: 64, weight: .thin).monospacedDigit())
            HStack {
                Button(action: {}) {
                    Text("Reset")
                }
                .foregroundColor(.gray)
                Spacer()
                if stopwatch.isRunning {
                    Button(action: { self.stopwatch.stop() }) {
                        Text("Stop")
                    }
                    .foregroundColor(.red)
                } else {
                    Button(action: { self.stopwatch.start() }) {
                        Text("Start")
                    }
                    .foregroundColor(.green)
                }
            }
            .padding(.horizontal)
            .equalSizes()
            .buttonStyle(CircleStyle())
        }
    }
}
```

12:15 This means we need to determine if the stopwatch is currently running, so we add a property that checks if the timer has been set:

```swift
final class Stopwatch: ObservableObject {
    @Published private var data = StopwatchData()
    private var timer: Timer?
    
    // ...
    
    var isRunning: Bool {
        timer != nil
    }
    
    func start() {
        timer = Timer.scheduledTimer(withTimeInterval: 0.01, repeats: true, block: { /*...*/ })
        // ...
    }
    
    func stop() {
        timer?.invalidate()
        timer = nil
    }

    // ...
}
```

12:55 When we tap the stop button, the stopwatch stops, but the start button doesn't reappear because the timer is not an observable property of `Stopwatch`. Instead of checking the presence of a timer, we had better check whether or not the stopwatch's start time has been set. That means we should also clear the `absoluteStartTime` property back to `nil` when the stopwatch is stopped:

```swift
final class Stopwatch: ObservableObject {
    @Published private var data = StopwatchData()
    private var timer: Timer?
    
    // ...
    
    var isRunning: Bool {
        data.absoluteStartTime != nil
    }
    
    // ...
    
    func stop() {
        timer?.invalidate()
        timer = nil
        data.absoluteStartTime = nil
    }
    
    // ...
}
```

14:06 This still isn't ideal because now the total time also gets reset to zero when we stop the stopwatch. It would be better if we could see how much time has already run after stopping and if the stopwatch will resume with that amount of time when we tell it to start again.

## Resuming the Stopwatch

14:24 `StopwatchData` should memorize the amount of time that has already passed at the point when we press stop. And when the stopwatch is later restarted, it needs to add this additional time to the running time. We add a property to the struct to store the additional time, and we also add `start` and `stop` methods, which implement the described logic:

```swift
struct StopwatchData {
    var absoluteStartTime: TimeInterval?
    var currentTime: TimeInterval = 0
    var additionalTime: TimeInterval = 0
    
    var totalTime: TimeInterval {
        guard let start = absoluteStartTime else { return additionalTime }
        return additionalTime + currentTime - start
    }
    
    mutating func start(at time: TimeInterval) {
        currentTime = time
        absoluteStartTime = time
    }
    
    mutating func stop() {
        additionalTime = totalTime
        absoluteStartTime = nil
    }
}

```

16:22 From the `Stopwatch` class, we now call `start` and `stop` on the data struct, passing in the current time:

```swift
final class Stopwatch: ObservableObject {
    @Published private var data = StopwatchData()
    // ...
    
    func start() {
        timer = Timer.scheduledTimer(withTimeInterval: 0.01, repeats: true, block: { [unowned self] timer in
            self.data.currentTime = Date().timeIntervalSinceReferenceDate
        })
        data.start(at: Date().timeIntervalSinceReferenceDate)
    }
    
    func stop() {
        timer?.invalidate()
        timer = nil
        data.stop()
    }
    
    // ...
}
```

17:21 Now when we press start and then press stop, the total time stays visible. And we can resume the stopwatch by pressing the start button again.

## Resetting

17:30 Next, let's make the reset button work. We can make use of the fact that we have a separate data struct to reset the entire app, because we can simply stop the timer and remove the current `StopwatchData` value and start from scratch with a new one:

```swift
final class Stopwatch: ObservableObject {
    @Published private var data = StopwatchData()
    // ...
    
    func reset() {
        stop()
        data = StopwatchData()
    }
    
    // ...
}
```

18:44 We call `reset` in the reset button's action:

```swift
Button(action: { self.stopwatch.reset() }) {
    Text("Reset")
}
.foregroundColor(.gray)
```

## Formatting

19:13 There is more logic to implement, such as keeping track of laps, but we should first think about properly formatting the displayed time.

19:25 And this is not at all straightforward. Time and numbers are represented differently around the world, so we shouldn't come up with a format ourselves. Instead, we should rely on the formatters provided by Apple. 

20:18 The built-in stopwatch app on iOS shows hours, minutes, and seconds if needed. If the running time is less than one hour, it only shows minutes and seconds. For now, we only show minutes and seconds, and we use a `DateComponentsFormatter` to turn the total time into a string:

```swift
extension TimeInterval {
    var formatted: String {
        let formatter = DateComponentsFormatter()
        formatter.allowedUnits = [.minute, .second]
        return formatter.string(from: self)!
    }
}
```

We force-unwrap the returned string, because we know that the formatting will work with the given input.

21:30 And we put this string in the view's time label:

```swift
Text(stopwatch.total.formatted)
    .font(Font.system(size: 64, weight: .thin).monospacedDigit())
```

21:46 It works, but we're only seeing whole seconds as an integer. By telling the formatter to pad the time with zeros, we get a more recognizable time format, e.g. "00:05" instead of "5":

```swift
extension TimeInterval {
    var formatted: String {
        let formatter = DateComponentsFormatter()
        formatter.allowedUnits = [.minute, .second]
        formatter.zeroFormattingBehavior = .pad
        return formatter.string(from: self)!
    }
}
```

## Showing Milliseconds

22:19 We also want to show milliseconds, but `DateComponentsFormatter` doesn't support this. Again, because of variations based on a user's locale, we don't want to manually append a decimal separator and some digits.

So we use a `NumberFormatter` — which we set up to output two fraction digits and no integer digits — to format the decimal separator and the milliseconds as a string that we can append to the above time string:

```swift
let numberFormatter = NumberFormatter()
numberFormatter.minimumFractionDigits = 2
numberFormatter.maximumFractionDigits = 2
numberFormatter.maximumIntegerDigits = 0
numberFormatter.alwaysShowsDecimalSeparator = true
```

24:59 We get the milliseconds of the time interval by taking the remainder after dividing by one, and we convert this fraction into an `NSNumber` in order to pass it to the number formatter:

```swift
extension TimeInterval {
    var formatted: String {
        let formatter = DateComponentsFormatter()
        formatter.allowedUnits = [.minute, .second]
        formatter.zeroFormattingBehavior = .pad
        let numberFormatter = NumberFormatter()
        numberFormatter.minimumFractionDigits = 2
        numberFormatter.maximumFractionDigits = 2
        numberFormatter.maximumIntegerDigits = 0
        numberFormatter.alwaysShowsDecimalSeparator = true
        let ms = self.truncatingRemainder(dividingBy: 1)
        return formatter.string(from: self)! + numberFormatter.string(from: NSNumber(value: ms))!
    }
}
```

25:22 The displayed time now looks like it does in the built-in stopwatch app. One thing we can improve is pulling out the formatters so that we're reusing the same instances instead of creating new formatters for each update:

```swift
let formatter: DateComponentsFormatter = {
    let f = DateComponentsFormatter()
    f.allowedUnits = [.minute, .second]
    f.zeroFormattingBehavior = .pad
    return f
}()
let numberFormatter: NumberFormatter = {
    let f = NumberFormatter()
    f.minimumFractionDigits = 2
    f.maximumFractionDigits = 2
    f.maximumIntegerDigits  = 0
    f.alwaysShowsDecimalSeparator = true
    return f
}()

extension TimeInterval {
    var formatted: String {
        let ms = self.truncatingRemainder(dividingBy: 1)
        return formatter.string(from: self)! + numberFormatter.string(from: NSNumber(value: ms))!
    }
}
```

27:05 Next week we'll continue with this, which includes working on adding the ability to count lap times.
