00:06 Today we want to improve the capabilities of our little agent. Last time, we implemented a single tool that lists the contents of a directory, which isn't very useful, but it was a good first example. Now the plan is to remove the `listFiles` tool and replace it with a `bash` tool so the agent can execute arbitrary bash scripts.

00:31 We're inspired by the [Pi coding agent](https://pi.dev/), which defines just four tools: `read`, `write`, `edit`, and `bash`. The `edit` tool is basically a more efficient version of `write`, so we can probably skip it for now. Let's start with `bash`. We won't pass a path to a script; we'll just pass the code directly. So to start, we define a required parameter called `code`:

```swift
enum MyTool {
    // ...

    static func all() -> [Tool] {
        return [
            Tool.functionTool(
                .init(
                    name: "bash",
                    description: "Executes a bash script",
                    parameters: .schema(
                        .type(.object),
                        .properties([
                            "code": .schema(
                                .type(.string),
                                .description("The code to run")
                            )
                        ]),
                        .required(["code"]),
                        .additionalProperties(.boolean(false))
                    ),
                    strict: true
                )
            ),
        ]
    }
}
```

01:13 We remove the `.listFiles` case and introduce a `.bash` case with a `code` string. In the initializer, we extract the code parameter from the untyped dictionary. The manual unwrapping is a bit of a hassle, but it's fine for now:

```swift
enum MyTool {
    case bash(code: String)

    init?(name: String, arguments: String) {
        guard name == "bash" else {
            return nil
        }
        guard let obj = try? JSONSerialization.jsonObject(with: arguments.data(using: .utf8)!), let params = obj as? [String: Any], let code = params["code"], let c = code as? String else {
            return nil
        }
        self = .bash(code: c)
    }

    // ...
}
```

## Implementing the Bash Tool

02:01 In the `run` method, we now have a string to execute. That means we need to create a `Process` and set the executable URL to `/bin/bash`, which is where the bash binary is located:

```swift
enum MyTool {
    // ...
    func run() throws -> String {
        switch self {
        case .bash(code: let code):
            let p = Process()
            p.executableURL = URL(filePath: "/bin/bash")


        }
    }
    // ...
}
```

02:53 For the arguments, we pass `-l` to load login configuration like profile files, and `-c` so we can pass the string directly as code to execute:

```swift
enum MyTool {
    // ...
    func run() throws -> String {
        switch self {
        case .bash(code: let code):
            let p = Process()
            p.executableURL = URL(filePath: "/bin/bash")
            p.arguments = ["-lc", code]

        }
    }
    // ...
}
```

03:19 After also passing in the code string, we call `p.run()` and then `p.waitUntilExit()`. That starts the process and blocks until it finishes. Then we need to read standard output, standard error, and the exit code, and we return everything in a combined string:

```swift
enum MyTool {
    // ...
    func run() throws -> String {
        switch self {
        case .bash(code: let code):
            let p = Process()
            p.executableURL = URL(filePath: "/bin/bash")
            p.arguments = ["-lc", code]

            try p.run()
            p.waitUntilExit()

            // todo: read stdout
            // todo: read stderr

            return [
                "stdout: \(stdoutText)",
                "stderr: \(stderrText)",
                "exit code \(p.terminationStatus)"
            ].joined(separator: "\n")
        }
    }
    // ...
}
```

04:47 Before we forget, we update the tool description to say that it executes the bash script and prints standard output, standard error, and the exit code. We wonder how much these descriptions influence the model, but it can't hurt to be precise:

```swift
enum MyTool {
    // ...
    static func all() -> [Tool] {
        return [
            Tool.functionTool(
                .init(
                    name: "bash",
                    description: "Executes a bash script and prints stdout, stderr, and the exit code",
                    parameters: .schema(
                        // ...
                    ),
                    strict: true
                )
            ),
        ]
    }
}
```

05:18 Now we create pipes for standard output and standard error, and we assign them to the process. That wires everything up so we can capture the output:

```swift
enum MyTool {
    // ...
    func run() throws -> String {
        switch self {
        case .bash(code: let code):
            let p = Process()
            p.executableURL = URL(filePath: "/bin/bash")
            p.arguments = ["-lc", code]

            let stdout = Pipe()
            let stderr = Pipe()
            p.standardOutput = stdout
            p.standardError = stderr

            try p.run()
            p.waitUntilExit()

            // todo: read stdout
            // todo: read stderr

            return [
                "stdout: \(stdoutText)",
                "stderr: \(stderrText)",
                "exit code \(p.terminationStatus)"
            ].joined(separator: "\n")
        }
    }
    // ...
}
```

05:57 After running the process, we read from the file handles. We call `readToEnd` on both the standard output pipe and the standard error pipe. Since the method returns optional data, we coalesce to empty data if needed. Then we decode the data into UTF-8 strings. This should give us everything we need to let the agent run scripts:

```swift
enum MyTool {
    // ...
    func run() throws -> String {
        switch self {
        case .bash(code: let code):
            let p = Process()
            p.executableURL = URL(filePath: "/bin/bash")
            p.arguments = ["-lc", code]

            let stdout = Pipe()
            let stderr = Pipe()
            p.standardOutput = stdout
            p.standardError = stderr

            try p.run()
            p.waitUntilExit()

            let stdoutData = try stdout.fileHandleForReading.readToEnd()
            let stderrData = try stderr.fileHandleForReading.readToEnd()
            let stdoutText = String(decoding: stdoutData ?? Data(), as: UTF8.self)
            let stderrText = String(decoding: stderrData ?? Data(), as: UTF8.self)

            return [
                "stdout: \(stdoutText)",
                "stderr: \(stderrText)",
                "exit code \(p.terminationStatus)"
            ].joined(separator: "\n")
        }
    }
    // ...
}
```

08:00 It's a bit scary that we don't yet ask for confirmation, so let's add a small guardrail. Before executing the bash script, we print the code the agent wants to run, and we ask for confirmation. We prompt with something like "sure?" and only proceed if the user enters a lowercase y. Otherwise, we return an empty string:

```swift
enum MyTool {
    // ...
    func run() throws -> String {
        switch self {
        case .bash(code: let code):
            print("bash", code)
            print("sure?", terminator: "")
            let conf = readLine()
            guard conf == "y" else {
                return ""
            }

            let p = Process()
            p.executableURL = URL(filePath: "/bin/bash")
            p.arguments = ["-lc", code]

            let stdout = Pipe()
            let stderr = Pipe()
            p.standardOutput = stdout
            p.standardError = stderr

            try p.run()
            p.waitUntilExit()

            let stdoutData = try stdout.fileHandleForReading.readToEnd()
            let stderrData = try stderr.fileHandleForReading.readToEnd()
            let stdoutText = String(decoding: stdoutData ?? Data(), as: UTF8.self)
            let stderrText = String(decoding: stderrData ?? Data(), as: UTF8.self)

            return [
                "stdout: \(stdoutText)",
                "stderr: \(stderrText)",
                "exit code \(p.terminationStatus)"
            ].joined(separator: "\n")
        }
    }
    // ...
}
```

09:42 Let's try it. If we ask to list the files in the root directory, the model suggests something like `ls -la /`, which looks reasonable. After we confirm, the script is executed and the agent sends the results back to the API, and then reports back to us:

![](https://d2sazdeahkz1yk.cloudfront.net/images/480-1.jpg)

10:29 The agent essentially forwards the output. Now let's try something slightly more complicated, like listing the files in the home directory. The model needs to resolve what the home directory is, but now that bash is available, it can do almost anything. It figures it out and executes successfully:

![](https://d2sazdeahkz1yk.cloudfront.net/images/480-2.jpg)

## Adding Read and Write Tools

11:02 If we also add `read` and `write` tools, we can create and execute small Swift programs. We add the new enum cases to `MyTool`:

```swift
enum MyTool {
    case bash(code: String)
    case read(path: String)
    case write(path: String, contents: String)

    // ...
}
```

11:34 For each new case, we need a `run` implementation and a tool description. The `read` implementation is straightforward. We read the contents of a file into a string and return it:

```swift
enum MyTool {
    // ...
    func run() throws -> String {
        switch self {
        case .read(path: let path):
            return try String(contentsOf: URL(filePath: path), encoding: .utf8)
        case .write(path: let path, contents: let contents):
            
        case .bash(code: let code):
            // ...
        }
    }
    // ...
}
```

12:22 For `write`, we take the `contents` string and write it to the specified path:

```swift
enum MyTool {
    // ...
    func run() throws -> String {
        switch self {
        case .read(path: let path):
            return try String(contentsOf: URL(filePath: path), encoding: .utf8)
        case .write(path: let path, contents: let contents):
            try contents.write(to: URL(filePath: path), atomically: true, encoding: .utf8)
        case .bash(code: let code):
            // ...
        }
    }
    // ...
}

```

12:42 Now we update the parsing logic in the `MyTool` initializer. We switch over the name and handle `"bash"`, `"read"`, and `"write"`. For any other name, we return `nil`. We'll come back to the implementations of the `read` and `write` cases:

```swift
enum MyTool {
    case bash(code: String)
    case read(path: String)
    case write(path: String, contents: String)

    init?(name: String, arguments: String) {
        switch name {
        case "bash":
            // ...
        case "read":
            fatalError()
        case "write":
            fatalError()
        default:
            return nil
        }
    }
    // ...
}
```

13:37 Now we update the tool descriptions. We can reuse the structure and adjust the name and description. For `read`, we describe it as "reading the contents of a file at a given path," with path as a required parameter. For `write`, we describe it as "writing contents to a file at an absolute path." This tool has two parameters: path and contents. Designing these tool schemas is almost an art in and of itself:

```swift
enum MyTool {
    // ...
    static func all() -> [Tool] {
        return [
            Tool.functionTool(
                .init(
                    name: "bash",
                    description: "Executes a bash script and prints stdout, stderr, and the exit code",
                    parameters: .schema(
                        .type(.object),
                        .properties([
                            "code": .schema(
                                .type(.string),
                                .description("The code to run")
                            )
                        ]),
                        .required(["code"]),
                        .additionalProperties(.boolean(false))
                    ),
                    strict: true
                )
            ),
            Tool.functionTool(
                .init(
                    name: "read",
                    description: "Reads the contents of a file at the specified path",
                    parameters: .schema(
                        .type(.object),
                        .properties([
                            "path": .schema(
                                .type(.string),
                                .description("The absolute path")
                            )
                        ]),
                        .required(["path"]),
                        .additionalProperties(.boolean(false))
                    ),
                    strict: true
                )
            ),
            Tool.functionTool(
                .init(
                    name: "write",
                    description: "Writes the contents to the file at the absolute path",
                    parameters: .schema(
                        .type(.object),
                        .properties([
                            "path": .schema(
                                .type(.string),
                                .description("The absolute path")
                            ),
                            "contents": .schema(
                                .type(.string),
                                .description("The contents of the file")
                            )
                        ]),
                        .required(["path", "contents"]),
                        .additionalProperties(.boolean(false))
                    ),
                    strict: true
                )
            )
        ]
    }
}
```

15:07 We then clean up the initializer. We deserialize the parameters once, extract the dictionary, and then branch for each tool. This makes the code inside each case a bit cleaner:

```swift
enum MyTool {
    case bash(code: String)
    case read(path: String)
    case write(path: String, contents: String)

    init?(name: String, arguments: String) {
        guard let obj = try? JSONSerialization.jsonObject(with: arguments.data(using: .utf8)!), let params = obj as? [String: Any] else {
            return nil
        }
        switch name {
        case "bash":
            guard let code = params["code"], let c = code as? String else {
                return nil
            }
            self = .bash(code: c)
        case "read":
            fatalError()
        case "write":
            fatalError()
        default:
            return nil
        }
    }
    // ...
}
```

16:01 For `read`, we extract the path from the parameters and cast it to a string:

```swift
enum MyTool {
    case bash(code: String)
    case read(path: String)
    case write(path: String, contents: String)

    init?(name: String, arguments: String) {
        guard let obj = try? JSONSerialization.jsonObject(with: arguments.data(using: .utf8)!), let params = obj as? [String: Any] else {
            return nil
        }
        switch name {
        case "bash":
            guard let code = params["code"], let c = code as? String else {
                return nil
            }
            self = .bash(code: c)
        case "read":
            guard let path = params["path"], let p = path as? String else {
                return nil
            }
            self = .read(path: p)
        case "write":
            fatalError()
        default:
            return nil
        }
    }
    // ...
}
```

16:34 For `write`, we extract both `path` and `contents`. That should complete the initializer:

```swift
enum MyTool {
    case bash(code: String)
    case read(path: String)
    case write(path: String, contents: String)

    init?(name: String, arguments: String) {
        guard let obj = try? JSONSerialization.jsonObject(with: arguments.data(using: .utf8)!), let params = obj as? [String: Any] else {
            return nil
        }
        switch name {
        case "bash":
            guard let code = params["code"], let c = code as? String else {
                return nil
            }
            self = .bash(code: c)
        case "read":
            guard let path = params["path"], let p = path as? String else {
                return nil
            }
            self = .read(path: p)
        case "write":
            guard let path = params["path"], let p = path as? String, let content = params["contents"], let c  = content as? String else {
                return nil
            }
            self = .write(path: p, contents: c)
        default:
            return nil
        }
    }
    // ...
}
```

17:36 It'd be good to print which files are read or written to:

```swift
enum MyTool {
    // ...
    func run() throws -> String {
        switch self {
        case .read(path: let path):
            print("Reading \(path)...")
            return try String(contentsOf: URL(filePath: path), encoding: .utf8)
        case .write(path: let path, contents: let contents):
            print("Writing\n\(contents)\nto \(path)...")
            try contents.write(to: URL(filePath: path), atomically: true, encoding: .utf8)
            return "ok"
        case .bash(code: let code):
            // ...
        }
    }
    // ...
}
```

18:41 Let's test it. We ask the agent to create a temporary directory and write and execute a simple Swift program that prints the numbers from one to ten:

![](https://d2sazdeahkz1yk.cloudfront.net/images/480-3.jpg)

19:30 The agent first proposes creating a temporary directory, and then writing and running a Swift file. After we confirm both bash executions, the agent tells us it ran the script and the output was the numbers one to ten:

![](https://d2sazdeahkz1yk.cloudfront.net/images/480-4.jpg)

## Testing and Observations

20:23 We didn't use the read tool in that example, but in theory, we could now point the agent at our Xcode project and have it modify files. It's not very efficient, since it reads and rewrites entire files instead of doing in-place edits, but conceptually, this is enough.

20:54 We can test `read` explicitly by asking it to print the Swift code it just created. It might not immediately use the read tool unless we explicitly instruct it. If we give it the `SimpleAgent.swift` file path and tell it to use the read tool, it should comply:

![](https://d2sazdeahkz1yk.cloudfront.net/images/480-5.jpg)

22:08 Now it actually reads the file and explains what it does. Real agents go further. Something that isn't obvious from our edited video is how long responses can take. Production coding agents usually stream responses to improve the user experience.

22:39 There are many possible extensions we could build from here. We could fork conversations, build a GUI, integrate feedback from Xcode, or connect it to the SwiftUI preview or console.

23:02 Taking a step back, if we observe what agents like Codex do, it's essentially this: reading and writing files and executing small scripts. This thin wrapper exposes the system to the model, and the heavy lifting usually happens on the server.

23:27 One important aspect for efficiency is a feedback loop, such as a test suite. In our example, we asked it to run the code, and we verified the output ourselves, but we could also have it generate and execute tests. For now, we'll leave it here and see how we can expand it next time.
