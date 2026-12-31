00:06 Today we're going to look at wrapping [libgit2](https://libgit2.github.com) in order to use it for persistent storage in our Laufpark app.

We want some way to update the app's (mostly static) data without going through the App Store. The simplest idea is to zip the entire data into one file, upload it to our server, and download it into the app. But the downside is, even if we're smart and check the zip file's hash to see if there are changes to process, we're still downloading all the data anytime something has changed.

00:42 Instead, we'd like to explore using Git as our data storage. Since Git is such a proven technology, we get all the infrastructure around it for free. For example, by hosting the repository on GitHub, we can make branches, work on updates like adding new routes and landmarks, and accept pull requests against the data. 

On the client side, the app can do a `git pull` to check for updates and download just the changes — we can especially benefit from a differential download, because our data consists of lots of little files.

01:20 Using Git is probably a bit of overkill for this small project, but it's fun to wrap a C library, so let's get started.

01:28 The [libgit2](https://libgit2.github.com) homepage offers great reference documentation of all the functions, as well as lots of examples of how to use the library. This comes in handy because many commands we're used to, like `git pull`, aren't available in libgit2. Under the hood, `git pull` performs a series of operations to fetch, merge, and maybe do some work on the index, so we definitely have to keep this documentation within reach.

## Building libgit2

02:14 Our first step is to clone libgit2 into an empty directory:

```
git clone https://github.com/libgit2/libgit2.git
```

02:32 In the cloned repository, we create a new subdirectory where we'll build the library:

```
mkdir build
cd build
```

02:48 Following the documentation, we use [CMake](https://cmake.org) to build the contents of the parent directory. We set flags that tell CMake to create an Xcode project for us and to create a static library, and not a shared one, because we intend to use the library on iOS:

```
cmake -G Xcode -DBUILD_SHARED_LIBS:BOOL=OFF ..
```

03:48 After CMake finishes, we open the Xcode project it created and we let Xcode build it. There are a whole lot of files, so this takes a while, but Xcode is capable of building the project without any errors.

04:59 Now we can create a new Cocoa project for our wrapper, and we name it LibGitWrapper. We drag the `libgit2.xcodeproj` file into our blank project and set up the dependencies (all of these steps are described in the [documentation](https://libgit2.github.com/docs/guides/build-and-link/) as well). 

Under target dependencies in the "Build Phases" tab of our project, we add the "ALL_BUILD" target from the libgit2 project. In the "Link Binary With Libraries" section, we add all libraries from the libgit2 target, as well as some additional ones:

* libgit2.a
* libgit2internal.a
* libhttp-parser.a
* libz.tbd
* libcurl.tbd
* libiconv.tbd

06:14 Whenever we build our project, Xcode first builds the libgit2 project, and then in the linking step, it actually links the products from that dependency, along with the additional libraries.

06:31 In order to use libgit2 in our code, we have to add a bridging header to our project. We could add a temporary Objective-C file, which triggers Xcode to automatically create a bridging header, but we instead create it manually via the menu: File > New File > Header File. We name the new file `LibGitWrapper-Bridging-Header.h`, and we enter the same file name into the "Objective-C Bridging Header" field of the project's build settings.

07:33 Inside the header file, we import libgit2:

    #ifndef LibGitWrapper_Bridging_Header_h
    #define LibGitWrapper_Bridging_Header_h

    #import "../libgit2/include/git2.h"

    #endif

08:06 If we've done everything correctly, our project builds without any errors, and we get autocompletion of libgit2 functions, which we try out by printing the version constant to the console:

```swift
func applicationDidFinishLaunching(_ aNotification: Notification) {
    print(LIBGIT2_VERSION) // prints: 0.26.0
}
```

## Creating a Sample Repository

08:45 We complete our setup with a sample Git repository to work with:

```
mkdir testrepo
cd testrepo
git init
echo "Hello World" > README.md
git add .
git commit -m "Initial Commit
```

09:28 We'll soon need the path to this repository, so we immediately copy it to the clipboard:

```
pwd | pbcopy
```

09:43 Then we paste it into our code somewhere:

```swift
let path = "/Users/chris/Downloads/libgit/testrepo"
```

## Opening the Repository

09:53 We should be able to open the repository from code now. When we start typing `gitrepo`, code completion shows us a list of available functions. Although this is a C API, without the concept of classes, the code follows the convention of using function names that hint at a class-like organization. Functions prefixed with `git_repository_` are functions of a conceptual repository class.

10:34 The `git_repository_open` function takes two pointers. The first one is a pointer that the function can write to — this compares to a return value in Swift. The second one is the repository path — its type is `UnsafePointer<Int8>`, and that's how C strings get imported:

```swift
func git_repository_open(_ out: UnsafeMutablePointer<OpaquePointer?>!, _ path: UnsafePointer<Int8>!) -> Int32
```

11:09 Here's how Swift shines in dealing with C APIs. For the first parameter, all we need to do is create a `var` and pass in a reference to it. And Swift automatically converts a `String` to a C string for us, so we can just pass in our `path` variable for the second parameter:

```swift
let path = "/Users/chris/Downloads/libgit/testrepo"
var pointer: OpaquePointer? = nil
git_repository_open(&pointer, path)
```

12:13 On a side note: if we were to create the pointer variable with `let`, the code wouldn't compile because you can't convert an immutable variable to a `MutablePointer`.

12:28 Reading the documentation, we find that we should also check the return value of the open function. It returns `0` or an error code. For now, we'll check that we receive `0`:

```swift
let path = "/Users/chris/Downloads/libgit/testrepo"
var pointer: OpaquePointer? = nil
let result = git_repository_open(&pointer, path)
guard result == 0 else {
    fatalError()
}
```

13:11 Running this code, we get a mysterious crash. The documentation tells us we first have to call an initialization function. This also returns an `Int32`, but unlike the open function, this doesn't stand for an error code, so we ignore it:

```swift
git_libgit2_init()
```

13:56 Still, opening the repository doesn't succeed. It looks like a Git error, but in reality, it's caused by the app's sandboxing, which prevents us from working with the file system. When we turn off the "App Sandbox" capability of our project, the code runs without errors or crashes.

## Reading a Reference

14:29 Now that we've opened a repository, we can try doing something with it, like reading a reference. An example of a Git reference is a branch name like `master` pointing to a certain commit. We can use a function called `git_reference_dwim`:

```swift
git_reference_dwim(_ out: UnsafeMutablePointer<OpaquePointer?>!, _ repo: OpaquePointer!, _ shorthand: UnsafePointer<Int8>!) -> Int32
```

14:57 The function takes a `MutablePointer<OpaquePointer?>!`, which again is a reference to a variable for writing. The second parameter is a pointer to a repository. The last parameter is the reference's shorthand name — in our case, `master` is shorthand for `refs/heads/master`. Here too, we check the error code returned by the function:

```swift
var referencePointer: OpaquePointer? = nil
let result1 = git_reference_dwim(&referencePointer, pointer, "master")
guard result1 == 0 else {
    fatalError()
}
```

16:10 To test if we got a working reference, we can try to get its full name. We use a function that takes the reference pointer and returns a C string, which we convert to a Swift string:

```swift
let string = String(cString: git_reference_name(referencePointer))
print(string) // prints: refs/heads/master
```

## Memory Management

16:51 An important part of working with C libraries is managing memory, but we're not doing that yet. At some point after opening the repository, we have to free the memory the repository pointer is pointing to. But we can only do that after we're done with the repository, so we could move the lines in which we free the memory to the very end. In addition to the repository pointer, we also free the reference pointer:

```swift
git_reference_free(referencePointer)
git_repository_free(pointer)
```

18:03 This works, but it's hard to keep this code safe. If, instead of a fatal error, we return from a function when we encounter an error code, we could forget to free the repository. But moving the freeing code into a defer block helps to make sure it's always executed, no matter how we exit the scope:

```swift
let path = "/Users/chris/Downloads/libgit/testrepo"
var pointer: OpaquePointer? = nil
let result = git_repository_open(&pointer, path)
guard result == 0 else {
    fatalError()
}
defer { git_repository_free(pointer) }
```

19:05 This is an improvement, but the code is still quite complex and messy. On the one hand, it's easy to call C code, and Swift's automatic conversions are pretty cool, but on the other hand, it's hard to keep track of what we're doing where.

## Error Handling

19:25 The first thing we can do to improve our code is to factor out the error handling and try to improve the interface. Most of the functions in the libgit2 library follow the same pattern and return an error code. 

19:48 We can wrap calls to these functions in another function that throws instead of returning the error code. Then we can use Swift's error handling to clean up our code:

```swift
func wrap(_ fn: () -> Int32) throws {
    let result = fn()
    guard result == 0 else {
        // ...
    }
}
```

20:40 If we get an error, there's a libgit2 function called `giterr_last()` that can give us more information about what went wrong. This function returns an `UnsafePointer<git_error>!`. 

An `UnsafePointer`, as opposed to an `OpaquePointer`, contains something we know about in Swift. In this case, the `git_error` type is exposed in the header files. This is contrary to repository and reference pointers, which are of type `OpaquePointer` because the repository and reference structs aren't exposed in the header files.

21:58 Since `git_error` is exposed to Swift and we get a pointer to it, we can use it in our code through the pointer's `pointee` property, and this is how we can get the error message. We also create an error struct to wrap the message in and throw:

```swift
struct GitError: Error {
    let message: String
}

func wrap(_ fn: () -> Int32) throws {
    let result = fn()
    guard result == 0 else {
        let err = giterr_last()
        let message = String(cString: err!.pointee.message)
        throw GitError(message: message)
    }
}
```

23:32 All our calls to functions that return an error code can now be updated to use our throwing wrap function, and we no longer have to check the return value:

```swift
do {
    var pointer: OpaquePointer? = nil
    try wrap { git_repository_open(&pointer, path) }
    defer { git_repository_free(pointer) }

    var referencePointer: OpaquePointer? = nil
    try wrap { git_reference_dwim(&referencePointer, pointer, "master") }
    defer { git_reference_free(referencePointer) }

    // ...
} catch {
    print(error)
}
```

24:37 In order to test the error handling, we can try using a wrong path to let the opening of the repository fail. In doing so, now the error is printed to the console, which makes it much easier to see what's going wrong:

```
GitError(message: "failed to resolve path \'/Users/chris/Downloads/libgit/testrepo1\': No such file or directory")
```

## Using Classes

25:00 We're well on our way to cleaning up our code, but another thing we can do to improve it is to abstract away the memory management. Even though we have our defer statement close to the opening of the repository, we can easily run into problems if we want to pass around a repository pointer.

25:29 Instead, we can manage pointers in a `Repository` class by tying the lifetime of a pointer to an object instance. As long as the instance is alive, its pointer's memory is kept. And when the instance deinits, we free the memory:

```swift
final class Repository {
    var pointer: OpaquePointer? = nil
    
    init(open path: String) throws {
        try wrap { git_repository_open(&pointer, path) }
    }
    
    deinit {
        git_repository_free(pointer)
    }
}
```

26:17 We're following the libgit2 naming here by calling the initializer `init(open:)` instead of `init(path:)`. This makes it easy to use libgit2's documentation.

27:37 Back in our sample code, we can use the `Repository` class and no longer have to worry about when to free the pointer's memory. And we can use the object's pointer property to pass to the dwim function:

```swift
let repo = try Repository(open: path)

// ...

try wrap { git_reference_dwim(&referencePointer, repo.pointer, "master") }
```

28:23 We can apply the same pattern and create a `Reference` class:

```swift
final class Reference {
    var pointer: OpaquePointer? = nil
    
    init(repository: Repository, dwim: String) throws {
        try wrap { git_reference_dwim(&pointer, repository.pointer, dwim) }
    }
    
    deinit {
        git_reference_free(pointer)
    }
}
```

30:35 To retrieve the name of a reference, we use a computed property:

```swift
final class Reference {
    // ...
    var name: String {
        return String(cString: git_reference_name(pointer))
    }
}
```

31:31 Our code now looks much more like Swift:

```swift
do {
    let repo = try Repository(open: path)
    let reference = try Reference(repository: repo, dwim: "master")
    print(reference.name)
} catch {
    print(error)
}
```

## Wrapping Up

31:47 By wrapping libgit2, we made memory management easier: we no longer have to think about pointers, as we're now dealing with objects. Secondly, we implemented type safety; instead of juggling opaque pointers — which all have the same type — we can call methods and properties on our objects.

32:17 Our wrapper closely mirrors libgit2 by representing the conceptual classes from C as actual Swift classes, and by checking for errors and throwing them as Swift errors. We could also abstract away the use of classes and work with value types instead, like [SwiftGit2](https://github.com/SwiftGit2/SwiftGit2) does.

33:10 So far, it's been fun to mirror the C library libgit2 and translate it into Swift. In a future episode, we can look more into the various pointer types and see how they work.