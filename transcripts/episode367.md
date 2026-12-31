00:06 Last time, we started to reimplement the keyframe animation APIs by creating a linear keyframe and a keyframe track. We also have some basic tests in place to check that we're correctly interpolating values — even though that isn't very complicated for linear keyframes. What we're still missing is a keyframe timeline that can then contain multiple tracks and that can give us the values from those tracks at a specific time. This will allow us to animate multiple properties of a structure at once.

## Timeline

00:47 We write a struct called `MyKeyframeTimeline`. This is generic over the type of structure it's animating, `Root`, and it contains an array of `MyKeyframeTrack`s. The track type is defined with a `Root` parameter and a `Value` parameter. The issue is that we'll have a different `Value` type for each track. Last time, we worked with a `ShakeData` structure, and we animated its two properties, which were of type `CGFloat` for the offset and type `Angle` for the rotation. To store an array of tracks, we need to somehow erase the `Value` types of these tracks. Swift's new functionality for protocols with primary associated types can help out with this:

```swift
struct MyKeyframeTimeline<Root> {
    var tracks: [any MyKeyframeTracks<Root>]
}
```

02:12 We define the protocol with an associated type for the `Root` parameter:

```swift
protocol MyKeyframeTracks<Root> {
    associatedtype Root
}
```

02:36 Our keyframe timeline also needs a method to request a value at a certain time. Instead of the `Value` type, this method will operate on the `Root` type. And since this method needs to forward the call to each of the tracks, the protocol must include the method as well:

```swift
protocol MyKeyframeTracks<Root> {
    associatedtype Root

    func value(at time: TimeInterval, modify initial: inout Root)
}
```

03:10 Now we can let each track update the root structure:

```swift
struct MyKeyframeTimeline<Root> {
    var tracks: [any MyKeyframeTracks<Root>]

    func value(at time: TimeInterval, initialValue: Root) -> Root {
        var result = initialValue
        for track in tracks {
            result = track.value(at: time, initialValue: result)
        }
        return result
    }
}
```

04:00 Each track takes the initial root value, and it modifies only the part that it cares about. With that in mind, it's strange that the method to do this is called `value`, because instead of returning the specific value it interpolates, the track returns the whole root structure. To improve the API, we could consider passing in the result as an `inout` parameter and letting the track use its key path to modify the result — but let's first finish and test the implementation.

04:44 We replace the `testTrack` test with `testTimeline`:

```swift
final class KeyframeReimplementationTests: XCTestCase {
    func testTimeline() throws {
        let timeline = MyKeyframeTimeline<CGFloat>(tracks: [
            MyKeyframeTrack(keyPath: \.self, keyframes: [
                MyLinearKeyframe(to: 100, duration: 1),
                MyLinearKeyframe(to: 150, duration: 1)
            ])
        ])
        XCTAssertEqual(timeline.value(at: 0.5, initialValue: 0), 50)
        XCTAssertEqual(timeline.value(at: 1.5, initialValue: 0), 125)
        XCTAssertEqual(timeline.value(at: 3, initialValue: 0), 150)
    }
}
```

05:31 This test passes, so we can start working on making the timeline work on a struct with two properties and animating those properties separately.

## Interpolating Multiple Properties

05:55 Let's create the same struct as last time, `ShakeData`:

```swift
struct ShakeData {
    var offset: CGFloat = 0
    var rotation: Angle = .zero
}
```

06:34 We want to pass an initial value into the timeline struct, so we add it as a property, and we remove the `initialValue` parameter from the `value(at:)` method:

```swift
struct MyKeyframeTimeline<Root> {
    var initialValue: Root
    var tracks: [any MyKeyframeTracks<Root>]

    func value(at time: TimeInterval) -> Root {
        var result = initialValue
        for track in tracks {
            result = track.value(at: time, initialValue: result)
        }
        return result
    }
}
````

07:13 In the test, we can now define an initial value when we construct the timeline. This also allows us to omit the generic `Root` parameter, because it can be inferred from the initial value:

```swift
let timeline = MyKeyframeTimeline(initialValue: ShakeData(), tracks: [
    // ...
])
```

07:41 We change the first track's key path to `\.offset`, and we add a second track to animate the `rotation` property:

```swift
let timeline = MyKeyframeTimeline(initialValue: ShakeData(), tracks: [
    MyKeyframeTrack(keyPath: \.offset, keyframes: [
        MyLinearKeyframe(to: 100, duration: 1),
        MyLinearKeyframe(to: 150, duration: 1)
    ]),
    MyKeyframeTrack(keyPath: \.rotation, keyframes: [
        MyLinearKeyframe(to: Angle.degrees(10), duration: 0.5),
        MyLinearKeyframe(to: Angle.degrees(50), duration: 1)
    ])
])
```

09:07 The compiler isn't happy yet because the `value` method of `MyKeyframeTrack` should be updating a `Root` instead of a `Value`. We use an `inout` parameter to modify the root with the value we get from the old `value` method. And to mutate the root, we need the key path to be writable:

```swift
struct MyKeyframeTrack<Root, Value: Animatable>: MyKeyframeTracks {
    var keyPath: WritableKeyPath<Root, Value>
    var keyframes: [MyLinearKeyframe<Value>]

    func value(at time: TimeInterval, modify initial: inout Root) {
        initial[keyPath: keyPath] = value(at: time, initialValue: initial[keyPath: keyPath])
    }

    func value(at time: TimeInterval, initialValue: Value) -> Value {
        // ...
    }
}
```

11:07 We also need to add the new method's signature to the `MyKeyframeTracks` protocol, and we can remove the old `value` method as a requirement, because it's an implementation detail of the conforming type:

```swift
protocol MyKeyframeTracks<Root> {
    associatedtype Root

    func value(at time: TimeInterval, modify initial: inout Root)
}
```

11:56 In the timeline, we call the new `inout` method on each track:

```swift
struct MyKeyframeTimeline<Root> {
    var initialValue: Root
    var tracks: [any MyKeyframeTracks<Root>]

    func value(at time: TimeInterval) -> Root {
        var result = initialValue
        for track in tracks {
            track.value(at: time, modify: &result)
        }
        return result
    }
}
```

12:22 To finish the test, we need to update the assertions to use the new API — we remove the `initialValue` parameter, and we check the properties of the returned value:

```swift
func testTimeline() throws {
    let timeline = MyKeyframeTimeline(initialValue: ShakeData(), tracks: [
        MyKeyframeTrack(keyPath: \.offset, keyframes: [
            MyLinearKeyframe(to: 100, duration: 1),
            MyLinearKeyframe(to: 150, duration: 1)
        ]),
        MyKeyframeTrack(keyPath: \.rotation, keyframes: [
            MyLinearKeyframe(to: Angle.degrees(10), duration: 0.5),
            MyLinearKeyframe(to: Angle.degrees(50), duration: 1)
        ])
    ])
    XCTAssertEqual(timeline.value(at: 0.5).offset, 50)
    XCTAssertEqual(timeline.value(at: 1.5).offset, 125)
    XCTAssertEqual(timeline.value(at: 3).offset, 150)
}
```

13:09 We can also check the `rotation` property at some specific time intervals:

```swift
func testTimeline() throws {
    // ...
    XCTAssertEqual(timeline.value(at: 0.25).rotation.degrees, 5)
    XCTAssertEqual(timeline.value(at: 1).rotation.degrees, 30)
    XCTAssertEqual(timeline.value(at: 3).rotation.degrees, 50)
}
```

14:21 Some of the assertions fail because of a rounding problem, which is caused by the fact that `Angle` internally stores the angle in radians, rather than degrees. We work around this by passing along an `accuracy` that's larger than the rounding difference:

```swift
func testTimeline() throws {
    // ...
    XCTAssertEqual(timeline.value(at: 0.25).rotation.degrees, 5, accuracy: 0.01)
    XCTAssertEqual(timeline.value(at: 1).rotation.degrees, 30, accuracy: 0.01)
    XCTAssertEqual(timeline.value(at: 3).rotation.degrees, 50, accuracy: 0.01)
}
```

15:23 Now the test succeeds. Next, we want to create a protocol for keyframe types so that we can add various keyframe types to our track.

## Move Keyframe

15:36 We can start by implementing our own version of the `MoveKeyframe` type. This is the simplest possible keyframe type, because it jumps directly to its assigned value without interpolating it:

```swift
struct MyMoveKeyframe<Value: Animatable> {
    var to: Value
    var duration: TimeInterval

    func interpolate(from: Value, time: TimeInterval) -> Value {
        to
    }
}
```

16:14 If we try to add a `MyMoveKeyframe` to the first track, it doesn't compile because the keyframe track has defined the `keyframes` property as an array of linear keyframes: 

```swift
func testTimeline() throws {
    let timeline = MyKeyframeTimeline(initialValue: ShakeData(), tracks: [
        MyKeyframeTrack(keyPath: \.offset, keyframes: [
            MyLinearKeyframe(to: 100, duration: 1),
            MyLinearKeyframe(to: 150, duration: 1),
            MyMoveKeyframe(to: 200, duration: 1),
        ]),
        // ...
    ])
    // ...
}
```

16:47 We again define a protocol, `MyKeyframes`, to erase the keyframe type:

```swift
protocol MyKeyframes<Value> {
    associatedtype Value

    var duration: TimeInterval { get }
    var to: Value { get }

    func interpolate(from: Value, time: TimeInterval) -> Value
}
```

SwiftUI names these protocols differently: `MyKeyframeTracks` is called `Keyframes` in SwiftUI, perhaps because a track is a collection of keyframes. And SwiftUI's version of `MyKeyframes` is called `KeyframeTrackContent`.

17:43 In `MyKeyframeTrack`, we need to specify `any MyKeyframes<Value>` as the element type of the `keyframes` array (and the `any` keyword would go away if we'd implement a result builder for keyframes):

```swift
struct MyKeyframeTrack<Root, Value: Animatable>: MyKeyframeTracks {
    var keyPath: WritableKeyPath<Root, Value>
    var keyframes: [any MyKeyframes<Value>]

    // ...
}
```

18:23 Both keyframe types now conform to the protocol:

```swift
struct MyLinearKeyframe<Value: Animatable>: MyKeyframes {
    var to: Value
    var duration: TimeInterval

    func interpolate(from: Value, time: TimeInterval) -> Value {
        let progress = time/duration
        var result = from
        result.animatableData.interpolate(towards: to.animatableData, amount: progress)
        return result
    }
}

struct MyMoveKeyframe<Value: Animatable>: MyKeyframes {
    var to: Value
    var duration: TimeInterval

    func interpolate(from: Value, time: TimeInterval) -> Value {
        to
    }
}
```

18:49 We changed the last keyframe of the offset track, so we should also update our assertions to check that, after two seconds, the value stays at `200` indefinitely. After this, the test passes:

```swift
func testTimeline() throws {
    let timeline = MyKeyframeTimeline(initialValue: ShakeData(), tracks: [
        MyKeyframeTrack(keyPath: \.offset, keyframes: [
            MyLinearKeyframe(to: 100, duration: 1),
            MyLinearKeyframe(to: 150, duration: 1),
            MyMoveKeyframe(to: 200, duration: 1),
        ]),
        MyKeyframeTrack(keyPath: \.rotation, keyframes: [
            MyLinearKeyframe(to: Angle.degrees(10), duration: 0.5),
            MyLinearKeyframe(to: Angle.degrees(50), duration: 1)
        ])
    ])
    XCTAssertEqual(timeline.value(at: 0.5).offset, 50)
    XCTAssertEqual(timeline.value(at: 1.5).offset, 125)
    XCTAssertEqual(timeline.value(at: 3).offset, 200)
    XCTAssertEqual(timeline.value(at: 0.25).rotation.degrees, 5, accuracy: 0.01)
    XCTAssertEqual(timeline.value(at: 1).rotation.degrees, 30, accuracy: 0.01)
    XCTAssertEqual(timeline.value(at: 3).rotation.degrees, 50, accuracy: 0.01)
}
```

## Next Time

19:23 Next time, we'll take our timeline and see how we can integrate it with a `TimelineView` that renders in sync with the display link — 60 or 120 times per second. For each update, we call our timeline to get the interpolated values and then modify our view with them.
