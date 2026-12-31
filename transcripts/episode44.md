00:06 In this episode, we'll look at how to set up a server-side Swift project, which is something we actually want to use in a production app. In the end, it'll run on a Linux server somewhere in the cloud, so to write and test the code, we also need a local Linux environment. Today we'll go through the steps of setting this up. In a later episode, we can continue to actually do something useful with this infrastructure, implement routing and an API wrapping around PostgreSQL, etc.

01:02 We're going to use [Docker for Mac](https://docs.docker.com/docker-for-mac/) to run everything. At first we'll create a command line project for the web server and then "dockerize" it. To continue, we have to download and install Docker for Mac.

## Creating a Package

02:05 We start with an empty directory called `"swift-server"` and create everything from scratch. Using Terminal, we create a new Swift package in this directory, which results in the creation of a little bit of boilerplate code, like the `Package.swift` file:

```
swift package init --type executable
```

02:38 We want to run a web server, for which we'll use a library called [Curassow](https://github.com/kylef/Curassow), a relatively simple HTTP server. We copy the dependencies into our `Package.swift` file:

```swift
import PackageDescription

let package = Package(
    name: "swift-server",
    dependencies: [
      .Package(url: "https://github.com/kylef/Curassow.git", majorVersion: 0, minor: 6),
    ]
)
```

03:26 This specifies a version of the package that has to be downloaded from GitHub. If we run `swift build`, the package will be downloaded, along with all of its sub-dependencies.

03:51 We copy the sample code from Curassow's documentation to test our web server. This simply responds to each request with `"Hello World"`. We edit `main.swift`, which is in the Sources directory, and replace its content with the sample code:

```swift
import Curassow
import Inquiline

serve { request in
  return Response(.ok, contentType: "text/plain", content: "Hello World")
}
```

Note: we fixed the argument label from `body` to `content` because this has changed in Curassow's current version.

04:53 After compiling again with `swift build`, we run the new executable, `.build/debug/swift-server`, which starts the server process. The terminal reports that it's listening for requests on port 8000. When we open a browser window and go to `http://0.0.0.0:8000`, we receive our `"Hello World"` response.

## Using Docker

05:39 Our server is now running locally on our Mac, but we want to use it in a Docker environment to make sure everything also works on Linux. To migrate to Docker, we create a file called `Dockerfile` in our root directory. In it, we specify that we want to use a standard Swift image — this actually provides us with a Linux distribution with Swift installed. We also specify a working directory: 

```
FROM swift:3.0.2

WORKDIR /app
```

06:41 In the following lines, we write out the steps that should be taken to compile and run our image. First, we copy `Package.swift` and fetch its dependencies:

```
COPY Package.swift ./
RUN swift package fetch
```

07:05 Then, we copy our source code:

```
COPY Sources ./Sources
```

By separating this into two steps, we use a smart caching system. When building, Docker goes through these lines from top to bottom, and if any step contains changes, it decides to execute from that step forward. In other words, if we make changes to `Package.swift`, all the steps are executed. If we only change something in `main.swift`, Docker can reuse the cached packages and it doesn't have to download and compile everything again, with the exception of our source files.

08:04 The last two lines tell Docker to build and run:

```
RUN swift build
CMD ./.build/debug/swift-server
```

08:24 With this Dockerfile in place, we can go to the terminal and tell Docker to build. This command takes a name for the image, `"swift-server"`, and uses the current directory:

```
docker build -t swift-server ./
```

08:41 Building for the first time takes a while because Docker has to download the Linux distribution with Swift installed. Following our specification, Docker fetches the Swift image, creates the working directory, fetches the packages using the Swift package manager, copies our source files, and — in proper Docker lingo — builds our image and runs the container.

10:01 Now we can tell Docker to run our server. We use a flag, `-p 8000:8000`, which exposes the port to the host system, macOS:

```
docker run -p 8000:8000 swift-server
```

10:24 In our browser, we still get "Hello World" — this time from Linux.

## Composing Microservices

10:37 So we're running our Swift web server, but we'll also need a database server running PostgreSQL. We could return to our Dockerfile and add more steps to install PostgreSQL into our image, but instead, we should create a Docker Compose file that combines the web service and database service as so-called microservices. This allows us to fetch and use existing third-party images to build upon. By composing images, we'll also be able to separately use the database image during development later on.

11:47 We create a Docker Compose file, `docker-compose.yml`. In this file, we specify the Docker Compose version; the current version is 3, but we tested with version 2. Then we'll specify the two services we need, which we'll call `web` and `db`:

```
version: '2'
services:
  web:
  db:
```

12:43 For the `web` service, we have to specify a working directory. In our case, this should be the directory with the Dockerfile. Additionally, we specify the port mapping and dependency on the `db` service:

```
  web:
    build: .
    ports:
      - "8000:8000"
    depends_on:
      - db
```

13:19 For the `db` service, we also specify a `build` location, for which we'll use a subdirectory called `database`. In this directory, we'll include another Dockerfile for the database image, which we'll call `postgres`:

```
  db:
    build: database
    image: postgres
```

13:39 Let's create the `database` directory with its own Dockerfile. In this file, we'll tell Docker that we want to use `postgres` as the base image. We'll use one command to copy some initial SQL to set up our database, along with some dummy content. If we copy an SQL file into a specific directory, it'll get executed by Docker:

```
FROM postgres

COPY init.sql /docker-entrypoint-initdb.d/
```

14:39 Still in the `database` directory, we make the file called `init.sql`. In the file, we tell the database server to create a database, switch into that database, create a table, and insert one row:

```
CREATE DATABASE swift_talk;
\c swift_talk;
CREATE TABLE users (
  name text,
  age integer
);
INSERT INTO users (name, age) VALUES ('Chris', 32);
```

15:41 Now we can build this composite of two images by running from the root directory:

```
docker-compose build
```

16:03 It all feels a bit magical to us; the PostgreSQL image is built, the Swift image is built, the two are combined in some container and they can talk to each other, and port 8000 is the only thing that's exported to the outside system, macOS. Later, we can also expose PostgreSQL's default port 5432 to macOS in order to use the database on its own.

16:53 When the build is done, we can start running our image with `docker-compose up`, which starts the database server and the web server. The database container creates the database and the table and inserts our dummy data. In the browser, we'll still see `"Hello World"`, but now we can also try using our database. 

17:53 We test the database in a new Terminal tab. The following command connects to the database container and executes the psql utility, which we use to connect to PostgreSQL:

```
docker exec -it swiftserver_db_1 psql -U postgres -d swift_talk
```

18:10 When we execute this, we can ask the database about its relations and it shows the "users" table. We can then run `select * from users` and we'll get the dummy data we inserted:

```
 name  | age
-------+-----
 Chris |  32
(1 row)
```

18:29 The cool thing is, because we now know how to build this image, we can deploy exactly the same image in production. In principle it will work the same way, aside from some hardware differences.

18:54 As a final step, we'll generate an Xcode project. This gives us benefits like autocompletion and the ability to run locally, which is faster than compiling and building everything with Docker. We want to run our code locally and still be able to access the same database we would from the Linux container.

19:34 We create a custom Compose file, specifically for development, with just the database in it: `docker-compose-dev.yml`. We specify the version, like before, and then we only specify the `db` service. In this service, we expose port 5432 to the host system. This gives us access to the database from Xcode:

```
version: '2'

services:
  db:
    ports: 
      - "5432:5432"
```

20:47 We also make this file extend from our other YAML file by adding the following lines to the `db` service. We make a reference to the base file and specify the service that should be extended:

```
    extends:
      file: docker-compose.yml
      service: db
```

By doing this, we're building on top of the original YAML file, and we don't have to repeat our specifications.

21:23 If we want to run our image, we now have to specify which Compose file to use, using the flag `-f`:

```
docker-compose -f docker-compose-dev.yml up
```

Now only the database server should be running, without the web server. The browser shows a 404 error, as we expect.

21:59 Finally, we generate an Xcode project with our working directory:

```
swift package generate-xcodeproj
```

Then we open it:

```
open ./swift-server.xcodeproj/
```

22:17 In Xcode, we find all of our packages and our `main.swift` source under `swift-server`. After selecting the right scheme, we can build and run from Xcode, and in the browser we'll see that the web server is running again — this time from Xcode. This is great, because we can use functionality we already know, like setting breakpoints, debugging, etc.

23:22 This is basically the way we work: Xcode runs the web server and Docker is running a Linux container with everything else we need, like the database service. This provides us with a much faster way of working than having to rebuild the Docker image with every change in our source code.

23:47 It also means our development platform is now different from the production platform, so we have to keep testing that everything works on both platforms. Later on, we may also need to check for the platform our code is running on (using if statements like `#if os(Linux)`) to account for small differences between the macOS and Linux environments.

24:17 Our basic infrastructure is up and running. In a future episode, we'll actually start building something useful with our server.
