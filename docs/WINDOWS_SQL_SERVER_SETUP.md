# SQL Server setup for HypeWise (Windows, SSMS)

HypeWise connects with a **SQL login** (user name and password). Windows/integrated authentication is not supported by the connection string. You choose the password; nothing here supplies one.

## 1. Enable SQL authentication and TCP/IP
1. SSMS → connect to `LAPTOP-2J7MQTGO` → right-click the server → **Properties → Security** → select **SQL Server and Windows Authentication mode** → OK.
2. Open **SQL Server Configuration Manager** → *SQL Server Network Configuration* → *Protocols for MSSQLSERVER* (or your instance) → enable **TCP/IP** (default port 1433).
3. Restart the **SQL Server** service (Services app, or right-click the server in SSMS → Restart).

## 2. Create databases
Run in a new SSMS query window:

```sql
CREATE DATABASE HypeWise;
CREATE DATABASE HypeWise_Shadow;   -- used only by `prisma migrate dev`
-- Optional, for the database integration tests:
CREATE DATABASE HypeWise_Test;
```

## 3. Create the login
Choose your own strong password and replace the placeholder. Do not commit it.

```sql
CREATE LOGIN hypewise_app WITH PASSWORD = '<choose-a-strong-password>', CHECK_POLICY = ON;
```

Prisma's `migrate dev` creates and drops tables in the shadow database and creates the schema in the main one, so for local development give the login owner rights on each database:

```sql
USE HypeWise;        CREATE USER hypewise_app FOR LOGIN hypewise_app; ALTER ROLE db_owner ADD MEMBER hypewise_app;
USE HypeWise_Shadow; CREATE USER hypewise_app FOR LOGIN hypewise_app; ALTER ROLE db_owner ADD MEMBER hypewise_app;
USE HypeWise_Test;   CREATE USER hypewise_app FOR LOGIN hypewise_app; ALTER ROLE db_owner ADD MEMBER hypewise_app;
```

(`db_owner` is a local-development convenience. In production use a login limited to data access and run migrations with a separate, more privileged one.)

## 4. Configure `server/.env`
Copy `server/.env.example` to `server/.env`, then set:

```text
DATABASE_URL="sqlserver://LAPTOP-2J7MQTGO:1433;database=HypeWise;user=hypewise_app;password=<your password>;encrypt=true;trustServerCertificate=true"
SHADOW_DATABASE_URL="sqlserver://LAPTOP-2J7MQTGO:1433;database=HypeWise_Shadow;user=hypewise_app;password=<your password>;encrypt=true;trustServerCertificate=true"
```

- If the password contains `;` or `}`, wrap it: `password={my;pass}`.
- `trustServerCertificate=true` is for local development only (self-signed certificate).
- Generate the two JWT secrets (they must differ):
  `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`

## 5. Generate the client and migrate
From `server/`:

```bash
npm run db:generate
npx prisma migrate dev --name init
```

Commit the generated `server/prisma/migrations/` folder. Then `npm run dev:server` from the repo root; startup fails with a clear message if the database is unreachable.

## Troubleshooting
- **Cannot connect**: confirm TCP/IP is enabled, the service was restarted, and `Test-NetConnection localhost -Port 1433` succeeds. For a named instance use `HOST\INSTANCE` without a port.
- **Login failed for user**: SQL authentication mode is off, or the password in `.env` does not match.

---

# Complete PowerShell runbook (Windows 10, Node 24, SQL Server 2025)

Run from the project root (the folder containing the root `package.json`) unless a step says otherwise. Nothing below supplies a password: you choose it.

## A. Apply the Phase 2 overlay
1. Back up or commit your project first (`git status` should be clean, or copy the folder).
2. Extract `hypewise-phase2-overlay.zip` over the project. It contains only new and changed files and does **not** touch `package.json` (root), `client/vite.config.ts` or `README.md`.
3. It does change `client/vitest.config.ts`: your verified split config is kept (`defineConfig` from `vitest/config`, node environment, same `include`), and one block is added, `resolve.alias` for `@`, which the new `api.test.ts` needs. To undo it, delete that block and change the `@/...` imports in `client/src/services/*` to relative paths (not recommended).

## B. Create the databases and login (SSMS or sqlcmd)
Using your admin (Windows) account through `sqlcmd` (installed with SSMS/SQL tools). First put the password you want in a variable; it is not written to disk:

```powershell
$pw = Read-Host "Choose a password for the hypewise_app SQL login" -AsSecureString
$plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($pw))
sqlcmd -S LAPTOP-2J7MQTGO -E -C -Q "CREATE DATABASE HypeWise; CREATE DATABASE HypeWise_Shadow; CREATE DATABASE HypeWise_Test;"
sqlcmd -S LAPTOP-2J7MQTGO -E -C -Q "CREATE LOGIN hypewise_app WITH PASSWORD = '$plain', CHECK_POLICY = ON;"
foreach ($db in "HypeWise","HypeWise_Shadow","HypeWise_Test") {
  sqlcmd -S LAPTOP-2J7MQTGO -E -C -d $db -Q "CREATE USER hypewise_app FOR LOGIN hypewise_app; ALTER ROLE db_owner ADD MEMBER hypewise_app;"
}
```

(`-E` = your Windows login, `-C` = trust the local self-signed certificate. Use `$plain` only for this session; if the password contains a single quote, use SSMS instead.) You must also have enabled **SQL Server and Windows Authentication mode** and **TCP/IP** and restarted the service (sections 1 of this document).

Test the login:

```powershell
sqlcmd -S LAPTOP-2J7MQTGO -U hypewise_app -P $plain -C -d HypeWise -Q "SELECT DB_NAME() AS db, SUSER_NAME() AS login"
```

## C. Environment file

```powershell
Copy-Item server\.env.example server\.env
$a = node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
$b = node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
$a; $b      # copy these into JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (they must differ)
notepad server\.env
```

In `server\.env` replace every `CHANGE_ME_...`: both JWT secrets and the password inside `DATABASE_URL` and `SHADOW_DATABASE_URL`. Never commit `server\.env`.

## D. Install, generate, validate

```powershell
npm install
cd server
npm run db:generate
npx prisma validate
cd ..
```

`npm install` writes the real `package-lock.json`; commit it. If `bcrypt` fails to install on your machine, tell me the error: the fallback is `bcryptjs`.

## E. Migrate (creates the tables in HypeWise)

```powershell
cd server
npx prisma migrate dev --name init
npx prisma migrate status
cd ..
```

Expected: a new folder `server\prisma\migrations\<timestamp>_init\migration.sql` creating `User` and `RefreshToken`, then "Database schema is up to date". Commit that folder. If it fails, send me the full output; do not edit the SQL by hand.

## F. Verify code

```powershell
npm run typecheck
npm test
npm run build
```

Optional: run the real-database integration tests against the third database:

```powershell
$env:TEST_DATABASE_URL = "sqlserver://LAPTOP-2J7MQTGO:1433;database=HypeWise_Test;user=hypewise_app;password=$plain;encrypt=true;trustServerCertificate=true"
cd server
$env:DATABASE_URL = $env:TEST_DATABASE_URL; npx prisma migrate deploy
npm test
cd ..
Remove-Item Env:TEST_DATABASE_URL, Env:DATABASE_URL
```

## G. Run

```powershell
npm run dev:server    # terminal 1: expect "hypewise-api listening"; it exits with a clear message if the database or .env is wrong
npm run dev:client    # terminal 2: http://localhost:5173
```

Then register an account, sign out, sign in with "Keep me signed in" ticked, reload the page (you should stay signed in), and confirm in SSMS: `SELECT Id, Email, Username, LEFT(PasswordHash,7) AS HashPrefix FROM HypeWise.dbo.[User];` (the prefix should be `$2b$12$`; no plain text anywhere).

## Verification status of this overlay

Verified by running code in the authoring sandbox, using stand-ins for `vitest`, `jsonwebtoken` and `bcrypt` (real `zod` and Node crypto): URL parsing, auth config, duration, username generation, login throttle, auth service rules (register, login, throttling, rotation, reuse detection, grace window, expiry, logout, authenticate) and both Zod validators.

**Not verified anywhere yet:** real `npm install`, `prisma generate/validate/migrate`, TypeScript typecheck, the real Vitest runs, supertest HTTP tests, the pino redaction test, bcrypt and jsonwebtoken themselves, the Prisma repositories, SQL Server 2025 compatibility, the client build, and the browser flow.
