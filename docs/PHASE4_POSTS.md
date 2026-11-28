# Phase 4: Posts, feed, likes and comments

Text-only posts, a home feed, likes, comments, and a Posts tab on every profile. Phases 1-3 are unchanged except for the eight files listed under "Modified files".

## What you get

- **Home feed** (`/home`): your own posts plus posts from people you follow, newest first, "Show more" paging. Your own posts always appear, even if you follow nobody.
- **Create a post**: up to 2,000 characters, live counter, Clear button, Ctrl/Cmd+Enter to post.
- **Like / unlike**: the heart and count change instantly; if the server refuses, the change is undone.
- **Comments**: up to 1,000 characters, oldest first, paged. Open them with the speech-bubble button.
- **Edit and delete**: only on your own posts and comments. Deleting asks for confirmation and also removes the post's likes and comments. Anything edited shows **Edited** (when `updatedAt` differs from `createdAt`).
- **Profile "Posts" tab** (`/in/<username>/posts`): that person's posts with a post count. Empty states for people with no posts and for an empty feed.
- **Live updates without reloading**: every like, unlike, comment, edit and delete updates every loaded copy of the post (feed and profile) at once. A deleted post is removed from already-loaded lists immediately, and if it was deleted elsewhere you see "This post is no longer available" and it disappears.

Out of scope (not built): images/video, stories, messaging, notifications, recommendations, mentions, hashtags, link previews.

## Install and verify (Windows)

Apply the overlay with the script (see `README_PHASE4.txt` in the ZIP), then from the project root:

```cmd
cd C:\Users\qures\Downloads\hypewise-phase1\hypewise
npm run db:generate --workspace server
cd server
npx prisma validate
```

**Create the migration without applying it, and read it first:**

```cmd
npx prisma migrate dev --create-only --name phase4_posts_comments
```

Open the new folder in `server\prisma\migrations\`. It should only contain `CREATE TABLE` for `Post`, `PostLike` and `Comment`, their indexes and foreign keys. Nothing may `DROP` or `ALTER` an existing table. If it does, stop and send it to me. Then apply it:

```cmd
npx prisma migrate dev
npx prisma migrate status
```

If Prisma ever offers to reset the database, answer **No**. Commit the new migration folder.

```cmd
cd ..
npm run typecheck
npm test
npm run build
```

### Optional: real SQL Server integration tests

These create and then delete their own rows and are skipped unless you point them at a **dedicated test database that already has all migrations** (`npx prisma migrate deploy` with `DATABASE_URL` set to it). Do not point them at your development data.

```cmd
cd server
set TEST_DATABASE_URL=<connection string for the test database>
npx vitest run tests/database.integration.test.ts tests/content.integration.test.ts
```

"skipped" is not a pass: it means the database layer was not exercised.

### Manual browser check

`npm run dev:server` and `npm run dev:client`, open http://localhost:5173, register two accounts (second in a private window), then:

1. Account A: Home shows "Your feed is empty". Post "Hello" -> appears at once, counter works, 2,001 characters is refused.
2. A: Profile -> Posts shows it with "1 post". Edit it -> **Edited** appears. Cancel and Escape leave it unchanged.
3. B: search for A, follow. B's Home now shows A's post. B likes it -> heart fills and count is 1; reload keeps it. Unlike -> 0.
4. B comments -> comment count on the card goes to 1 without reload. B edits then deletes the comment.
5. B cannot see Edit/Delete on A's post. (The server also refuses; see the tests.)
6. A deletes the post (confirm dialog) -> gone from A's feed and profile; B's open feed drops it the next time B does anything with it (like -> "no longer available").
7. Light and dark theme, phone width.

## API (all under `/api/v1`, all require sign-in, never cached)

| Method and path | Purpose | Success |
|---|---|---|
| `POST /posts` `{content}` | create | 201 `{data: Post}` |
| `GET /posts/feed?cursor&limit` | own + followed posts | 200 `{data: {items, nextCursor}}` |
| `GET /posts/:id` | one post | 200 |
| `PATCH /posts/:id` `{content}` | edit (author only) | 200 |
| `DELETE /posts/:id` | delete (author only) | 204 |
| `PUT /posts/:id/like` | like (idempotent) | 200 `{data: Post}` |
| `DELETE /posts/:id/like` | unlike (idempotent) | 200 `{data: Post}` |
| `GET /posts/:id/comments?cursor&limit` | comments, oldest first | 200 |
| `POST /posts/:id/comments` `{content}` | comment | 201 `{data: {comment, commentCount}}` |
| `PATCH /comments/:id` `{content}` | edit (author only) | 200 |
| `DELETE /comments/:id` | delete (author only) | 200 `{data: {postId, commentCount}}` |
| `GET /users/:username/posts?cursor&limit` | a user's posts + `total` | 200 |

`limit` is 1-50 (default 10). `cursor` is opaque; pass back `nextCursor`. Errors use the existing envelope: 401 not signed in, 403 not yours, 404 missing, 422 validation, 429 rate limited.

## Design decisions

- **Counts are computed from rows**, never stored, so they cannot drift.
- **Cursor (keyset) paging** on (`createdAt`, `id`), so a post created while you scroll never causes duplicates or gaps.
- **No endpoint accepts a user id** for authorship or likes; both always come from the access token. A like is unique per (post, user) in the database.
- **Edited marker**: `updatedAt` is set equal to `createdAt` on insert and to "now" on edit; unchanged edits are ignored.
- **Cascade**: deleting a post deletes its likes and comments in the database. User links are `NoAction` (SQL Server allows one cascade path per table; account deletion does not exist yet).
- **Text is plain text**: rendered with React's escaping, so markup is shown, never executed.
- **Limits**: 30 posts, 60 comments, 120 other writes per rate-limit window per client address.

## Modified files (Phase 3 -> Phase 4)

`server/prisma/schema.prisma`, `server/src/routes/index.ts`, `server/src/server.ts`, `client/src/router.tsx`, `client/src/pages/app/HomePage.tsx`, `client/src/pages/app/ProfilePage.tsx`, `client/src/components/ui/Icon.tsx`, `client/src/types/ui.ts`. All other files in the overlay are new. `README.md` is not touched.

## Known limitations

- After you change your username or photo, posts already loaded may show the old name/photo until the list refreshes (about 30 seconds or a reload).
- A comment posted while older comments are still unloaded is counted but shown only after "Show more comments" reaches it.
- Rate limits are per server process (in memory), like the Phase 2 limits.
- Deactivated accounts' posts, likes and comments are hidden everywhere; nothing deactivates accounts yet.
