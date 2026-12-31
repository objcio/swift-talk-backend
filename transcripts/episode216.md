00:06 In this episode, we finish optimizing our fuzzy match algorithm. Our test search currently takes 39 ms, and we want to get this down to 16 ms.

00:37 But first, we'll try searching in an even larger file base. We've downloaded a list of files of the Linux kernel, which consists of more than 70,000 strings. Using this list as our data, we'll see how fast we can make our algorithm.

01:02 After looking at concurrency, we'll talk about some ideas for additional experimentation.

## Searching the Linux File Base

01:17 We switch out the list of files we search in:

```swift
let linuxFiles = try! String(contentsOf: Bundle.main.url(forResource: "linux", withExtension: "txt")!).split(separator: "\n")

public let files = linuxFiles
```

01:44 We get a crash when we run our test, and this is because of an easy-to-solve bug: we run into an out-of-bounds exception if the needle is longer than the string we're searching in. The reason we haven't seen this issue before is that the strings in the Swift file base are all longer than the word "string" (our test needle).

We can check if the needle is longer than the string at the beginning and return `nil` if it is, because the string can't be a match in that case:

```swift
extension Array where Element: Equatable {
    public func fuzzyMatch3(_ needle: [Element]) -> (score: Int, matrix: Matrix<Int?>)? {
        guard needle.count <= count else { return nil }
        // ...
    }
}
```

02:47 Now the performance test reports 50 ms, and we set this as the baseline for searching in the longer list of files.

## Concurrency

03:10 The simplest way to get started with concurrency is by using the `DispatchQueue.concurrentPerform` API, which takes both a number of iterations and a block to execute for each iteration:

```swift
DispatchQueue.concurrentPerform(iterations: self.count) { ix in
    
}
```

03:36 The number of iterations we choose matters, and we'll have to figure out what works best, but we start out by simply using `self.count` as the number of iterations. This means we'll get a block for each string we want to search in. However, it doesn't necessarily mean that hundreds of blocks are going to be executed at the same time — this is entirely up to Grand Central Dispatch.

04:11 Inside each block, we receive the index of the iteration, and we use this to index into the list of strings and call the matching method on the corresponding string. Instead of calling `compactMap` on an array of strings, we now add the single string to a result array if it's a match:

```swift
extension Array where Element == [UInt8] {
    public func testFuzzyMatch(_ needle: String) -> [(string: [UInt8], score: Int)] {
        let n = Array<UInt8>(needle.utf8)
        var result: [(string: [UInt8], score: Int)] = []
        
        DispatchQueue.concurrentPerform(iterations: self.count) { ix in
            let element = self[ix]
            guard let match = element.fuzzyMatch3(n) else { return nil }
            result.append((element, match.score))
        }
        return result
    }
}
```

05:23 But the above approach is problematic, because we can't mutate the result array from multiple threads — we have to serialize this work. So we create a queue for appending results to the array, and we synchronously dispatch onto this queue:

```swift
extension Array where Element == [UInt8] {
    public func testFuzzyMatch(_ needle: String) -> [(string: [UInt8], score: Int)] {
        let n = Array<UInt8>(needle.utf8)
        var result: [(string: [UInt8], score: Int)] = []
        let resultQueue = DispatchQueue(label: "result")
        DispatchQueue.concurrentPerform(iterations: self.count) { ix in
            let element = self[ix]
            guard let match = element.fuzzyMatch3(n) else { return nil }
            resultQueue.sync {
                result.append((element, match.score))
            }
        }
        return result
    }
}
```

06:00 Calling `sync` on the queue is safe in this case because every block is independent from other blocks. In other words, there are no dependencies between blocks that could cause a gridlock of blocks waiting on each other.

06:33 When we run the test, we see that it finished in half the time: 24 ms.

## Reserve Capacity

06:56 Another thing we can try is reserving capacity for the result array upfront. We choose `self.count` as the capacity, which is more than we need, but it's a good start for this test:

```swift
extension Array where Element == [UInt8] {
    public func testFuzzyMatch(_ needle: String) -> [(string: [UInt8], score: Int)] {
        // ...
        var result: [(string: [UInt8], score: Int)] = []
        result.reserveCapacity(self.count)
        // ...
    }
}
```

07:32 Unfortunately, this makes the search 11 percent slower, so we undo this change.

## Chunks Per Core

07:52 We can also try to be a bit smarter about how we divide the file list in concurrent blocks. Using a list of 70,000 strings, we currently dispatch 70,000 blocks for matching strings. And then we also dispatch, say, 20,000 times onto the result queue. It might make a difference if we divide the list of strings into chunks.

08:24 We look up how many cores there are available to us, and we use that as the number of iterations:

```swift
let cores = ProcessInfo.processInfo.activeProcessorCount
let chunkSize = self.count/cores
```

09:14 Within the block, we calculate the start and end index of the chunk it operates on. And we have to make sure that the final chunk's end index doesn't exceed the array's overall end index:

```swift
extension Array where Element == [UInt8] {
    public func testFuzzyMatch(_ needle: String) -> [(string: [UInt8], score: Int)] {
        let n = Array<UInt8>(needle.utf8)
        var result: [(string: [UInt8], score: Int)] = []
        let resultQueue = DispatchQueue(label: "result")
        let cores = ProcessInfo.processInfo.activeProcessorCount
        let chunkSize = self.count/cores
        DispatchQueue.concurrentPerform(iterations: cores) { ix in
            let start = ix * chunkSize
            let end = Swift.min(start + chunkSize, endIndex)
            // ...
        }
        return result
    }
}
```

10:06 Now we have the chunk. We call `compactMap` on it like we did with the full array before, and then we dispatch onto the result queue to append the chunk's matches to the result array:

```swift
extension Array where Element == [UInt8] {
    public func testFuzzyMatch(_ needle: String) -> [(string: [UInt8], score: Int)] {
        let n = Array<UInt8>(needle.utf8)
        var result: [(string: [UInt8], score: Int)] = []
        let resultQueue = DispatchQueue(label: "result")
        let cores = ProcessInfo.processInfo.activeProcessorCount
        let chunkSize = self.count/cores
        DispatchQueue.concurrentPerform(iterations: cores) { ix in
            let start = ix * chunkSize
            let end = Swift.min(start + chunkSize, endIndex)
            let chunk = self[start..<end].compactMap {
                guard let match = $0.fuzzyMatch3(n) else { return nil }
                return ($0, match.score)
            }
            resultQueue.sync {
                result.append(contentsOf: chunk)
            }
        }
        return result
    }
}
```

11:40 The compiler now needs some help to figure out the type of the `chunk` array:

```swift
let chunk: [([UInt8], Int)] = // ...
```

12:04 We run the test and we have a 14 percent improvement in performance. After switching back to the Swift file base, the test runs in 11 ms, so we've reached our goal.

13:00 We've cleaned up our UI code by removing the old versions of the matching algorithm. And we're now calling the same method as our test to perform a search. When we run the app in release mode by launching it through Instruments, it feels responsive when we type a query into the search field.

13:49 The signpost calls are still in our code, and checking those measurements, we also see that it takes roughly 11 ms for searching for the word "string." Shorter strings, e.g. "s" or "st," take a longer time:

![](https://d2sazdeahkz1yk.cloudfront.net/images/216-1.png)

## Room for Improvement

14:23 We're happy with our results, so we'll leave our code like this. But there are several ways to approach improving the performance even more.

14:45 Given the fact that we're searching through lists of files, and that they're typically sorted alphabetically, there's usually a substantial overlap between entries that are next to each other. Instead of recomputing an entire score matrix for each string, it would save a lot of work if we could reuse the part of the previous string's matrix that describes the prefix that both strings have in common.

15:33 Another idea is to look at allocations. As the rest of our code gets more efficient, it can become more expensive to do lots of allocations. Instead of creating a matrix for each string, we could try using a single shared buffer as the matrix for all calls to the fuzzy match function.

16:17 Because we're using the `Matrix` data type, we might be doing more index math than we need to. We're not sure if it'd make a big difference, but we could experiment with pulling this index logic up to one for loop higher.

16:39 During our testing, we used a shared buffer for the matrix, and we found it was trivial to translate the method containing the matching algorithm to C. This improved the method's performance by 5 to 10 percent.

17:26 There are tradeoffs with all these steps. In the end, we've been able to make relatively simple changes and still dramatically improve the performance from hardly being able to type into the search field in the beginning. And with that, we conclude this series.
