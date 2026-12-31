00:06 Today we'll get to the interesting part of our playground-like Markdown editor: we'll add the command to execute Swift code snippets.

Let's first take a look at the current state of our app. Since the previous episode, we've further implemented the highlighting of quotes, lists, inline elements like bold and italic text, and clickable links. The sample code shows that all of this is achieved simply by adding more attributes to the attributed string of the `editor` text view.

![](https://d2sazdeahkz1yk.cloudfront.net/images/147-1@2x.png)

00:58 Now we want to add the ability to execute a single snippet of code, like this one:

    ```swift
    1+1
    ```

...and see its result in the output view on the right-hand side:

```text
Int = 2
```

## Code Blocks

01:18 As a first step, we'll collect information about all code blocks. We're interested in not just the code itself, but also the position in the input string, as this will help us figure out which code block the cursor is in:

```swift
struct CodeBlock {
    var text: String
    var range: NSRange
}
```

01:37 We call the `highlightMarkdown` function on the input string whenever anything changes in the editor. In this function, we style the various types of Markdown elements, including code blocks, so it's a good place to store information about the code blocks we encounter.

02:35 This highlighting function is going to return an array containing the `CodeBlock`s it encounters. We create an empty array at the start of the function; we append a `CodeBlock` value for each code block we visit; and in the end, we return the array. We get the text of the code block from the node's `literal` property, which is an optional that we force-unwrap because it's never `nil` for code block nodes:

```swift
extension NSMutableAttributedString {
    // ...
    func highlightMarkdown() -> [CodeBlock] {
        guard let node = Node(markdown: string) else { return [] }
        
        let lineOffsets = string.lineOffsets
        var codeBlocks: [CodeBlock] = []
        
        // ...
        
        node.visitAll(defaultAttributes) { c, attributes in
            let start = index(of: c.start)
            let end = index(of: c.end)
            guard start < end else { return }
            let nsRange = NSRange(start...end, in: string)
            switch c.type {
            // ...
            case CMARK_NODE_CODE_BLOCK:
                addAttribute(.backgroundColor, value: NSColor.windowBackgroundColor, range: nsRange)
                addAttribute(.font, value: NSFont(name: "Monaco", size: attributes.size)!, range: nsRange)
                codeBlocks.append(CodeBlock(text: c.literal!, range: nsRange))
            default:
                break
            }
        }
        return codeBlocks
    }
}
```

03:46 The compiler correctly warns us about the fact that we're not using the returned array of code blocks. We store the array as a property in the view controller:

```swift
final class ViewController: NSViewController {
    let editor = NSTextView()
    let output = NSTextView()
    var observerToken: Any?
    var codeBlocks: [CodeBlock] = []

    // ...

    func parse() {
        guard let attributedString = editor.textStorage else { return }
        codeBlocks = attributedString.highlightMarkdown()
    }

    // ...
}
```

## Adding the Execute Command

04:19 Now that we know about the document's code blocks, we can add a command to execute them. We'll need a function that's exposed to the Objective-C runtime so that it can be called from the app's menu:

```swift
final class ViewController: NSViewController {
    // ...
    @objc func execute() {
        print("execute")
    }
    // ...
}
```

04:47 In the place where we set up the application, we create a main menu that looks a lot like the menu AppKit would generate, including File, Edit, and Window menu items. We add a custom Code menu and a menu item called Execute that calls the view controller's `execute` method via a selector. And we define the keyboard shortcut Cmd+E for the menu item:

```swift
extension NSApplication {
    var customMenu: NSMenu {
        let appMenu = NSMenuItem()
        // ...
        
        let codeMenu = NSMenuItem()
        codeMenu.submenu = NSMenu(title: "Code")
        codeMenu.submenu?.addItem(NSMenuItem(title: "Execute", action: #selector(ViewController.execute), keyEquivalent: "e"))
        
        // ...

        let mainMenu = NSMenu(title: "Main Menu")
        mainMenu.addItem(appMenu)
        mainMenu.addItem(fileMenu)
        mainMenu.addItem(editMenu)
        mainMenu.addItem(codeMenu)
        mainMenu.addItem(windowMenu)
        return mainMenu
    }
}
```

06:01 We run the app and verify that the Execute command works by pressing Cmd+E on the keyboard and seeing the word "execute" printed to the console.

## Executing the Current Code Block

06:11 When the `execute` method is called, we need to find the code block the cursor is in. If we can't find one, we do nothing:

```swift
final class ViewController: NSViewController {
    // ...
    @objc func execute() {
        let pos = editor.selectedRange().location
        guard let block = codeBlocks.first(where: { $0.range.contains(pos) }) else { return }
        print(block)
    }
    // ...
}
```

07:05 We run the app, enter two different code blocks, and check if we're finding the correct block when we run the execute command.

07:16 In order to actually execute a code block, we're going to spin up a REPL — just like when we run `swift` on the command line. We'll launch this REPL in a process, add a way to feed it our code, and listen for output from the process's standard output (stdout) and standard error (stderr) streams.

07:51 We create a class that launches and controls the REPL process:

```swift
final class REPL {
    private let process = Process()

    init() {
        process.launchPath = "/usr/bin/swift"
        // ...
        process.launch()
    }
}
```

08:42 Before launching the process, we have to configure the process's standard input. For this, we create a `Pipe`, which is the interface for accessing the pipe that two processes use to communicate. 

A pipe has two ends: one for reading and one for writing. From our app, we'll be writing to the pipe's file handle for writing, and we hook up the REPL process's standard input to the pipe's file handle for reading:

```swift
final class REPL {
    private let process = Process()
    private let stdIn = Pipe()

    init() {
        process.launchPath = "/usr/bin/swift"
        process.standardInput = stdIn.fileHandleForReading
        process.launch()
    }

    func execute(_ code: String) {
        stdIn.fileHandleForWriting.write(code.data(using: .utf8)!)
    }
}
```

10:09 In the view controller, we create a `REPL` instance that we can call to execute the code from a code block:

```swift
final class ViewController: NSViewController {
    // ...
    var repl = REPL()

    // ...

    @objc func execute() {
        let pos = editor.selectedRange().location
        guard let block = codeBlocks.first(where: { $0.range.contains(pos) }) else { return }
        repl.execute(block.text)
    }
    // ...
}
```

10:42 We haven't set up the stdout and stderr of the REPL process yet, so by default they get attached to the current process's stdout and stderr. That means that all the output from the REPL ends up in Xcode's console, together with our own output.

11:02 We run the app and open up the console, in which we already see the REPL's welcome message. Then we write a simple code block:

    ```
    1
    ```

And when we hit the execute command inside this block, the console says:

```text
$R0: Int = 1
```

11:28 We can also enter more interesting code, like a function:

    ```
    func foo() { print("hello") }
    ```

When we execute the above block, no output is printed to the console, but now we can execute a second code block in which we call `foo`, and then we see `"hello"` printed to the console:

    ```
    foo()
    ```

## Output in the GUI

11:55 The next step is getting the stdout and stderr output to show up in our app's GUI instead of in the console. We create additional pipes — one for each of the two output streams — and assign them to their file handle for writing:

```swift
final class REPL {
    private let process = Process()
    private let stdIn = Pipe()
    private let stdErr = Pipe()
    private let stdOut = Pipe()

    init() {
        process.launchPath = "/usr/bin/swift"
        process.standardInput = stdIn.fileHandleForReading
        process.standardOutput = stdOut.fileHandleForWriting
        process.standardError = stdErr.fileHandleForWriting
        process.launch()
    }

    // ...
}
```

12:48 In order to read from the `stdOut` pipe in a non-blocking way, we add an observer to the notification center that gets called whenever `stdOut` has data for us to read:

```swift
final class REPL {
    // ...
    
    private var stdOutToken: Any?

    init() {
        // ...
        
        stdOutToken = NotificationCenter.default.addObserver(forName: .NSFileHandleDataAvailable, object: stdOut.fileHandleForReading, queue: nil, using: { [unowned self] note in
            // ...
        })

        process.launch()
    }
    
    // ...
}
```

14:00 When the observer is called, we consume the data by calling the `availableData` property on the pipe's file handle for reading:

```swift
let data = self.stdOut.fileHandleForReading.availableData
```

14:35 Then we decode the data into a string, and we print that string to the console. We'll force-unwrap the decoded string for now, but we really should be more careful about this, so we'll be sure to revisit this line later:

```swift
let string = String(data: data, encoding: .utf8)!
```

15:05 In order to receive the data available notification, we have to tell the file handle to wait for data and notify us. And to continue being notified, we have to do this again every time we receive the data available notification:

```swift
final class REPL {
    // ...

    private var stdOutToken: Any?

    init() {
        // ...
        
        stdOutToken = NotificationCenter.default.addObserver(forName: .NSFileHandleDataAvailable, object: stdOut.fileHandleForReading, queue: nil, using: { [unowned self] note in
            let data = self.stdOut.fileHandleForReading.availableData
            let string = String(data: data, encoding: .utf8)!
            print(string)
            self.stdOut.fileHandleForReading.waitForDataInBackgroundAndNotify()
        })

        process.launch()
        stdOut.fileHandleForReading.waitForDataInBackgroundAndNotify()
    }
    
    // ...
}
```

15:51 We ignore the stderr for now and check if we receive data from the standard output: when we run the app and execute a code block, output is indeed printed to the console — this time through our own pipeline. We notice that the output is received in chunks: it gets printed over multiple lines because we're using `print` with the default linefeed delimiter.

16:18 But receiving the output works, so we copy the code in order to receive standard error output as well. Later on, we can refactor this to get rid of some duplicate code.

17:41 Now we need a way to pass the output and error results from the REPL out to the view controller, so we add two callback parameters to the REPL initializer:

```swift
final class REPL {
    // ...

    init(onStdOut: @escaping (String) -> (), onStdErr: @escaping (String) -> ()) {
        // ...
        
        stdOutToken = NotificationCenter.default.addObserver(forName: .NSFileHandleDataAvailable, object: stdOut.fileHandleForReading, queue: nil, using: { [unowned self] note in
            // ...
            onStdOut(string)
            // ...
        })

        stdErrToken = NotificationCenter.default.addObserver(forName: .NSFileHandleDataAvailable, object: stdErr.fileHandleForReading, queue: nil, using: { [unowned self] note in
            // ...
            onStdErr(string)
            // ...
        })

        // ...
    }
    
    // ...
}
```

18:20 We use two separate callbacks because we want to highlight the standard error output differently than we highlight the normal output. Alternatively, we could have, for example, used a single callback that takes a `Result` enum.

18:55 In the view controller, we now have to move the configuration of the REPL instance into `viewDidLoad`, because we need to reference `self.output` from the two callbacks in order to append the received text:

```swift
final class ViewController: NSViewController {
    // ...
    var repl: REPL!
    
    // ...
    
    override func viewDidLoad() {
        super.viewDidLoad()
        repl = REPL(onStdOut: { [unowned output] text in
            output.textStorage?.append(NSAttributedString(string: text))
        }, onStdErr: { [unowned output] text in
            output.textStorage?.append(NSAttributedString(string: text))
        })
        // ...
    }
    // ...
}
```

20:30 We launch the app and see that the REPL output is now shown in the right-hand side text view. But the text is black, which makes it hard to see it against the dark background.

This is fixed by adding a foreground color attribute to the attributed string. We make the error text red, and we set the color of the standard output to `NSColor.textColor`, which takes dark mode into account — it’s dark or light depending on whether or not the system is in dark mode:

```swift
final class ViewController: NSViewController {
    // ...
    
    override func viewDidLoad() {
        super.viewDidLoad()
        repl = REPL(onStdOut: { [unowned output] text in
            output.textStorage?.append(NSAttributedString(string: text, attributes: [
                .foregroundColor: NSColor.textColor
            ]))
        }, onStdErr: { [unowned output] text in
            output.textStorage?.append(NSAttributedString(string: text, attributes: [
                .foregroundColor: NSColor.red
            ]))
        })
        // ...
    }
    // ...
}
```

## Next Steps

22:06 We still have some features on our to-do list. For example, it would be nice if the output text view automatically scrolls to the end when new text gets appended to it. We should also make the errors clickable so that we can easily jump to their corresponding code blocks and vice versa. Let's look at all of this in a future episode.

22:41 It's nice how easy it was to add code execution to our app. We just had to launch a Swift REPL and let it do all the work for us. And by the way, this approach isn't specific to Swift; we also could've wrapped Ruby or any other language. If we want to, we could even add the possibility to do shell scripting through our app. However, let's stay focused on Swift and look at how we can improve our app next week.