00:06 Last week, we looked at how to specify start and end velocities of cubic keyframes. But what's interesting in SwiftUI is that these velocities can be computed for us — if a linear keyframe is followed by a cubic keyframe, then the cubic keyframe takes the end velocity of the linear keyframe as its start velocity. And the same goes for the other way around: a cubic keyframe followed by a linear keyframe takes the linear keyframe's velocity as its end velocity.

00:47 Let's take a look at this in action by plotting a linear keyframe and a cubic keyframe in our graph:

```swift
struct ContentView: View {
    var body: some View {
        let t0 = KeyframeTimeline(initialValue: 0) {
            LinearKeyframe(100, duration: 1)
            CubicKeyframe(50, duration: 0.5)
        }
        let t1 = MyKeyframeTimeline(initialValue: 0, tracks: [
            MyKeyframeTrack(\.self, [
                MyLinearKeyframe(100, duration: 1),
                MyCubicKeyframe(50, duration: 0.5),
            ])
        ])
        Chart {
            // ...
        }
        .aspectRatio(1, contentMode: .fit)
        .padding()
    }
}
```

01:32 SwiftUI's curve — the blue line — overshoots the value of `100` a little bit because of the velocity of the linear keyframe:

![](https://d2sazdeahkz1yk.cloudfront.net/images/372-1.png)

01:56 Our curve takes on the same shape as SwiftUI's if we set our cubic keyframe's start velocity to `100`:

```swift
struct ContentView: View {
    var body: some View {
        let t0 = KeyframeTimeline(initialValue: 0) {
            LinearKeyframe(100, duration: 1)
            CubicKeyframe(50, duration: 0.5)
        }
        let t1 = MyKeyframeTimeline(initialValue: 0, tracks: [
            MyKeyframeTrack(\.self, [
                MyLinearKeyframe(100, duration: 1),
                MyCubicKeyframe(50, duration: 0.5, startVelocity: 100),
            ])
        ])
        Chart {
            // ...
        }
        .aspectRatio(1, contentMode: .fit)
        .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/372-2.png)

02:05 If we change the duration of the linear keyframe to 2 seconds, the keyframe's velocity becomes `100 / 2`, which means we need to adjust the cubic keyframe's start velocity to `50`.

02:33 When we add another linear keyframe after the cubic one, we can see that the cubic keyframe's curve in SwiftUI also adapts its end velocity to create a smooth line:

![](https://d2sazdeahkz1yk.cloudfront.net/images/372-3.png)

03:15 Judging from the interface files, it seems that SwiftUI resolves keyframe tracks into some other values that have more information. For example, we define a linear keyframe with only a `to` value, but SwiftUI possibly converts this into a linear keyframe with a `from` and a `to` value. And for a cubic keyframe, it probably sets the initial velocity either to zero (if there's no other keyframe before it), or to the velocity of a preceding linear keyframe, or to a velocity calculated by creating a curve through multiple cubic keyframes.

04:11 We need to build at least a simplified version of this resolving. We could do this in our timeline, because that's where we pass in an initial value, and we have the keyframes, so we should have everything we need to fill in the missing velocities.

## Resolving Keyframes

04:33 We add an initializer to `MyKeyframeTimeline` so that we have a place to resolve our keyframes once, and we reuse the results every time the `value(time:)` method is called. Inside the initializer, we map the `tracks` array to an array of resolved tracks, passing the initial value to each of the tracks:

```swift
struct MyKeyframeTimeline<Root> {
    var initialValue: Root
    var tracks: [any MyKeyframeTracks<Root>]

    init(initialValue: Root, tracks: [any MyKeyframeTracks<Root>]) {
        self.initialValue = initialValue
        self.tracks = tracks.map { $0.resolved(initialValue: initialValue) }
    }

    var duration: TimeInterval {
        tracks.map { $0.duration }.max() ?? 0
    }

    func value(time: TimeInterval) -> Root {
        var result = initialValue
        for track in tracks {
            track.value(at: time, modify: &result)
        }
        return result
    }
}
```

05:39 This means we need to write a `resolved` method for the track type. More specifically, we have to add the method to the protocol, because we use the protocol to erase the track's value type parameter:

```swift
protocol MyKeyframeTracks<Root> {
    associatedtype Root

    var duration: TimeInterval { get }

    func value(at time: TimeInterval, modify initial: inout Root)
    func resolved(initialValue: Root) -> Self
}
```

06:23 And then we extend `MyKeyframeTrack` to implement the `resolved` method. In the method, we create a mutable copy of the track, and we'll ultimately return this copy:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self


        return copy
    }
}
```

07:05 In the method's body, we loop over the indices of the track's `keyframes` array. By looping over the array's indices instead of its elements, we have a way both to look at the keyframes before and after the current one, and to modify the array element:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        for idx in copy.keyframes.indices {


        }
        return copy
    }
}
```

07:55 We try casting the keyframe at the current index to a `MyCubicKeyframe` so that we can modify it. If it's another type, we continue the iteration because we don't have to do anything with this keyframe:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else {
                continue
            }


        }
        return copy
    }
}
```

08:33 Now that we know we're looking at a cubic keyframe, we can check if its start velocity is set to a non-`nil` value, because if it's already specified, we don't want to do anything. The same goes for the end velocity:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil {


            }
            if k.endVelocity == nil {


            }
        }
        return copy
    }
}
```

09:14 If the start velocity is `nil`, and if the current index is larger than zero, we're going to look at the previous keyframe. This can be a move keyframe, a linear keyframe, or a cubic keyframe. If it's a move keyframe, the start velocity of the current keyframe would be zero, because move has zero velocity. Our implementation basically assumes a velocity of zero, so we can ignore move keyframes in this loop. We only need to consider the previous keyframe if it's linear or cubic:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil && idx > 0 {
                if let previous = copy.keyframes[idx-1] as? MyLinearKeyframe<Value> {

                }
                // todo cubic
            }
            if k.endVelocity == nil {

            }
        }
        return copy
    }
}
```

10:47 To resolve the end velocity, we have to check if the current keyframe is followed by a linear or cubic keyframe:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil && idx > 0 {
                if let previous = copy.keyframes[idx-1] as? MyLinearKeyframe<Value> {

                }
                // todo cubic
            }
            if k.endVelocity == nil && idx+1 < copy.keyframes.count {
                if let next = copy.keyframes[idx+1] as? MyLinearKeyframe<Value> {


                }
                // todo cubic
            }
            copy.keyframes[idx] = k
        }
        return copy
    }
}
```

## Connecting Linear and Cubic Keyframes

11:21 Now we need to fill in each of these branches. In the case where the previous keyframe is linear, we can calculate its end velocity by dividing the difference between its start and end values by its duration. The keyframe provides the `to` and `duration` values. We get the start value by taking the `to` of the preceding keyframe, if there is one, or by falling back to the initial value otherwise. To get the track's initial value, we need to subscript into the root value using the keyframe's key path:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        let initial = initialValue[keyPath: keyPath]
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil && idx > 0 {
                if let previous = copy.keyframes[idx-1] as? MyLinearKeyframe<Value> {
                    let previousFrom = idx-2 >= 0 ? copy.keyframes[idx-2].to : initial
                    let endVelocity = (previous.to-previousFrom)/previous.duration

                }
                // todo cubic
            }
            // ...
        }
        return copy
    }
}
```

13:26 To subtract values, we need to work with the `animatableData` of each value instead. But since we'll be doing more subtraction and division, it'd be easier to implement the `-` and `/` operators in an extension:

```swift
extension Animatable {
    static func -(lhs: Self, rhs: Self) -> Self {
        var copy = lhs
        copy.animatableData -= rhs.animatableData
        return copy
    }

    static func /(lhs: Self, rhs: Double) -> Self {
        var copy = lhs
        copy.animatableData.scale(by: 1/rhs)
        return copy
    }
}
```

14:55 Now that we have the end velocity of the previous keyframe, we can set it as the start velocity of the cubic keyframe. After that, we write the modified keyframe back to the `keyframes` array:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        let initial = initialValue[keyPath: keyPath]
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil && idx > 0 {
                if let previous = copy.keyframes[idx-1] as? MyLinearKeyframe<Value> {
                    let previousFrom = idx-2 >= 0 ? copy.keyframes[idx-2].to : initial
                    let endVelocity = (previous.to-previousFrom)/previous.duration
                    k.startVelocity = endVelocity
                }
                // todo cubic
            }
            // ...
            copy.keyframes[idx] = k
        }
        return copy
    }
}
```

15:33 If we go to our content view, we'll now see that at least part of our curve overlaps with SwiftUI's curve. And if we remove the last keyframe, the curves should be overlapping entirely:

![](https://d2sazdeahkz1yk.cloudfront.net/images/372-4.png)

16:02 Next, we can also set the end velocity of a cubic keyframe based on the velocity of a linear keyframe that comes after it. The linear keyframe's velocity is equal to its `to` values, minus the current keyframe's `to`, divided by the linear keyframe's duration:

```swift
extension MyKeyframeTrack {
    func resolved(initialValue: Root) -> MyKeyframeTrack<Root, Value> {
        var copy = self
        let initial = initialValue[keyPath: keyPath]
        for idx in copy.keyframes.indices {
            guard var k = copy.keyframes[idx] as? MyCubicKeyframe<Value> else { continue }
            if k.startVelocity == nil && idx > 0 {
                if let previous = copy.keyframes[idx-1] as? MyLinearKeyframe<Value> {
                    let previousFrom = idx-2 >= 0 ? copy.keyframes[idx-2].to : initial
                    let endVelocity = (previous.to-previousFrom)/previous.duration
                    k.startVelocity = endVelocity
                }
                // todo cubic
            }
            if k.endVelocity == nil && idx+1 < copy.keyframes.count {
                if let next = copy.keyframes[idx+1] as? MyLinearKeyframe<Value> {
                    let velocity = (next.to - k.to) / next.duration
                    k.endVelocity = velocity
                }
                // todo cubic
            }
            copy.keyframes[idx] = k
        }
        return copy
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/372-5.png)

## Next: Adjacent Cubic Keyframes

17:51 We've now adjusted the start and end velocities of a cubic keyframe based on its surrounding linear keyframes. The next step is a bit more complicated: creating a smooth curve through multiple adjacent cubic keyframes.

18:17 There are a hundred different ways to do this, and we're no experts on this at all, so we had to do a bit of research. One approach is to compute a higher-level Bézier curve that goes through all the points, but this can create very weird amplitudes.

18:40 The way this is done more often is by using a Catmull-Rom curve. The control points of each point in this curve are calculated from its two surrounding points. This always creates a smooth curve, because the end control point of one segment matches the start control point of the next segment. Let's try it out next time.
