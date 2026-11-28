# Phase 3: profiles, follows and discovery

Everything here is built on the Phase 2 authentication. Nothing from Phase 1 or 2 is replaced. No new npm packages are required.

## 1. Apply the overlay (PowerShell, Windows)

Extract `hypewise-phase3-overlay.zip` into a **new, separate folder** (not over your project), then run the script from that folder. It compares each file it will overwrite with the Phase 2 version it was built against, stops if any differ, backs up every overwritten file, then copies.

```powershell
# 1. Extract to a staging folder
$zip = "$env:USERPROFILE\Downloads\hypewise-phase3-overlay.zip"
$stage = "$env:USERPROFILE\Downloads\hypewise-phase3-staging"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
Expand-Archive -Path $zip -DestinationPath $stage

# 2. Dry run (changes nothing)
cd $stage
powershell -ExecutionPolicy Bypass -File .\PHASE3_APPLY.ps1 -ProjectRoot "C:\Users\qures\Downloads\hypewise-phase1\hypewise" -DryRun

# 3. Apply for real (backups go to <project>\backup-phase3-<timestamp>)
powershell -ExecutionPolicy Bypass -File .\PHASE3_APPLY.ps1 -ProjectRoot "C:\Users\qures\Downloads\hypewise-phase1\hypewise"
```

If it prints files that "DIFFER", you changed them after Phase 2. It has changed nothing; send me the list. Your `README.md`, `.env` files, `package.json` files and `client\vitest.config.ts` are not in this overlay.

## 2. Install, generate, validate

```powershell
cd C:\Users\qures\Downloads\hypewise-phase1\hypewise
npm install
cd server
npm run db:generate
npx prisma validate
cd ..
```

## 3. Database migration (adds columns and two tables; existing users and refresh tokens are kept)

Your database must already have the Phase 2 migration applied. Then, from `server\`:

```powershell
cd C:\Users\qures\Downloads\hypewise-phase1\hypewise\server
npx prisma migrate dev --name phase3_profiles_follows
npx prisma migrate status
```

`migrate dev` only adds: `ALTER TABLE User ADD` (five nullable columns), `CREATE TABLE UserImage`, `CREATE TABLE Follow`. It does not reset the database unless Prisma asks you to; **if it ever offers to reset, answer No and send me the message.** Commit the new folder in `server\prisma\migrations\`. Quick check in SSMS:

```sql
SELECT COUNT(*) AS Users FROM HypeWise.dbo.[User];   -- same count as before
SELECT name FROM HypeWise.sys.tables WHERE name IN ('UserImage','Follow');
```

## 4. Verify code

```powershell
cd C:\Users\qures\Downloads\hypewise-phase1\hypewise
npm run typecheck
npm test
npm run build
```

## 5. Try it

`npm run dev:server` and `npm run dev:client` (two terminals), open http://localhost:5173 and register two accounts (use a private window for the second). Then:

1. Sign in, open the avatar menu, **View profile** (shows your name, `@username`, counts).
2. **Settings**: upload a profile picture and cover, edit bio/location/website, change username; try a taken username (expect an error on that field) and a non-image file (expect an error).
3. **Search** (left menu): find the other account, open it, **Follow**. Counts change; **Following** shows. Click Follow again to unfollow.
4. Followers/following tabs on both profiles; **My network** shows the same lists.
5. Sign out and in again: login and registration still work.

## 6. API (base `/api/v1`, success `{ "data": ... }`, errors `{ "error": { code, message, details? } }`)

All routes need `Authorization: Bearer <access token>` except the two image routes.

| Method and path | Purpose | Notes |
|---|---|---|
| `GET /users/me` | My profile (includes email) | |
| `PATCH /users/me` | Update my profile | Body: any of `firstName, lastName, username, bio, location, website`; `null` clears optional fields. 409 if username taken, 422 on invalid input |
| `PUT /users/me/avatar`, `PUT /users/me/cover` | Upload image | Raw body, `Content-Type: image/jpeg\|png\|webp`; max 2 MB (avatar), 4 MB (cover); bytes checked against the type; 413/415/422 on failure |
| `DELETE /users/me/avatar`, `/cover` | Remove image | |
| `GET /users/search?q=&page=&pageSize=` | Search by name or username | `q` 2-50 chars, pageSize max 50 |
| `GET /users/:username` | Profile (no email for others) | 404 if missing |
| `POST /users/:username/follow` | Follow (idempotent) | 400 if yourself, 404 if missing |
| `DELETE /users/:username/follow` | Unfollow (idempotent) | |
| `GET /users/:username/followers`, `/following` | Paged lists | `page`, `pageSize` |
| `GET /users/:userId/avatar`, `/cover` | Image bytes | **Public** (an `<img>` tag cannot send a token); 404 if none |

## 7. Security notes

- The follower is always the signed-in user; no route accepts a follower id, so users cannot change each other's relationships. Edits always target the signed-in user's own row.
- Password hashes, refresh tokens and emails of other users are never returned; responses are built from explicit field lists.
- Images are stored in SQL Server (no file paths), checked by magic bytes, re-encoded by the browser (drops GPS metadata), and served with the verified type, `nosniff` and a sandbox CSP. They are **readable without signing in**.
- Search terms have `% _ [ ] \` removed, so they match literally; paging is capped.
- Write endpoints are rate limited per IP (120 per window; 20 for uploads).

## 8. Known limitations

- Deleting a user would first require deleting follows pointing at them (SQL Server allows one cascade path). No account deletion exists yet.
- Follow rows are not protected against self-follow by a database CHECK constraint; the API enforces it.
- Sidebar "Profile" is not highlighted while viewing your own `/in/<username>` page.
- Not yet run by me: Prisma generate/migration, typecheck, real test runs, builds, SQL Server, browser. See `PHASE3_PROGRESS.md`.
