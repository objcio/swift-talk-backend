00:06 Today we're fixing some things we broke last time in our forms library — more specifically, the footer titles are missing, and data is no longer propagated to and from the nested password form. After we're done, we'll clean up our code and refactor some more.

## Fixing the Section Footer

00:40 The `section` helper function is used to create our sections. We'll add a parameter to this function so we can pass in a key path to `String?` — an optional string, because we want to be able to set the pointed-to property to `nil` to collapse the footer:

```swift
func section<State>(_ renderedCells: [RenderedElement<FormCell, State>], footer keyPath: KeyPath<State, String?>? = nil) -> RenderedElement<Section, State> {
    // ...
}
```

01:58 We begin by creating the section with the footer set to `nil`. We then set the footer using the key path in the update method because we know it will be called immediately:

```swift
func section<State>(_ renderedCells: [RenderedElement<FormCell, State>], footer keyPath: KeyPath<State, String?>? = nil) -> RenderedElement<Section, State> {
    // ...
    let section = Section(cells: cells, footerTitle: nil)
    let update: (State) -> () = { state in
        // ...
        if let kp = keyPath {
            section.footerTitle = state[keyPath: kp]
        }
    }
    return RenderedElement(element: section, strongReferences: strongReferences, update: update)
}
```

03:03 Next we provide a key path for the toggle section's footer:

```swift
func hotspotForm(context: RenderingContext<Hotspot) -> RenderedElement<[Section], Hotspot> {
    // ...
    let toggleSection = section([renderedToggleCell], footer: \Hotspot.enabledSectionTitle)
    // ...
}
```

03:28 Now the footer works as it did before, and the code is more declarative: instead of supplying an update function, we just have to pass in a key path to add a footer.

## Fixing the Nested Form

03:41 Let's fix the nested form next. After we create the form, we pass its sections into a `FormViewController`, but we're ignoring the rendered form's strong references and update function. That's why it doesn't work.

We change the `detailTextCell` to not take a callback that pushes a nested view controller but to instead take the nested form itself. We then let the library create a nested view controller and push it for us:

```swift
func hotspotForm(context: RenderingContext<Hotspot) -> RenderedElement<[Section], Hotspot> {
    // ...
    let renderedPasswordForm = buildPasswordForm(context)
    let passwordCell = detailTextCell(title: "Password", keyPath: \Hotspot.password, form: renderedPasswordForm, context: context)
    // ...
}
```

04:55 Inside the function, we now have to create the nested form view controller with the passed-in form. We also have to pass on the form's references and call the form's update function. And in order to push the nested form view controller when the user selects the cell, we need to pass in a context:

```swift
func detailTextCell<State>(title: String, keyPath: KeyPath<State, String>, form: RenderedElement<[Section], State>, context: RenderingContext<State>) -> RenderedElement<FormCell, State> {
    // ...
    let nested = FormViewController(sections: form.element, title: title)
    cell.didSelect = {
        context.pushViewController(nested)
    }
    return RenderedElement(element: cell, strongReferences: form.strongReferences, update: { state in
        cell.detailTextLabel?.text = state[keyPath: keyPath]
        form.update(state)
    })
}
```

07:00 When we run the app, we see that the nested form works again. 

## Cleaning Up

07:20 Before moving on to other refactoring, we need to clean up a bit, so we move the `section` and `sections` helpers into the forms library file.

07:43 The two form-building functions have gotten pretty short already. We can make them even more compact by inlining some statements:

```swift
func hotspotForm(context: RenderingContext<Hotspot) -> RenderedElement<[Section], Hotspot> {
    let renderedToggleCell = controlCell(title: "Personal Hotspot", control: uiSwitch(context: context, keyPath: \Hotspot.isEnabled))

    let passwordCell = detailTextCell(title: "Password", keyPath: \Hotspot.password, form: buildPasswordForm(context), context: context)

    return sections([
        section([renderedToggleCell], footer: \Hotspot.enabledSectionTitle),
        section([passwordCell])
    ])
}

func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    let renderedPasswordField = textField(context: context, keyPath: \.password)
    let renderedCell = controlCell(title: "Password", control: renderedPasswordField, leftAligned: true)
    return sections([
        section([renderedCell])
    ])
}
```

## Improving Context

09:01 We don't like the fact that we have to pass a context around in so many places. Without it, the code would become much cleaner. For example, the `uiSwitch` helper would only need a key path:

```swift
uiSwitch(keyPath: \Hotspot.isEnabled)
```

09:44 Taking this further, our form functions can become very tiny if we don't have to deal with the context at this point:

```swift
func hotspotForm(context: RenderingContext<Hotspot) -> RenderedElement<[Section], Hotspot> {
    return sections([
        section([
            controlCell(title: "Personal Hotspot", control: uiSwitch(keyPath: \Hotspot.isEnabled))
        ], footer: \Hotspot.enabledSectionTitle),
        section([
            detailTextCell(title: "Password", keyPath: \Hotspot.password, form: buildPasswordForm)
        ])
    ])
}
```

10:36 We can make this work if `sections` itself returns a function that takes a context. For this function, we make a type alias called `Form`:

```swift
typealias Form<A> = (RenderingContext<A>) -> RenderedElement<[Section], A>

let hotspotForm: Form<Hotspot> =
    sections([
        section([
            controlCell(title: "Personal Hotspot", control: uiSwitch(keyPath: \Hotspot.isEnabled))
        ], footer: \Hotspot.enabledSectionTitle),
        section([
            detailTextCell(title: "Password", keyPath: \Hotspot.password, form: buildPasswordForm)
        ])
    ])

let buildPasswordForm: Form<Hotspot> =
    sections([
        section([
            controlCell(title: "Password", control: textField(context: context, keyPath: \.password), leftAligned: true)
        ])
    ])
```

12:42 We update the `sections` function to return a `Form<State>`, which means we have to return a function that takes a context:

```swift
func sections<State>(_ renderedSections: [RenderedElement<Section, State>]) -> Form<State> {
    return { context in
        let sections = renderedSections.map { $0.element }
        let strongReferences = renderedSections.flatMap { $0.strongReferences }
        let update: (State) -> () = { state in
            for c in renderedSections {
                c.update(state)
            }
        }
        return RenderedElement(element: sections, strongReferences: strongReferences, update: update)
    }
}
```

13:28 In order to automatically pass on the context to the sections, we also have to replace the passed-in sections with functions that take a context:

```swift
func sections<State>(_ sections: [(RenderingContext<State>) -> RenderedElement<Section, State>]) -> Form<State> {
    return { context in
        let renderedSections = sections.map { $0(context) }
        let strongReferences = renderedSections.flatMap { $0.strongReferences }
        let update: (State) -> () = { state in
            for c in renderedSections {
                c.update(state)
            }
        }
        return RenderedElement(element: renderedSections.map { $0.element }  strongReferences: strongReferences, update: update)
    }
}
```

14:32 We can define a second type alias for the section function:

```swift
func sections<State>(_ sections: [RenderedSection<State>]) -> Form<State> {
    // ...
}

typealias Form<A> = (RenderingContext<A> -> RenderedElement<[Section], A>
typealias RenderedSection<A> = (RenderingContext<A> -> RenderedElement<Section, A>]
```

15:07 These two types are very similar, so we could even express them both through a single type alias with a generic parameter for their result element:

```swift
typealias Rendered<A, Element> = (RenderingContext<A>) -> RenderedElement<Element, A>
typealias Form<A> = Rendered<A, [Section]>
typealias RenderedSection = Rendered<A, Section>
```

The name "Rendered" is badly chosen, because the element actually still needs to be rendered, but we can revisit all the naming in our library after we're finished making it work the way we want.

16:48 From here on, it's a mechanical process to update all our helper methods to use the type aliases and wrap their results in a function that takes a context.

Let's update the `section` helper:

```swift
func section<State>(_ cells: [Rendered<State, FormCell>], footer keyPath: KeyPath<State, String?>? = nil) -> RenderedSection<State> {
    return { context in
        let renderedCells = cells.map { $0(context) }
        let strongReferences = renderedCells.flatMap { $0.strongReferences }
        let section = Section(cells: renderedCells.map { $0.element }, footerTitle: nil)
        let update: (State) -> () = { state in
            for c in renderedCells {
                c.update(state)
            }
            if let kp = keyPath {
                section.footerTitle = state[keyPath: kp]
            }
        }
        return RenderedElement(element: section, strongReferences: strongReferences, update: update)
    }
}
```

18:39 We'll also convert the other helpers — `detailTextCell`, `controlCell`, `textField`, and `uiSwitch`:

```swift
func detailTextCell<State>(title: String, keyPath: KeyPath<State, String>, form: @escaping Form<State>) -> Rendered<State, FormCell> {
    return { context in
        let cell = FormCell(style: .value1, reuseIdentifier: nil)
        cell.textLabel?.text = title
        cell.accessoryType = .disclosureIndicator
        cell.shouldHighlight = true
        let rendered = form(context)
        let nested = FormViewController(sections: rendered.element, title: title)
        cell.didSelect = {
            context.pushViewController(nested)
        }
        return RenderedElement(element: cell, strongReferences: rendered strongReferences, update: { state in
            cell.detailTextLabel?.text = state[keyPath: keyPath]
            rendered.update(state)
        })
    }
}

func controlCell<State>(title: String, control: @escaping Rendered<State, UIView>, leftAligned: Bool = false) -> Rendered<State, FormCell> {
    return { context in
        let renderedControl = control(context)
        // ...
    }
}

func textField<State>(keyPath: WritableKeyPath<State, String>) -> Rendered<State, UIView> {
    return { context in
        // ...
    }
}

func uiSwitch<State>(keyPath: WritableKeyPath<State, Bool>) -> Rendered<State, UIView> {
    return { context in
        // ...
    }
}
```

22:26 Now that we're using functions as parameters, the compiler warns us about the fact that we have to mark them as escaping.

23:03 After we've marked them, the code builds and the app runs correctly. And the form is now running on very concise code, in which we declare a form just by defining sections, cells, controls, and key path bindings. We don't have to write any manual update functions; we only have to supply key paths for bindings, and the library makes everything work for us.

We can even leave off the root types of the key paths we use, because they can be inferred by the compiler.

24:13 There are probably still other improvements to be made, and perhaps we'll cover them in a future episode, but we're already very happy with the library at this point.
