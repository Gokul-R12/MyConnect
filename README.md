# MY CONNECT — Enterprise Telecalling ERP & CRM

**MY CONNECT** is a full-stack, multi-tenant telecalling ERP and CRM platform designed for organizations operating across multiple branches, teams, and telecalling agents. It provides role-isolated workspaces, lead lifecycle management, call logging & telephony routing, callback/task tracking, notifications, and analytics with exportable reports.

**Live Frontend:** https://myconnect-five.vercel.app

---

## System Design & Architecture

```
┌─────────────────────────┐       HTTPS + Credentials       ┌──────────────────────────────┐
│   Frontend (Vercel)     │  ─────────────────────────────► │   Backend API (Render)       │
│   React 19 + Vite       │                                 │   Node.js + Express 5        │
│   React Router 7        │ ◄─────────────────────────────  │   JWT (HttpOnly) + CSRF      │
└─────────────────────────┘        JSON / CSV / PDF         └──────────────┬───────────────┘
                                                                           │ Prisma 7
                                                                           │ (@prisma/adapter-mariadb)
                                                                           ▼
                                                            ┌──────────────────────────────┐
                                                            │   Database (TiDB Cloud)      │
                                                            │   MySQL-compatible SQL       │
                                                            └──────────────────────────────┘
```

### Key Architectural Decisions

1. **Hierarchical Multi-Tenant RBAC**
   - Four verified roles: `SUPER_ADMIN`, `BRANCH_ADMIN`, `TEAM_LEADER`, and `EMPLOYEE`.
   - Every query and mutation is scoped server-side to the authenticated user's `organizationId`, `branchId`, and `teamId` via Express middleware and Prisma constraints.
   - Composite foreign keys (`(branch_id, organization_id)`) in [schema.prisma](Backend/prisma/migrations/schema.prisma) enforce cross-branch data isolation at the database level.

2. **Session Security & API Contract**
   - Authentication uses `HttpOnly` JWT cookies (`jsonwebtoken`) paired with double-submit CSRF tokens (`mc_csrf`) for state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`).
   - Passwords are hashed with `bcryptjs` (cost factor 12).
   - Express 5 backend is hardened with `helmet`, strict `cors` origin allowlisting, and `express-rate-limit`.

3. **Core Functional Modules**
   - **Organization & Governance:** Organizations, Branches, Teams, and Employee provisioning with telephony extensions.
   - **CRM & Pipeline:** Lead directory, CSV bulk import (`multer`), visual Kanban pipeline, assignment history, and activity audit trail.
   - **Calling & Telephony:** Manual & provider-backed (`twilio`) call logging, virtual number routing (`LEAD_OWNER_FIRST`, `EXTENSION_DIRECT`, `ROUND_ROBIN`), call details, and scheduled callbacks.
   - **Productivity & Notifications:** Follow-up hub, role-scoped task management, in-app notification bell with polling, and email/in-app notification preferences (`nodemailer`).
   - **Analytics & Reporting:** Role-scoped 30-day KPIs and trends (Leads, Calls, Branches, Teams, Employees, Follow-ups) with Excel (`exceljs`), PDF (`pdfkit`), and scheduled report support.

4. **Frontend UI Architecture**
   - Collapsible left sidebar grouped by **Overview**, **Organization**, **CRM**, **Calling**, **Productivity**, and **Analytics**, paired with a compact sticky header (breadcrumbs, `⌘K` module search, notifications, and profile menu).
   - Shared reusable primitives for tables (`DataTable`), pagination, modals, badges, KPI cards, and SVG/bar charts (`AnalyticsChart`).

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, React Router DOM 7, Vite 8, Custom CSS Design System (Inter), ESLint 10 |
| **Backend** | Node.js, Express 5, Prisma 7 (`@prisma/adapter-mariadb`), JWT, `bcryptjs`, `helmet`, `cors`, `express-rate-limit` |
| **Utilities** | `multer` (CSV upload), `exceljs` (XLSX export), `pdfkit` (PDF export), `nodemailer` (Email) |
| **Database** | TiDB (MySQL-compatible) |
| **Hosting** | Vercel (Frontend), Render (Backend), TiDB Cloud (Database) |

---

## Repository Structure

```text
MyConnect/
├── Backend/
│   ├── config/          # Database connection (Prisma + MariaDB adapter)
│   ├── controllers/     # Route handlers for auth, org, CRM, calling, tasks, analytics
│   ├── middleware/      # JWT auth, RBAC guards, error handling
│   ├── prisma/          # Prisma schema and SQL migrations
│   ├── routes/          # Express API route definitions (/api/*)
│   ├── scripts/         # Super Admin bootstrap script (createSuperAdmin.js)
│   ├── services/        # Analytics, reports, notifications, telephony services
│   └── utils/           # Helpers (hashing, CSV parser, exporters, tokens)
├── Frontend/
│   ├── src/
│   │   ├── components/  # AppLayout, DashboardShell, DataTable, Modal, Charts, Icons
│   │   ├── context/     # AuthContext, ToastContext
│   │   ├── pages/       # Dashboards, Admin, CRM, Calling, Tasks, Analytics, Reports
│   │   └── services/    # Typed API client wrappers (/api/*)
│   ├── vercel.json      # SPA rewrite rules
│   └── vite.config.js   # Dev proxy (/api -> http://localhost:5000)
└── PRODUCTION_DEPLOYMENT.md
```

---

## Local Development

1. **Backend** (runs on `http://localhost:5000`):
   ```bash
   cd Backend
   npm install
   npm run dev
   ```
   Configure `Backend/.env` using `Backend/.env.example` (`DATABASE_URL`, `JWT_SECRET`, `FRONTEND_URL=http://localhost:5173`).

2. **Frontend** (runs on `http://localhost:5173` with `/api` proxied to `:5000`):
   ```bash
   cd Frontend
   npm install
   npm run dev
   ```

For production deployment steps (Render + Vercel + TiDB), see [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md).
