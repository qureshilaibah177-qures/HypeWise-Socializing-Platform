# HypeWise

**Connect. Collaborate. Grow.** A professional social networking platform.

**Status:** Phase 1 source complete (branding, UI shell, API scaffold). Dependencies have not been installed in the authoring environment, so the full `npm run build` and the server integration tests have **not** been run there. See "Verification status" below.

## Structure

```text
client/   React 19 + TypeScript frontend (Vite, Tailwind CSS 4)
server/   Express + TypeScript backend (Prisma + SQL Server in a later phase)
docs/     Project documentation
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the technical design and the Phase 1 addendum.

## Getting started

Requires Node.js 20+ and access to the npm registry.

```bash
npm install                      # installs both workspaces from the repo root
cp server/.env.example server/.env
cp client/.env.example client/.env

npm run dev:server               # API on http://localhost:5000  (GET /api/v1/health)
npm run dev:client               # App on http://localhost:5173
```

Other commands (run from the repo root): `npm run build`, `npm run typecheck`, `npm test`.

A SQL Server instance is not needed yet; it is required from the database phase onwards.

## Verification status

Run `npm install && npm run typecheck && npm test && npm run build` on a machine with registry access to complete verification. What was checked so far is listed in the Phase 1 report.
