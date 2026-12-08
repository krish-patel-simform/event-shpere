Yes, your understanding is correct. You need a small Google setup, a table for the tokens, and a few API routes.

## Is registration needed?

Yes. In Google Cloud Console, for one project:

1. Enable the **Google Calendar API**.
2. Set up the **OAuth consent screen** and add your Google accounts as **test users**.
3. Create an **OAuth client ID** of type "Web application".
4. Add the **redirect URIs**. They must match exactly:
   - `http://localhost:3000/api/google/callback`
   - `https://your-app.vercel.app/api/google/callback`
5. Use the scope `https://www.googleapis.com/auth/calendar.events`. It's the narrowest scope that lets you create, update and delete events.

Put the client ID, client secret, redirect URI and a token encryption key in environment variables (also on Vercel).

**Watch out:** while the consent screen is in "Testing" status, Google expires refresh tokens after **7 days**. That's fine for a POC. The user just sees "Reconnect" once a week. A production app would need Google's verification for this scope.

## How the login works

This is separate from your email/password login. Calendar access is a "Connect Google Calendar" button inside the app.

1. The user clicks **Connect**. The server redirects to Google with `access_type=offline` and `prompt=consent`, so Google returns a refresh token. It also sends a random `state` value, which you check later to block forged callbacks.
2. The user picks an account and allows access, once.
3. Google calls your **callback route** with a `code`.
4. The server swaps the code for an **access token** (valid about 1 hour) and a **refresh token** (long-lived). It saves both.
5. From then on the user is never asked again. Before each Calendar call, the server uses the refresh token to get a new access token when the old one has expired.
6. If the refresh fails with `invalid_grant`, the user revoked access or the token expired. Set `status = needs_reconnect` and show the Connect button again. That is the only time they pick an account again.

Google only sends the refresh token on the first consent, so save it immediately.

## Where the token handling runs

Keep it on the server, in Next.js route handlers (`/api/google/*`). Never keep tokens in the browser, Redux or localStorage. If you put the table in JSON Server for the POC, encrypt the refresh token before saving and never return it from any API.

## Database tables

You need two tables.

**`calendarConnections`: one row per user**

| Field        | Purpose                                |
| ------------ | -------------------------------------- |
| id, userId   | owner                                  |
| googleEmail  | shown as "Connected as riya@gmail.com" |
| accessToken  | short-lived                            |
| refreshToken | encrypted, long-lived                  |
| expiresAt    | when the access token expires          |
| scope        | what was granted                       |
| status       | `connected` or `needs_reconnect`       |
| autoSync     | true or false (the toggle)             |
| connectedAt  |                                        |

**`calendarSyncedEvents`: one row per synced session**

| Field         | Purpose                      |
| ------------- | ---------------------------- |
| id, userId    |                              |
| sessionId     | which EventSphere session    |
| googleEventId | the ID Google gave the event |
| calendarId    | usually `primary`            |
| syncedAt      | last sync time               |

The second table is what makes update and remove possible. Without `googleEventId`, you can't find the event again.

## Sync, update and remove

| Action                   | What happens                                                                                                                                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sync button**          | For each agenda item: if there's no mapping row, call `events.insert` and save the `googleEventId`. If there is one, call `events.update`. Items removed from the agenda are deleted from Google too. |
| **Auto sync**            | The same sync function, run when `autoSync` is on and the agenda changes (add, remove) or the organizer changes a session time.                                                                       |
| **Remove from calendar** | Call `events.delete` for every `googleEventId`, then delete those mapping rows. The agenda itself is untouched.                                                                                       |
| **Disconnect**           | Revoke the token with Google, delete the connection row, and optionally run "Remove from calendar" first.                                                                                             |

Auto sync doesn't need push notifications from Google. Your own app triggers the sync when something changes. Build the **Sync button first**, then add auto sync as a toggle that calls the same function.

For each event, send `summary` (session title), `location` (hall and venue), `description`, and `start` and `end` as `dateTime` with `timeZone`. Add `extendedProperties.private.eventsphereSessionId` so you can recognise your events in Google later.

## Routes to build

```
GET    /api/google/connect      → redirect to Google
GET    /api/google/callback     → exchange code, save tokens
POST   /api/google/sync         → push agenda to calendar
DELETE /api/google/events       → remove synced events
DELETE /api/google/connection   → disconnect
GET    /api/google/status       → connected? email? autoSync?
```

Use the `googleapis` npm package. It handles the token refresh for you once you give it the saved refresh token.

If you like, I can write the OAuth callback and the sync function next.
