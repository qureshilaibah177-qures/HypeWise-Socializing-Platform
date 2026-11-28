# Phase 7 — Real-time messaging

Private one-to-one text messages, stored in SQL Server, delivered live over a WebSocket (`ws`).
No typing indicators, presence, attachments, groups, reactions or edits.

## Who can message whom
* Only two users per conversation; the pair is stored once (`userAId` < `userBId`, unique), so two people starting at the same moment get the same conversation.
* **Starting or sending** needs: the other account is active AND one of you follows the other (either direction).
* **Every call** (list, open, read history, send, mark read) first checks the caller is a participant. A conversation that is not yours, does not exist or whose other account is deactivated all return the same `404 Conversation not found.`
* If neither follows the other any more, the history stays readable and `canMessage` becomes `false`; sending returns `403`. (Interpretation of "recheck membership and eligibility on every operation": membership on every call; eligibility on open/send. Reading your own past messages is not blocked by an unfollow. Tell me if you want reads blocked too.)

## Unread rules
Each side has two counters: `Incoming` (messages the other person sent me) and `Read` (how many I have marked read). Unread = Incoming − Read.
* Sending raises only the **recipient's** Incoming. Your reply never touches your own counters, so **replying cannot clear older unread messages**.
* Marking read copies the Incoming value it saw into Read (never lowers it). A message that arrives while you are marking read stays unread.
* The Messages badge counts **conversations** with unread messages, not messages.

## Ordering and duplicates
* `Conversation.messageCount` is incremented in the same transaction that stores the message; that value is the message's `number` (unique per conversation). Ordering is exact under concurrent sends.
* The browser makes a `clientId` (UUID) per send. `(senderId, clientId)` is unique, so a retry or a double click returns the stored message instead of creating another, and sends no second event. The same `clientId` in a different conversation is a `409`.

## REST API (all need sign-in, `Cache-Control: no-store`, rate-limited)
| Method & path | Purpose |
|---|---|
| `GET /api/v1/conversations?cursor&limit` | Conversations, latest first, with last-message preview and `unreadCount` (default 20, max 50) |
| `GET /api/v1/conversations/unread-count` | `{count}` of conversations with unread |
| `POST /api/v1/conversations {username}` | Get or create the conversation with a user (200) |
| `GET /api/v1/conversations/:id` | One conversation |
| `GET /api/v1/conversations/:id/messages?cursor&limit` | History, newest first (default 30, max 100) |
| `POST /api/v1/conversations/:id/messages {body, clientId}` | Send (201). Body trimmed, 1–2000 chars |
| `POST /api/v1/conversations/:id/read` | Mark read |

## WebSocket (`/ws`, same port as the API)
1. Origin must be in `CLIENT_URL`; otherwise the upgrade is refused (403).
2. The first frame must be `{"type":"auth","token":"<access token>"}` within 5 s. The token is **not** in the URL. It is verified exactly like REST (signature, issuer, audience, not expired, account active).
3. Server replies `{"type":"ready","expiresAt":…}`. After that the browser may only send `{"type":"ping"}`.
4. Server pushes `message:new` (to the recipient and the sender's other tabs) and `conversation:read` (to the reader's other tabs).
5. The server closes the socket when the access token expires (code 4401). The browser refreshes its token and reconnects; after **every** (re)connect it refetches over REST, which fills any gap. Max 5 sockets per user (oldest closed), 4 KB frames, 20 frames/10 s, heartbeat ping.
6. Sending is always REST: validated, stored, and only then pushed. A failed push never fails the request.
7. While the socket is down the unread badge polls every 30 s.

## Database
New tables `Conversation` and `Message` (see `server/prisma/schema.prisma`). Existing tables are untouched. Message → Conversation cascades; every other foreign key is NO ACTION (SQL Server forbids multiple cascade paths).

## Known limits
* Eligibility is checked at open/send, not on reads (see above).
* One message cannot be edited or deleted. No search. No read receipts shown to the sender.
* `ws` runs in one Node process; running several server instances would need a shared broker (not needed for this assignment).
