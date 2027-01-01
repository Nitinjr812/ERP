# Development Progress

Status legend: **Written** (code exists, not run) · **Tested** (automated test passes) · **Verified** (checked in a browser)

## Phase A: Frontend (mock data, localhost)

| Item | Status | Notes |
|---|---|---|
| A1 Project setup (Vite, TS, Tailwind, Router, Query) | Written | Needs `npm install` to confirm |
| A1 Light/dark theme + persisted preference | Written | Monochrome black/white with frosted-glass surfaces |
| A1 Desktop collapsible sidebar with tooltips | Written | Collapse state persisted |
| A1 Mobile bottom nav + More sheet + safe-area | Written | |
| A1 Tablet adaptive (icon rail) | Written | Rail only, no expand overlay yet |
| A2 Login, forgot password (mock auth) | Written | Reset-password page still to do; real auth in Phase B |
| A2 Dashboard (all sections, quick actions, states) | Written | Sample data via `src/api/mock`; quick actions open module pages (placeholders until A3-A5) |
| A2 UI kit (Panel, Row, Badge, Skeleton, EmptyRow) | Written | DataTable, Modal, Toast arrive with A3 |
| A3 Customers: list, search, A-Z filter, add/edit, delete (permission + has-invoices guard), profile with bills and history | Written | Customer-wise reports come with A6 |
| A3 Suppliers: list, search, category filter, custom categories, photo, add/edit, profile, work ledger, payments | Written | Payments are separate from work charges; can be linked to a work entry |
| A3 UI kit additions (Modal, Confirm, Toast, Field, PhotoInput, StateBox) | Written | |
| A4 Design Book: In Process / Achieved, search, stage + date filters, add design with photo, auto design number | Written | |
| A4 Production tracker: 10 default stages, custom stages, visual progress, per-stage supplier/qty/rate/total/dates/notes | Written | Stage photo attachments not built yet |
| A4 Explicit completion (never automatic), sequential check, On Hold, "not needed" stages, cancel work | Written | |
| A4 Supplier ledger integration (one entry per stage, updated not duplicated, reversal on cancel) | Written | Mock only; real logic + tests in Phase B |
| A4 Final stock entry (once only) moves design to Achieved and adds a stock item | Written | Partial production not supported yet |
| A5 Stock: overview, search, category + date filters, low-stock, add/edit item with photo, stock in/out, categories, movement history, design-wise records | Written | Negative stock needs Manager/Super Admin override with a reason |
| A5 Stock movements: every change has type + source reference; same source can't apply twice | Written | Mock only; real unique index + transaction in Phase B |
| A5 Design Book final stock now creates a "production" movement | Written | |
| A5 Billing: draft editor (multi-item, qty, unit, rate, discount %, settings-driven tax, live totals), auto invoice number | Written | Tax list is seeded config; editing it comes with Settings (A6) |
| A5 Invoice lifecycle: Draft (no stock change) -> Confirmed (deduct once) -> Cancelled (restore once) | Written | Cancel blocked when payments/returns exist |
| A5 Insufficient stock blocks confirm unless authorized override + reason | Written | |
| A5 Multiple payments per invoice; payment status derived, never typed | Written | |
| A5 Partial sales returns restore stock and credit the invoice | Written | |
| A5 Invoice history (search, status, customer filter), detail page, print layout, PDF via print dialog | Written | Real PDF file generation comes with Reports (A6) |
| A5 Dashboard and customer totals now computed from confirmed invoices | Written | |
| A6 Summary strip (khata-style totals) + "Download report" (Excel / PDF / Print) + A to Z / Z to A / amount sort on Customers, Suppliers, Stock, Billing, Design Book | Written | Download = exactly what is filtered on screen. PDF uses "Rs." because built-in PDF fonts can't draw the rupee sign |
| A6 Reports page: Sales, Customers, Suppliers, Stock, Designs (all requested reports), search, date range, category, sorting, Excel/PDF/print | Written | Numbers computed from the mock store. Needs real-data check in Phase B |
| A6 User Management: add/edit/deactivate, role assignment, last-Super-Admin guard | Written | |
| A6 Roles and permissions matrix (configurable), read through the api layer | Written | UI gating only; backend must enforce |
| A6 Activity log with filters | Written | Records action text, user and time. Field-level change history comes with the real audit log |
| A6 Profile, change password, reset-password page, 30-minute idle session expiry | Written | Mock token; real signed expiring token in Phase B |
| A6 Settings: company, taxes, units, low-stock default, negative-stock override switch, invoice number format, theme | Written | Used by Stock, Billing and invoice numbering |
| A6 PWA: manifest, icons, app-shell-only service worker, install button, offline banner, writes blocked when offline | Written | Not verified in a browser or Lighthouse |
| A6 Tablet icon rail expands as an overlay | Written | |
| A6 Responsive pass (360/768/1280), dark/light check, typecheck, build, Lighthouse | **Not run** | No network in this environment. Please run `npm run typecheck`, `npm run build` and check on a phone |

## Phase B: Backend (Node + Express + MongoDB), localhost

| Item | Status | Notes |
|---|---|---|
| B1 API scaffold: Express, TypeScript, env validation, Helmet, rate limits, safe errors | Written | `apps/api` |
| B1 Auth: bcrypt hashes, HTTP-only cookie session (30 min idle), login/logout/me, change + reset password | Written | Reset link is printed in the API console until an email service is added |
| B1 Server-side permissions (matrix stored in DB, checked on every route) | Written | |
| B2 Mongoose models + indexes (unique invoice no, design no, stage ledger entry, stock movement source) | Written | |
| B2 Atomic transactions: invoice confirm/cancel/return/payment, stage save + ledger, final stock | Written | Needs a replica set (docker-compose.yml or Atlas) |
| B3 All modules as REST endpoints matching the frontend (customers, suppliers, designs, stock, invoices, reports, users, settings) | Written | |
| B3 Private file storage for photos (type, size and file-signature validation) | **Tested** | Now stored in MongoDB (`files`), not on disk, so it works on Vercel. Browser resizes photos to 1400px before upload. `npm run migrate-photos` imports old local files |
| B4 Frontend switched from mock data to the real API | Written | Mock data removed. First Super Admin comes from `npm run seed` |
| B2 Automated tests for critical rules: 46 tests (stock idempotency + no oversell under parallel requests, ledger de-duplication + reversal, stage order, final stock once, invoice lifecycle, payments, returns, numbering, permissions, billing math) | **Tested** | `npm run test -w apps/api`. Ran 46/46 against a real MongoDB 8.3 replica set. Also checked that breaking 4 rules on purpose makes tests fail |
| B5 Backup and restore (`npm run backup` / `restore`), photos included, counts verified, unique indexes rebuilt | **Tested** | 3 tests incl. wipe-and-restore and a mutation check |
| B5 Server-side PDF/Excel | Not needed for now | Downloads are generated in the browser and match the on-screen filters |
| B5 Production deployment, HTTPS, real email for password reset, S3 photo storage | Not started | Localhost only for now |
| Service layer (invoices, stock, designs, ledger, access) run against a real database | **Tested** | Via the test suite above |
| HTTP routes, login cookie, photo upload, role checks, full business flow over real HTTP (11 tests) | **Tested** | `tests/http.test.ts` |
| `npm run seed`, API start, Vite proxy to the API, login and dashboard on a real database | **Tested** | Run by hand in the sandbox with curl |
| Every web call matches a server route (51 of 51) | **Tested** | Compared the web API client against `routes.ts` |
| The web screens themselves in a real browser (layout, forms, print, PWA, phone widths) | **Not run** | No browser in my environment. You are the first to click through |
| Web `npm run typecheck` and `npm run build` | **Tested** | Had 2 type errors in Design Book and Stock forms; fixed. Both now pass |
| B2 fix: model typing made `tsc` fail (68 errors); fixed with `model<any>`; `npm run typecheck:api` is now clean | Tested | |
| Vercel readiness: `src/app.ts` is the single Express entry (default export), lazy shared DB connection, `.js` import extensions, `dev.ts` for local | **Tested** | Compiled with tsc and run with plain Node (no tsx), then login, design, photo upload and download over HTTP worked |
| Real deploy on Vercel + Atlas (`docs/deploy-vercel.md`) | **Not run** | First deploy is yours; the guide lists what to check |
| Multi-branch: every record belongs to a branch, queries are scoped on the server automatically and refuse to run without a branch, per-branch numbering and unique codes | **Tested** | 8 isolation tests + 4 deliberate rule-breaks caught; manager cannot peek into another branch with a header |
| Upgrade of older data into the first branch (`npm run seed`) | **Tested** | `tests/migration.test.ts` |
| Employees with optional username login, daily attendance, monthly summary, self check-in/out (server clock) | **Tested** | `tests/attendance.test.ts` |
| Sign in with email or username; admin can set a user's password | **Tested** | |
| New screens: branch switcher, Branches, Employees, Attendance, Users (branch, username, password), login (email or username) | Written, typechecks, builds | Not seen in a browser. The real web API client was run against the real server (`tests/webclient.test.ts`) |
| Photos load in every branch (an `<img>` tag cannot send the branch header, so file access is decided by the user's branch) | **Tested** | Reproduced in a real headless Firefox (0 of 4 photos in the second branch), fixed, 4 of 4 load. `tests/branches.test.ts` |
| Phone layout of every page at 360 and 390px; Dashboard pipeline is now a list of all 10 stages, quick actions a 2-column grid | **Tested in a real browser** | Headless Firefox, screenshots viewed. No sideways overflow on any page |
| Signed in until 7 days without use (server cookie and browser timer), `SESSION_DAYS` | **Tested** | `tests/passwords.test.ts` |
| Forgot password: real email via SMTP when configured, otherwise switched off honestly; reset page works; used/expired links refused | **Tested** | With a fake mail transport. Not tried against a real Gmail account |
| Bug fixed: resetting a password through the emailed link failed on the public route since branches were added | **Tested** | Caught by a production-like test |
| `npm run set-password` for a forgotten admin password; change password under Profile | **Tested** | Profile change password also driven through the real screen in the browser |
| Navigation reworked: phone bottom bar is Parties, Billing, Stock, Design Book, More (Dashboard, Reports, Employees, Attendance, Settings, Branches, Users, Profile under More); desktop sidebar in the same order; app opens on Parties | **Tested in a real browser** | Tab order, highlight on every page, old /customers and /suppliers links redirect |
| Parties screen: Customers and Suppliers with a toggle, each with its own search and filters (A-Z for customers, category for suppliers), notes, reports | **Tested in a real browser** | Existing screens reused, Design Book untouched |
| "New category" inside the supplier and stock item forms, chosen automatically once created | **Tested in a real browser** | |
| Parties with combined You will give / You will get, every list row tappable, Dashboard removed, Cashbook under More | **Tested in a real browser** | Phone width checked on all screens |
| Purchases in Billing that add stock with photos, owed to the supplier, payments, cancel | **Tested** | Service, HTTP and browser tests (purchase with a new item and photo, stock and cash book follow) |
| Cash book with automatic posting of payments, manual entries, opening/closing balance, backfill in `npm run seed` | **Tested** | Each payment posted once; branch isolation; locked entries |
| Stock statement per item with bill/purchase/design references, value, Excel/PDF with the item photo | **Tested in a real browser** | Excel contains the picture, PDF contains the picture |
| Design Book: stage uses stock, 3 photos per stage, cost in red, delete stage, delete design, finished design carries photo and cost | **Tested in a real browser** | Stock 300 -> 240 -> 300 when a stage is saved then deleted |
| Pictures in Excel, PDF and print of stock, supplier, design, report and purchase downloads; photos on bills | **Tested** | Stock report Excel held 4 pictures |
| Bugs fixed on the way: a month like 13 in a date gave a server error (now a clear message), purchase needed its own permission (not the bill one) | **Tested** | |

