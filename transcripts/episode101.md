00:06 In a [previous episode](https://talk.objc.io/episodes/S01E99-building-a-form-library-creating-reusable-components) about the forms library, we factored out functions that create and configure controls like a switch and a text field. Today we'll factor out the building of the table view cells because we can get rid of a lot of repetitive code that embeds the various controls in cells.

## Pulling Out controlCell

00:34 We'll write a function that creates a control cell. The cell is returned as a `RenderedElement` containing the cell, any strong references that need to be held on to, and the update function that updates the cell with new states:

```swift
func controlCell<State>() -> RenderedElement<FormCell, State> {
}
```

01:31 We cut out the code that creates the toggle cell and move it into the new function. We also need to pass in the title for the label, along with the control we want to embed in the cell:

```swift
func controlCell<State>(title: String, control: RenderedElement<UIView, State>) -> RenderedElement<FormCell, State> {
    let cell = FormCell(style: .value1, reuseIdentifier: nil)
    cell.textLabel?.text = title
    cell.contentView.addSubview(control.element)
    cell.contentView.addConstraints([
        control.element.centerYAnchor.constraint(equalTo: cell.contentView.centerYAnchor),
        control.element.trailingAnchor.constraint(equalTo: cell.contentView.layoutMarginsGuid.trailingAnchor)
    ])
    return RenderedElement(element: cell, strongReferences: control.strongReferences, update: control.update)
}
```

03:12 In the hotspot form function, we use the `controlCell` helper to create the toggle cell:

```swift
func hotspotForm(context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    let renderedToggle = uiSwitch(context: context, keyPath: \Hotspot.isEnabled)
    let renderedToggleCell = controlCell(title: "Personal Hotspot", control: renderedToggle)
    // ...
}
```

03:59 Instead of capturing the toggle's strong references and update function, we now need those of the rendered cell:

```swift
func hotspotForm(context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    let renderedToggle = uiSwitch(context: context, keyPath: \Hotspot.isEnabled)
    let renderedToggleCell = controlCell(title: "Personal Hotspot", control: renderedToggle)
    strongReferences.append(contentsOf: renderedToggleCell.strongReferences)
    updates.append(renderedToggleCell.update)
    // ...
}
```

04:21 And finally, we put the new cell in the toggle section, and that's all we have to do to make the form work again:

```swift
func hotspotForm(context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    let toggleSection = Section(cells: [renderedToggleCell.element], footerTitle: nil)
    // ...
}
```

## Reusing controlCell for the Password Cell

04:49 The password cell of the main form is not so much a control cell, since it just displays the current password in a detail text label, so we'll come back to refactoring it later. However, we can reuse the `controlCell` helper for the password text field cell in the detail form. The only difference with the toggle cell is the leading anchor constraint that aligns the text field to the cell's label:

```swift
func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    let renderedPasswordField = textField(context: context, keyPath: \.password)
    let renderedCell = controlCell(title: "Password", control: renderedPasswordField)

    return RenderedElement(element: [
        Section(cells: [renderedCell.element], footerTitle: nil)
    ], strongReferences: renderedCell.strongReferences, update: renderedCell.update)
}
```

07:27 By using the `controlCell` helper, the above form function became so much shorter! The layout isn't yet correct, because we removed the leading anchor constraint, but the form is still functional. To fix the layout, we add an optional parameter to the helper:

```swift
func controlCell<State>(title: String, control: RenderedElement<UIView, State>, leftAligned: Bool = false) -> RenderedElement<FormCell, State> {
    // ...
    if leftAligned {
        cell.contentView.addConstraint(control.element.leadingAnchor.constraint(equalTo: cell.textLabel!.trailingAnchor, constant: 20)
    }
    // ...
}

// ...

func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    let renderedCell = controlCell(title: "Password", control: renderedPasswordField, leftAligned: true)
    // ...
}
```

## Pulling out detailTextCell

09:37 As the next step, we pull out the building of a detail text cell like the one we use to show the password with a disclosure indicator. This cell doesn't have any strong references; it just updates its displayed text when the state changes. We move the code that creates the master form's password cell into a new function and adjust it to work generically:

```swift
func detailTextCell<State>(title: String, keyPath: KeyPath<State, String>) -> RenderedElement<FormCell, State> {
    let cell = FormCell(style: .value1, reuseIdentifier: nil)
    cell.textLabel?.text = title
    cell.accessoryType = .disclosureIndicator
    cell.shouldHighlight = true
    return RenderedElement(element: cell, strongReferences: [], update: { state in
        cell.detailTextLabel?.text = state[keyPath: keyPath]
    })
}
```

12:03 We also need to pass in a closure that's executed when the cell is selected:

```swift
func detailTextCell<State>(title: String, keyPath: KeyPath<State, String>, didSelect: @escaping () -> ()) -> RenderedElement<FormCell, State> {
    let cell = FormCell(style: .value1, reuseIdentifier: nil)
    cell.didSelect = didSelect
    // ...
}
```

12:40 Then we call this function to create the hotspot form's password cell:

```swift
func hotspotForm(context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    let passwordCell = detailTextCell(title: "Password", keyPath: \Hotspot.password) {
        context.pushViewController(nested)
    }
    // ...
}
```

13:33 And in the final update function, we have to include a call to the password cell's update function:

```swift
func hotspotForm(context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    return RenderedElement(element: [
        toggleSection,
        Section(cells: [passwordCell.element], footerTitle: nil),
    ], strongReferences: strongReferences + renderedPasswordForm.strongReferences) { state in
        renderedPasswordForm.update(state)
        passwordCell.update(state)
        for u in updates {
            u(state)
        }
    }
}
```

13:50 We'll soon clean up this messy return statement, but we can already move the two new helper functions, `controlCell` and `detailTextCell`, into the forms library file.

## Writing the Sections Helper

14:42 It's been pretty obvious how to go about refactoring our code: we've just been pulling out all the repetitive code, one step at a time. The next building block to pull out is the creation of sections from cells. Looking at the `buildPasswordForm` function, which has gotten pretty short and clean already, we see that we're still manually passing on the strong references and updates from the sections. We want to improve this by writing a function that creates a section from an array of cells while automatically aggregating the cells' references and updates:

```swift
func section(_ renderedCells: [RenderedElement<FormCell, State>]) -> RenderedElement<Section, State> {
}
```

16:44 As a starting point, we copy in the returned result from the password form. We unwrap the passed-in cells and put them in a single section:

```swift
func section(_ renderedCells  [RenderedElement<FormCell, State>]) -> RenderedElement<Section, State> {
    let cells = renderedCells.map { $0.element }
    return RenderedElement(element: Section(cells: cells, footerTitle: nil), strongReferences: /*...*/, update: /*...*/)
}
```

18:21 To complete the returned `RenderedElement`, we also need the strong references of all cells, as well as an aggregated update function that combines the updates of all cells:

```swift
func section(_ renderedCells: [RenderedElement<FormCell, State>]) -> RenderedElement<Section, State> {
    let cells = renderedCells.map { $0.element }
    let strongReferences = renderedCells.flatMap { $0.strongReferences }
    let update: (State) -> () { state in
        for c in renderedCells {
            c.update(state)
        }
    }
    return RenderedElement(element: Section(cells: cells, footerTitle: nil), strongReferences: strongReferences, update: update)
}
```

20:25 Now that we have the `section` helper to create a single section, we can use almost the same code to create multiple sections:

```swift
func sections(_ renderedSections: [RenderedElement<Section, State>]) -> RenderedElement<[Section], State> {
    let sections = renderedSections.map { $0.element }
    let strongReferences = renderedSections.flatMap { $0.strongReferences }
    let update: (State) -> () { state in
        for c in renderedSections {
            c.update(state)
        }
    }
    return RenderedElement(element: sections, strongReferences: strongReferences, update: update)
}
```

22:02 We use the `sections` helper in the password form build function:

```swift
func buildPasswordForm(_ context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    let renderedPasswordField = textField(context: context, keyPath: \.password)
    let renderedCell = controlCell(title: "Password", control: renderedPasswordField, leftAligned: true)
    return sections([section([renderedCell])])
}
```

22:40 We run the app to confirm that everything still works. The final version of `buildPasswordForm` is very clean now; we no longer have to deal with strong references and update functions.

23:04 Let's start to do the same thing with the main form. The only thing we won't be able to make work with what we have is the updating of section footers, but we'll comment that part out for next time.

23:23 In the `hotspotForm` build function, we can get rid of the local arrays we used to gather strong references and updates, as those are handled by the `sections` helpers instead. And we now use the `section` helper to create the toggle section:

```swift
func hotspotForm(context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    let renderedToggle = uiSwitch(context: context, keyPath: \Hotspot.isEnabled)
    let renderedToggleCell = controlCell(title: "Personal Hotspot", control: renderedToggle)
    
    let renderedPasswordForm = buildPasswordForm(context)
    let nested = FormViewController(sections: renderedPasswordForm.element, title: "Personal Hotspot Password")

    let passwordCell = detailTextCell(title: "Password", keyPath: \Hotspot.password) {
        context.pushViewController(nested)
    }
    
    let toggleSection = section([renderedToggleCell])
//    updates.append { state in
//        toggleSection.footerTitle = state.enabledSectionTitle
//    }

    // ...
}
```

24:35 Finally, we need to return a rendered element of sections, for which we use the `sections` helper. We add a comment as a reminder that we still have to handle the strong references and update of the nested password form:

```swift
func hotspotForm(context: RenderingContext<Hotspot>) -> RenderedElement<[Section], Hotspot> {
    // ...
    let passwordSection = section([passwordCell])
    
    return sections([toggleSection, passwordCell])

    // TODO: renderedPasswordForm.strongReferences,
    // renderedPasswordForm.update(state)
}
```

26:25 The initial form still shows up in the app, but we broke the section footers and the nested password form. There's some stuff we need to fix, and that'll be quite a bit of work, so we'll do all of it next time.
