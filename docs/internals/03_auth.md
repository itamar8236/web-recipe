# Login, admin and guests

Built in, stored in D1. Endpoints are in [API → Auth](./01_api.md#auth).

## Passwords and sessions

- Passwords are stored only as a salted PBKDF2-SHA256 hash (WebCrypto,
  `src/password.js`), with its iterations and salt, so the cost can be raised later. Never
  logged.
- **One session row per device** (`src/session.js`). Two cookies, both HttpOnly,
  SameSite=Lax, 10 years, `Secure` on https: `device` (a random id, kept across logouts)
  and `session` (a random secret; only its SHA-256 is stored, in `sessions.token_hash`).
  Login upserts the device's row, so rows grow only with new devices; logout deletes it.
- **Log out all other devices** (in "My account", after an "are you sure?") deletes every
  row whose `user_id` is the user, except this device's. It matches who logged in, not
  `acting_as_user_id`, so while the admin is logged in as a user it logs out that user's
  own devices and never the admin's (this one or any other).
- Logins never expire. Changing your own username or password keeps every existing login,
  on every device, and doesn't ask for the old password: the owner's choice, since the
  session already proves who it is.
- Sign-up is open until 50 users exist, and never makes an admin.

## Approving sign-ups

- A sign-up is saved with `users.approved = 0` and logged in like anyone else, so it never
  types the password again. Until the admin approves it, every endpoint but
  `GET /api/auth/me`, logout and a guest's reads ([Guests](#guests)) answers 403
  `pending_approval` (one check in `index.js`, right after the session), and the frontend shows a waiting screen instead of the app,
  with "Check again", guest mode and log out. Once approved, the same login just works.
- The admin sees one card per waiting sign-up on Home, to approve or remove it. Removing
  deletes the row, which logs it out and frees its name and its place among the 50.
  Only a waiting user can be removed this way; an approved one is deleted only by themself
  ([Deleting an account](#deleting-an-account)).
- A waiting user is not in the admin's "log in as" list.
- Users from before approval existed, and the admin's bootstrap row, are approved by the
  column's `DEFAULT 1`; only sign-up writes 0.

## Deleting an account

- `DELETE /api/auth/me` deletes the user's row, and every table's `user_id` cascades
  (`schema.sql`): recipes, tags, pictures, "Recently deleted", imports and the logins on
  every device go with it, at once and for good, with no bin. Copies other users saved
  from Browse are their own recipes and stay. The name and the place among the 50 are free
  again.
- No password is asked, like changing it (the session proves who this is); the frontend
  asks "are you sure?" first, then reloads, so no screen keeps the deleted data.
- The admin can't delete themself (the schema's trigger refuses it too), so they don't see
  the button. While the admin is logged in as a user, it deletes that user, and the device
  is the admin again (`acting_as_user_id` goes NULL).
- An import still running for the user stops writing: its `llm_requests` row is gone, so
  every guarded write finds nothing.

## Admin login as a user

The one admin is set in the database (`users.is_admin`). `POST /api/admin/impersonate` sets
`sessions.acting_as_user_id` on this device's row; the schema's triggers refuse it for
anyone but the admin. From then on `getSessionUser` returns that user for **everything**
(account, tags, recipes, Browse, imports and model caps), exactly as if they had logged in,
while `user_id` still says who really logged in. That user is never the admin, so the admin
endpoints answer 403 until the device logs out; logging out deletes the row, so the next
login starts clean. The frontend reloads fully after switching, so no screen keeps the
admin's data.

## Guests

A guest uses the app with nothing reaching the database: their tags and recipes live in
memory in `frontend/lib/api.js` and are gone on reload ([Web UI → Data layer](./08_web-ui.md#data-layer)).
- **Browse works for a guest**: with no session, `GET /api/browse` and the picture of a
  public recipe answer like they do for a user (the guest sees every user's public recipes,
  having none of their own). That is the owner's choice: public recipes are already shown to
  every user, so reading them needs no account. Usernames show to anyone, as "Saved by".
- Imports, the AI tools, a recipe's picture and saving a copy from Browse need an account.
  A guest still sees them, turned off with a line saying they need a login, so they know
  the app can do it; the frontend never calls them for a guest, and the backend refuses
  them anyway (401).

## Login flow in the frontend

- `Shell` wraps the app in `AuthProvider` (`components/Auth.js`), which asks
  `GET /api/auth/me` once on load. Its status is `loading`, `error`, `anonymous`, `guest`
  or `user`.
- `anonymous` (a 401) shows `LoginScreen` **in place of the page**, with no `/login` route,
  so after logging in the user is on the page they opened.
- `error` (offline, a server error, `next dev` with no backend) never shows the login
  screen, since the user may well be logged in: it shows the reason, "Try again" and
  "Continue as guest".
- A wrong username or password shows one generic message, never which one was wrong.
- Every change of who uses the app (log in, sign up, log out, guest) calls `setGuestMode`
  and empties the guest's memory, so one person's data never shows for the next. Any
  request answering `not_logged_in` brings back the login screen. If logout fails, the user
  stays logged in and is told so.
- Cookies need the API's origin, so login works only on the Worker, never on `next dev`
  (`local-dev` skill).

## Known gaps and accepted trade-offs

- There is no login rate limit, and a password may be one character.
- Waiting sign-ups count toward the 50, so a flood of sign-ups can fill the app until the
  admin removes them. The admin isn't told about a new sign-up; they see it on opening Home.
