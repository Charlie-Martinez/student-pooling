# Student-Pooling

A carpooling Mobile App for University Students

Early development.

**Stack:** Go + Firebase + React Native (Expo)

## Setup

Requires Go 1.26+, Node.js, and the Firebase service account JSON
(`firedb_config.json`, ask Lew) in `backend/`

```bash
git clone https://github.com/Software-Development-Capstone/Student_Pooling.git
cd Student_Pooling
cd backend
go mod download
go run ./src
```

You should see `Server is running on port 8080...`

If Firebase fails to connect, the server still starts but database endpoints
return `503`. The log line above the startup message says why.

Then open a second terminal (leave the first one running) and start the app:

```bash
cd frontend
npm install
npx expo start
```

Type `w` to open the app in your browser.

## Configuration

All optional since each falls back to a default anyways.

| Variable | Default |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_FILE` | `firedb_config.json` in `backend/` |
| `FIREBASE_DB_URL` | the project's RTDB URL |
| `PORT` | `8080` |
| `REQUIRE_LOGIN` | off, which means dev mode (see [Testing without logging in](#testing-without-logging-in)) |

## How login works

Each person has two records which are linked by the ID Firebase gives their account
(the `uid`):

- **Firebase account:** email and password. Firebase stores and checks these
  so the server never sees a password.
- **Profile:** name, home address, and whether they have a car. Saved in our
  database at `users/{uid}`.

Step by step:

1. **Sign up.** The app creates the Firebase account with a `charlotte.edu` or
   `uncc.edu` email and a password.
2. **Log in.** The app sends the email and password to Firebase. If they match
   Firebase gives the app a **login token** which is a signed pass that says who the
   person is. If they don't match, there's no token and the app shows an error.
3. **Send the token.** Every request to the server includes the token in a
   header: `Authorization: Bearer <token>`.
4. **Check the token.** The server runs `getSignedInUser` (`backend/src/auth.go`):
   - Is the token real? Firebase signs every token, so we verify it.
   - Is the person allowed in? The facts inside the token (called **claims**)
     must show a `charlotte.edu` or `uncc.edu` email.
5. **Load the profile.** The app calls `GET /users/me`. The server takes the ID
   from the token and reads `users/{uid}` from the database.
   - No profile yet gives `404` and the app shows a form and sends it to `POST /users`.
6. **Share it across screens.** `frontend/src/lib/user-context.tsx` loads the
   profile once and every screen reads it from there, so switching screens
   doesn't reload anything.
7. **Stay logged in.** Tokens expire after about an hour and the Firebase
   library gets a new one. Closing and reopening the app keeps you logged in.
8. **Log out.** Firebase forgets the token and the app goes back to the login
   screen.

The server never trusts an ID or email sent in a request body, because anyone
can send a request. It only trusts what's inside the token (except in dev mode,
below).

### Known limitations

-  **Emails aren't verified.** Normally on sign up Firebase handles sending a "verify email"
   link to the signed up email, but it does this using a firebase email which UNCC seems
   to be blocking. I tried making a new noreply.studentpooling@gmail.com email, but it 
   also failed which I suspect UNCC blocked since it was a brand new email.
   The app checks that an email ends in `charlotte.edu` or `uncc.edu`, but doesn't do 
   the verification link check thing.

### Testing without logging in

By default the server runs in **dev mode**, so you can test endpoints without logging in:

- No `Authorization` header: you act as the demo user already in the database
  (`defaultDevUserID` in `backend/src/auth.go`). This is what the app uses for now.
- `Authorization: Dev alice`: you act as a test user called `alice`. Use
  different names to test with more than one person.
- Real login tokens from the app still work the same as always.

```bash
curl.exe -H "Authorization: Dev alice" http://localhost:8080/api/users/me
```

To require real logins, start the server with `REQUIRE_LOGIN` set to `true`.
In PowerShell (it lasts until you close that terminal):

```powershell
$env:REQUIRE_LOGIN="true"
go run ./src
```

When the server starts, it prints which mode it's in. Dev mode will need to be removed if
we ever deploy or anyone could act as any user.

## Endpoints

All prefixed with `/api`, JSON in and out. More endpoints to come.
Everything except `/health` needs a login token (`Authorization: Bearer <token>`),
unless the server is in dev mode (which it is by default).
See [How login works] above.

GET    /health

GET    /users/me                 Get your own profile
PUT    /users/me                 Replace your own profile
GET    /users/{userID}           Get one user
POST   /users                    Create your profile

POST   /messages                 Send a message
GET    /messages/{userA}/{userB} Conversation between two users

A user generally looks like:

```json
{
  "id": "12345",
  "firstName": "John",
  "lastName": "Doe",
  "email": "john@charlotte.edu",
  "homeAddress": "123 Main St",
  "hasCar": true
}
```

Emails must end in `@charlotte.edu` or `@uncc.edu`. User ID and email come from
the login. Message IDs and timestamps are auto generated.

## Quick test

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/users/me   # in dev mode: the demo user's profile
```
