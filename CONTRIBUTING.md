# Contributing

How we write and document code in this project. Setup and running the app are
in [README.md](README.md).

## Before you push

```bash
make lint
```

If you changed an endpoint, also check the API description is still valid:

```bash
npx @redocly/cli lint backend/openapi.yaml
```

Three warnings are expected there: the server is `localhost` until we deploy,
`/health` has no error responses, and `/live` answers `101` (switching to a
WebSocket) instead of a `2xx`.

## Documentation style

The rule of thumb: **document what something is for and anything surprising,
not what each line does.** "Only the owner can do this" or "sorted by name" is
worth writing. "Loop over the members" isn't.

### Go (backend)

We follow Go's standard [doc comment](https://go.dev/doc/comment) style, which
is what `go doc` and editors show when you hover.

- Every top-level function, type, constant and variable gets a `//` comment
  right above it.
- The comment starts with the thing's name and is written in full sentences:

  ```go
  // loadGroup reads one group. exists is false if there's no such group.
  func loadGroup(groupID string) (group Group, exists bool, err error) {
  ```

- Handlers say who's allowed to call them and anything unusual about what
  they return, like "Owner only" or "answers 204 No Content".
- Fields that need explaining get their own comment, starting with the field
  name.
- The package overview, including which file holds what, is in
  `backend/src/doc.go`. Update it when you add a file.

See it all with `go doc -all ./src` from the `backend` folder.

### TypeScript (frontend)

We use [TSDoc](https://tsdoc.org) (`/** */`) comments, which your editor shows
when you hover over the name anywhere it's used. `//` comments don't show up.

- Every exported function, component, hook, type and constant gets a `/** */`
  comment right above it. So does each field of an exported type, if it needs
  explaining.
- Each screen's `export default function` gets one saying what the screen is
  and how you get to it.
- Use `@param`, `@returns`, `@throws` and `@example` only when they add
  something. TypeScript already shows the types.

  ```ts
  /**
   * Calls the Go API as the logged in person and returns the JSON it sends back.
   *
   * @param path - Everything after `/api`, like `/groups`.
   * @throws {@link ApiError} if the server answers with an error status.
   */
  export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  ```

- A file can start with a `//` overview of what's in it and what isn't
  ("Does not: make any requests").
- Use `//` inside functions and for things that aren't exported.

### The API

`backend/openapi.yaml` is the description of every endpoint, in the standard
[OpenAPI](https://spec.openapis.org/oas/v3.1.0) format. Change it in the same
commit as the endpoint, and keep `frontend/src/lib/api.ts` matching it.

To browse it as a web page, paste it into
[editor.swagger.io](https://editor.swagger.io), or build a page you can open
in your browser:

```bash
npx @redocly/cli build-docs backend/openapi.yaml -o api-docs.html
```

(`api-docs.html` is in `.gitignore`, so it won't get committed.)

### READMEs

- [README.md](README.md): setup, running the app, test logins, and the
  current status. Update "Current status" when you finish something.
- [backend/README.md](backend/README.md): how login works, settings, and an
  overview of the endpoints and how data is saved.
- When you change the test data in `scripts/seed_users.go`, update the
  "Test users" section of README.md too.
