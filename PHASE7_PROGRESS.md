# Phase 7 progress — Real-time messaging

Status: code written and checked in a stand-in harness; **not** run with real Prisma, tsc, Vitest, supertest, ws or a browser. Nothing has been applied to your project or database.

## Done
* **Batch 1 — backend data + REST:** `Conversation`/`Message` models, repository, `MessageService` (eligibility, unread counters, idempotent send), validators, controller, routes under `/api/v1/conversations`.
* **Batch 2 — backend real-time:** `ws` hub on `/ws` (token handshake, expiry close, per-user cap, rate limit, heartbeat), wired into `server.ts`; shutdown closes sockets.
* **Batch 3 — frontend data layer:** types, API, cache helpers, reconnecting socket client, hooks (conversations, thread, optimistic send/retry, mark read, unread badge).
* **Batch 4 — frontend UI:** `/messages` and `/messages/:conversationId` (two panes from `md`, one screen on phones), composer, unread markers, badges in top bar / sidebar / mobile bar, **Message** button on profiles. Light/dark via existing tokens.

## Tests
Written: server `messages`, `messageValidators`, `messagesHttp` (supertest), `messages.integration` (needs `TEST_DATABASE_URL`), `realtimeHub`, `socketConnection`; client `messageCache`, `messageText`, `messageSocketRules`, `messageSocket`, `messageApi`, `messages.render`.
Run here (stand-in harness, not real Vitest): server non-HTTP/non-integration suites 278 passed / 0 failed; client 277 passed / 1 failed (`passwordStrength`, a test using a matcher the stand-in lacks — unrelated). **You must run** `npm test` for HTTP and integration suites and for the real Vitest.

## Before you apply
1. Install `ws` (the overlay does not edit package.json): `npm install ws@8 --workspace server` then `npm install -D @types/ws --workspace server`.
2. Apply the backend overlay, then create the migration with `--create-only`, read the SQL, send it to me before applying (see `docs/PHASE7_MESSAGING.md` and the overlay README).
3. Apply the frontend overlay.

## Not done / by design
No Phase 8–11 work. No typing/presence/attachments/groups.
