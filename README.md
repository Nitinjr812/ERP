# Design Book ERP

React + TypeScript frontend (`apps/web`), Node + Express + MongoDB backend (`apps/api`). Runs on localhost.

## First-time setup (Node 20+)

1. **Database.** Transactions need a MongoDB replica set.
   - Docker: `docker compose up -d` (starts MongoDB as a single-node replica set), or
   - MongoDB Atlas free cluster: put its connection string in `MONGODB_URI`.
2. **Backend settings.** Copy `apps/api/.env.example` to `apps/api/.env` and fill in:
   - `JWT_SECRET`: 32+ random characters. Generate one with
     `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   - `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (8+ characters, a letter and a number): your first Super Admin login.
3. `npm install`
4. `npm run seed` creates the Super Admin, default settings, categories and permissions. Safe to repeat.

## Run (two terminals)

    npm run dev:api     # API on http://localhost:4000
    npm run dev         # app on http://localhost:5173

Open http://localhost:5173 and sign in with the seed admin. Add real customers, suppliers, stock and designs. There is no demo data.

## Notes
- Forgot password: with no email service yet, the reset link is printed in the API terminal.
- Photos are stored in `apps/api/uploads` (private, served only to signed-in users).
- `xlsx` is used only to write Excel files, never to read uploads.
- Install as an app from the browser's install button or the header/More menu.
- `npm run typecheck` (web) and `npm run typecheck:api` (api) check the code.
- `npm run test:api` runs the automated tests for the business rules (stock, ledger, invoices, permissions). It uses a separate database named `erp_test` on the same MongoDB (override with `TEST_MONGODB_URI`; the name must end in `_test`, it is wiped on every run). If MongoDB isn't running, the database tests are skipped with a message, so start `docker compose up -d` first.
