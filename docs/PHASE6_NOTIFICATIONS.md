# Phase 6 - In-app notifications

Backend batch (applied and verified): database model, repository, service, triggers, REST API, tests. Frontend batch: see the last section. No WebSockets, email or push.

## Rules (as approved)
1. Like -> notifies the post author. Comment -> notifies the post author (every comment). Follow -> notifies the person followed.
2. Acting on yourself notifies nobody.
3. A repeated like or follow never creates, resurfaces or un-reads a notification, even if the first one was already read (unique `dedupeKey`). Like-unlike-like and follow-unfollow-follow also give one notification.
4. Creation is best-effort: any failure is swallowed and logged as `{type, errorName}` only; the like/comment/follow still succeeds.
5. Unlike, unfollow and comment deletion do not retract notifications. Deleting a post removes its notifications (cascade).
6. Notifications caused by a deactivated account are hidden everywhere (list, unread count, mark-all) so the numbers always agree.

## Database
Table `Notification`: `id` (NEWID), `recipientId`, `actorId`, `type` VarChar(20) (`POST_LIKE`|`POST_COMMENT`|`FOLLOW`), `postId?`, `commentId?`, `dedupeKey` (unique, never NULL), `createdAt`, `readAt?`.
`dedupeKey`: `like:<postId>:<actorId>`, `follow:<recipientId>:<actorId>`, `comment:<commentId>`.
Indexes: `(recipientId, createdAt, id)` for the list, `(recipientId, readAt)` for the unread count.

### SQL Server cascade-path analysis
Existing actions: `Post.authorId -> User` NoAction; `PostLike`, `Comment`, `PostImage` -> User NoAction, -> Post Cascade; `Follow.follower` Cascade, `Follow.following` NoAction.
So User and Post are not connected by a cascade, and Post has no cascade parent.
New foreign keys: `recipientId -> User` CASCADE, `actorId -> User` NO ACTION, `postId -> Post` CASCADE. Each parent reaches `Notification` by exactly one cascade path, with no cycle. `commentId` has no foreign key: Comment is removed by cascade from Post, so an FK from Notification to Comment would be a second cascade path from Post (error 1785). A deleted comment leaves the notification valid because it links to the post.

## API (all require sign-in, all `Cache-Control: no-store`)
| Method | Path | Result |
|---|---|---|
| GET | `/api/v1/notifications?cursor&limit` | `{data:{items,nextCursor}}`, newest first, limit 1-50 (default 20) |
| GET | `/api/v1/notifications/unread-count` | `{data:{count}}` |
| POST | `/api/v1/notifications/read-all` | `{data:{updated}}` |
| POST | `/api/v1/notifications/:id/read` | the notification (idempotent; first read time kept) |

Item: `{id,type,createdAt,readAt,isRead,actor{id,username,firstName,lastName,avatarUrl},post{id,preview}|null,commentId|null}`. No email or other private data. Someone else's or unknown id -> the same 404 `NOT_FOUND`. Bad id/limit/cursor -> 422 `VALIDATION_ERROR`.
Rate limits per window: list 120, unread-count 300 (the bell will poll), writes 60. Errors use `RATE_LIMITED` (429).

## Known limitations
- Notifications are created after the like/comment/follow commits, not in the same transaction (required by best-effort). A crash between the two loses that notification.
- A like on a post by an author later deactivated stays hidden; reactivation shows it again.
- Comment-notification previews follow the post's current text.
- Concurrency of the unique key and the real SQL behaviour are only tested by `notifications.integration.test.ts` (needs `TEST_DATABASE_URL`).

## Migration (you run it; Prisma could not run in my sandbox)
```
cd server
npx prisma validate
npx prisma migrate dev --create-only --name phase6_notifications
```
Read `prisma/migrations/<timestamp>_phase6_notifications/migration.sql`. Expected (hand-derived, UNVERIFIED): `CREATE TABLE [dbo].[Notification]`, a primary key, a unique constraint on `dedupeKey`, two nonclustered indexes, and three `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY` statements: recipient `ON DELETE CASCADE`, post `ON DELETE CASCADE`, actor `ON DELETE NO ACTION`; all `ON UPDATE NO ACTION`. No DROP, no ALTER of existing tables. If anything else appears, stop and send it to me. Then `npx prisma migrate dev` and `npx prisma migrate status`.

---

# Frontend batch

## What the user gets
- **Bell with unread badge** in the top bar (from `sm` up), a badge on the sidebar "Notifications" item (also inside the mobile drawer) and on the mobile bottom bar's "Alerts" tab. Zero or unknown shows no badge; more than 99 shows "99+"; screen readers hear "N unread notifications".
- **Notifications page** (`/notifications`): avatar, name, action ("liked your post", "commented on your post", "started following you"), relative time (full date on hover), an unread tint and dot, and the post preview in quotes. Loading skeleton, empty state, error with "Try again", "Show more" paging (20 per page), a banner when a refresh fails while old items are still shown.
- **Mark as read:** opening a row marks it read in the background; a tick button marks one without opening it; "Mark all as read" in the page header.
- **Navigation:** follow -> the person's profile (`/in/<username>`); like -> `/posts/<id>`; comment -> `/posts/<id>?comments=1` (the comments section starts open; there is deliberately no scroll-to-comment, because the comment may be on a page that is not loaded).
- **`/posts/:id`:** one post using the same `PostCard` as the feed (like, edit, delete, comments). A deleted post, or an invalid id (404 / 422), shows "This post is not available" with a way home.
- An unknown notification type renders "<name> has new activity for you" (linked to its post if it has one).

## How it works
- `services/notificationApi.ts` -> the four endpoints above; list always sends `limit=20`.
- `hooks/useNotifications.ts`: keys `["notifications","list"]` and `["notifications","unread-count"]`.
  - `useUnreadPolling()` is mounted **once** in `AppLayout`: refetch every 30 s (React Query pauses it while the tab is hidden, `refetchIntervalInBackground: false`) and on every window focus (`refetchOnWindowFocus: 'always'`). When the count goes **up**, the list is invalidated so new items appear.
  - `useUnreadCount()` is read-only (bell, sidebar, mobile bar): one request however many badges are mounted.
  - Failed polls keep the last count; 401/403/404/429 are not retried.
- `useMarkRead` / `useMarkAllRead` are optimistic. The pure rules live in `utils/notificationCache.ts`: the count goes down only if the row was unread in the cache, so double clicks, or a click while the first request is in flight, lower it once. A failure puts the row and count back (with a toast); a 404 removes the row. The server's copy of the row replaces the optimistic one. The last finished mutation re-reads the true count.
- Post cache: `postKeys.detail(id)` (outside the list prefix, because it holds one post, not pages). Like/edit/comment-count updates reach it; deleting a post refetches it (-> "not available") and refreshes the notifications (the server removed that post's notifications).
- Logout and session expiry clear the whole query cache (existing behaviour), so no notification data survives a sign-out.

## Frontend limitations
- The count is eventually consistent: up to 30 s (or the next focus) before a new notification shows in the badge.
- Notifications of someone you have already left the page for are not pushed; no sound or desktop alerts (no WebSockets/push by design).
- Opening a comment notification shows the post with comments open, not the specific comment.
- A notification whose post was deleted is removed by the server; an already-open list can still show it until the next refresh, and opening it gives "not available".

## Tests
`utils/notificationCache.test.ts`, `utils/notificationText.test.ts`, `services/notificationApi.test.ts`, `components/notifications/notifications.render.test.ts` (rows, list states, badge, post page view), `hooks/useNotifications.cache.test.ts` (real `QueryClient` + the real mutation options: double-click, failure rollback, 404, mark-all, post-page cache).
