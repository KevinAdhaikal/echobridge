# EchoBridge

EchoBridge is a Vue and Bun app for one-to-one voice calls between friends. LiveKit carries the audio. EchoBridge stores accounts, sessions, friends, call history, and saved translation logs in SQLite.

## Local development

Install [Bun](https://bun.sh/) and the [LiveKit server](https://docs.livekit.io/transport/self-hosting/local/). From the repository root:

```bash
bun install --frozen-lockfile
cp .env.example .env
```

In one terminal, start LiveKit with its local development credentials:

```bash
livekit-server --dev
```

In another terminal, run `bun run dev`. Open the [web app](http://localhost:5173) or check [API health](http://localhost:3001/health). To try a call, sign in as two different users in separate browsers or browser profiles, accept a friend request, then place and accept the call. Both browsers need microphone permission.

Run `bun test` for the API tests or `bun run typecheck` for the frontend type check.

## Build and run a release

From the repository root:

```bash
bun install --frozen-lockfile
bun run build
bun run start
```

The Bun process serves the built frontend and the API on port `3001` by default. Set `HOST` and `PORT` to control the listener. Keep the repository layout and `apps/web/dist` in the release. For a separate frontend host, set `VITE_API_URL` before the build and set `WEB_ORIGIN` on the API.

### SQLite storage

Development and release use the same file-backed SQLite database at `data/echobridge.sqlite` by default. For a deployed release, mount a writable persistent directory and point `SQLITE_PATH` to it, for example `/var/lib/echobridge/echobridge.sqlite`. Use one API instance with that volume. Keep the database and its SQLite WAL files on the same volume. Startup creates missing tables and keeps existing data. The older in-memory version had no database file to migrate.

### LiveKit

Set these variables on the API server:

| Variable | Value |
| --- | --- |
| `LIVEKIT_URL` | Browser-reachable LiveKit WebSocket URL, for example `wss://rtc.example.com` |
| `LIVEKIT_API_KEY` | API key from the LiveKit server or Cloud project |
| `LIVEKIT_API_SECRET` | Matching server-side secret |

Serve EchoBridge over HTTPS for microphone access. Use a [single-node LiveKit server](https://docs.livekit.io/transport/self-hosting/deployment/) for a self-hosted deployment without a separate datastore. Leave the LiveKit `redis` section unset and set `room.auto_create: false`. In LiveKit Cloud, disable **Automatically create rooms on participant join** in the project settings. EchoBridge creates a room limited to two users after the recipient accepts. The browser gets a short-lived room token that can publish only microphone audio. See [LiveKit room management](https://docs.livekit.io/intro/basics/rooms-participants-tracks/rooms/) and [media ports and firewall setup](https://docs.livekit.io/transport/self-hosting/ports-firewall/).

## Call behavior

- Calls ring in the signed-in web app. The recipient can accept or decline and the caller can cancel. Unanswered invitations expire after 35 seconds.
- Both participants can mute their microphones or turn off local speaker playback. Either participant can end the call. EchoBridge shows one shared call record in each participant's history.
- Live speech recognition, subtitles, and translation are outside the current voice call flow. Previously stored translation logs can be opened from history.

## Realtime workspace

The browser opens an authenticated SSE connection to `GET /api/events` while signed in. Friend requests, availability, call invitations, and call history refresh as changes occur. A user goes offline when their last tab disconnects, with a three-second grace period for reloads. Their availability preference remains in SQLite.

The browser reconnects and reloads the current state if the stream drops. When deploying behind a reverse proxy, stream `/api/events` without buffering and allow its 15-second keepalive messages through.

## API

All routes except `GET /health`, registration, and login require a bearer session token.

- Accounts and presence: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/password`, `POST /api/auth/logout`, `GET|PATCH /api/profile`, `PATCH /api/presence`.
- Friends: `GET /api/users/:username`, `GET /api/friends`, `DELETE /api/friends/:userId`, `GET|POST /api/friend-requests`, `POST /api/friend-requests/:id/accept`, `DELETE /api/friend-requests/:id`.
- Realtime events use `GET /api/events`.
- Live calls: `POST /api/voice-calls`, `POST /api/voice-calls/poll`, `POST /api/voice-calls/:id/accept`, `POST /api/voice-calls/:id/token`, `POST /api/voice-calls/:id/ready`, `POST /api/voice-calls/:id/end`.
- History: `GET /api/calls`, `GET /api/calls/:id/transcript`, `DELETE /api/calls/:id`.
