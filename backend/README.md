# Backend Setup

## Configuration

All optional since each falls back to a default anyways.

| Variable                        | Default                                                                                   |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `FIREBASE_SERVICE_ACCOUNT_FILE` | `firedb_config.json` in `backend/`                                                        |
| `FIREBASE_DB_URL`               | the project's RTDB URL                                                                    |
| `PORT`                          | `8080`                                                                                    |
| `REQUIRE_LOGIN`                 | off, which means dev mode (see [Testing without logging in](#testing-without-logging-in)) |

You usually don't set these by hand. From the project root, `make start-test`
runs the server in dev mode and `make start-prod` runs it with
`REQUIRE_LOGIN=true`. From `backend/`, `make run` and `make run-prod` do the
same for just the server.

## How login works

Each person has two records which are linked by the ID Firebase gives their account
(the `uid`):

- **Firebase account:** email and password. Firebase stores and checks these
  so the server never sees a password.
- **Profile:** name, home address, and whether they have a car. Saved in our
  database at `users/{uid}`.

Step by step:

1. **Sign up.** The sign up screen creates the Firebase account with a
   `charlotte.edu` or `uncc.edu` email and a password (at least 6 characters).
   Firebase logs the new account in right away.
2. **Log in.** The login screen sends the email and password to Firebase. If they match
   Firebase gives the app a **login token** which is a signed pass that says who the
   person is. If they don't match, there's no token and the app shows an error.
   - `frontend/src/lib/auth-context.tsx` keeps track of whether someone is
     logged in, and `frontend/src/app/_layout.tsx` uses that to show either the
     login screens or the tabs. Nobody can reach the tabs without logging in.
3. **Send the token.** Every request to the server includes the token in a
   header: `Authorization: Bearer <token>`.
4. **Check the token.** The server runs `getSignedInUser` (`backend/src/auth.go`):
   - Is the token real? Firebase signs every token, so we verify it.
   - Is the person allowed in? The facts inside the token (called **claims**)
     must show a `charlotte.edu` or `uncc.edu` email.
5. **Load the profile.** The app calls `GET /users/me`. The server takes the ID
   from the token and reads `users/{uid}` from the database.
   - No profile yet gives a `404`, so the app shows a "Create Profile" form
     (`frontend/src/components/create-profile.tsx`) instead of the tabs. It
     sends the form to `POST /users`, and the tabs appear once it saves.
6. **Share it across screens.** `frontend/src/lib/user-context.tsx` loads the
   profile once and every screen reads it from there, so switching screens
   doesn't reload anything.
7. **Stay logged in.** Tokens expire after about an hour and the Firebase
   library gets a new one. Closing and reopening the app keeps you logged in.
8. **Log out.** Firebase forgets the token and the app goes back to the login
   screen. The **Log out** button at the bottom of the profile screen (tap your initial
   at the top of Home) does this.

The server never trusts an ID or email sent in a request body, because anyone
can send a request. It only trusts what's inside the token (except in dev mode,
below).

### Known limitations

- **Emails aren't verified.** Normally on sign up Firebase handles sending a "verify email"
  link to the signed up email, but it does this using a firebase email which UNCC seems
  to be blocking. I tried making a new noreply.studentpooling@gmail.com email, but it
  also failed which I suspect UNCC blocked since it was a brand new email.
  The app checks that an email ends in `charlotte.edu` or `uncc.edu`, but doesn't do
  the verification link check thing.

### Testing without logging in

By default the server runs in **dev mode**, so you can test endpoints without logging in:

- No `Authorization` header: you act as the demo user already in the database
  (`defaultDevUserID` in `backend/src/auth.go`). The app always sends a real
  login token now, so this is only for testing with `curl` and similar tools.
- `Authorization: Dev alice`: you act as a test user called `alice`. Use
  different names to test with more than one person.
- Real login tokens from the app still work the same as always.

```bash
curl.exe -H "Authorization: Dev alice" http://localhost:8080/api/users/me
```

To require real logins, run `make start-prod` from the project root, or start
the server yourself with `REQUIRE_LOGIN` set to `true`. In PowerShell (it lasts
until you close that terminal):

```powershell
$env:REQUIRE_LOGIN="true"
go run ./src
```

When the server starts, it prints which mode it's in. Dev mode will need to be removed if
we ever deploy or anyone could act as any user.

## Endpoints

All prefixed with `/api`, JSON in and out. This is the overview. The full
details of every endpoint (request and response shapes, every error code) are
in [openapi.yaml](openapi.yaml). See [CONTRIBUTING.md](../CONTRIBUTING.md) for
how to view it as a web page.
Everything except `/health` needs a login token (`Authorization: Bearer <token>`),
unless the server is in dev mode (which it is by default).
See [How login works](#how-login-works) above.

| Method | Path                            | What it does                                                    |
| ------ | ------------------------------- | --------------------------------------------------------------- |
| GET    | `/health`                       | Checks the server is up                                         |
| GET    | `/users/me`                     | Get your own profile                                            |
| PUT    | `/users/me`                     | Replace your own profile                                        |
| GET    | `/users/me/calendars`           | Your Google calendars and their events (see [below](#google-calendar)) |
| GET    | `/users/search?q=`              | Find people by name or email (see [Friends](#friends))          |
| GET    | `/users/{userID}`               | Get one user                                                    |
| POST   | `/users`                        | Create your profile                                             |
| GET    | `/messages`                     | Your conversations: who each is with and the newest message, newest first |
| POST   | `/messages`                     | Send a message (not to yourself)                                |
| GET    | `/messages/{userA}/{userB}`     | Conversation between two users (you have to be one of them)     |
| GET    | `/friends`                      | Your friends, requests sent to you, and requests you sent       |
| DELETE | `/friends/{userID}`             | Remove a friend (from both of your lists)                       |
| POST   | `/friends/requests/{userID}`    | Send a friend request                                           |
| DELETE | `/friends/requests/{userID}`    | Decline their request, or cancel yours                          |
| POST   | `/friends/requests/{userID}/accept` | Accept their request                                        |
| GET    | `/groups`                       | Groups you're in, newest first (see [Groups](#groups))          |
| POST   | `/groups`                       | Make a group: `{"name": "..."}`                                 |
| GET    | `/groups/{groupID}`             | One group (you have to be in it)                                |
| DELETE | `/groups/{groupID}`             | Delete a group you own, for everyone in it                      |
| POST   | `/groups/{groupID}/members`     | Add a friend to your group: `{"userId": "..."}`                 |
| DELETE | `/groups/{groupID}/members/{userID}` | Remove someone from your group                             |
| POST   | `/groups/{groupID}/leave`       | Leave a group (not if you own it)                               |
| PUT    | `/groups/{groupID}/owner`       | Make another member the owner: `{"userId": "..."}`              |

A user generally looks like:

```json
{
  "id": "12345",
  "firstName": "John",
  "lastName": "Doe",
  "email": "john@charlotte.edu",
  "homeAddress": "123 Main St",
  "hasCar": true,
  "googleCalendarSchedule": ""
}
```

Emails must end in `@charlotte.edu` or `@uncc.edu`. User ID and email come from
the login. Message IDs and timestamps are auto generated.

### Friends

Friends work like most apps: you send a request, they accept, and then you're
on each other's lists. The code is in `src/friends.go`.

- **Search** (`/users/search?q=`) matches anywhere in someone's name or email
  and ignores capitals. It needs at least 2 characters and returns up to 20
  people, never including you. People only see each other's name and email
  here, not their home address.
- Each search result has a `friendStatus` from your side: `none`, `friends`,
  `requested` (you sent them one) or `incoming` (they sent you one).
- Sending a request to someone who already sent you one makes you friends
  straight away.
- Removing a friend doesn't take them out of any groups.

The friend endpoints answer with your new status, like `{"friendStatus": "friends"}`.

In the database, everything is saved as lists of user IDs:

| Path                            | Means                                     |
| ------------------------------- | ----------------------------------------- |
| `friends/{a}/{b}`               | a and b are friends (saved both ways)     |
| `friendRequests/{to}/{from}`    | requests someone has received             |
| `sentFriendRequests/{from}/{to}`| the same requests, from the sender's side |

Requests are saved twice so both people can load theirs quickly. Every change
that touches more than one of these is a single database update, so it either
all saves or none of it does.

### Groups

A carpool group has a name, an owner (`ownerId`, whoever made it, usually the
driver, until they give it to someone else), and its members. The code is in
`src/groups.go`.

- Making a group makes you its owner and only member.
- Only the owner can add people (only their friends), remove people, give
  the group to another member, or delete it.
- Everyone except the owner can leave. The owner has to give the group to
  someone else or delete it first, so a group always has an owner. They also
  can't remove themselves.
- Only members can see a group. Anyone else gets the same `404` as a group
  that doesn't exist.
- Leaving and deleting answer with `204 No Content`. The other endpoints send
  back the updated group, with its members' names and emails filled in:

```json
{
  "id": "6f1c...",
  "name": "Monday Morning Commute",
  "ownerId": "test_user_001",
  "createdAt": "2026-10-02T13:00:00Z",
  "members": [{ "id": "test_user_001", "firstName": "Alice", "lastName": "Smith", "email": "test.asmith@charlotte.edu" }]
}
```

Groups are saved at `groups/{groupID}`, and `userGroups/{userID}/{groupID}`
lists the groups each person is in. Removing someone or deleting a group
updates both in one write.

### Google Calendar

`GET /users/me/calendars` reads the signed in person's Google Calendar live
from Google. Nothing is saved in our database.

The Firebase login token can't read Google Calendar, so this endpoint needs a
second token: a **Google access token** with the
`https://www.googleapis.com/auth/calendar.readonly` scope, sent in its own header.
The app gets that token when someone signs in with Google, which isn't built yet,
so for now you can only test this with a token from somewhere like Google's
[OAuth Playground](https://developers.google.com/oauthplayground/).

```bash
curl.exe -H "X-Google-Access-Token: <google token>" "http://localhost:8080/api/users/me/calendars?start=2026-10-05T00:00:00Z&end=2026-10-12T00:00:00Z"
```

- `start` and `end` are optional RFC3339 times. With neither you get the next
  7 days. The longest range is 31 days.
- Only calendars the person has turned on in Google Calendar are included, plus
  their main calendar. Cancelled events are left out.
- Repeating events (like a class every Tuesday) come back as one event per day.
- With `REQUIRE_LOGIN=true` the Google account has to match the logged in
  email, or you get a `403`.
- Google access tokens expire after about an hour. An expired one gives a `401`
  with "Google access token is invalid or expired". The app should get a new
  Google token when it sees that, not log the person out.

It returns a list of calendars:

```json
[
  {
    "id": "john@charlotte.edu",
    "name": "john@charlotte.edu",
    "primary": true,
    "events": [
      {
        "id": "abc123",
        "summary": "ITSC 3155",
        "location": "Woodward 106",
        "start": "2026-10-06T14:30:00-04:00",
        "end": "2026-10-06T15:45:00-04:00",
        "allDay": false,
        "busy": true
      }
    ]
  }
]
```

`busy` is `false` when the event is marked "Free" in Google Calendar.

## Quick test

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/users/me   # in dev mode: the demo user's profile
```
