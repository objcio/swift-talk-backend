00:06 In this episode, we're going to first add the functionality to invalidate signup links for team members, which can be useful if, for example, the link has been shared too many times. And second, we'll write a test for signing up as a team member.

## Invalidating Signup Links

00:38 A user can find a signup link on their team members page, which they can then share with people who may join their team. Next to this link, we want to add a button that invalidates the link by generating a new token.

00:51 We use the `button` helper to add a link in the view code. This helper takes a few parameters: the route to open (which we'll create in a bit), a text child node for the title, and a string with CSS classes. It also offers the possibility to ask the user to confirm the action. This is useful for warning the user that the current link will be invalidated and for offering them a chance to cancel:

```swift
Node.button(to: .account(.invalidateTeamToken), ["Generate New Signup Link"], classes: blueButtonClasses, confirm: "This invalidates the current signup link. Do you want to proceed?")
```

02:35 Then we create the new route that the button points to by adding a case to the `Route.Account` enum:

```swift
indirect enum Route: Equatable {
    // ...
    case account(Account)
    // ...
    
    enum Account: Equatable {
        // ...
        case invalidateTeamToken
        // ...
    }
    // ...
}
```

03:07 And we have to add the route to the router. Before, we had to provide transform functions for parameters, but this route doesn't have any parameters, so we only need to specify the constant for the routing library to do its job:

```swift
private let accountRoutes: Router<Route> = [
    .c("account") / [
        // ...
        .c("invalidate_team_token", .invalidateTeamToken),
        // ...
    ].choice(),
     register,
    ].choice().transform(Route.account, { r in
        guard case let .account(x) = r else { return nil }
        return x
    })
```

04:03 We get a compiler error saying we have to handle the new route in the interpreter, but we just add a fatal error so that we can at least test the button:

```swift
extension Route.Account {
    func interpret<I: Interp>() throws -> I {
        return I.requireSession { try self.interpret2(session: $0)}
    }
    
    private func interpret2<I: Interp>(session sess: Session) throws -> I {
        switch self {
        // ...
        case .invalidateTeamToken:
            fatalError()
        // ...
        }
    }
}
```

04:29 We build the server and refresh the page to see the button. If we click it, a confirmation dialog pops up asking if we wish to continue or cancel.

## CSRF

04:42 When we inspect the button element in the browser, we see that it's part of a form that also includes a cross-site request forgery (CSRF) token: 

```html
<form accept-charset="UTF-8" class=" button_to" action="/account/invalidate_team_token" method="POST">
  <input type="hidden" value="48b27d02-706b-476b-8343-4fe33f800536" id="csrf" name="csrf">
  <button data-confirm="This invalidates the current signup link. Do you want to proceed?" class=" c-button c-button--blue" type="submit"> Generate New Signup Link </button>
</form>
```

04:56 With this token, we can check that a received POST request actually comes from the user. Otherwise, a third party could send a link pointing to the route that invalidates our team token and, if we're logged in and open the link, it would do just that. By checking the CSRF token, we confirm that the request actually originates from the logged-in user.

05:33 The `button` helper we used automatically inserted this token, and in the interpreter, we use another helper to validate the request:

```swift
extension Route.Account {
    func interpret<I: Interp>() throws -> I {
        return I.requireSession { try self.interpret2(session: $0)}
    }
    
    private func interpret2<I: Interp>(session sess: Session) throws -> I {
        switch self {
        // ...
        case .invalidateTeamToken:
            return I.verifiedPost(do: { _ in
                return I.write("TODO")
            })
        // ...
        }
    }
}
```

06:14 When we click the button, we end up on the invalidate route, which says "TODO." If we tamper with the CSRF token in the browser inspector by changing a character, and if we then click the button, we don't reach the same route, but instead we end up with an error message saying something went wrong.

07:05 The `verifiedPost` helper does this security check for us by looking for the CSRF token in the POST data of the request and comparing this received token to the user's token.

## Resetting the Team Token

07:24 Now that we know we have a verified POST request, we can take the next step and update the user's team token to invalidate the current signup link.

We retrieve the user's data from the session in the form of a `Row<UserData>` — i.e. a `Row` struct that wraps an ID and a `UserData`. `UserData` is one of our structs whose fields correspond with a database table's columns, in order to be automatically inserted into and retrieved from the database. But it doesn't have an ID. The `Row` type stores the ID, and through its `data` property, we can access all other fields:

```swift
struct Row<Element: Codable>: Codable {
    var id: UUID
    var data: Element

    // ...
}
```

08:14 We set a new team token:

```swift
var user = sess.user
user.data.teamToken = UUID()
```

08:22 This only updates the team token in our local copy of the user. To update the user in the database, we let `UserData` generate an update query:

```swift
user.update()
```

08:58 After we run the query, we redirect back to the team members page:

```swift
extension Route.Account {
    func interpret<I: Interp>() throws -> I {
        return I.requireSession { try self.interpret2(session: $0)}
    }
    
    private func interpret2<I: Interp>(session sess: Session) throws -> I {
        switch self {
        // ...
        case .invalidateTeamToken:
            return I.verifiedPost(do: { _ in
                var user = sess.user
                user.data.teamToken = UUID()
                return I.query(user.update()) { _ in
                    return I.redirect(to: .account(.teamMembers))
                }
            })
        // ...
        }
    }
}
```

09:08 We refresh the team members page, click the "Generate New Signup Link" button, confirm to proceed, and get a link with a newly generated token. That completes our first task.

## Testing the Signup Flow

09:28 The second thing we want to do today is test the team member signup. More specifically, we want to test the flow, starting from entering on the landing page, and ending with being added as a team member and arriving on the homepage.

10:02 It's not important how the pages look, but we want to check that each page in the signup flow is connected to the correct route — the landing page should contain a login link to GitHub with a continuation back to us — and if so, we test that the correct queries are executed.

10:37 We add our first test and start with the team member signup landing page without a session (i.e. the user is not logged in). We need a team token for the team member signup route, and we take this token from a fake subscribed user:

```swift
func testTeamMemberSignup() throws {
    let token = subscribedUser.user.data.teamToken
    let subscribeWithoutASession = try Flow.landingPage(session: nil, Route.teamMemberSignup(token: token))
    // ...
}
```

12:14 Now we want to verify that this page links to the login route with the correct continuation:

```swift
func testTeamMemberSignup() throws {
    let token = subscribedUser.user.data.teamToken
    let subscribeWithoutASession = try Flow.landingPage(session: nil, Route.teamMemberSignup(token: token))
    subscribeWithoutASession.verify { page in
        testLinksTo(page, route: .login(continue: .account(.joinTeam(token: token))))
    }
}
```

12:47 This runs and the test succeeds. We check that this actually generates an error by changing the continuation to `.home`, and it fails like we expect.

## Testing with a Non-Subscribed User

13:11 Next, we test the flow with an already logged-in user who doesn't have premium access and isn't yet a team member. We create another test landing page:

```swift
let notSubscribed = try Flow.landingPage(session: nonSubscribedUser, .account(.joinTeam(token: token)))
```

14:07 If we already run the test with this statement, we get a failure because of a missing query. This makes sense, because the chosen route tries to load the team manager from the database and the test session doesn't yet know how to handle this query.

We add the query to the expected queries for this landing page, along with the result that the test session should use — i.e. the subscribed user from whom we took the token:

```swift
let notSubscribed = try Flow.landingPage(session: nonSubscribedUser, .account(.joinTeam(token: token)), queries: [
    QueryAndResult(query: Row<UserData>.select(teamToken: token), response: subscribedUser.user)
])
```

15:46 The way queries are abstracted is almost the same as how we abstracted [network requests](https://talk.objc.io/collections/networking). And so the way we test queries is very similar to how we test networking code, as can be seen in the episode about [testing our tiny networking library](https://talk.objc.io/episodes/S01E137-testing-networking-code). In short, for each test, we list the queries we expect, together with the results that should be used for each query, and we verify that exactly these queries get executed.

16:20 Our test still fails, because it's missing a query that adds the user to the team members. We add the expected query, which is the one we get from adding the non-subscribed user to the subscribed user's team members, and its result is void:

```swift
let notSubscribed = try Flow.landingPage(session: nonSubscribedUser, .account(.joinTeam(token: token)), queries: [
    QueryAndResult(query: Row<UserData>.select(teamToken: token), response: subscribedUser.user),
    QueryAndResult(query: subscribedUser.user.addTeamMember(id: nonSubscribedUser.user.id), response: ())
])
```

17:12 Now the test succeeds. Finally, we can also verify that the page then redirects to `.home`:

```swift
try notSubscribed.verifyRedirect(to: .home)
```

## About Testing

17:46 We're able to write our tests this way because our interpreter never returns a raw HTML output string, but rather an abstraction layer that we can inspect — a tree of nodes built up by our Swift enum mirroring HTML.

18:23 The same goes for our queries. When we call `I.query(\*...*\)`, we only describe a query using the `Query` struct. It's up to the interpreter to do something with this query. The interpreter that's active in production actually executes the query, but a test interpreter can do something different, like look up a result from a predefined array.

18:58 It's nice and easy to test flows this way, but each approach has its pros and cons. There are definitely benefits to actually sending requests and generating responses and testing the integration of all parts of the application (including the database).

19:24 It would also be useful to test on the view level whether the HTML is rendered correctly and perhaps even do some snapshotting to see if the page looks right. But none of that is covered here; we're only checking whether our routes are connected correctly and that they perform the correct queries.

## Conclusion

19:48 Over the last three episodes, we saw a whole range of features of our backend. We added migrations, routes, view code, and interpret code, and we wrote tests. We've basically shown everything there is to know about our backend on a high level. Maybe we can do some more episodes in the future, and we'd be happy to answer questions regarding this topic.

20:32 If you want to take a closer look at the source code of the backend, it's [available on GitHub](https://github.com/objcio/swift-talk-backend).
