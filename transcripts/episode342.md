00:06 Today, we'll work toward the ultimate goal for our attributed string builder: rendering to a PDF file. We won't go into the specifics of making a PDF that's ready to be printed as a book, and the attributed string builder could always be improved even further, but after this episode, we'll understand how to render a PDF.

## Writing to a File

00:38 We first paste in a few little helper properties that define the PDF's size in points, based on the A4 paper size:

```swift
extension CGFloat {
    public static var pointsPerInch: CGFloat { 72 }
    public static var pointsPerMM: CGFloat { pointsPerInch / 25.4 }
}

extension CGSize {
    static public let a4 = CGSize(width: 8.25 * .pointsPerInch, height: 11.75 * .pointsPerInch)
}
```

01:09 Then we extend `NSAttributedString` with a method that'll render the string to PDF data. The paper size and the page margins are passed into this method as parameters, and we provide a default size of `.a4` and a default margin of one inch on all sides:

```swift
extension NSAttributedString {
    func pdf(size: CGSize = .a4, inset: CGSize = .init(width: .pointsPerInch, height: .pointsPerInch)) -> Data {

        // ...

        return Data()
    }
}
```

02:12 We'll use a test function to execute the above method and to write the returned data to a file:

```swift
import XCTest
@testable import AttributedStringBuilder
import SwiftUI

@AttributedStringBuilder
var example: some AttributedStringConvertible {
    // ...
}

let sampleAttributes = Attributes(family: "Tiempos Text", size: 16)

class Tests: XCTestCase {
    @MainActor
    func testPDF() {
        let data = example
            .joined(separator: "\n")
            .run(environment: .init(attributes: sampleAttributes))
            .pdf()
        try! data.write(to: .desktopDirectory.appending(component: "out.pdf"))
    }
}

```

## Creating a PDF

03:57 This writes an empty file to our desktop, so let's fill it with some data. To render an attributed string to a PDF, we need to create an `NSTextStorage` from the string and add an `NSLayoutManager` to the storage. The layout manager allows us to create a text container for each page we want to render:

```swift
extension NSAttributedString {
    func pdf(size: CGSize = .a4, inset: CGSize = .init(width: .pointsPerInch, height: .pointsPerInch)) -> Data {

        let storage = NSTextStorage(attributedString: self)
        let layoutManager = NSLayoutManager()
        storage.addLayoutManager(layoutManager)


        return Data()
    }
}
```

05:23 We also need a graphics context to render into. To create a PDF graphics context, we need the initializer of `CGContext` that takes a data consumer and a media box — the data consumer is an object that collects the rendered data, and the media box is a `CGRect` with the page size:

```swift
extension NSAttributedString {
    func pdf(size: CGSize = .a4, inset: CGSize = .init(width: .pointsPerInch, height: .pointsPerInch)) -> Data {

        let storage = NSTextStorage(attributedString: self)
        let layoutManager = NSLayoutManager()
        storage.addLayoutManager(layoutManager)

        let data = NSMutableData()
        let consumer = CGDataConsumer(data: data)!
        var pageRect = CGRect(origin: .zero, size: size)

        let context = CGContext(consumer: consumer, mediaBox: &pageRect, nil)!


        return data as Data
    }
}
```

The `CGContext` initializer also takes an optional dictionary of additional information, but we have no need for this, so we can pass in `nil` for the third parameter.

## Rendering Pages

07:39 Next, we want to create as many pages as are needed to render the attributed string. In a while loop, we create a new text container with the given content size, and we add it to the layout manager. Then, we ask the layout manager for the range of glyphs that fit in this container. If this range's upper bound is larger than the total number of glyphs, it means we've added enough pages, so we can break out of the loop after we're done with the current page:

```swift
extension NSAttributedString {
    func pdf(size: CGSize = .a4, inset: CGSize = .init(width: .pointsPerInch, height: .pointsPerInch)) -> Data {

        let storage = NSTextStorage(attributedString: self)
        let layoutManager = NSLayoutManager()
        storage.addLayoutManager(layoutManager)

        let data = NSMutableData()
        let consumer = CGDataConsumer(data: data)!
        var pageRect = CGRect(origin: .zero, size: size)
        let contentRect = pageRect.insetBy(dx: inset.width, dy: inset.height)
        let context = CGContext(consumer: consumer, mediaBox: &pageRect, nil)!

        var needsMoreContainers = true
        while needsMoreContainers {
            let container = NSTextContainer(size: contentRect.size)
            layoutManager.addTextContainer(container)
            let range = layoutManager.glyphRange(for: container)
            needsMoreContainers = range.location + range.length < layoutManager.numberOfGlyphs

            // render container to pdf page
        }

        return data as Data
    }
}
```

11:28 Now we can actually render this page by telling the context to create a new page and letting the layout manager draw the background and the glyphs:

```swift
extension NSAttributedString {
    func pdf(size: CGSize = .a4, inset: CGSize = .init(width: .pointsPerInch, height: .pointsPerInch)) -> Data {

        let storage = NSTextStorage(attributedString: self)
        let layoutManager = NSLayoutManager()
        storage.addLayoutManager(layoutManager)

        let data = NSMutableData()
        let consumer = CGDataConsumer(data: data)!
        var pageRect = CGRect(origin: .zero, size: size)
        let contentRect = pageRect.insetBy(dx: inset.width, dy: inset.height)
        let context = CGContext(consumer: consumer, mediaBox: &pageRect, nil)!

        var needsMoreContainers = true
        while needsMoreContainers {
            let container = NSTextContainer(size: contentRect.size)
            layoutManager.addTextContainer(container)
            let range = layoutManager.glyphRange(for: container)
            needsMoreContainers = range.location + range.length < layoutManager.numberOfGlyphs

            context.beginPDFPage(nil)
            layoutManager.drawBackground(forGlyphRange: range, at: contentRect.origin)
            layoutManager.drawGlyphs(forGlyphRange: range, at: contentRect.origin)
            context.endPDFPage()
        }

        context.closePDF()
        return data as Data
    }
}
```

12:39 After all pages are rendered and we've left the while loop, we tell the context to finish by calling `closePDF`.

## Setting the Current Graphics Context

12:53 When we run the test, we find that the PDF file we created only contains a blank page. And when we try rendering a longer string, more blank pages are created. So, although the content is missing, we must be doing something right.

14:01 Before we go into the while loop, we assign our context to be the current graphics context. And it's good practice to also save the previous context and restore it when we're done. This is easily done by calling static methods on `NSGraphicContext`:

```swift
extension NSAttributedString {
    func pdf(size: CGSize = .a4, inset: CGSize = .init(width: .pointsPerInch, height: .pointsPerInch)) -> Data {

        // ...
        let context = CGContext(consumer: consumer, mediaBox: &pageRect, nil)!

        NSGraphicsContext.saveGraphicsState()
        defer { NSGraphicsContext.restoreGraphicsState() }
        NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)

        var needsMoreContainers = true
        while needsMoreContainers {
            // ...
        }
        context.closePDF()
        return data as Data
    }
}
```

14:59 Now when we run the test, we finally see some contents in the PDF file. But the strange thing is that the first line is rendered at the bottom of the page, with each subsequent line appearing above the previous one. Somehow, the order of the lines is reversed.

15:32 When we set the `flipped` parameter of the graphics context to `true`, the lines are rendered in the correct order, but the entire page is mirrored vertically. We can fix this by flipping and translating the context for each PDF page:

```swift
extension NSAttributedString {
    func pdf(size: CGSize = .a4, inset: CGSize = .init(width: .pointsPerInch, height: .pointsPerInch)) -> Data {
        // ...
        while needsMoreContainers {
            // ...
            context.beginPDFPage(nil)
            context.translateBy(x: 0, y: pageRect.height)
            context.scaleBy(x: 1, y: -1)
            layoutManager.drawBackground(forGlyphRange: range, at: contentRect.origin)
            layoutManager.drawGlyphs(forGlyphRange: range, at: contentRect.origin)
            context.endPDFPage()
        }
        context.closePDF()
        return data as Data
    }
}
```

16:54 The layout is now correct. There's still an issue with the `NSImage` added to the attributed string — it seems to be rendering with the dark appearance color scheme, so we'll have to look into this — but the embedded SwiftUI view is rendered correctly. The view's vectors are preserved in the PDF, meaning the text and system image continue looking crisp as we zoom in on them:

![](https://d2sazdeahkz1yk.cloudfront.net/images/342-1.png)

17:25 There are more subtleties to rendering a whole book, including a table of contents, page numbers, and footnotes, but we've now covered the basics of creating a PDF.
