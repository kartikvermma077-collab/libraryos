# LibraryOS — Multi-Library Management & Financial Intelligence Platform

> **Live Website (Interactive Demo):** https://kartikvermma077-collab.github.io/libraryos/

A multi-library, multi-branch SaaS management platform engineered for Indian study libraries (`INR / ₹`, `Asia/Kolkata`).

## Architecture Overview

```
libraryos/
├── supabase/
│   └── migrations/
│       ├── 001_initial_schema.sql      # 17 normalized tables, constraints, triggers, RLS policies
│       └── 002_bootstrap_owner.sql     # Secure initial Owner setup (zero hardcoded passwords)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── health/route.ts         # Service & Supabase config health check
│   │   │   ├── finance/summary/route.ts# Permission-gated financial summary API
│   │   │   └── seats/allocate/route.ts # RLS + DB-trigger-enforced seat allocation API
│   │   ├── login/page.tsx              # Owner & Admin Supabase Auth login
│   │   ├── layout.tsx
│   │   ├── globals.css
│   │   └── page.tsx
│   ├── lib/
│   │   ├── auth/rbac.ts                # Server-side role & permission guards
│   │   ├── finance/calculator.ts       # Single-source-of-truth P&L engine
│   │   ├── format.ts                   # INR (en-IN) & IST date formatters
│   │   ├── supabase/{client,server}.ts # Supabase SSR helpers
│   │   └── validation/schemas.ts       # Zod input validation schemas
│   └── types/database.ts               # Shared TypeScript interfaces
├── tests/
│   └── verify-dashboard-and-finance.mjs
├── .env.example
├── package.json
└── tsconfig.json
```

## Database Tables (17)

1. `libraries` (tenant root)
2. `branches` (multi-branch under one owner)
3. `roles` (`owner`, `admin`)
4. `permissions` (7 granular keys)
5. `user_profiles` (linked to `auth.users` + `permission_overrides`)
6. `members`
7. `membership_plans`
8. `membership_subscriptions`
9. `seats` (Boys/Girls sections, status, maintenance/reservation notes)
10. `seat_bookings` (historical records preserved; partial unique indexes + gender trigger)
11. `income_transactions`
12. `expense_transactions`
13. `payment_records` (unique link to income transaction to prevent double-counting)
14. `refunds` (auditable reversals)
15. `monthly_reports` (immutable historical snapshots)
16. `notifications`
17. `audit_logs` (append-only)

## Setup Instructions

### 1. Environment Variables
```bash
cp .env.example .env.local
```
Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

### 2. Apply Database Schema & RLS
Run `supabase/migrations/001_initial_schema.sql` in the **Supabase SQL Editor** (or via `supabase db push`).

### 3. Bootstrap the Initial Owner (Secure Process)
1. In **Supabase Dashboard → Authentication → Users → Add User**, create the Owner email & strong password.
2. Copy the generated user UUID.
3. Uncomment and execute `supabase/migrations/002_bootstrap_owner.sql` with your library name, Owner UUID, name, and email.

### 4. Install & Run
```bash
npm install
npm run typecheck
npm run test:finance
npm run dev
```

### 5. Production Deployment & Maintenance
- **Hosting:** Vercel or any Node 22 container host. Set environment variables in platform secrets; keep `SUPABASE_SERVICE_ROLE_KEY` server-only.
- **Backups:** Enable Supabase Point-in-Time Recovery (PITR) or scheduled daily `pg_dump` backups to encrypted object storage.
- **Accounting Policy:** Default is **Cash Basis** — revenue is recognised strictly when `income_transactions.status = 'completed'`. Refunded/reversed/cancelled rows are retained for audit trails and excluded from recognised revenue.
- **Security Checks:** Periodically verify RLS isolation with two test tenants and review `audit_logs` for unexpected reversals or permission changes.

## Acceptance Status (Honest Summary)
- **Completed & Verified Now:**
  - Interactive 12-module **LibraryOS Dashboard Artifact** (`libraryos_dashboard.html`) with live financial engine, Boys/Girls floor plan & allocation rules, CRUD, RBAC preview, AI Insights from live data, monthly history, CSV/Excel/PDF exports, and audit log.
  - Complete 17-table Supabase PostgreSQL migration with multi-library RLS policies, partial unique indexes, and gender-section validation triggers.
  - Modular Next.js App Router scaffold, TypeScript types, Zod schemas, RBAC helpers, financial calculator, and API routes.
- **Requires External Setup / Further Wiring Before Production Launch:**
  - Provisioning a live Supabase project and credentials (`.env.local`).
  - Connecting full React UI pages for all 12 Next.js dashboard routes to the Supabase API routes (after `npm install`).
  - Configuring SMTP/magic-link email templates in Supabase Auth for Admin invitations and password resets.
  - Enabling automated nightly database backups & monitoring.
