00:06 Last week, we started working on the team signup feature on our website. We ended up with providing team managers with a signup link to share with their teams, and on the page that link leads to, we displayed placeholder text. Today we'll continue working on this signup flow.

00:31 When someone opens the signup link, we have to let them create an account, and afterward we can add them as a team member. But there are a few edge cases to consider, one of which is the scenario where the invitee already has an account. We should think about what makes sense in that case — e.g. we probably should ask if they prefer the team membership or their own subscription.

## Signing In

01:10 Last time, we ended up displaying the token in the team member route:

```swift
extension Route {
    func interpret<I: Interp>() throws -> I {
        switch self {
        // ...
        case let .teamMemberSignup(token: token):
            return I.write("team signup \(token)")
        // ...
        }
    }
}
```

01:27 Now we'll take one of the other plain views — the thank you page of the gift subscription process — and adapt it to become the view we need here. We change the name of the function that creates the view to `joinTeam`, and we add the invite token as a parameter, because we'll need it after the user logs in with GitHub:

```swift
func joinTeam(token: UUID) -> Node {
    // ...
}
```

02:23 We only change the header on the page and the page title before we try running the server and seeing what else we need to change. In order to show the view in the browser, we write the result of the view function — instead of the placeholder string — to the response:

```swift
extension Route {
    func interpret<I: Interp>() throws -> I {
        switch self {
        // ...
        case let .teamMemberSignup(token: token):
            return I.write(joinTeam(token: token))
        // ...
        }
    }
}
```

03:26 The page almost looks good already: it has the main layout with the header and footer, but we need to change some of the text. We remove the gift icon, and instead of thanking someone for gifting a subscription, we tell the user they've been invited to join as a team member.

04:12 We also need a link that lets the invitee log in using GitHub. We copy this link from the subscribe page, and for now we use an existing route, `.collections`, as the continuation:

```swift
Node.link(to: .login(continue: .collections), classes: linkClasses, ["Sign in with GitHub"]),
```

05:21 We're still missing `linkClasses`, which is a local variable to the function from where we copied the link. Ideally, we'd move this styling information into some kind of shared styles namespace, but for now we pull the local variable out to the global scope and make it file-private:

```swift
fileprivate let linkClasses: Class = "c-button c-button--big c-button--blue c-button--wide"
```

06:18 Now we see the login link when we open the page:

![](https://d2sazdeahkz1yk.cloudfront.net/images/139-1.png)

06:29 When we click it, we go to GitHub to log in, and then we're redirected back to the collections page.

## Adding the joinTeam Route

06:39 Let's say we're working on a scenario where the user doesn't yet have an account. When we redirect back from GitHub, we want to go to a new route where we can add the new user to the inviter's team.

07:16 We add a note that we should still work out the other scenarios (for example, one where the user already has an account with us):

```swift
case let .teamMemberSignup(token: token):
    // todo: take into account different subscriber states?
    return I.write(joinTeam(token: token))
```

07:38 Going back to the case where the logged-in user is a new subscriber, we have to add a route that lets the user join the team of the person who invited them. We add it as a subroute of the account route:

```swift
indirect enum Route: Equatable {
    // ...

    enum Account: Equatable {
        // ...
        case joinTeam(token: UUID)
        // ...
    }
```

08:11 Then we have to add the new route to the router, just like we did last week, by supplying two functions — one to parse a response into the `.joinTeam` route, and one to return the token for the URL:

```swift
private let accountRoutes: Router<Route> = [
    .c("account") / [
        .c("thankYou", Route.Account.thankYou),
        .c("logout", .logout),
        .c("profile", .profile),
        .c("billing", .billing),
        .c("payment", .updatePayment),
        .c("team_members", .teamMembers),
        .c("join_team") / Router.uuid.transform({ .joinTeam(token: $0) }, { a in
            guard case let .joinTeam(id) = a else { return nil }
            return id
        }),
        deleteTeamMember,
    ].choice(),
     register,
    ].choice().transform(Route.account, { r in
        guard case let .account(x) = r else { return nil }
        return x
    })
```

10:02 One advantage of using subroutes is that we can bundle routes that share functionalities. All subroutes of `Route.account` require the user to be authenticated, so we check the session in the interpreter of the `.account` route, and then we defer the interpretation of each subroute to the `Route.Account` interpreter, passing along the session. 

11:27 This account interpreter needs to handle the new case, `.joinTeam`:

```swift
extension Route.Account {
    func interpret<I: Interp>() throws -> I {
        return I.requireSession { try self.interpret2(session: $0)}
    }
    
    private func interpret2<I: Interp>(session sess: Session) throws -> I {
        switch self {
        // ...
        case .joinTeam(let token):
            return I.write("todo \(token)")
        // ...
        }
    }
}
```

11:47 Now we can update the login continuation to this new route so that we are redirected there after a successful login:

```swift
Node.link(to: .login(continue: .account(.joinTeam(token: token))), classes: linkClasses, ["Sign in with GitHub"]),
```

## Saving the Team Membership

12:35 Once we get to this route, we have to check that the token is valid before saving the user's team membership. So we run a query to search for the team manager with the token.

13:11 To do this, we use our query helper that takes an SQL query. We've built a query abstraction, similar to `Resource` from our [tiny networking library](https://talk.objc.io/collections/networking), that bundles together a query and a function to parse the result from that query.

13:42 In our queries file, we wrote a query that selects the row of user data from the table based on a GitHub username, and we can copy this query and modify it so that it selects a user by their team token:

```swift
extension Row where Element == UserData {
    static func select(teamToken: UUID) -> Query<Row<Element>?> {
        return Row<UserData>.selectOne.appending(parameters: [teamToken]) { "WHERE team_token=\($0[0])" }
    }
}
```

14:14 To be clear: this `select(teamToken:)` function doesn't execute a query, but it returns a `Query` struct that describes both the query and how to parse its result:

```swift
struct Query<A> {
    var query: String
    var values: [NodeRepresentable]
    var parse: (PostgreSQL.Node) -> A
}
```

14:57 We build up the query using a few helpers. The `selectOne` helper takes the first row from the result. And with the `appending` helper, we append the WHERE clause that selects the rows containing the correct team token. We pass our parameters into it for escaping — just the token in this case — and in the trailing closure, we define how the parameters should be used in the query.

15:54 Back in the interpreter, we run the query and do something with the result — the row of user data of the team manager. If we can't find the team manager, the token is invalid, so we throw a `ServerError` with a private message (that gets logged) and a public message (for the user):

```swift
extension Route.Account {
    func interpret<I: Interp>() throws -> I {
        return I.requireSession { try self.interpret2(session: $0)}
    }
    
    private func interpret2<I: Interp>(session sess: Session) throws -> I {
        switch self {
        // ...
        case .joinTeam(let token):
            return I.query(Row<UserData>.select(teamToken: token)) { row in
                guard let teamManager = row else {
                    throw ServerError(privateMessage: "Invalid team token: \(token)", publicMessage: "This team signup link is invalid. Please contact your team manager for a new one.")
                }
                // ...
            }
        // ...
        }
    }
}
```

17:30 After this guard statement, we know the token is valid. Next we should check that the logged-in user doesn't already have access to Swift Talk. If they do, we redirect back to the original team member signup page so that we can handle all the edge cases there:

```swift
extension Route.Account {
    func interpret<I: Interp>() throws -> I {
        return I.requireSession { try self.interpret2(session: $0)}
    }
    
    private func interpret2<I: Interp>(session sess: Session) throws -> I {
        switch self {
        // ...
        case .joinTeam(let token):
            return I.query(Row<UserData>.select(teamToken: token)) { row in
                guard let teamManager = row else {/*...*/}
                guard !sess.premiumAccess else {
                    return I.redirect(to: Route.teamMemberSignup(token: token))
                }
                // ...
            }
        // ...
        }
    }
}
```

18:56 If the user doesn't yet have premium access, we can proceed to add them as a team member. To do so, we need to insert a row into the team members table. 

We first create a `TeamMemberData` struct to insert. This struct conforms to `Insertable`, which means it knows about its table name, and we can automatically generate an insertion query from it by calling the computed property `insert`.

21:01 After inserting the team member, we redirect the user to the homepage, where they should be able to enjoy their membership: 

```swift
extension Route.Account {
    func interpret<I: Interp>() throws -> I {
        return I.requireSession { try self.interpret2(session: $0)}
    }
    
    private func interpret2<I: Interp>(session sess: Session) throws -> I {
        switch self {
        // ...
        case .joinTeam(let token):
            return I.query(Row<UserData>.select(teamToken: token)) { row in
                guard let teamManager = row else {/*...*/}
                guard !sess.premiumAccess else {/*...*/}
                let data = TeamMemberData(userId: teamManager.id, teamMemberId: sess.user.id)
                return I.query(data.insert) { result in
                    // todo verify result isn't nil
                    return I.redirect(to: .home)
                }
            }
        // ...
        }
    }
}
```

21:43 For demonstration purposes, we comment out the check that the user doesn't have premium access, because otherwise we can't test the flow ourselves. After we do so, we click the signup link again, and we end up on the homepage. If we look at our account page, we see that we added our own account as a team member.

22:31 As a final step, we move the membership insertion query onto the team manager, which cleans up the call site in our interpreter:

```swift
extension Row where Element == UserData {
    // ...
    func addTeamMember(id teamMemberId: UUID) -> Query<()> {
        let data = TeamMemberData(userId: id, teamMemberId: teamMemberId)
        return data.insert.map { _ in () }
    }
    // ...
}
```

```swift
extension Route.Account {
    func interpret<I: Interp>() throws -> I {
        return I.requireSession { try self.interpret2(session: $0)}
    }
    
    private func interpret2<I: Interp>(session sess: Session) throws -> I {
        switch self {
        // ...
        case .joinTeam(let token):
            return I.query(Row<UserData>.select(teamToken: token)) { row in
                guard let teamManager = row else {/*...*/}
                guard !sess.premiumAccess else {/*...*/}
                return I.query(teamManager.addTeamMember(id: sess.user.id)) { result in
                    // todo verify result isn't nil
                    return I.redirect(to: .home)
                }
            }
        // ...
        }
    }
}
```

24:42 We always try to create helper functions like the one above, because it makes the interface more expressive about what the query does.

## To Be Continued

24:49 Next time, we'll add the option for the team manager to invalidate their signup link. Because they share the link wherever they need, it could be compromised or exposed too far, so it's a good if they can disable the link before it gets abused. This also allows us to look at how we handle POST requests and CSRF validation.
