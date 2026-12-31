00:06 Today, we have to do some vector math to calculate the initial velocity for the spring animation we started last week. 

When we drag the photo up and then release it, we see two arrows:

![](https://d2sazdeahkz1yk.cloudfront.net/images/313-1.png)

00:27 The blue arrow shows how far the photo has to move to animate back to the center. The orange arrow represents the final velocity of the drag gesture.

00:45 So, we already know the direction from the drag position to the target. We also have the velocity of the drag gesture as a vector, but the spring animation expects a velocity as a number that's relative to the distance and direction of the animation. 

For example, if the view will move 200 points to the right, and if our initial velocity is 100 points to the left, then we have to pass it in as `-0.5`. In other words, the velocity should be a normalized value in relation to the distance of the animation vector. So `0` means no velocity, and `1` means a velocity that's equal to the length of the vector per second.

## Vector Math

02:04 In the diagram below, point A is where we release the drag, and point B is the location the photo animates to. Therefore, the blue arrow represents the path of the animation. The orange arrow shows the velocity of the drag gesture at the moment we release:

![](https://d2sazdeahkz1yk.cloudfront.net/images/313-2.png)

02:52 For the spring animation, we need to find the green arrow, which is the projection of the drag velocity vector onto the animation vector:

![](https://d2sazdeahkz1yk.cloudfront.net/images/313-3.png)

03:19 We won't go too deep into the calculation of this projection, but we can get the length of the animation velocity vector by dividing the [dot product](https://en.wikipedia.org/wiki/Dot_product) of the blue and orange vectors by the length of the blue arrow. Then, we again divide the result by the length of the animation direction to get the normalized velocity for the spring animation:

![](https://d2sazdeahkz1yk.cloudfront.net/images/313-4.png)

## Computing Velocity

04:26 We can compute the initial velocity for the spring animation in a computed property on `DragState`. First, we check if we have a target, or actually, if `directionToTarget` is non-`nil`. If this property returns `nil`, we can also return `nil`. Otherwise, we continue by computing the dot product of the drag velocity and `directionToTarget` and then dividing that by the length of `directionToTarget`. We divide that length by the length of `directionToTarget` to get the normalized velocity:

```swift
struct DragState {
    var value: DragGesture.Value
    var detailPosition: CGPoint
    
    var velocity: CGSize = .zero
    
    var target: CGPoint?
    
    mutating func update(_ newValue: DragGesture.Value) {
        let interval = newValue.time.timeIntervalSince(value.time)
        velocity = (newValue.translation - value.translation) / interval
        value = newValue
    }
    
    var currentPosition: CGPoint {
        detailPosition + value.translation
    }
    
    var directionToTarget: CGPoint? {
        target.map { $0 - currentPosition }
    }
    
    var shouldClose: Bool {
        velocity.height > 0
    }
    
    var initialVelocity: CGFloat? {
        guard let d = directionToTarget else { return nil }
        let projectedVelocityLength = velocity.dot(d) / d.length
        let normalizedProjectedVelocity = projectedVelocityLength / d.length
        return normalizedProjectedVelocity
    }
}
```

07:05 In the drag gesture, we pass the computed velocity to the spring animation:

```swift
struct PhotosView: View {
    // ...
    
    @State private var gridCenters: [Int:CGPoint] = [:]
    @State private var detailCenter: CGPoint = .zero
    @State private var dragState: DragState?
    @State private var debug: DragState?
    
    var detailGesture: some Gesture {
        let tap = TapGesture().onEnded {
            detail = nil
        }
        let drag = DragGesture(coordinateSpace: .global).onChanged { value in
            if dragState == nil {
                dragState = DragState(value: value, detailPosition: detailCenter)
            } else {
                dragState!.update(value)
            }
        }.onEnded { value in
            guard var d = dragState else { return }
            d.target = d.shouldClose ? gridCenters[detail!]! : detailCenter
            debug = d
            withAnimation(.interpolatingSpring(mass: 1, stiffness: 200, damping: 100, initialVelocity: d.initialVelocity ?? 0).speed(slowAnimations ? 0.2 : 1)) {
                dragState = nil
                if d.shouldClose {
                    detail = nil
                }
            }
        }
        
        return drag.simultaneously(with: tap)
    }
    
    // ...
}
```

08:06 It's hard to gauge if the effect feels right by watching it on video, but when we slow down the animations and increase the mass parameter of the spring animation, we can clearly see that the photo continues to move away from its target for a little bit before turning around.

## Visualizing the Initial Velocity

09:43 The animation seems correct when we drag the detail photo around. But we can also add the initial velocity vector to the debug overlay to get a visual confirmation of the correctness of our calculations.

10:22 We add another line to the `DragState` view, and we make it start at the location of the drag gesture. For the line's end location, we multiply the computed initial velocity with the direction vector, and we add the resulting vector to the start location:

```swift
extension DragState: View {
    var body: some View {
        ZStack(alignment: .topLeading) {
            Line(start: value.location, end: value.location + velocity)
                .foregroundColor(.orange)
            if let d = directionToTarget {
                Line(start: value.location, end: value.location + d)
                    .foregroundColor(.blue)
                let initial = d * initialVelocity!
                Line(start: value.location, end: value.location + initial)
                    .foregroundColor(.green)
            }
        }
    }
}
```

12:06 When we drag the photo out of the center and then flick it to one side, we can see that the initial velocity vector is correctly calculated by projecting the drag velocity onto the animation direction, because the green and blue arrows are in one line, and we can draw a perpendicular line from the tip of the green arrow to the tip of the orange arrow:

![](https://d2sazdeahkz1yk.cloudfront.net/images/313-5.png)

13:16 It'd also be nice if we could pass a velocity vector to the spring animation API, because there's still a disconnect between the drag gesture's direction and the spring animation's direction. There are some third-party libraries that provide this behavior.

14:09 Next week, we'll clean up the mess that `PhotosView` has become — currently, our sample code consists of a single, massive view. We'll see how we can pull this view apart, and we'll determine which parts of the state need to be shared between the subviews.
