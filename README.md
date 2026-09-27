# Student-Pooling

A carpooling Mobile App for University Students
Early development.

**Stack:** Go + Firebase + React Native (Expo)

## Requires:

### Computer:

- Go 1.26+
- Node.js
- Firebase service account JSON (`firedb_config.json`, look in the discord server for the updated file) in `backend/`

#### Recomended:

- GNU Make 4.4.1

### Phone:

- Expo Go (on your mobile device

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

5. Go to the Expo Go app on your phone and connect to the Student Pooling app.
