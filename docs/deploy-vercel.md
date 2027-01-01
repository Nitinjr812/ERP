# Deploying on Vercel + MongoDB Atlas

Two Vercel projects from this one repository: **api** (`apps/api`) and **web** (`apps/web`). The web project forwards `/api/*` to the api project, so the browser only ever talks to one address and the login cookie works without CORS.

Status: the pieces below were tested locally (compiled to plain Node and run, the same way Vercel runs it). The first real Vercel deploy has not been run by me, so expect to adjust a setting or two.

## 0. Before you start
- Vercel's free Hobby plan is meant for personal, non-commercial use. For a business ERP check Vercel's terms and plan.
- Click through every page locally first (`docs` and README explain how). Fix problems on localhost, not in production.
- Never commit `.env` files (they are in `.gitignore`).

## 1. MongoDB Atlas (database)
1. Create a free **M0** cluster. Choose a region close to your users and to Vercel's function region (for India: Mumbai / `ap-south-1`).
2. **Database Access**: add a user with a long random password (letters and numbers only avoids URL-encoding trouble).
3. **Network Access**: add `0.0.0.0/0`. Vercel does not have fixed IP addresses, so the password is your protection. Keep it strong.
4. **Connect > Drivers**: copy the `mongodb+srv://...` string and put the database name before the `?`:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/erp?retryWrites=true&w=majority`
   Atlas clusters are replica sets, so the transactions this app needs work.

## 2. Create the first admin (from your own computer)
In `apps/api/.env` put the Atlas string as `MONGODB_URI`, any 32+ character `JWT_SECRET`, and `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`, then:
```
npm install
npm run seed
```
If you uploaded photos while testing locally and want to keep them: `npm run migrate-photos` (copies `apps/api/uploads` into the database).

## 3. Put the code on GitHub
Push the whole `erp` folder as one repository.

## 4. Vercel project 1: the API
- Add New > Project > import the repository.
- **Root Directory**: `apps/api`. Keep "Include source files outside of the Root Directory" enabled.
- Framework Preset: Express (or Other). Vercel finds the app through `src/app.ts`, which exports it as the default export.
- **Environment Variables** (Production): `MONGODB_URI` (Atlas string), `JWT_SECRET` (a NEW random value, 48+ characters: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`), `NODE_ENV=production`.
- Settings > Functions > Function Region: pick the region nearest your Atlas cluster (Mumbai for India).
- Deploy, then open `https://<your-api-project>.vercel.app/api/health`. You should see `{"ok":true}`.
- If the install step fails, set Install Command to `cd ../.. && npm install`.
- If `/api/health` shows `Server is not configured. ...`, an environment variable is missing or wrong (the message names it, never its value). Fix it in Settings > Environment Variables and Redeploy.
- Use the project's main address (not a long per-deployment address). If you get a Vercel login page instead of JSON, check Settings > Deployment Protection.

## 5. Vercel project 2: the web app
- Open `apps/web/vercel.json` and replace `YOUR-API-PROJECT.vercel.app` with your API project's address. Commit and push.
- Add New > Project > same repository. **Root Directory**: `apps/web`. Framework: Vite. Build command `npm run build`, output `dist`.
- Deploy and sign in with the admin email and password from step 2.

## 6. After going live
- Backups: from your computer, with the Atlas string in `apps/api/.env`, run `npm run backup` regularly (weekly at least) and copy the folder to another drive or cloud storage. Restore steps are in the README.
- Atlas free M0 holds 512 MB. Photos are resized to roughly 150 to 400 KB each, so that is thousands of photos. Watch usage in Atlas; upgrade the cluster or move photos to S3 when it fills.
- Signing in: people stay signed in until they have not used the app for 7 days (`SESSION_DAYS`, default 7; every use renews it).
- Forgotten passwords: by default there is no email, so "Forgot password" is switched off on the login page and a manager or the Super Admin sets a new password (key icon on Employees or Users). To switch email reset on, add these Environment Variables to the API project and redeploy:
  `APP_URL` (the address of the web project, for example `https://erp-web.vercel.app`), `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` (for example `Design Book <you@gmail.com>`).
  For Gmail: `SMTP_HOST=smtp.gmail.com`, `SMTP_USER` your Gmail address, and for `SMTP_PASS` an App Password (Google Account > Security > 2-Step Verification must be on, then App passwords). Your normal Gmail password will not work. Only users who have an email address can use it; staff with just a username go through their manager.
- If the Super Admin forgets their own password: on your computer, with `apps/api/.env` pointing at the live database, run `npm run set-password -- you@example.com NewPassword123`.
- Login rate limiting on serverless is best-effort (each server instance counts separately). For stronger protection turn on Vercel Firewall rate limiting for `/api/auth/login`.
- Updating: push to GitHub; both projects redeploy. Database changes never happen on deploy.
