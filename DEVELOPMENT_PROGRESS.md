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
| B3 Private file storage for photos (type, size and file-signature validation) | Written | Local disk; swap `storage.ts` for S3 later |
| B4 Frontend switched from mock data to the real API | Written | Mock data removed. First Super Admin comes from `npm run seed` |
| B2 Automated tests for critical rules: 46 tests (stock idempotency + no oversell under parallel requests, ledger de-duplication + reversal, stage order, final stock once, invoice lifecycle, payments, returns, numbering, permissions, billing math) | **Tested** | `npm run test -w apps/api`. Ran 46/46 against a real MongoDB 8.3 replica set. Also checked that breaking 4 rules on purpose makes tests fail |
| B5 Backups, server-side PDF/Excel, production deployment | Not started | |
| Service layer (invoices, stock, designs, ledger, access) run against a real database | **Tested** | Via the test suite above |
| HTTP routes, login cookie flow, file upload, seed script, and the web app talking to the API | **Not run** | Next: run `npm run seed`, start both servers, click through every page |
| B2 fix: model typing made `tsc` fail (68 errors); fixed with `model<any>`; `npm run typecheck:api` is now clean | Tested | |
