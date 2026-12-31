00:06 Today we'll start working on a link checker for our [Markdown Playgrounds](https://github.com/objcio/markdown-playgrounds) app. Instead of building this feature into the app directly, we'll first write it in a command-line tool. From there, it'll be easy to pull the functionality out into a package that can be imported into an app or anywhere else we'd like to use it.

## Extracting Links from Markdown

00:28 We're going to be tying together a few different pieces of code we've written or used before, the first of which is the CommonMark library — a Swift wrapper around [cmark](https://github.com/commonmark/cmark). We'll use it to parse our sample Markdown string:

```swift
import CommonMark
import Foundation

let markdown = #"""
- [objc.io](https://www.objc.io)
- [local](#local)
- [401](http://httpstat.us/401)
- [timeout](http://httpstat.us/200?sleep=30000)
"""#
```

01:00 The Markdown contains various links: a normal link that works, a local link formatted like how it appears in our books, a link that results in a 401 status code (Unauthorized), and a link that times out. We'll see how the link checker handles each of these cases.

01:17 Our first step is parsing the Markdown into a `Node` (this type is defined by CommonMark):

```swift
let rootNode = Node(markdown: markdown)
```

01:47 Next, we apply the folding technique we explored with Wouter in [episode #152](https://talk.objc.io/episodes/S01E152-processing-commonmark-using-folds). This is done to extract all links from the parsed node:

```swift
var collectLinks: BlockAlgebra<[String]> = collect()
collectLinks.inline.link = { _, _, url in url.map { [$0] } ?? [] }
let links = rootNode.reduce(collectLinks)
```

02:40 Because we set an array of strings as the result type, the `collect` function returns an algebra that collects empty arrays by default. It does so by traversing the `rootNode` tree: when it visits a leaf node, it creates an empty array, and when it visits a parent node, it combines the empty arrays from its children into new, empty arrays. But by overriding the function for `link` nodes, we can choose to collect the URL strings from those nodes.

04:41 If this technique is new to you, we recommend going back to [episode #152](https://talk.objc.io/episodes/S01E152-processing-commonmark-using-folds) for an in-depth exploration of this way of folding.

05:08 Finally, we convert the links to actual `URL`s. We decide to discard any malformed URLs (because invalid input is a different problem that should be dealt with another time):

```swift
let urls = links.compactMap(URL.init)
```

## Checking URLs

05:45 In an extension of `URLSession`, we write the function that's going to check the URLs. For each URL, we create a `URLRequest` with its HTTP method set to `"HEAD"`, which slightly speeds up the process because we don't have to load the resource's body:

```swift
extension URLSession {
    func check(urls: [URL]) {
        for url in urls {
            var request = URLRequest(url: url)
            request.httpMethod = "HEAD"
            dataTask(with: request) { (data, response, error) in
                // ...
            }.resume()
        }
    }
}
```

06:45 Inside the completion handler of the URL loading task, we have to determine if the URL is loaded successfully. There are multiple ways of interpreting the results. For our use case, we'll consider the URL to be in working order if we receive status code 200:

```swift
extension URLSession {
    func check(urls: [URL]) {
        for url in urls {
            var request = URLRequest(url: url)
            request.httpMethod = "HEAD"
            request.timeoutInterval = 2
            dataTask(with: request) { data, response, error in
                let h = response as? HTTPURLResponse
                if h?.statusCode == 200 {
                    print("Success")
                } else {
                    print("Error: \(url)")
                }
            }.resume()
        }
    }
}
```

08:27 We can do a first test by checking the sample URLs, but because the loading is dispatched to a background thread, the main thread of our executable exits before the completion handler prints any results. To add some extra time to the main thread, we pause execution for 10 seconds:

```swift
URLSession.shared.check(urls: urls)
sleep(10)
```

We've also set the timeout of each request to two seconds so that it takes a bit less time to load the URL that is meant to time out.

09:26 When we run this, we get an error for the local link, as expected, as well as a successful load of the objc.io link, a 401 error, and a timeout error. We should report these results back instead of printing them to the console.

## Callback

09:57 We add a callback to the `check` function. This callback takes a `LinkCheckResult` struct, which holds a URL and an optional error. The error will be `nil` if the URL is loaded successfully. We also add a custom error type that we can pass on in case `URLSession` doesn't give us an error from the data task:

```swift
struct UnknownError: Error {}

struct LinkCheckResult {
    var url: URL
    var error: Error?
}

extension URLSession {
    func check(urls: [URL], callback: @escaping (LinkCheckResult) -> ()) {
        for url in urls {
            // ...
            dataTask(with: request) { data, response, error in
                let h = response as? HTTPURLResponse
                if h?.statusCode == 200 {
                    callback(LinkCheckResult(url: url, error: nil))
                } else {
                    callback(LinkCheckResult(url: url, error: error ?? UnknownError()))
                }
            }.resume()
        }
    }
}
```

12:21 And we move the printing of the results into a callback closure:

```swift
URLSession.shared.check(urls: urls, callback: { result in 
    print(result)
})
sleep(10)
```

12:39 Now we can see which URLs are causing which errors, and we discover that the link resulting in a 401 status code has an `UnknownError` because `URLSession` didn't provide an error.

## Multithreading

13:06 We need to get rid of the `sleep(10)` timeout, because we shouldn't be blocking the command line. And, eventually, when the link checker gets used in a GUI app, we'll also want to show some feedback regarding its progress.

13:50 As a first step of tracking the progress, we store the input URLs in a `Set`. This has the extra benefit that any duplicate URLs get discarded:

```swift
extension URLSession {
    func check(urls: [URL], callback: @escaping (LinkCheckResult) -> ()) {
        var remaining: Set<URL> = Set(urls)
        for url in remaining {
            // ...
        }
    }
}
```

14:23 In the data task's completion handler, we remove the loaded URL from the `remaining` set:

```swift
extension URLSession {
    func check(urls: [URL], callback: @escaping (LinkCheckResult) -> ()) {
        var remaining: Set<URL> = Set(urls)
        for url in remaining {
            // ...
            dataTask(with: request) { (data, response, error) in
                // ...
                remaining.remove(url)
            }
        }
    }
}
```

14:41 Unfortunately, the way we're accessing the set isn't thread-safe, because the completion handler can be called on a thread that's different than the main one.

The `Atomic` wrapper that we wrote before — and dedicated a [blog post](https://www.objc.io/blog/2018/12/18/atomic-variables/) to — provides a thread-safe way of accessing a variable. We wrap the `remaining` set in an `Atomic` and update the rest of our code:

```swift
extension URLSession {
    func check(urls: [URL], callback: @escaping (LinkCheckResult) -> ()) {
        let remaining: Atomic<Set<URL>> = Atomic(Set(urls))
        for url in remaining.value {
            // ...
            dataTask(with: request) { (data, response, error) in
                // ...
                remaining.mutate { $0.remove(url) }
            }
        }
    }
}
```

15:58 After removing the loaded URL from the set, we check if the set is empty, and if so, we call a second callback:

```swift
extension URLSession {
    func check(urls: [URL], callback: @escaping (LinkCheckResult) -> (), done: @escaping: () -> ()) {
        let remaining: Atomic<Set<URL>> = Atomic(Set(urls))
        for url in remaining.value {
            // ...
            dataTask(with: request) { (data, response, error) in
                // ...
                remaining.mutate { $0.remove(url) }
                if remaining.value.isEmpty {
                    done()
                }
            }
        }
    }
}
```

16:30 There are various alternatives to using two callbacks; we could have a single callback that takes an enum with cases for success, failure, and being done. Or we could decide to make the whole method blocking. In another approach, we could return a `Progress` that can be monitored.

16:58 But let's finish what we started by providing a `done` callback at the call site and using a dispatch group to make the main thread wait until the link checking is done:

```swift
let group = DispatchGroup()
group.enter()
URLSession.shared.check(urls: urls, callback: { result in
    print(result)
}, done: {
    group.leave()
})
group.wait()
print("Link checking done")
```

17:53 Running this, we see the link checking results printed to the console, immediately followed by "Link checking done."

18:02 We could also choose to create a dispatch group inside the link checking process. We would then `enter` the group for each URL that needs to be checked, and we'd `leave` in the data task callback. This would turn the URL checking method into a synchronous API.

But this decision is not only a matter of personal preference; it also depends on the information needed, because we wouldn't know which URLs are still in progress and which are done. 

Additionally, it doesn't really make sense for such a long-running task to be synchronous, because in most cases we would have to dispatch it to a background queue anyway.

## Up Next

18:48 We now have enough functionality in place to actually start using the link checker. Next time, we'll pull it out into a package so that we can include it in the Markdown Playgrounds app.
