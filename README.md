# EchoBridge

**A voice-first communication platform that removes language barriers through real-time translation.**

EchoBridge is a responsive web prototype for one-to-one voice communication with translated subtitles. This repository currently uses temporary in-memory SQLite for local development.

## Stack

- Runtime: Bun
- Frontend: Vue 3, TypeScript, Vite
- Backend: Elysia
- Development database: Bun SQLite in-memory
- Planned production database: PostgreSQL
- Icons: Lucide (lucide-vue-next)

## Run from the repository root

Install workspace dependencies once:

```bash
npm install
```

Start the web app and API together:

```bash
npm run dev
```

- Frontend: http://localhost:5173
- API health: http://localhost:3001/health

Useful commands:

```bash
npm run dev:web
npm run dev:api
npm run typecheck
npm run build
```

The root npm run dev command starts both workspaces with concurrently. The API process uses Bun because Bun provides the in-memory SQLite driver used by this prototype.

## Temporary database behavior

The API opens SQLite with an in-memory database. Tables exist only in the API process memory. When the API process stops or restarts, all registered users, sessions, friend relationships, friend requests, profile edits, call metadata, and saved translation logs are deleted. No local database file is created.

The browser keeps the session token in sessionStorage. A token becomes unusable when the API process restarts because the corresponding server-side session has been cleared.

## Current features

- Register and log in with email and password.
- Registration collects username, country / region, and preferred language.
- Preferred language is suggested from the selected region and can be changed before registration.
- Profile editing and language preference updates.
- Change your password from My Account and optionally sign out other sessions.
- Username-based user lookup.
- Friend requests, accept / decline, list friends, and remove a friend.
- Call history with a private translation log when a call captures subtitles.
- Availability choices (Online, Idle, Do Not Disturb, and Offline) shown as colour indicators, and temporary in-call presence.
- The hamburger button switches the sidebar between full navigation and a compact column of icons with the account avatar.
- In My Account, select your avatar to upload and crop a photo. Select an existing photo to replace or remove it. Banner changes save automatically.
- Light and dark themes.
- Dashboard, contacts, friend requests, call history, profile, and settings screens.

## API routes

- GET /health
- POST /api/auth/register
- POST /api/auth/login
- PATCH /api/auth/password
- GET /api/auth/me
- POST /api/auth/logout
- GET /api/profile
- PATCH /api/profile
- PATCH /api/presence
- GET /api/users/:username
- GET /api/friends
- DELETE /api/friends/:userId
- GET /api/friend-requests
- POST /api/friend-requests
- POST /api/friend-requests/:id/accept
- DELETE /api/friend-requests/:id
- GET /api/calls
- POST /api/calls
- GET /api/calls/:id/transcript
- DELETE /api/calls/:id

All routes except /health, registration, and login require a bearer session token.

## Prototype limitations

The voice-call screen and subtitle content use a demo. Real microphone capture, WebRTC signaling / media, incoming call delivery, live speech recognition, translation, and translated speech synthesis are not implemented yet. The Friends list refreshes presence periodically and when the browser regains focus.

This prototype has no messaging, video calls, group calls, or saved audio recording. Demo translation logs are visible to the signed-in participant who saved them.

## Database migration path

The development database is deliberately ephemeral. Before production, replace the Bun SQLite adapter with PostgreSQL, add migrations and durable sessions, and add stronger production security controls. Do not use this in-memory setup for real accounts or sensitive data.
