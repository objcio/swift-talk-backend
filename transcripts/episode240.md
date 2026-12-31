00:06 In the previous episode, we found a way of using previews while working on a SwiftUI view: we separated the observation of the model data from the rendering of the view so that we could preview the UI with any data we want.

00:39 Today we want to use a similar technique to preview animations. We currently have a view showing three icons — one representing each of the permissions our app needs — and each icon can display a green badge with a checkmark to indicate a successful authorization from the user. We eventually want to animate this badge with two steps: first the green circle should scale up, and then the checkmark should be drawn.

01:22 Let's start by adding a simpler animation. Instead of using an if statement to conditionally add the badge to the view hierarchy, we can apply a scale effect to make the badge appear and disappear by scaling up and down:

```swift
struct Icon: View {
    var device: Permissions.Device
    var isAuthorized: Bool
    
    var body: some View {
        device.icon
            .overlay(Group {
                Circle()
                    .fill(Color.green)
                    .frame(width: 16, height: 16)
                    .overlay(Image(systemName: "checkmark")
                                 .font(.caption)
                                 .foregroundColor(.white)
                    )
                    .scaleEffect(isAuthorized ? 1 : 0)
                    .offset(x: 8, y: -8)
            }, alignment: .topTrailing)
    }
}
```

02:10 Then we need to somehow tell SwiftUI to animate the scale effect change. Since this mutation happens asynchronously in a callback from the system, we can't easily use a `withAnimation` block without changing our model. The alternative is to use an implicit animation:

```swift
struct Icon: View {
    var device: Permissions.Device
    var isAuthorized: Bool
    
    var body: some View {
        device.icon
            .overlay(Group {
                Circle()
                    .fill(Color.green)
                    .frame(width: 16, height: 16)
                    .overlay(Image(systemName: "checkmark")
                                 .font(.caption)
                                 .foregroundColor(.white)
                    )
                    .scaleEffect(isAuthorized ? 1 : 0)
                    .animation(.default)
                    .offset(x: 8, y: -8)
            }, alignment: .topTrailing)
    }
}
```

03:23 Now we can see the badge come up with an animation after we click the authorize button and then click OK in the system's dialog to grant the app access to the camera. But if we want to keep working on the animation, we'll need a faster and easier way to test the animation without having to launch the app and reset the permissions again and again.

## Previewing Animations

03:49 As a first step toward previewing our animation, we pull the green checkmark overlay out into a new view:

```swift
struct Icon: View {
    var device: Permissions.Device
    var isAuthorized: Bool
    
    var body: some View {
        device.icon
            .overlay(GreenCheckmark(enabled: isAuthorized))
    }
}

struct GreenCheckmark: View {
    var enabled: Bool
    
    var body: some View {
        Circle()
            .fill(Color.green)
            .frame(width: 16, height: 16)
            .overlay(Image(systemName: "checkmark")
                        .font(.caption)
                        .foregroundColor(.white)
            )
            .scaleEffect(enabled ? 1 : 0)
            .animation(.default)
            .offset(x: 8, y: -8)
    }
}
```

04:56 We move the checkmark and the icon views into a new file so that we can create a preview of just an `Icon`:

```swift
struct Icon_Preview: PreviewProvider {
    static var previews: some View {
        Icon(device: .camera, isAuthorized: true)
            .font(.largeTitle)
            .padding()
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/240-1.png)

06:45 Then we create a view that lets us interactively drive the animation using a tap gesture. We can make this view `fileprivate` because it'll only be used for the preview:

```swift
fileprivate struct InteractiveIcon: View {
    @State var isAuthorized: Bool = true
    var body: some View {
        Icon(device: .camera, isAuthorized: isAuthorized)
            .font(.largeTitle)
            .padding()
            .onTapGesture {
                isAuthorized.toggle()
            }
    }
}

struct Icon_Preview: PreviewProvider {
    static var previews: some View {
        InteractiveIcon()
    }
}
```

07:41 When we run this preview, a small window containing just a camera icon opens, and we can click the icon to toggle the green badge on and off to see the animation:

![](https://d2sazdeahkz1yk.cloudfront.net/images/240-2.png)

## More Complex Animation

08:15 The next step is to create a two-step animation. We can do this in various ways, and for our first approach, we'll write a custom animatable view modifier that splits the animation into two parts internally.

09:47 We restructure `GreenCheckmark` so that it becomes an `AnimatableModifier`. In the modifier's `body` method, we receive the icon image as the `content` parameter, and this is where we can modify it by giving it a badge overlay:

```swift
struct GreenCheckmark: AnimatableModifier {
    var enabled: Bool
    
    func body(content: Content) -> some View {
        content
            .overlay(checkmark, alignment: .topTrailing)
    }
    
    var checkmark: some View {
        Circle()
            .fill(Color.green)
            .frame(width: 16, height: 16)
            .overlay(Image(systemName: "checkmark")
                        .font(.caption)
                        .foregroundColor(.white)
            )
            .scaleEffect(enabled ? 1 : 0)
            .animation(.default)
            .offset(x: 8, y: -8)
    }
}
```

```swift
struct Icon: View {
    var device: Permissions.Device
    var isAuthorized: Bool
    
    var body: some View {
        device.icon
            .modifier(GreenCheckmark(enabled: isAuthorized))
    }
}
```

11:21 Now that we have an animatable modifier, we can implement its `animatableData` property as a `CGFloat`:

```swift
struct GreenCheckmark: AnimatableModifier {
    // ...
    
    var animatableData: CGFloat
    
    // ...
}
``` 

11:37 This value will be animated from `0` to `1`, and we can think of it as the progress on the animation's timeline. Based on this value, we compute the progress for each of the two components of the animation. 

12:25 The first step is scaling the circle, and we want this to happen in the first half of the timeline, so between `0` and `0.5` of the overall progress. To compute the progress of this step, we divide `animatableData` by `0.5`, and we cap the result so that it doesn't get larger than `1`:

```swift
struct GreenCheckmark: AnimatableModifier {
    // ...
    
    var animatableData: CGFloat
    
    var scaleProgress: CGFloat {
        min(1, animatableData / 0.5)
    }
    
    // ...
}
```

13:11 As the second step, we want to animate the checkmark shape between `0.4` and `1` of the overall progress:

```swift
struct GreenCheckmark: AnimatableModifier {
    // ...
    
    var animatableData: CGFloat
    
    var scaleProgress: CGFloat {
        min(1, animatableData / 0.5)
    }
    
    var shapeProgress: CGFloat {
        max(0, (animatableData - 0.4) / 0.6)
    }
    
    // ...
}
```

13:57 We replace the `enabled` property with an initializer that sets `animatableData` to `0` or `1` depending on the value of an `enabled` parameter:

```swift
struct GreenCheckmark: AnimatableModifier {
    init(enabled: Bool) {
        animatableData = enabled ? 1 : 0
    }
    
    var animatableData: CGFloat
    
    var scaleProgress: CGFloat {
        min(1, animatableData / 0.5)
    }
    
    var shapeProgress: CGFloat {
        max(0, (animatableData - 0.4) / 0.6)
    }

    // ...
}
```

14:33 And we pass `scaleProgress` to the circle's scale effect:

```swift
struct GreenCheckmark: AnimatableModifier {
    // ...
    
    var checkmark: some View {
        Circle()
            .fill(Color.green)
            .frame(width: 16, height: 16)
            .overlay(Image(systemName: "checkmark")
                        .font(.caption)
                        .foregroundColor(.white)
            )
            .scaleEffect(scaleProgress)
            .offset(x: 8, y: -8)
    }
}
```

14:57 If we use an animation of two seconds, we'll see that the scaling of the circle takes half that time — one second — followed by one second in which nothing happens because we still have to implement the checkmark animation:

```swift
struct Icon: View {
    var device: Permissions.Device
    var isAuthorized: Bool
    
    var body: some View {
        device.icon
            .modifier(GreenCheckmark(enabled: isAuthorized))
            .animation(.linear(duration: 2))
    }
}
```

## Checkmark Shape

15:52 For the second part of the animation, we'll create a custom checkmark shape. Shapes can be trimmed to a portion of their paths, and we can leverage this ability to animate the checkmark.

17:24 We create the shape's path by drawing a line from the middle of the left edge to a third of the bottom edge, and from there, drawing a line to the top-right corner:

```swift
struct Checkmark: Shape {
    func path(in rect: CGRect) -> Path {
        let thirdX = rect.minX + rect.width/3
        return Path { p in
            p.move(to: CGPoint(x: rect.minX, y: rect.midY))
            p.addLine(to: CGPoint(x: thirdX, y: rect.maxY))
            p.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/240-3.png)

19:22 We replace the old checkmark image with our new shape:

```swift
struct GreenCheckmark: AnimatableModifier {
    // ...
    
    var checkmark: some View {
        Circle()
            .fill(Color.green)
            .frame(width: 16, height: 16)
            .overlay(Checkmark()
                        .stroke(lineWidth: 2)
                        .foregroundColor(.white)
                        .padding(2)
            )
            .scaleEffect(scaleProgress)
            .offset(x: 8, y: -8)
    }
}
```

20:31 In the preview, we see that we need more padding to make the shape a little bit smaller inside the circle:

```swift
struct GreenCheckmark: AnimatableModifier {
    // ...
    
    var checkmark: some View {
        Circle()
            .fill(Color.green)
            .frame(width: 16, height: 16)
            .overlay(Checkmark()
                        .stroke(lineWidth: 2)
                        .foregroundColor(.white)
                        .padding(5)
            )
            .scaleEffect(scaleProgress)
            .offset(x: 8, y: -8)
    }
}
```

20:41 Finally, we trim the shape's path using the `shapeProgress` value to make it appear as if the checkmark's being drawn:

```swift
struct GreenCheckmark: AnimatableModifier {
    // ...
    
    var checkmark: some View {
        Circle()
            .fill(Color.green)
            .frame(width: 16, height: 16)
            .overlay(Checkmark()
                        .trim(from: 0, to: shapeProgress)
                        .stroke(lineWidth: 2)
                        .foregroundColor(.white)
                        .padding(2)
            )
            .scaleEffect(scaleProgress)
            .offset(x: 8, y: -8)
    }
}
```

21:33 What's nice about this implementation is that a single animation, driven by a Boolean value, plays. If we click faster than the animation plays out, it's interrupted and reversed to go back to the correct state. This would've been a lot more work to build in UIKit using `onCompletion` blocks.

## A Simpler Solution

22:02 The above implementation gives us complete control over our animation, but it also has its downsides. For one, it's hard to use a nonlinear animation curve. If we wanted the animations to ease in and out, we'd need to change the computation of the progress of both animation steps. 

23:00 But as it turns out, we can achieve the same result in a simpler way without computing progress values at all. Instead of using an animatable modifier, we can bring back the `enabled` property and apply an animation to the scale effect here while applying a `nil` animation to the rest of the view:

```swift
struct GreenCheckmark: AnimatableModifier {
    // ...
    
    var checkmark: some View {
        Circle()
            .fill(Color.green)
            .frame(width: 16, height: 16)
            .overlay(Checkmark()
                        .trim(from: 0, to: shapeProgress)
                        .stroke(lineWidth: 2)
                        .foregroundColor(.white)
                        .padding(2)
            )
            .animation(nil)
            .scaleEffect(scaleProgress)
            .animation(.easeInOut(duration: 1))
            .offset(x: 8, y: -8)
    }
}
```

23:37 By passing the `nil` animation to the rest of the view, the checkmark shape isn't affected by the animation of the first step. For the second step, we add another animation to the checkmark shape, and we give it a delay of one second:

```swift
struct GreenCheckmark: AnimatableModifier {
    // ...
    
    var checkmark: some View {
        Circle()
            .fill(Color.green)
            .frame(width: 16, height: 16)
            .overlay(Checkmark()
                        .trim(from: 0, to: shapeProgress)
                        .stroke(lineWidth: 2)
                        .animation(Animation.easeInOut(duration: 1)
                                    .delay(1))
                        .foregroundColor(.white)
                        .padding(2)
            )
            .animation(nil)
            .scaleEffect(scaleProgress)
            .animation(.easeInOut(duration: 1))
            .offset(x: 8, y: -8)
    }
}
```

25:00 We run the preview and we see the circle appear first, followed by the shape. This approach requires less code to achieve the same thing, and now we can use different animation curves for the two animations. The downside of using implicit animations is that we have less control over how the two steps are combined, and we have to make sure to coordinate the durations and delays assigned to each animation.
