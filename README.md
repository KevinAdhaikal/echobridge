# EchoBridge

EchoBridge is a Vue and Bun app for one-to-one voice calls between friends. LiveKit carries the audio. EchoBridge stores accounts, sessions, friends, call history, and saved translation logs in SQLite.

## Set up a new installation

Install [Bun](https://bun.sh/) and run these commands from the repository root:

```bash
bun install --frozen-lockfile
bun run build
bun run start
```

Open `https://localhost:3001` after trusting the local certificate authority described below. Follow the setup steps and enter the code printed by the EchoBridge API on the final step. SQLite is initialized automatically.

- **Run on this computer** starts LiveKit alongside EchoBridge on the server. On Linux x64 and ARM64, EchoBridge can download and verify the official server if it is missing. The browser connects to its signaling through the EchoBridge address.
- **Connect to a LiveKit server** uses your LiveKit Cloud project or a server you already run. Enter its WebSocket URL, API key, and secret. EchoBridge checks the credentials before saving them.

Setup settings are stored in SQLite and reused on restart. After completing setup, create an account or sign in. When running a managed local server, EchoBridge starts and stops LiveKit with the API process.

Enter a Gemini API key during setup to enable live captions. On an existing installation, open `/setup` and use the code printed by the API on startup to add the key. Servers can also set `GEMINI_API_KEY` in the backend environment.

## Local development

Run `bun run dev` to start Vite and the API together. Open `http://localhost:5173` and complete the same setup if needed. Run `bun test` for the API tests or `bun run typecheck` for the frontend type check.

## Build and run a release

From the repository root:

```bash
bun install --frozen-lockfile
bun run build
bun run start
```

The Bun process serves the built frontend and the API on port `3001` by default. Set `HOST` and `PORT` to control the listener. Keep the repository layout and `apps/web/dist` in the release. For a separate frontend host, set `VITE_API_URL` before the build and set `WEB_ORIGIN` on the API.

### HTTPS

`bun run start` serves HTTPS on port `3001`. EchoBridge uses OpenSSL to create a local CA and a server certificate for localhost and the server's interface addresses. On Fedora, install `openssl` if the command is missing. Set `HTTPS_HOST` to the hostname or public IP that users enter if that address is not on a local interface.

For a browser on another device, copy the public `data/tls/echobridge-ca.crt` file from the server and import it as a trusted CA for websites. In Firefox, open **Settings → Privacy & Security → Certificates → View Certificates → Authorities → Import**. EchoBridge prints the exact path on startup when using a custom `SQLITE_PATH`. Keep both private keys on the server. The same CA is reused on restart.

To use an existing TLS certificate, set both `HTTPS_CERT_FILE` and `HTTPS_KEY_FILE`. When an existing reverse proxy serves HTTPS, set `HTTPS=off` on EchoBridge and have the proxy forward WebSocket upgrades for `/livekit/` and `/api/voice-calls/:id/captions`.

### SQLite storage

Development and release use the same file-backed SQLite database at `data/echobridge.sqlite` by default. For a deployed release, mount a writable persistent directory and point `SQLITE_PATH` to it, for example `/var/lib/echobridge/echobridge.sqlite`. Use one API instance with that volume. Keep the database and its SQLite WAL files on the same volume. Startup creates missing tables and keeps existing data. The older in-memory version had no database file to migrate.

### LiveKit

Use the browser setup for new installations. A deployment with all three environment variables already configured can continue using them:

| Variable | Value |
| --- | --- |
| `LIVEKIT_URL` | Browser-reachable LiveKit WebSocket URL, for example `wss://rtc.example.com` |
| `LIVEKIT_API_KEY` | API key from the LiveKit server or Cloud project |
| `LIVEKIT_API_SECRET` | Matching server-side secret |

Serve EchoBridge over HTTPS for microphone access. Use a [single-node LiveKit server](https://docs.livekit.io/transport/self-hosting/deployment/) for a self-hosted deployment without a separate datastore. Leave the LiveKit `redis` section unset and set `room.auto_create: false`. In LiveKit Cloud, disable **Automatically create rooms on participant join** in the project settings. EchoBridge creates a room limited to two users after the recipient accepts. The browser gets a short-lived room token that can publish only microphone audio. See [LiveKit room management](https://docs.livekit.io/intro/basics/rooms-participants-tracks/rooms/) and [media ports and firewall setup](https://docs.livekit.io/transport/self-hosting/ports-firewall/).

Managed LiveKit keeps port `7880` on loopback. Browsers use the secure EchoBridge connection for signaling and reach LiveKit directly on TCP `7881` and UDP `7882` for media. Allow those media ports on the server firewall. Set `LIVEKIT_USE_EXTERNAL_IP=true` if a managed LiveKit server needs to advertise an external IP behind NAT.

## Call behavior

- Calls ring in the signed-in web app. The recipient can accept or decline and the caller can cancel. Unanswered invitations expire after 35 seconds.
- Both participants can mute their microphones or turn off local speaker playback. Either participant can end the call. EchoBridge shows one shared call record in each participant's history.
- After connecting, each participant can choose **Show captions** to see the other person's original speech and its translation into their own preferred language. EchoBridge sends the subscribed LiveKit microphone track to [Gemini 4 Live](https://aistudio.google.com/docs/models/gemini-4-live) while captions are on. Captions are displayed during the call. Previously stored translation logs can be opened from history.

## Realtime workspace

The browser opens an authenticated SSE connection to `GET /api/events` while signed in. Friend requests, availability, call invitations, and call history refresh as changes occur. A user goes offline when their last tab disconnects, with a three-second grace period for reloads. Their availability preference remains in SQLite.

The browser reconnects and reloads the current state if the stream drops. When deploying behind a reverse proxy, stream `/api/events` without buffering and allow its 15-second keepalive messages through.
Allow WebSocket upgrades on `/api/voice-calls/:id/captions` for live captions.

## API

Workspace routes require a bearer session token. The health check, installation routes, registration, and login are available before signing in.

- Accounts and presence: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/password`, `POST /api/auth/logout`, `GET|PATCH /api/profile`, `PATCH /api/presence`.
- Friends: `GET /api/users/:username`, `GET /api/friends`, `DELETE /api/friends/:userId`, `GET|POST /api/friend-requests`, `POST /api/friend-requests/:id/accept`, `DELETE /api/friend-requests/:id`.
- Installation status uses `GET /api/setup`. Completing setup uses `POST /api/setup` with the one-time code. Add Gemini to an existing installation with `POST /api/setup/gemini` and the setup code.
- Realtime events use `GET /api/events`.
- Live calls: `POST /api/voice-calls`, `POST /api/voice-calls/poll`, `POST /api/voice-calls/:id/accept`, `POST /api/voice-calls/:id/token`, `POST /api/voice-calls/:id/ready`, `POST /api/voice-calls/:id/end`.
- Captions stream over `/api/voice-calls/:id/captions` with the participant's session token in the first WebSocket message.
- History: `GET /api/calls`, `GET /api/calls/:id/transcript`, `DELETE /api/calls/:id`.
