0:06 Let's write a command line tool in Swift today.
0:17 Command line tools are very useful, and they're easy to write in Swift. In doing so, we can reuse a lot of frameworks, such as Foundation and Cocoa — for example, we can use NSTextView to generate PDFs, or we can use Core Graphics to draw.
0:42 Let's get started and see how easy it is.

## Creating a Command Line Tool with Xcode

0:50 We begin by creating a new Command Line Tool project in Xcode. 
1:12 Then we see the project with a file named main.swift. If we run it, it'll execute and we'll see the standard output in the console.
1:32 For today's example, we want to generate a PDF out of a string, so we'll start by writing an extension on `String`. We add a method, `writePDF(to:)`, and within the method, we create a text view.
2:08 To use an `NSTextView`, we need to import Cocoa. Now we can set some properties: a default size, the string value, and lastly, the background color (for debugging):

```swift
import Cocoa

extension String {
    func writePDF(to url: URL) {
        let textView = NSTextView()
        textView.frame.size = CGSize(width: 200, height: 100)
        textView.string = self
        textView.backgroundColor = .red

        // TODO
    }
}
```


2:48 In order to generate a PDF, we have to use an `NSPrintOperation`, which we have to configure:

```swift
let printInfo = NSPrintInfo(dictionary: [
    NSPrintJobDisposition: NSPrintSaveJob,
    NSPrintJobSavingURL: url
])
let op  = NSPrintOperation(view: textView, printInfo: printInfo)
```

3:11 Now that we have the print job, we have to run it by calling `run`. Because we don't want to show any dialogs to the user, we disable those options:

```swift
op.showsPrintPanel = false
op.showsProgressPanel = false
op.run()
```


3:49 Given our method, we can try to generate a PDF with it. We create a string and call `writePDF` on it, and we write it to a file on the desktop:

```swift
"Hello".writePDF(to: URL(fileURLWithPath: "/Users/chris/Desktop/out.pdf"))
```

4:31 The PDF shows up with a nice red box. We won't focus on the formatting today, so it'll continue to look like this.

## Reading from the Standard Input

4:44 The next step is to read our input from the standard input and not hardcode the string. There are two common ways to do this: one way is to use `readLine()`, which reads from the standard input line by line. The other way, which we'll use, is to read the entire standard input at once, and we can use a file handle for this:

```swift
let data = FileHandle.standardInput.readDataToEndOfFile()
let string = String(data: data, encoding: .utf8)

string?.writePDF(to: URL(fileURLWithPath: "/Users/chris/Desktop/out.pdf"))
```

5:55 We don't have good error messages, but for now, this approach suffices. If we run the program from Xcode, it'll execute, but there's no standard input hooked up. So in order to test it, we'll use Terminal.app. We can drag the product into the terminal, and we'll get the path of the generated binary somewhere deep inside the derived data directory.
6:30 If we call it and pipe `echo "hello"` into the binary, we can verify our app works:

```
echo "Hello" | ./PDFGenerator
```

## Using the Swift Package Manager

6:40 This is one way to build a command line app, but we could also use Swift Package Manager. Swift Package Manager is still a work in progress, but it's already usable for writing a command line tool, and it's an alternative way of setting up your project without doing it through the Xcode UI.

7:18 Back in the terminal, we can create a new directory for the project. Inside that directory, we can call `swift package` to get some help output. We create an executable package, and the command line shows that some files are generated. The Package.swift file contains the package description, and in the Sources directory, we have the main.swift file. This package is independent of Xcode, so we can edit the files in any text editor: 

```
mkdir pdf-package
cd pdf-package
swift package --help
swift package init --type executable
```

8:40 We can simply run `swift build` and see that we can build the package from the command line. We can even run our executable from the command line. However, it's often convenient to use Xcode's features: for autocompletion, to go to definitions of methods, for documentation, and so on.

9:20 We can generate an Xcode project by executing `swift package generate-xcodeproj`. We can then open that project from the command line and start editing. In main.swift, we can add some code and build everything from the command line. We could also build from Xcode; however, building from Xcode is not the same as building on the command line: the built product is somewhere else (deep inside derived data). Even so, it does help a bit to check if your code is correct.

10:21 Let's copy the code from our previous project and put it into our new command line app. We can build it again and see that everything still works. 

## Command Line Arguments

10:58 The next step is parsing command line arguments. We need to do this all the time when passing in arguments, flags, and options. We can first show that it's easy to access these arguments by simply printing them out:

```swift
print(CommandLine.arguments)
```

11:32 The first element is the path of the executable, and the rest of the elements are the arguments (separated by whitespace). To build something that conforms to the expectations you have when working with UNIX command line tools, you'll have to put in quite a bit of work. You might want a `--help`, you want to get a warning if you specify the wrong option, and so on.

12:10 The [Commander](https://github.com/kylef/Commander) package by Kyle Fuller helps us parse command line arguments, and the Swift Package Manager allows us to specify it as a dependency. We simply grab the repository URL, open the `Package.swift` file in Xcode, and add Commander to the dependencies:

```swift
import PackageDescription

let package = Package(
    name: "pdf-package",
    dependencies: [
      .Package(url: "https://github.com/kylef/Commander.git", Version(0,5,0))
    ]
)
```

13:04 We can now run `swift build`, and the package manager will download the package from GitHub, including all the dependencies. We can see that it downloads the Spectre dependency, even though we only specified Commander as a direct dependency. This is because Spectre is a dependency of Commander, which we can verify in Commander's Package.swift.

13:40 In order to use the new packages in Xcode, we need to regenerate the Xcode project and then all the dependencies will be there. To do that, we can simply call `swift generate-xcodeproj` again. This is also useful if you want to see how something is implemented or what the interface looks like.

14:06 Let's try to use this. We can start by importing the Commander framework. There are some samples on the homepage, and we can paste one of them into our code:

```swift
command(
  Option("name", "world"),
  Option("count", 1, description: "The number of times to print.")
) { name, count in
  for _ in 0..<count {
    print("Hello \(name)")
  }
}.run()
```


14:35 If we build our changed package, we can test it. If we now run our binary with the wrong arguments, we get a nicely formatted help message without writing any additional code. It even verifies our input. For example, we can only specify the count option in combination with a valid number.

15:09 We can now adjust the pasted code for our purposes. We'll remove the name parameter and rename the `count` parameter to `width` and add a description. We can then move our old code inside the command. We convert the width parameter into a `CGFloat` and add it as a parameter to our `writePDF` method:

```swift
command(
    Option("width", 200, description: "The width of the text box.")
) { width in
    let data = FileHandle.standardInput.readDataToEndOfFile()
    let string = String(data: data, encoding: .utf8)
    
    string?.writePdf(to: URL(fileURLWithPath: "/Users/chris/Desktop/out.pdf"), width: CGFloat(width))
}.run()
```

16:05 If we build and run this, we'll see that we can now specify a custom width.

16:22 What we just did shows how easy it is to write command line tools with Swift. We use them all over the place — for example, we have tools to build our books, and we even have a small command line tool in Swift to generate the transcripts for these episodes. There, we can use the CommonMark wrapper we already have to extract the timestamps in the transcript and turn them into links.

16:54 It's really straightforward to build something useful with very little code, especially once you start using existing libraries, such as the Command library. The Swift Package Manager makes this quite easy.
