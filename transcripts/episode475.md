00:06 Today we want to improve our `FormStyle` for the settings window. Before trying a different approach for the layout, we should first do some cleanup. We duplicated code for measuring different widths. We have a preference key with a `reduce` implementation that takes the maximum of section title widths, and we duplicated it so we could measure the maximum section width.

## Generalizing Code

00:42 We do want to keep those two measurements separated with different preference keys, but we can do that by tagging the key with a generic type parameter and then reusing the same key implementation. We could define something like `MaxWidth<KeyTag>`. In fact, it might make more sense to call it something like `MaxKey` instead of `MaxWidthKey`, since the abstraction doesn't really care which values are being compared:

```swift
struct Max<Tag>: PreferenceKey {
    static var defaultValue: CGFloat { 0 }
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = max(value, nextValue())
    }
}
```

01:04 Then we define `TitleKey` and `SectionKey` as empty enums, which can be used as tags:

```swift
enum TitleKey { }
enum SectionKey { }
```

01:16 We can now use `Max<TitleKey>` and `Max<SectionKey>` as preference keys. The reason for using these tags to keep the distinct types is that these values are propagated through the same view subtree.

01:39 We can also generalize the measurement helper to measure a maximum value for a given key. To specify the key, we need to pass in the type itself, using `.self` on the key type:

```swift
extension View {
    func measureMaxWidth<Key>(_ key: Key.Type) -> some View {
        overlay {
            GeometryReader { proxy in
                Color.clear.preference(key: Max<Key>.self, value: proxy.size.width)
            }
        }
    }
}
```

01:59 Another improvement we could make is to pass in a key path from `GeometryProxy` to `CGFloat`, specifying whether we want the max width, max height, or the maximum of some other value. This makes the helper more general:

```swift
extension View {
    func measure<Key>(_ key: Key.Type, max: KeyPath<GeometryProxy, CGFloat>) -> some View {
        overlay {
            GeometryReader { proxy in
                Color.clear.preference(key: Max<Key>.self, value: proxy[keyPath: max])
            }
        }
    }
}
```

02:49 In the form style, we now measure the widest section title by calling the helper with `Max<TitleKey>` and `\.size.width`. And for the maximum section width, we call it with `Max<SectionKey>` and (also `\.size.width`:

```swift
struct SettingsFormStyle: FormStyle {
    // ...

    func makeBody(configuration: Configuration) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Group(sections: configuration.content) { sections in
                ForEach(sections) { section in
                    HStack(alignment: .top) {
                        section.header
                            .measure(TitleKey.self, max: \.size.width)
                            .fixedSize()
                            .frame(width: maxTitleWidth)
                        VStack(alignment: .leading) {
                            section.content
                        }
                    }
                    .measure(SectionKey.self, max: \.size.width)
                    // ...
                }
            }
        }
        // ...
    }
}
```

03:27 Finally, we update the key types used in the `onPreferenceChange` calls:

```swift
struct SettingsFormStyle: FormStyle {
    @State private var maxTitleWidth: CGFloat = 0
    @State private var maxSectionWidth: CGFloat = 0

    func makeBody(configuration: Configuration) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            // ...
        }
        .onPreferenceChange(Max<TitleKey>.self) {
            maxTitleWidth = $0
        }
        .onPreferenceChange(Max<SectionKey>.self) {
            maxSectionWidth = $0
        }
    }
}
```

03:54 We could push this abstraction even further, but there's always a tradeoff, and highly abstract solutions can become harder to reason about. If we wanted to go deeper, it's interesting to note that preference keys effectively form a monoid, i.e. the combination of an identity value, which is zero in this case, and a way to combine two values. For now, sticking with a `Max` abstraction is more than good enough.

04:32 With that cleaned up, we can now try a completely different approach and throw away the preference keys entirely.

## Switching from Stacks to Grid

04:48 So far, we've built everything using `VStack` and `HStack`. That leads to complications when we want to align multiple stack view along a shared vertical line, which is why we needed custom alignment IDs. An alternative approach is to switch to `Grid`. We don't use it very often, but for this kind of layout, it should actually be a much better fit. Let's give that a try.

05:27 We can copy our form style and create an alternative `SettingsFormAlt`. The first thing we can do is remove all the measuring code, including the state variables. We can also remove the frame modifiers and the `onPreferenceChange` calls:

```swift
struct SettingsFormStyle: FormStyle {
    func makeBody(configuration: Configuration) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Group(sections: configuration.content) { sections in
                ForEach(sections) { section in
                    HStack(alignment: .top) {
                        section.header
                        VStack(alignment: .leading) {
                            section.content
                        }
                    }
                    if section.id != sections.last?.id {
                        Divider()
                    }
                }
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/475-1.jpg)

06:46 At this point, the layout is clearly out of alignment, as expected. Now we can replace the outer `VStack` with a Grid. Each former `HStack` becomes a `GridRow`:

```swift
struct SettingsFormStyleAlt: FormStyle {
    func makeBody(configuration: Configuration) -> some View {
        Grid {
            Group(sections: configuration.content) { sections in
                ForEach(sections) { section in
                    GridRow {
                        section.header
                        VStack(alignment: .leading) {
                            section.content
                        }
                    }
//                    if section.id != sections.last?.id {
//                        Divider()
//                    }
                }
            }
        }
    }
}
```

07:24 After we comment out the dividers, we can see this already looks surprisingly good. The titles are on the left, the content is on the right, and the overall structure is there. The alignment isn't perfect yet, but we can refine that:

![](https://d2sazdeahkz1yk.cloudfront.net/images/475-2.jpg)

07:52 For the rows, we want everything aligned at the top. We can do that by specifying a vertical alignment for the grid rows. Using `.top` alignment already improves things. To align different text views, it actually makes more sense to use `.firstTextBaseline`:

```swift
GridRow(alignment: .firstTextBaseline) {
    // ...
}
```

08:28 In the right column, we want the content to be leading-aligned. In the left column, which contains the titles, we want a trailing alignment. We can achieve this using the `gridColumnAlignment` modifier:

```swift
struct SettingsFormStyleAlt: FormStyle {
    func makeBody(configuration: Configuration) -> some View {
        Grid {
            Group(sections: configuration.content) { sections in
                ForEach(sections) { section in
                    GridRow(alignment: .firstTextBaseline) {
                        section.header
                            .gridColumnAlignment(.trailing)
                        VStack(alignment: .leading) {
                            section.content
                        }
                        .gridColumnAlignment(.leading)
                    }
//                    if section.id != sections.last?.id {
//                        Divider()
//                    }
                }
            }
        }
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/475-3.jpg)

08:58 This is already very close to what we want. Now we can bring the dividers back. As soon as we do that, we see the same issue as before: the divider expands horizontally beyond the form's content. To fix this, we can use another `Grid` API, `gridCellUnsizedAxes`, and specify the horizontal axis. The documentation of this API even shows an example with `Divider`, so this seems to be exactly what it was designed for:

```swift
struct SettingsFormStyleAlt: FormStyle {
    func makeBody(configuration: Configuration) -> some View {
        Grid {
            Group(sections: configuration.content) { sections in
                ForEach(sections) { section in
                    GridRow(alignment: .firstTextBaseline) {
                        section.header
                            .gridColumnAlignment(.trailing)
                        VStack(alignment: .leading) {
                            section.content
                        }
                        .gridColumnAlignment(.leading)
                    }
                    if section.id != sections.last?.id {
                        Divider()
                            .gridCellUnsizedAxes(.horizontal)
                    }
                }
            }
        }
    }
}
```

09:32 When we add a red border around everything, we can better see the actual size of the grid. The preview window is quite wide, but the border shows that the grid fits exactly around the content:

![](https://d2sazdeahkz1yk.cloudfront.net/images/475-4.jpg)

10:03 When we run this in a real macOS window, we can resize it and see that the grid stays centered. As we shrink the window, content eventually starts to clip or wrap, which is usually not what we want for a settings window. A common pattern on macOS is to make these windows fixed-sized. In apps like Keynote, the window even resizes automatically when switching between tabs. We can replicate that behavior by wrapping the form in `fixedSize`:

```swift
struct ContentView: View {
    var body: some View {
        Form {
            Section("General Editing") {
                Picker("", selection: .constant(1)) {
                    Text("Select existing image")
                        .tag(1)
                    Text("Add a margin around image")
                        .tag(0)
                }
                .pickerStyle(.radioGroup)
                .labelsHidden()
                Toggle("Remember recent items", isOn: .constant(true))
            }
            Section("Clipboard Settings") {
                Toggle("Dither content", isOn: .constant(false))

            }
            Section("Clipboard Settings") {
                Toggle("Dither content", isOn: .constant(false))
            }
        }
        .formStyle(SettingsFormStyleAlt())
        .fixedSize()
    }
}
```

10:46 At this point, we have all the behavior we had before, but it's implemented in a much simpler way using `Grid`.

## Descriptive Footers

Maybe there are a couple of other elements worth looking at. Sometimes individual controls, like a toggle, have a subtitle with a short explanation. Other times, an entire section has a footer with descriptive text.

11:11 For a subtitle under a toggle, the text should be aligned below the label. For section footers, the behavior is different. Looking at how Keynote does this, for example in the Touch ID section, the footer text isn't aligned under the title but is instead aligned with the content column:

![](https://d2sazdeahkz1yk.cloudfront.net/images/475-5.jpg)

11:38 For a toggle description, we can first switch to a different initializer that uses a view builder for the label. This still renders the same control as before:

```swift
Toggle(isOn: .constant(true)) {
    Text("Remember recent items")
}
```

12:09 We can then add another `Text` view to the label. SwiftUI automatically renders this second view in a secondary style, which is a bit of hidden magic. We only just discovered this:

```swift
Toggle(isOn: .constant(true)) {
    Text("Remember recent items")
    Text("Here is a description")
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/475-6.jpg)

12:26 It's possible to style this footer text explicitly if we want, for example by setting the foreground style to `.primary`. Or we can keep the default appearance. If we want more control, we can also set a smaller font, like `.caption`. If we want to manually add a footer to other controls, we can just wrap the label content in a `VStack` and give it a leading alignment.

## Section Footer

12:59 The section footer API works a bit differently. A `Section` can be defined with content, header, and footer closures:

```swift
Section() {
    Toggle("Dither content", isOn: .constant(false))
} header: {
    Text("Clipboard Settings")
} footer: {
    Text("Uses the system clipboard")
}
```

13:31 At the moment, the footer doesn't show up because our form style ignores it. We can fix this by placing the footer at the bottom of the section `VStack`:

```swift
struct SettingsFormStyleAlt: FormStyle {
    func makeBody(configuration: Configuration) -> some View {
        Grid {
            Group(sections: configuration.content) { sections in
                ForEach(sections) { section in
                    GridRow(alignment: .firstTextBaseline) {
                        section.header
                            .gridColumnAlignment(.trailing)
                        VStack(alignment: .leading) {
                            section.content
                            section.footer
                                .foregroundStyle(.secondary)
                        }
                        .gridColumnAlignment(.leading)
                    }
                    if section.id != sections.last?.id {
                        Divider()
                            .gridCellUnsizedAxes(.horizontal)
                    }
                }
            }
        }
        .border(.red)
    }
}
```

![](https://d2sazdeahkz1yk.cloudfront.net/images/475-7.jpg)

We're not sure if different kinds of footers should be mixed in the same view. In practice, headers may be styled more prominently — for example, using a bold or headline font. The exact styling isn't always consistent across apps.

14:51 One thing that works in our favor, following the [article](https://marioaguzman.github.io/design/layoutguidelines/), is that the control labels are also aligned nicely. We get this alignment for free because radio buttons and toggles happen to have the same width. If that wasn't the case, aligning these labels while keeping the controls themselves leading-aligned would be much harder. It would start to resemble tab stops and would likely involve more measuring and value propagation.

15:48 When we first looked at the article, the layout seemed very complicated, mainly due to the many spacing specifications. Implementing the alignment turns out to not be so bad, and `Grid` has even made it easy. We also tried asking AI to build this in SwiftUI from a screenshot, but the result wasn't quite right, so we decided to implement it ourselves. Maybe we still need to work on our prompt engineering skills.

16:28 Let's leave it at this for now, and we can look at more form-related challenges in another episode.
