# MY CONNECT — Production Deployment Guide (Vercel + Render + TiDB Cloud Starter)

## 1. Deployment Architecture
- **Frontend**: React 19 + Vite SPA deployed on **Vercel** (`Frontend/`)
- **Backend**: Node.js + Express 5 deployed on **Render** (`Backend/`)
- **Database**: **TiDB Cloud Starter** (MySQL 8 compatible, TLS port `4000`) managed by **Prisma 7.10.1** (`Backend/prisma/schema.prisma`, `Backend/prisma7.config.ts`)
- **Authentication**: HttpOnly JWT cookie (`mc_token`) + double-submit CSRF (`mc_csrf` + `X-CSRF-Token`)

---

## 2. Database Setup — TiDB Cloud Starter

1. In **TiDB Cloud**, create a **Serverless / Starter** cluster and create database `my_connect`.
2. Generate SQL user credentials and copy the TLS connection string (`port 4000`, `ssl={"rejectUnauthorized":true}`):
   ```text
   mysql://<TIDB_USER>:<TIDB_PASSWORD>@gateway01.<region>.prod.aws.tidbcloud.com:4000/my_connect?ssl={"rejectUnauthorized":true}
   ```
3. Set `DATABASE_URL` and `DB_SSL=true` in Render's Backend environment variables.
   - `Backend/config/db.js` automatically enables TLS 1.2+ (`ssl: { rejectUnauthorized: true }`) for `*.tidbcloud.com` hosts or when `DB_SSL=true`.
4. Run Prisma migrations against TiDB (never use `migrate reset` or `db push --force-reset`):
   ```bash
   cd Backend
   npx prisma migrate deploy --config prisma7.config.ts
   npx prisma migrate status --config prisma7.config.ts
   ```
5. Bootstrap your first `SUPER_ADMIN` user once migrations finish:
   ```bash
   cd Backend
   node scripts/createSuperAdmin.js
   ```

---

## 3. Backend Setup — Render Web Service

- **Root Directory**: `Backend`
- **Runtime**: Node.js (`>= 20`)
- **Build Command**:
  ```bash
  npm ci --include=dev && npm run build
  ```
  *(Runs `prisma generate --config prisma7.config.ts`. Note: `prisma` is also listed in `dependencies` so `prisma migrate deploy` works even when `NODE_ENV=production`.)*
- **Pre-Deploy Command** *(recommended on paid/supported plans, or run once from Render Shell / local with TiDB `DATABASE_URL`)*:
  ```bash
  npm run migrate:deploy
  ```
- **Start Command**:
  ```bash
  npm start
  ```
  *(Runs `node server.js`, binding `0.0.0.0` on `process.env.PORT`.)*
- **Health Check Path**: `/api/health`
  - Returns HTTP `200` with `{ "success": true, "status": "healthy", "database": "connected" }` via `SELECT 1`.

### Required Render Environment Variables
See `Backend/.env.example`:
- `NODE_ENV=production`
- `HOST=0.0.0.0`
- `DATABASE_URL=<TiDB Cloud Starter TLS connection string>`
- `DB_SSL=true`
- `JWT_SECRET=<64-byte random hex>`
- `JWT_EXPIRES_IN=1d`
- `CLIENT_URL=https://<your-vercel-project>.vercel.app` *(comma-separated if you also use a custom domain)*
- `COOKIE_SECURE=true`
- `COOKIE_SAME_SITE=none` *(required for cross-origin cookies between `*.vercel.app` and `*.onrender.com`)*
- `PUBLIC_API_BASE_URL=https://<your-render-service>.onrender.com`
- Optional SMTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`
- Optional Telephony: `TWILIO_*` or `EXOTEL_*` / `TELEPHONY_WEBHOOK_SECRET`

---

## 4. Frontend Setup — Vercel

- **Root Directory**: `Frontend`
- **Framework Preset**: Vite
- **Install Command**: `npm ci`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **SPA Routing**: Handled by `Frontend/vercel.json`, rewriting all client routes (`/(.*)`) to `/index.html` so React Router page refreshes work cleanly.

### Required Vercel Environment Variables
See `Frontend/.env.example`:
- `VITE_API_BASE_URL=https://<your-render-service>.onrender.com` *(no trailing slash)*

---

## 5. Cross-Origin Auth, Cookies & File Handling Verification

1. **Cross-Origin Cookies & CSRF**:
   - Render runs with `app.set("trust proxy", 1)` behind TLS.
   - `COOKIE_SAME_SITE=none` + `COOKIE_SECURE=true` allows `mc_token` (`HttpOnly`) and `mc_csrf` cookies to be sent across `vercel.app` ↔ `onrender.com` with `credentials: "include"`.
   - `Frontend/src/services/api.js` caches the `csrfToken` returned by `/api/auth/login` and `/api/auth/csrf` in memory and sends `X-CSRF-Token` on all mutating requests without storing JWTs in `localStorage`.
   - Note: Safari ITP and strict third-party cookie blocking can block cookies across totally separate root domains (`vercel.app` vs `onrender.com`). For maximum browser compatibility in production, map custom subdomains under the same root domain (e.g., `app.yourdomain.com` on Vercel and `api.yourdomain.com` on Render).
2. **Ephemeral Filesystem Safety (Render)**:
   - Render containers have an ephemeral local filesystem.
   - CSV lead imports use `multer.memoryStorage()` (2 MB limit); CSV/XLSX/PDF exports stream directly from memory; call recordings are stored externally via `recordingUrl` and streamed server-side through `GET /api/calls/:id/recording`. Zero application data is persisted on Render local disk.
3. **Render Free-Tier Caveats**:
   - Render Free Web Services sleep after 15 minutes of inactivity, pausing the in-process `reminderScheduler` (due reminders/scheduled reports catch up safely on wake using unique `dedupeKey`s without duplicates, though real-time 1-minute reminders require an always-on Render instance or external cron ping to `/api/health`).

---

## 6. Security, Telephony & Backups

- **Security Headers & Rate Limiting**: `helmet` (with `crossOriginResourcePolicy: "cross-origin"` for authenticated `<audio>` playback) and `express-rate-limit` protect `/api` and `/api/auth/login` (health checks & signed webhooks excluded).
- **Telephony Webhooks**: Configure carrier voice & lifecycle callbacks to `${PUBLIC_API_BASE_URL}/api/webhooks/telephony/<provider>/route` and `/api/webhooks/telephony/<provider>`.
- **Backups**: Rely on TiDB Cloud automated daily backups / snapshots plus periodic logical exports tested on staging before applying migrations.
