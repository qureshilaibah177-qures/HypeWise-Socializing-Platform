# Phase 6 progress - In-app notifications

Status: **Backend batch applied and verified. Frontend batch built, awaiting your local verification.**

## Backend batch
- [x] Notification model + relations (cascade analysis in docs/PHASE6_NOTIFICATIONS.md)
- [x] Repository, service, controller, routes, validators
- [x] Triggers: like, comment, follow (best-effort, self-actions skipped, dedupe)
- [x] List (cursor), unread count, mark one read, mark all read; auth, rate limits, no-store
- [x] Unit, service and HTTP tests; DB integration tests (skipped without TEST_DATABASE_URL)
- [x] You: overlay applied, migration applied, typecheck, tests (server 305 passed, 30 skipped), build
## Frontend batch
- [x] Types, API service, query keys, hooks (unread polling every 30 s, hidden-tab pause, refetch on focus, list invalidation when the count rises)
- [x] Bell + badge in Topbar, Sidebar (and drawer) and MobileNav
- [x] NotificationsPage: loading / empty / error / Show more / mark one / mark all, unread styling, post preview
- [x] Optimistic read updates that can never lower the count twice; rollback on failure
- [x] `/posts/:id` page reusing `PostCard`; unavailable state for 404/422; comment notifications open comments
- [x] Unknown notification types render a neutral line
- [x] Tests (see docs/PHASE6_NOTIFICATIONS.md)
- [ ] You: apply the frontend overlay, typecheck, tests, build
- [ ] Manual two-account browser test: like, comment, follow from account B; badge on account A within 30 s (or on focus); open each kind; mark one, mark all; delete the post and open its old notification
- [ ] Final sign-off
