# Phase 3 progress (profiles, follows, discovery)

Last updated 2026-11-11. "Written" means source exists. Nothing below has been compiled, type-checked, built or run against SQL Server.

## Written
- Database: `User` gains bio, location, website, avatarUpdatedAt, coverUpdatedAt; new `UserImage` and `Follow` models (`server/prisma/schema.prisma`). Migration NOT created yet (you generate it, see docs/PHASE3_PROFILES.md).
- Backend: repositories (`socialTypes`, `prismaProfileRepository`, `prismaFollowRepository`), services (`profileService`, `followService`, `profileViews`, `imageValidation`, `createSocialServices`), validators, controller, routes, wiring in `routes/index.ts` and `server.ts`.
- Backend tests: `social.test.ts`, `profileValidators.test.ts`, `userHttp.test.ts`, helper `inMemorySocial.ts`.
- Frontend: profile page (`/in/:username`, followers and following tabs), `/profile` redirect, Settings page now hosts photo upload/remove and the edit-profile form, Follow button, followers/following lists with paging, People search (`/search`), My network (own followers/following), profile menu with avatar and "View profile", sidebar "Profile" link, binary upload support in the API client.
- Client tests: `profileValidation.test.ts`, `image.test.ts`, extra cases in `api.test.ts`.
- Packaging: `PHASE3_APPLY.ps1` (hash-checks, backs up, copies), `phase3-manifest.json`, `docs/PHASE3_PROFILES.md`.

## Actually run (sandbox, stand-in libraries for vitest/jsonwebtoken/bcrypt, real zod)
- Server logic: 79 checks passed (social, validators, pure, auth service).
- Client logic: 25 checks passed (profile validation, image helpers, URL resolver, existing validation).
- Syntax parse: 0 errors across all server and client files.

## Not run anywhere
npm install, prisma generate/validate/migrate, tsc typecheck, real Vitest runs, supertest HTTP tests (`userHttp.test.ts`, existing `authHttp.test.ts`), builds, SQL Server, browser flow.

## Remaining (needs your machine)
Apply overlay, `npm run db:generate`, create and apply the migration, typecheck, tests, builds, manual browser check. Send me any failures.

## Out of scope (not started)
Phase 4 and later. Per your note: posts/feed/likes/comments next; media, stories, real-time messaging, communities and recommendations skipped.
