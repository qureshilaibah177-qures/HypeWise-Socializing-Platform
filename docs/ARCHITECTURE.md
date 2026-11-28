# HypeWise — Technical Architecture

**Status:** Phase 0 design document (no application code written yet)
**Date:** 2026-11-06
**Scope:** Professional social networking platform — profiles, connections, feed, messaging, notifications.

> Library choices below are **proposals** to be confirmed and installed in Phase 1. Nothing listed here has been installed or verified yet.

---

## 1. Application Architecture

### 1.1 Overview

HypeWise is a TypeScript monorepo with two independently deployable applications.

```text
┌────────────────────┐   HTTPS / REST (JSON)    ┌─────────────────────────────┐
│  client/           │ ───────────────────────► │  server/                    │
│  React SPA (Vite)  │                          │  Express + TypeScript       │
│                    │ ◄─────────────────────── │                             │
│                    │   WebSocket (Socket.IO)  │  routes → controllers →     │
└────────────────────┘                          │  services → Prisma Client   │
                                                └──────────────┬──────────────┘
                                                               │ TDS
                                                    ┌──────────▼──────────┐
                                                    │  SQL Server         │
                                                    └─────────────────────┘
                                                    ┌─────────────────────┐
                                                    │ server/uploads/     │
                                                    │ (dev media storage) │
                                                    └─────────────────────┘
```

### 1.2 Proposed stack

| Concern | Choice | Rationale |
|---|---|---|
| Frontend | React 18+, Vite, TypeScript | Fast dev server, strict typing |
| Routing | React Router | Standard SPA routing, route guards |
| Server state | TanStack Query | Caching, loading/error states, pagination |
| Client state | Zustand (UI/auth only) | Small footprint; used only for state that is not server data |
| Styling | Tailwind CSS with `class` dark-mode strategy | Consistent light/dark theming via design tokens |
| Validation | Zod | One schema language on both client and server |
| Backend | Node.js, Express, TypeScript | Required by project spec |
| ORM / DB | Prisma + SQL Server | Required by project spec |
| Auth | `jsonwebtoken`, `bcrypt`, `cookie-parser` | JWT access token + rotating refresh token |
| Real-time | Socket.IO | Rooms, auth middleware, reconnection |
| Uploads | Multer | Multipart handling with size and type limits |
| Hardening | Helmet, CORS, express-rate-limit | Baseline HTTP security |
| Logging | Pino | Structured logs |
| Testing | Vitest, Supertest, React Testing Library | Unit, API and component tests |

### 1.3 Layering rules (backend)

Request flow: `route → middleware (auth, validate) → controller → service → Prisma`.

- **Routes** declare paths, attach middleware and bind controllers. No logic.
- **Controllers** translate HTTP to service calls and shape responses. No database access.
- **Services** hold business rules and are the only layer that calls Prisma. They are reusable from both controllers and socket handlers.
- **Validators** hold Zod schemas, applied by a generic `validate()` middleware.
- **Middleware** covers authentication, authorization, validation, rate limiting, upload handling and the central error handler.
- **Sockets** hold connection auth and event handlers, calling the same services as REST.

### 1.4 Layering rules (frontend)

- **pages/** — route-level screens, composed from components.
- **layouts/** — shells (public layout, authenticated app layout with nav).
- **components/** — reusable UI, grouped by domain (`ui/`, `feed/`, `profile/`, `chat/`).
- **hooks/** — data hooks (wrapping TanStack Query) and behaviour hooks.
- **services/** — typed API client modules; the only place that calls `fetch`/axios-equivalent.
- **store/** — Zustand stores (auth session, UI preferences).
- **context/** — React contexts (theme, socket connection).
- **types/** — shared TypeScript types mirroring API contracts.
- **utils/** — pure helpers (formatting, date, validation glue).

### 1.5 Folder structure (created in Phase 0)

```text
hypewise/
├── client/
│   ├── public/
│   ├── src/{components,pages,layouts,hooks,services,store,context,types,utils,assets}/
│   └── .env.example
├── server/
│   ├── prisma/{migrations/}            # schema.prisma added in Phase 1
│   ├── src/{config,controllers,services,routes,middleware,validators,sockets,utils,types}/
│   ├── uploads/                        # development media storage (contents git-ignored)
│   └── .env.example
├── docs/ARCHITECTURE.md
├── .gitignore
└── README.md
```

---

## 2. Database Architecture

SQL Server accessed only through Prisma. Every table has a surrogate primary key, `createdAt`/`updatedAt` timestamps, and explicit foreign keys with deliberate delete behaviour.

### 2.1 Entities

| Domain | Models |
|---|---|
| Identity | `User`, `RefreshToken`, `PasswordResetToken` |
| Profile | `Profile` (1:1 with User), `Experience`, `Education`, `Skill`, `UserSkill` |
| Network | `Connection` (requester, addressee, status), `Follow`, `Block` |
| Content | `Post`, `PostMedia`, `Comment`, `Reaction`, `Hashtag`, `PostHashtag`, `Bookmark` |
| Messaging | `Conversation`, `ConversationParticipant`, `Message`, `MessageReadReceipt` |
| Engagement | `Notification` |
| Safety | `Report` |

### 2.2 Key relationships

- `User 1—1 Profile`; `User 1—N Experience / Education`; `User N—M Skill` via `UserSkill`.
- `Connection` is a single row per pair with a unique constraint on the ordered pair `(requesterId, addresseeId)`; status values: `PENDING`, `ACCEPTED`, `DECLINED`. Duplicate reverse requests are prevented in the service layer.
- `Post 1—N PostMedia`, `Post 1—N Comment` (comments support a nullable `parentId` for replies), `Post 1—N Reaction` with unique `(userId, postId)`.
- `Conversation N—M User` via `ConversationParticipant`; `Conversation 1—N Message`.
- `Notification` carries `recipientId`, `actorId`, `type`, and a polymorphic target (`targetType`, `targetId`).

### 2.3 SQL Server + Prisma constraints to handle in Phase 1

1. **Multiple cascade paths.** SQL Server rejects schemas where one row can be reached by several `ON DELETE CASCADE` paths. Relations that would create cycles (e.g. `Comment`→`Post` and `Comment`→`User`) must use `onDelete: NoAction` (SQL Server does not support `Restrict`), with cleanup performed in service-layer transactions.
2. **Enums and scalar lists.** Prisma's SQL Server connector has historically lacked native enum and scalar-list support. The first Phase 1 task is to verify this against the installed Prisma version; the fallback is `String` columns validated by Zod constants, optionally with SQL `CHECK` constraints in migrations.
3. **Unique + nullable.** SQL Server unique indexes treat `NULL` as a value. Optional unique columns need filtered indexes via raw SQL migration steps.
4. **Search.** Start with indexed `LIKE` prefix search; evaluate SQL Server Full-Text Search later via raw migrations.
5. **Pagination.** Cursor-based pagination on `(createdAt, id)` for feeds, comments, messages and notifications.
6. **Indexes.** Foreign keys, `(authorId, createdAt)` on posts, `(conversationId, createdAt)` on messages, `(recipientId, readAt, createdAt)` on notifications.

### 2.4 Migration policy

All schema changes go through `prisma migrate`. Migrations are committed. Seed data is limited to reference data (e.g. a skills catalogue) — never fake users or posts presented as real functionality.

---

## 3. API Architecture

### 3.1 Conventions

- Base path: `/api/v1`. JSON only (except multipart uploads).
- Resource-oriented, plural nouns; standard verbs: `GET` read, `POST` create, `PATCH` partial update, `DELETE` remove.
- Status codes: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`.
- Lists use cursor pagination: `?cursor=<opaque>&limit=20` → `{ data: [...], nextCursor: string | null }`.

### 3.2 Response envelopes

Success:

```json
{ "data": { ... } }
```

Error (identical shape for every failure, produced by one central error handler):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable summary",
    "details": [{ "field": "email", "message": "Invalid email address" }]
  }
}
```

Stable machine-readable codes: `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `INTERNAL_ERROR`. Stack traces and internal messages are never returned in production.

### 3.3 Planned route groups

| Prefix | Purpose |
|---|---|
| `/auth` | register, login, refresh, logout, forgot/reset password |
| `/users` | search, public profile by username, update self |
| `/profile` | own profile, experience, education, skills, avatar/cover |
| `/connections` | send/accept/decline/remove, list, suggestions |
| `/posts` | create, feed, get, edit, delete, reactions, bookmarks |
| `/posts/:id/comments` | list, create, edit, delete, reply |
| `/conversations` | list, create, messages history, mark read |
| `/notifications` | list, unread count, mark read |
| `/uploads` | authenticated media upload |
| `/reports` | report content or users |
| `/health` | liveness/readiness probe |

---

## 4. Authentication Flow

**Design:** short-lived JWT access token plus rotating, revocable refresh token.

1. **Register** — Zod-validated payload; password hashed with bcrypt (cost from `BCRYPT_SALT_ROUNDS`); unique email/username enforced by database constraint and surfaced as `409`.
2. **Login** — credentials verified with constant-time comparison; generic error message for unknown email vs wrong password. Server issues:
   - **Access token** (`JWT_ACCESS_EXPIRES_IN`, default 15m) returned in the response body and held **in memory** on the client.
   - **Refresh token** (`JWT_REFRESH_EXPIRES_IN`, default 7d) set as an `HttpOnly`, `Secure` (production), `SameSite` cookie. Only a **hash** of the refresh token is stored in `RefreshToken`.
3. **Authenticated requests** — `Authorization: Bearer <access>`; `requireAuth` middleware verifies signature and expiry, then loads the user and rejects disabled accounts.
4. **Refresh** — on `401`, the client calls `/auth/refresh`. The server verifies the cookie, checks the stored hash, **rotates** the token (old one revoked, new one issued). Reuse of a revoked token revokes the whole token family.
5. **Logout** — revokes the refresh token and clears the cookie.
6. **Password reset** — single-use, time-limited token (hash stored), invalidates all refresh tokens on success.
7. **Authorization** — enforced server-side per resource (ownership checks, connection-based visibility, block lists). The client hides UI for convenience only and is never trusted.

Access and refresh secrets are separate environment variables and never reach frontend code.

---

## 5. Real-Time Communication Architecture

- **Transport:** Socket.IO attached to the same HTTP server as Express.
- **Handshake auth:** client passes the access token in `auth`; a Socket.IO middleware verifies it and attaches `socket.data.userId`. Unauthenticated sockets are rejected. When the access token is refreshed the client reconnects with the new token.
- **Rooms:** each socket joins `user:<id>` (for notifications and cross-device sync) and `conversation:<id>` for each active conversation, after a participant check against the database.
- **Events (client → server):** `message:send`, `message:read`, `typing:start`, `typing:stop`, `conversation:join`.
- **Events (server → client):** `message:new`, `message:read`, `typing`, `notification:new`, `presence:update`.
- **Source of truth:** messages and notifications are persisted via services **first**, then broadcast. Sockets carry delivery, not storage. On reconnect the client refetches via REST to fill gaps.
- **Abuse controls:** per-socket event rate limiting, payload size limits, Zod validation on every event payload.
- **Scaling note:** a single node works for development. Horizontal scaling later needs the Socket.IO Redis adapter — noted, not planned for now.

---

## 6. Frontend Routing Plan

| Path | Page | Access |
|---|---|---|
| `/login` | Login | Public only |
| `/register` | Register | Public only |
| `/forgot-password`, `/reset-password/:token` | Password recovery | Public only |
| `/` | Home feed | Authenticated |
| `/in/:username` | Public/own profile | Authenticated |
| `/settings/profile`, `/settings/account` | Profile and account settings | Authenticated |
| `/network` | Connections, requests, suggestions | Authenticated |
| `/messages`, `/messages/:conversationId` | Messaging | Authenticated |
| `/notifications` | Notification centre | Authenticated |
| `/search` | People and posts search | Authenticated |
| `/posts/:id` | Single post with comments | Authenticated |
| `*` | 404 | Any |

Two layouts: `PublicLayout` (auth pages) and `AppLayout` (navbar, responsive sidebar/bottom-nav). A `ProtectedRoute` wrapper handles the auth gate, preserving the intended destination for post-login redirect. Pages are lazy-loaded.

### Cross-cutting UI requirements

- **Theming:** light/dark via CSS variables and Tailwind `dark:`; preference persisted and defaulting to system setting; no flash on load.
- **Responsive:** mobile-first; verified at ~360px, ~768px, ~1280px.
- **States:** every data view implements loading (skeletons), empty, error (with retry) and validation states.
- **Accessibility:** semantic HTML, focus management, labelled inputs, sufficient contrast in both themes.

---

## 7. Security Strategy

| Area | Measure |
|---|---|
| Passwords | bcrypt hashing; strength rules enforced server-side |
| Tokens | Separate access/refresh secrets from env; refresh stored hashed, rotated, revocable |
| Transport | HTTPS required in production; `Secure` cookies; HSTS via Helmet |
| Input | Zod validation on client **and** server; server is authoritative; unknown fields stripped |
| SQL injection | Prisma parameterised queries; any raw SQL uses tagged template parameters only |
| XSS | React escaping; no `dangerouslySetInnerHTML` on user content; Helmet CSP; links sanitised |
| CSRF | Refresh cookie `SameSite` + `HttpOnly`; refresh endpoint requires JSON content-type and CORS-checked origin; access token not in cookies |
| CORS | Explicit allow-list from `CLIENT_URL`; credentials enabled only for that list |
| Rate limiting | Global limiter plus stricter limiter on auth endpoints and socket events |
| Authorization | Server-side ownership/visibility checks in services; IDOR tests per resource |
| Uploads | MIME and magic-byte checks, size limits, randomised filenames, no user-controlled paths, served with safe headers; images re-encoded where practical |
| Secrets | `.env` git-ignored; `.env.example` documents all variables; `VITE_*` contains only public values |
| Errors | Central handler; generic messages in production; structured server-side logging without secrets or passwords |
| Dependencies | Lockfiles committed; `npm audit` in checks |
| Enumeration | Uniform responses for login and password-reset requests |

---

## 8. Development Roadmap

| Phase | Deliverable | Verification |
|---|---|---|
| **0** | Inspection, folder structure, this document | Structure and docs exist |
| **1** | Tooling: `package.json`s, TypeScript, ESLint, Prisma init, Express skeleton with health route and error handler, Vite app with theme and routing shell | Both apps build; `/health` responds; DB connection verified |
| **2** | Prisma schema and first migration (identity, profile); seed reference data | `migrate` succeeds on SQL Server; constraints inspected |
| **3** | Authentication: register, login, refresh, logout, reset; client auth screens and route guards | API tests; manual flow in browser |
| **4** | Profiles: view/edit, experience, education, skills, avatar/cover uploads | API + component tests |
| **5** | Connections / network | Authorization tests (no IDOR, no duplicates) |
| **6** | Feed: posts, media, reactions, comments, bookmarks, pagination | API tests; responsive checks |
| **7** | Real-time messaging and presence | Two-session socket tests |
| **8** | Notifications (real-time + persisted) | Event-to-notification tests |
| **9** | Search, reports/moderation basics, settings | Tests |
| **10** | Hardening: security review, accessibility pass, performance, docs, deployment config | Full build, test, audit run |

Each phase ends with: build, lint, type-check, relevant tests, and an honest report of what was and was not verified.

---

## 9. Prerequisites (summary)

1. A reachable **SQL Server** instance (local install, Docker container, or remote) and credentials able to create databases (plus a second database for Prisma's shadow DB).
2. **Network access to the npm registry** to install dependencies.
3. Real values for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in `server/.env`.
4. A decision on email delivery for password reset (SMTP provider or dev-only mail catcher).

See the Phase 0 inspection report for the current state of each.

---

## 10. Phase 1 Addendum (branding, UI shell, API scaffold)

Added in Phase 1. Sections 1 to 9 above are unchanged except where this addendum says otherwise.

### 10.1 Deviation from the Phase 0 routing plan

Section 6 placed the authenticated feed at `/`. Phase 1 makes `/` the **public landing page** and moves the authenticated dashboard to **`/home`**. The in-app routes are `/home`, `/network`, `/messages`, `/notifications`, `/search` and `/settings/profile`. Phase 2 protects these routes with `ProtectedRoute` (section 11). `/styleguide` is an internal component reference.

### 10.2 Design system

- Tokens live in `client/src/index.css`. Brand palette: Deep Navy `#101F3C`, Navy Blue `#174B87`, Electric Blue `#2878E8`, Ice Blue `#EAF2FF`.
- Components use **semantic tokens** (`bg-surface`, `text-ink`, `border-line`, `bg-accent-soft`, ...) that switch between `:root` (light) and `.dark`. Components therefore need no per-component dark variants.
- Light: background `#F4F7FC`, cards `#FFFFFF`. Dark: background `#101F3C`, cards `#1A2D4C`.
- Text-on-background accents use darker or lighter tuned shades of Electric Blue (`#1F67D2` light, `#6FA4FF` dark) so body-size text keeps readable contrast. `#2878E8` itself is used for fills, focus rings, the logo and decoration.
- Theme: class strategy on `<html>`, stored under `localStorage["hypewise-theme"]`, applied by an inline script in `index.html` before first paint (no flash), following the OS preference until the user chooses.
- **Class composition rule:** `cn()` joins classes but does not resolve conflicts (no `tailwind-merge`, to avoid an extra dependency). A caller must not pass a class that fights a component's base class unless it uses Tailwind's important suffix (`h-10!`).

### 10.3 Backend scaffold

- Express 4 (pinned; the validate middleware assigns to `req.query`, which Express 5 makes read-only).
- `loadConfig()` validates environment variables with Zod and fails fast with one readable message.
- One error envelope for every failure (`AppError`, Zod errors, malformed JSON, oversized body, unknown route, rate limit, unexpected errors). Internal messages are hidden in production.
- `GET /api/v1/health` reports process liveness only. It does **not** report database status, because no database is connected yet.
- Rate limiting, Helmet, CORS allow-list and a 100 kb JSON body limit are in place globally.
- Prisma, authentication, cookies and Socket.IO are intentionally not started.

### 10.4 Placeholder states

Feed, network, messages, notifications and search pages, and the right-rail suggestion and trending panels, show explicit "not available yet" states. No fake users, posts or statistics exist. Sign-in, registration and password reset validate input but do not call an API; submitting shows a toast stating that the feature is not yet available.

---

## 11. Phase 2 Addendum (authentication and database schema)

### 11.1 Database
- Prisma 7 with the `@prisma/adapter-mssql` driver adapter. `server/prisma.config.ts` supplies the datasource URL and shadow database URL from the environment; the generated client goes to `server/src/generated/prisma` (git-ignored, rebuilt by `npm run db:generate`).
- At runtime the same `DATABASE_URL` is parsed by `server/src/db/connectionString.ts` into the adapter's config object, so the Prisma CLI and the app share one setting. Integrated (Windows) authentication is rejected; a SQL login is required.
- Models: `User` (unique email and username, bcrypt `passwordHash`, `isActive`) and `RefreshToken` (SHA-256 `tokenHash`, `familyId`, `persistent`, `expiresAt`, `revokedAt`, `replacedById`). `RefreshToken.userId` cascades on delete; there is a single cascade path and `onUpdate: NoAction`. No native enums or scalar lists are used.

### 11.2 Sessions
- Access token: JWT (HS256), 15 minutes, held in client memory only, sent as `Authorization: Bearer`.
- Refresh token: JWT (HS256, separate secret) in an HttpOnly cookie `hypewise_rt`, `Path=/api/v1/auth`, `Secure` in production, `SameSite=Lax` by default. Only its SHA-256 hash is stored.
- Every refresh rotates the token. Presenting an already-rotated token after a short grace window (default 10 s) is treated as theft and revokes the whole session family; inside the window it is a harmless race and answers 409 so the client retries once.
- "Keep me signed in" selects a persistent cookie with the 7-day lifetime; otherwise a session cookie with a 1-day server-side limit.
- Cookie endpoints (`register`, `login`, `refresh`, `logout`) require an `Origin` header on the CORS allow-list.

### 11.3 API (all under `/api/v1/auth`, success envelope `{ "data": ... }`)
`POST /register` (201), `POST /login` (200), `POST /refresh` (200), `POST /logout` (204), `GET /me` (200, Bearer).

### 11.4 Known limits
- The per-account login throttle is in process memory: it resets on restart and is not shared between server instances.
- Email verification and password reset are deferred; the forgot-password page is a placeholder that sends nothing.
- A startup refresh is attempted only when a non-secret `localStorage` hint says this browser signed in before.
