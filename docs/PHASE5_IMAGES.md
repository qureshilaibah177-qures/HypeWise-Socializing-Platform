# Phase 5 - Post images (backend and frontend)

## Design
Images are stored in SQL Server (`PostImage`, VARBINARY), not on disk: no server paths exist to leak, deleting a post removes its bytes in the same transaction, and no cloud/storage service is needed.

Two-step flow:
1. `POST /api/v1/post-images` uploads one image (raw bytes, `Content-Type: image/jpeg|png|webp`). It is stored *pending* (`postId NULL`), owned by the uploader. Response: `{ data: { id, contentType, sizeBytes } }`.
2. `POST /api/v1/posts` or `PATCH /api/v1/posts/:id` with `imageIds: [...]` claims those images.

## Rules
| Rule | Value |
|---|---|
| Types | JPEG, PNG, WebP (detected from magic bytes; must match the declared Content-Type) |
| Max size | 2 MiB per image (413 `PAYLOAD_TOO_LARGE`) |
| Max per post | 4 |
| Max unattached uploads per user | 12 (429); older than 24 h are purged on the next upload |
| Post content | text and/or images; text max 2000; a post needs at least one of them |
| Ownership | only the uploader's own pending images can be attached (422 `body.imageIds` otherwise) |
| One image, one post | claiming uses `UPDATE ... WHERE id AND ownerId AND postId IS NULL` and requires exactly 1 row; any failure rolls back the whole transaction including the new post |

## API
- `POST /post-images` (auth) -> 201 / 401 / 413 / 415 / 422 / 429
- `DELETE /post-images/:id` (auth) -> 204 / 404 (unknown or not yours) / 409 (already part of a post)
- `GET /post-images/:id?e=<expiry>&s=<signature>` (public, signed) -> image bytes, or a uniform 404 for bad/expired/unknown. Headers: `nosniff`, `Cross-Origin-Resource-Policy: cross-origin`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: private, max-age=3600`.
- `POST /posts` body `{ content, imageIds? }`; `PATCH /posts/:id` body `{ content, imageIds? }`.
  - PATCH: `imageIds` omitted = images untouched; provided = the complete ordered list (dropped images are deleted). Same text and same ordered images = no change (not marked "Edited").
- Post responses gain `images: [{ id, url }]` (ordered). `url` is a signed, expiring path under `/api/v1`.

## Signed URLs
HMAC-SHA256 over `id + expiry`, key derived from the JWT access secret with a fixed label, constant-time comparison. Expiry is rounded to 6 h buckets so links are stable (cacheable) and valid 6-12 h. After expiry the frontend must refetch the list to get new links (frontend batch).

## Known limitations
- The server checks type by magic bytes and size but does not decode the image; the client re-encodes (strips EXIF) in the frontend batch.
- The 12-pending cap can be exceeded slightly by simultaneous uploads.
- Images of a deactivated author are not served.

## Migration (run by you; do not hand-write)
```
cd server
npx prisma validate
npx prisma migrate dev --create-only --name phase5_post_images
# inspect prisma/migrations/*_phase5_post_images/migration.sql
```
Expected: only `CREATE TABLE [PostImage]`, two `CREATE INDEX`, and two `ADD CONSTRAINT ... FOREIGN KEY` (Post: ON DELETE CASCADE; User: NO ACTION). If you see any DROP/ALTER of existing tables, stop. Then `npx prisma migrate dev` (applies), `npx prisma migrate status`.

---

# Frontend

## How it works
1. **Choose photos** (composer, or Edit on your own post). Up to 4 per post; JPEG, PNG or WebP; source files up to 10 MB. Anything else is skipped with a message that names the file.
2. **Each photo is shown at once** (local preview) while it is processed and uploaded. Progress, failure reason and "Try again" are shown per photo. A failed photo does not block the others, but the post cannot be sent until failed photos are retried or removed.
3. **Processing in the browser** (`utils/postImageProcess.ts`): decode (EXIF rotation applied), longest side at most 1600 px, redraw on a canvas and encode as JPEG. Redrawing drops all metadata (EXIF, GPS). If the result is over the limit the quality, then the size, is stepped down until it fits under 2 MB. Transparency is flattened onto white.
4. **Upload** each processed photo with `POST /post-images`. Removing a photo that was already uploaded calls `DELETE /post-images/:id`; removing one mid-upload cancels the request.
5. **Send the post**: `POST /posts` with `{ content, imageIds }` (a text-only post sends exactly `{ content }`, as before). Photo-only posts are allowed.
6. **Edit**: the editor starts with the post's current photos. Remove, add (new ones come last). On save, `imageIds` is sent only if the photos changed; otherwise the request is text-only and the server leaves the photos alone. Cancel discards photos uploaded during the edit and restores the originals.

## Expired links
Image links are signed and expire (6-12 h). When a photo fails to load, the post lists are refetched once (shared by every failing photo on the page, and not repeated for 30 s) to obtain fresh links. If the photo still fails it shows "Image unavailable" (for example the post was deleted or the author's account was deactivated).

## New and changed files (client)
- New: `utils/postImages.ts` (limits, selection planning, encode loop), `utils/postImageProcess.ts` (browser processing), `utils/imageAttachments.ts` (draft controller), `utils/postDraft.ts`, `utils/imageErrors.ts`, `utils/imageRefresh.ts`, `hooks/useImageAttachments.ts`, `components/posts/PostImages.tsx`, `components/posts/ImageAttachments.tsx`.
- Changed: `types/content.ts`, `services/contentApi.ts`, `hooks/usePosts.ts`, `components/posts/PostComposer.tsx`, `PostCard.tsx`, `PostCardView.tsx`, `utils/contentErrors.ts`, `test/factories.ts`.
- Profile Posts tabs and the feed use the same `PostCard`, so they needed no change.

## Tests
New test files: `utils/postImages.test.ts`, `postDraft.test.ts`, `imageAttachments.test.ts`, `imageErrors.test.ts`, `imageRefresh.test.ts`, `services/contentApi.images.test.ts`, `hooks/postImages.cache.test.ts`, `components/posts/postImages.render.test.ts`. The project's client tests run in Node (no DOM), so clicking and file-choosing are covered through the controller (`AttachmentController`) and server-side rendering of the views, not through simulated clicks.

## Manual browser test (two accounts)
1. Account A: Home, "Add photos", choose 5 files at once -> only 4 are added and a message says so. Choose a GIF -> skipped with a message.
2. Remove one photo, add another, post with text. The post appears at the top at once with the photos in order.
3. Post with photos and no text; post text only; both still work.
4. Reload the page: photos are still there. Open A's profile -> Posts: same photos.
5. Account B (follows A): feed shows A's photos; B has no Edit/Delete on them.
6. A: Edit the post: remove a photo, add one, Save. B refreshes: the post shows "Edited" and the new set.
7. A: edit text only: photos unchanged. A: Delete the post: photos disappear everywhere.
8. Take a photo with GPS (phone) and post it; download the image from the post: it has no location data.
9. Turn the server off while uploading: the photo shows an error and "Try again".
10. Light and dark theme; phone width: the grid and the previews fit without horizontal scroll.
