# Backend Setup

## Configuration

All optional since each falls back to a default anyways.

| Variable                        | Default                                                                                   |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `FIREBASE_SERVICE_ACCOUNT_FILE` | `firedb_config.json` in `backend/`                                                        |
| `FIREBASE_DB_URL`               | the project's RTDB URL                                                                    |
| `PORT`                          | `8080`                                                                                    |
| `REQUIRE_LOGIN`                 | off, which means dev mode (see [Testing without logging in](#testing-without-logging-in)) |
| `GOOGLE_MAPS_API_KEY`           | not set, so pickup order and detour times are off (see [Google Maps](#google-maps))       |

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
| PUT    | `/users/me/push-tokens`         | Save this phone's Expo push token (see [below](#push-notifications)) |
| DELETE | `/users/me/push-tokens?token=`  | Stop notifications to a phone, like when logging out            |
| GET    | `/users/search?q=`              | Find people by name or email (see [Friends](#friends))          |
| GET    | `/users/{userID}`               | Get one user (address only if you both agreed to share)         |
| POST   | `/users`                        | Create your profile                                             |
| GET    | `/messages`                     | Your conversations: who each is with and the newest message, newest first |
| POST   | `/messages`                     | Send a message to a friend or someone in your groups            |
| GET    | `/messages/{userA}/{userB}`     | Conversation between two users (you have to be one of them)     |
| GET    | `/live`                         | WebSocket that sends new messages as they're sent (see [below](#live-connection)) |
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
| PUT    | `/groups/{groupID}/schedule`    | Set your group's schedule                                       |
| GET    | `/groups/{groupID}/route`       | Pickup order (needs a Google Maps key)                          |
| POST   | `/groups/{groupID}/requests`    | Ask to join a group from Find Ride                              |
| GET    | `/groups/{groupID}/requests`    | Who has asked to join your group                                |
| POST   | `/groups/{groupID}/requests/{userID}/accept` | Let them in                                        |
| DELETE | `/groups/{groupID}/requests/{userID}` | Say no to their request, or cancel your own               |
| GET    | `/groups/{groupID}/messages`    | A group's chat, oldest first                                    |
| POST   | `/groups/{groupID}/messages`    | Send to a group's chat: `{"content": "..."}`                    |
| GET    | `/groups/matches?leeway=`       | Find Ride: groups that fit your schedule                        |
| GET    | `/users/me/preference-sets`     | Your campus schedules (see [below](#schedules-and-find-ride))   |
| POST   | `/users/me/preference-sets`     | Add one                                                         |
| PUT    | `/users/me/preference-sets/{setID}` | Change one                                                  |
| DELETE | `/users/me/preference-sets/{setID}` | Delete one                                                  |
| GET    | `/address-shares`               | Who you share addresses with (see [below](#group-chat-and-address-sharing)) |
| POST   | `/address-shares/{userID}`      | Offer to share addresses, or say yes to their offer             |
| DELETE | `/address-shares/{userID}`      | Say no, take back your offer, or stop sharing                   |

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
- You can only message friends and people in your groups.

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
updates both in one write. Deleting a group also deletes its chat and any
requests to join it.

### Schedules and Find Ride

The code is in `src/schedules.go` and `src/find_ride.go`.

A campus preference set (Luke's idea) is when someone needs to get to campus
and leave on some days, and which decks work for them:

```json
{
  "id": "1b2c...",
  "days": ["mon", "wed", "fri"],
  "arriveBy": "08:00",
  "arrivalDecks": ["Union Deck", "Snyder Deck"],
  "leaveAt": "15:30",
  "departureDecks": ["Union Deck"]
}
```

- A day can only be in one of your sets.
- Decks have to be from `parkingDecks` in `src/schedules.go`. The app has the
  same list in `frontend/src/components/schedule.tsx`.
- They're saved at `preferenceSets/{userID}/{setID}`, not inside the profile,
  because `PUT /users/me` replaces the whole profile.

A group's schedule is the same idea, but with one deck each way, plus
`maxMembers` (2 to 6, counting the driver) and `listed` (whether it's on Find
Ride). Only the owner can set it.

Find Ride (`GET /groups/matches`) shows groups that fit your schedule. A day
fits when both times are within `leeway` minutes of yours (30 by default).
Groups you asked to join always show first so you can cancel. Members stay
hidden until the owner lets you in.

Requests to join are saved like friend requests, at
`groupJoinRequests/{groupID}/{userID}` and `userJoinRequests/{userID}/{groupID}`.

### Group chat and address sharing

The code is in `src/group_extras.go`. Group chat is saved at
`groupMessages/{groupID}/{messageID}`.

Home addresses stay hidden until both people agree (proposal item D). One
person offers with `POST /address-shares/{userID}`, the other does the same to
say yes, and then they can see each other's address. `DELETE` stops it. You
can only share with friends and people in your groups.

A group's driver (the owner) can always see their riders' addresses, since
they need them for pickups. Joining the group counts as agreeing.
`GET /address-shares` looks like:

```json
{ "test_user_002": { "status": "rider", "homeAddress": "1000 N Tryon St" }, "test_user_004": { "status": "incoming" } }
```

### Live connection

The code is in `src/live.go`. `GET /live` is a WebSocket the app keeps open
while someone is logged in, so new messages show up right away instead of the
app checking every few seconds. WebSockets can't send headers, so the first
message the app sends is its login:

```json
{ "authorization": "Bearer <token>" }
```

(`"Dev test_user_002"` works in dev mode, same as the header.) The server
answers `{"type": "ready"}`, then sends an event every time a message is sent
to or by you:

```json
{ "type": "message", "message": { "id": "...", "senderId": "...", "receiverId": "...", "content": "hi", "sentAt": "..." } }
{ "type": "groupMessage", "groupId": "...", "message": { "id": "...", "senderId": "...", "content": "hi", "sentAt": "..." } }
```

A wrong login closes it with code `4001`. Nothing is saved for people who
aren't connected, so the app reloads its screens when it reconnects, and the
chat screen goes back to checking every 5 seconds while it's down.

The server keeps connections in memory, so this only works with one copy of
the server running. That's fine for now. If we ever run more than one, we'd
need something like Firebase listeners to pass events between them.

### Push notifications

The code is in `src/notifications.go`. Notifications go through
[Expo's push service](https://docs.expo.dev/push-notifications/sending-notifications/),
so we don't need our own Apple or Google accounts and the server needs no key.
After login the app sends its Expo push token to `PUT /users/me/push-tokens`
(`{"token": "ExponentPushToken[...]"}`), and it's saved at
`pushTokens/{userID}/{hash of the token}`. Logging out deletes it, and so does
Expo telling us the app was deleted.

People get a notification when:

- someone sends them a message, or sends one to a group chat they're in
- someone sends them a friend request or accepts theirs
- someone asks to join a group they own, or the owner lets them in

Tapping one opens the chat, group or Friends tab. Sending happens in the
background, so a slow or broken push never slows down or fails the request.

Ride reminders aren't sent from here. The app schedules them on the phone
(30 minutes before a group's arrive-by time and 15 before it leaves), so they
work without the server or internet.

People can turn notifications off with the switch on the profile screen. That
deletes the phone's push token here (the same as logging out) and cancels its
ride reminders. Turning them back on sends the token again. The setting is
saved on the phone, so it's per phone, not per account.

To get push notifications on a phone:

1. Run `npx eas init` once in `frontend/` (with the team's Expo account) so
   `app.json` gets an EAS project ID. Without one the app just skips push.
2. Use an iPhone with Expo Go, or a
   [development build](https://docs.expo.dev/develop/development-builds/introduction/)
   on Android. Expo Go on Android can't get push tokens anymore (since SDK 53),
   but ride reminders still work there.

### Google Maps

`src/route_finder.go` uses Google Maps for two things, and both need a
key in `GOOGLE_MAPS_API_KEY`:

- Pickup order (`GET /groups/{groupID}/route`): the quickest order for the
  driver to pick everyone up. Without a key the app says it isn't set up yet.
  The driver (the owner) also gets a `map` with the road to drive and where
  each stop is, which the app draws on the group screen. Riders don't, since
  it would show them where everyone else lives.
- Detour times on Find Ride: about how far out of the way the driver goes to
  get you. They're rounded up to the next 10 minutes so nobody can figure out
  where the driver lives.

The key needs the **Routes API** turned on in Google Cloud (the old Directions
and Distance Matrix APIs aren't used). Put it in `backend/.env`, which the
server reads when it starts and git ignores:

```powershell
Copy-Item .env.example .env   # then fill in GOOGLE_MAPS_API_KEY
go run ./src
```

A key set in the terminal (`$env:GOOGLE_MAPS_API_KEY="your key"`) wins over
the one in `.env`.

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
