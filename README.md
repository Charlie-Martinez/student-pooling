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

## Endpoints

All prefixed with `/api`, JSON in and out. More endpoints to come.

GET    /health

GET    /users                    List users
GET    /users/{userID}           Get one user
POST   /users                    Create a user
PUT    /users/{userID}           Replace a user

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

Emails must end in `@charlotte.edu` or `@uncc.edu`. IDs and timestamps are
auto generated.

## Quick test

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/users
```
