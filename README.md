# Student-Pooling

A carpooling mobile app for university students, built as a senior software
development capstone at UNC Charlotte between August and December 2026.

**Stack:** Go + Firebase + React Native (Expo)

## Requires:

### Computer:

- Go 1.26+
- Node.js
- A Firebase service account key at `backend/firedb_config.json`. This is not
  in the repository and never should be: it carries a private key with full
  administrative access to the project. Create your own Firebase project and
  download a key from Project settings > Service accounts.
- A Google Maps key in `Student_Pooling/backend/.env` (optional, only for
  pickup order and detour times; copy `backend/.env.example` to start)
- GNU Make 4.4.1
- An Expo account (`make setup` asks you to log in)

### Phone:

- Expo Go (on your mobile device)

## Setup

1. Run the following commands

```bash
git clone https://github.com/Charlie-Martinez/student-pooling.git
cd student-pooling
```

2. Then from the Student_Pooling root directory run

```bash
make setup
```

- This will prompt you for a username and password for npx expo login if you haven't logged in yet as well as building everything for you for the backend and frontend.

3. Run the following command

```bash
make start
```

- On Windows the backend opens in its own PowerShell window and the app runs in the one you started from.

4. Go to the Expo Go app on your phone and connect to the Student Pooling app.

5. Make an account on the sign up screen with your `charlotte.edu` or `uncc.edu`
   email. Other emails are turned away. After that the app keeps you logged in.
   - Or log in as a test user: run `make seed` once, then use
     `test.asmith@charlotte.edu` with the password `TestPass123!`. See
     [Test users](#test-users) for the rest.

## Test users

`make seed` adds these to the Firebase test project. Running it again resets
them to what's listed here (including their passwords), so it's safe to run
any time. They're defined in `scripts/seed_users.go`.

**Every test user's password is `TestPass123!`** (unless whoever ran
`make seed` set `SEED_PASSWORD` to something else).

| Name            | Email (log in with this)        | User ID         | Car | Home                           | Messages with |
| --------------- | ------------------------------- | --------------- | --- | ------------------------------ | ------------- |
| Alice Smith     | `test.asmith@charlotte.edu`     | `test_user_001` | Yes | 9201 University City Blvd      | Bob           |
| Bob Johnson     | `test.bjohnson@uncc.edu`        | `test_user_002` | No  | 1000 N Tryon St                | Alice         |
| Charlie Davis   | `test.cdavis@charlotte.edu`     | `test_user_003` | Yes | 8800 J M Keynes Dr             | Evan          |
| Diana Prince    | `test.dprince@charlotte.edu`    | `test_user_004` | Yes | 400 South Tryon St             | Hannah        |
| Evan Wright     | `test.ewright@charlotte.edu`    | `test_user_005` | No  | 9500 JW Clay Blvd              | Charlie       |
| Fiona Gallagher | `test.fgallagher@charlotte.edu` | `test_user_006` | Yes | 1300 South Blvd                |               |
| George Harris   | `test.gharris@charlotte.edu`    | `test_user_007` | Yes | 600 W Trade St                 |               |
| Hannah Lee      | `test.hlee@charlotte.edu`       | `test_user_008` | No  | 2900 Eastway Dr                | Diana         |
| Isaac Martin    | `test.imartin@charlotte.edu`    | `test_user_009` | Yes | 200 S Cedar St                 |               |
| Julia Nguyen    | `test.jnguyen@charlotte.edu`    | `test_user_010` | No  | 5100 Park Rd                   |               |
| Kevin Owens     | `test.kowens@charlotte.edu`     | `test_user_011` | Yes | 5400 Central Ave               |               |
| Laura Patel     | `test.lpatel@charlotte.edu`     | `test_user_012` | No  | 7700 Pineville-Matthews Rd     |               |
| Michael Quinn   | `test.mquinn@charlotte.edu`     | `test_user_013` | Yes | 2600 W Mallard Creek Church Rd |               |

All the addresses are in Charlotte, NC. Alice, Diana, George and Kevin also
have a `googleCalendarSchedule` link saved on their profile.

### Test messages

Each conversation is a rider without a car asking a driver for a ride. The
times are set when `make seed` runs, so they always look recent.

**Bob and Alice** (about a day before seeding)

> **Bob:** Hey! Are you driving to campus Monday morning?
>
> **Alice:** Yeah, leaving around 8:15. Want a ride?
>
> **Bob:** That would be great, thanks! I'm on N Tryon.
>
> **Alice:** No problem, I'll text you when I'm close.

**Evan and Charlie** (about 4 to 5 hours before seeding)

> **Evan:** Do you have room for one more on Wednesdays?
>
> **Charlie:** Sure, my class is at 10 so I head out at 9:30.

**Hannah and Diana** (30 minutes before seeding)

> **Hannah:** Hi Diana, any chance you're going home after 5 today?

Log in as any of these people and their conversation shows up in the Messages
tab. You can also check them through the API. In testing mode you can act as a
test user by putting their user ID in a `Dev` header:

```bash
curl.exe -H "Authorization: Dev test_user_002" http://localhost:8080/api/messages
curl.exe -H "Authorization: Dev test_user_002" http://localhost:8080/api/messages/test_user_001/test_user_002
```

### Test friends and groups

**Log in as Alice to try the Friends tab.** She has a bit of everything.

| Who     | Friends             | Requests waiting for them | Requests they sent |
| ------- | ------------------- | ------------------------- | ------------------ |
| Alice   | Bob, Charlie, Diana | Evan, Hannah              | George             |
| Bob     | Alice               |                           |                    |
| Charlie | Alice, Evan         |                           |                    |
| Diana   | Alice, Hannah       |                           |                    |
| Evan    | Charlie             |                           | Alice              |
| George  |                     | Alice                     |                    |
| Hannah  | Diana               |                           | Alice              |
| Kevin   | Laura               |                           |                    |
| Laura   | Kevin               |                           |                    |

Everyone else starts with no friends, so they're good for testing search and
sending requests.

| Group                  | Owner (driver) | Members      | Schedule                                       | Size |
| ---------------------- | -------------- | ------------ | ---------------------------------------------- | ---- |
| Monday Morning Commute | Alice          | Alice, Bob   | Mon, Wed: 8:30 AM to 3:00 PM, Union Deck       | 4    |
| Uptown Crew            | Diana          | Diana, Alice | Tue, Thu: 9:30 AM to 5:00 PM, Cone Deck 1      | 4    |
| Early Birds            | George         | George       | Mon, Wed, Fri: 7:45 AM to 1:00 PM, East Deck 1 | 4    |
| North Side Riders      | Kevin          | Kevin, Laura | Tue, Thu: 10:00 AM to 4:30 PM, North Deck      | 3    |

Every group is on Find Ride. Monday Morning Commute and Uptown Crew have a
message or two in their group chats.

Only a group's owner can add or remove people, make someone else the owner,
or delete it. Everyone else can leave. So as Alice:

- Open **Monday Morning Commute** on the Groups tab to try removing Bob,
  making him the owner, or deleting the group.
- Open **Uptown Crew** to try leaving it.
- When adding a friend to a group she'll only see Monday Morning Commute.
  Charlie is a good one to try adding, since he's her friend but in neither
  group.

### Test schedules, Find Ride and addresses

Some things to try:

- **Bob** sees Uptown Crew and North Side Riders on Find Ride. At 15 min only
  Uptown Crew is left.
- **Hannah** already asked to join Monday Morning Commute. Log in as
  **Alice** and open that group to let her in.
- **Alice** and **Bob** already share addresses, so they see each other's on
  the group screen. Diana offered to share with Alice, so Alice can say yes.

Pickup order and detour times need a Google Maps key with the Routes API
turned on, saved in `backend/.env` (copy `backend/.env.example`). See
[Google Maps](backend/README.md#google-maps).

Running `make seed` again puts all of this back the way it was.

### Demo accounts

The test database also has made-up students and groups for presentations.
Their emails start with `demo.` and the password is `TestPass123!`. `make seed`
doesn't touch them.

## Testing vs production mode

`make setup` and `make start` run in testing mode. Each has a production version too:

| Command           | What it does                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| `make setup-test` | Same as `make setup`                                                                               |
| `make setup-prod` | Installs the exact package versions in `package-lock.json` (`npm ci`) and stops if lint fails      |
| `make start-test` | Same as `make start`. The backend is in dev mode, so requests without a login act as a test user   |
| `make start-prod` | The backend only accepts real logins (`REQUIRE_LOGIN=true`) and the app runs its production bundle |
| `make lint`       | Checks the frontend code with ESLint                                                               |
| `make seed`       | Adds test users you can log in as, plus test messages, to the Firebase test project                |

Use the names above, not `make setup -t` or `make start -p`. Make already uses `-t` and `-p` for its own flags.

Real logins work in both modes. Testing mode just also lets you hit the API
without one, which is handy with `curl` (see
[Testing without logging in](backend/README.md#testing-without-logging-in)).

## Before you push

```bash
make lint
```

`make setup-prod` runs the same check and fails if there are any problems, so
fix them before pushing.

See [CONTRIBUTING.md](CONTRIBUTING.md) for how we write doc comments and keep
the API description (`backend/openapi.yaml`) up to date.

## Project layout

| Folder      | What's in it                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/`  | Go API server. See [backend/README.md](backend/README.md) for endpoints, settings, and [how login works](backend/README.md#how-login-works) |
| `frontend/` | Expo app. Screens are in `src/app/`, shared code (login, API address, Firebase) is in `src/lib/`                                            |
| `scripts/`  | `start.ps1` / `start.sh` start the backend and app together (`make start` runs these), and `seed_users.go` adds test users to the database  |

## Current status

- **Done:**
  - Accounts: email and password sign up, log in and log out, creating your
    profile after sign up, and Edit Profile on the profile screen.
  - Messages: your conversations list, plus a chat screen to read and reply.
    You can only message friends and people in the same group.
  - Friends: search by name or email, friend requests, remove friends, and
    start a message from a friend.
  - Groups: a Groups tab, starting a group, adding friends, and a screen for
    each group where the owner can remove people, give the group to someone
    else, or delete it, and everyone else can leave.
  - Group chat for every group.
  - Campus schedules (Luke's preference sets) on the profile screen, and
    group schedules set by the owner (the driver).
  - Find Ride: groups that fit your schedule. You ask to join and the owner
    lets you in or says no.
  - Your next ride on Home, from your groups' schedules.
  - Address sharing: home addresses stay hidden until both people agree. A
    group's driver can always see their riders' addresses for pickups.
  - Google Maps: the backend now uses Google's Routes API (the old Directions
    and Distance Matrix APIs can't be turned on for new projects anymore).
    The key goes in `backend/.env` (see
    [Google Maps](backend/README.md#google-maps)).
  - Instant messages over a live connection. The chat screen only falls back
    to checking every 5 seconds while that connection is down.
  - Notifications: push notifications for messages, friend requests and
    requests to join, plus ride reminders the phone schedules itself (see
    [Push notifications](backend/README.md#push-notifications)). Push needs
    `npx eas init` first.
  - A switch on the profile screen to turn notifications off on that phone.
  - The driver sees their pickup route on a map on the group screen.
- **In progress:**
  - Pickup order on the group screen and detour times on Find Ride. These
    work with a key in `backend/.env`, but still need more testing with real
    addresses. The latest fix handles a group with only one rider.
  - "Sign in with Google" is hidden for now (commented out on the login and
    sign up screens) until it's finished. It needs OAuth client IDs from
    Google Cloud. Google sign in is also what will let the app read people's
    Google Calendars, which the backend's `GET /api/users/me/calendars`
    endpoint is ready for.

## About this repository

Student Pooling was built by five students as a senior software development
capstone at UNC Charlotte. This is a published copy of the team's repository
with the commit history preserved, so contributions remain attributable to the
people who made them.

| Contributor | Commits |
| --- | --- |
| Lewis Price | 63 |
| Charlie Martinez | 48 |
| Rahul Krishnappan | 8 |
| Luke Alconaba | 2 |
| carter1601 | 1 |

My own work was largely authentication and authorisation -- Firebase login for
web and phone, requiring a login token across the API, and scoping reads so a
user can only see their own profile and conversations -- along with the
schedules, Find Ride, group chat and address-sharing features across both the
Go backend and the React Native client, and the seed-data scripts.
