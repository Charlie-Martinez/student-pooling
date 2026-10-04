# Student-Pooling

A carpooling Mobile App for University Students
Early development.

**Stack:** Go + Firebase + React Native (Expo)

## Requires:

### Computer:

- Go 1.26+
- Node.js
- Firebase service account JSON (`firedb_config.json`, look in the discord server for the updated file) in `Student_Pooling/backend/`
- GNU Make 4.4.1
- An Expo account (`make setup` asks you to log in)

### Phone:

- Expo Go (on your mobile device)

## Setup

1. Run the following commands

```bash
git clone https://github.com/Software-Development-Capstone/Student_Pooling.git
cd Student_Pooling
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

### Testing vs production mode

`make setup` and `make start` run in testing mode. Each has a production version too:

| Command | What it does |
|---|---|
| `make setup-test` | Same as `make setup` |
| `make setup-prod` | Installs the exact package versions in `package-lock.json` (`npm ci`) and stops if lint fails |
| `make start-test` | Same as `make start`. The backend is in dev mode, so requests without a login act as a test user |
| `make start-prod` | The backend only accepts real logins (`REQUIRE_LOGIN=true`) and the app runs its production bundle |
| `make lint` | Checks the frontend code with ESLint |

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

## Project layout

| Folder | What's in it |
|---|---|
| `backend/` | Go API server. See [backend/README.md](backend/README.md) for endpoints, settings, and [how login works](backend/README.md#how-login-works) |
| `frontend/` | Expo app. Screens are in `src/app/`, shared code (login, API address, Firebase) is in `src/lib/` |
| `scripts/` | `start.ps1` / `start.sh` start the backend and app together (`make start` runs these), and `seed_users.go` adds test users to the database |

## Current status

- **Done:** email and password sign up and log in, loading your profile.
  The backend can also send and read messages.
- **In progress:**
  - The Messages screen is always empty. It doesn't load anyone to message yet.
  - New accounts don't have a profile yet. There's no screen to fill one in
    after sign up.
  - There's no log out button yet.
  - "Sign in with Google" buttons are there but don't do anything. They need
    OAuth client IDs from Google Cloud. Google sign in is also what will let
    the app read people's Google Calendars, which the backend's
    `GET /api/users/me/calendars` endpoint is ready for.
