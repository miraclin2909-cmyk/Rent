# ipixel-Inspired Product Sales & Rental Management Platform

Full-stack B2B technology and equipment sales & rental management web application built with **Next.js (App Router)**, **React**, **TypeScript**, **Tailwind CSS v4**, **PostgreSQL 16**, and **Prisma ORM**.

> **Important:** All catalog items, specifications, features, and company contact details strictly use neutral placeholders (`<PRODUCT_NAME>`, `<PRODUCT_DESCRIPTION>`, `<FEATURES>`, `<CATEGORY_NAME>`, `<COMPANY_EMAIL>`, `<COMPANY_PHONE>`, `<COMPANY_ADDRESS>`).

---

## Tech Stack

- **Frontend:** Next.js App Router, React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, Sonner
- **Backend:** Next.js Route Handlers (REST API), Zod server-side validation, rate limiting
- **Database:** PostgreSQL 16 + Prisma ORM (`prisma/schema.prisma` with 20 relational tables including all 19 core domain tables + `site_settings`)
- **Authentication & RBAC:** `bcryptjs` password hashing + HTTP-only HS256 JWT sessions (`jose`) + Edge middleware protecting `/admin/*`, `/my-bookings/*`, `/notifications`, `/profile`
- **Future Module Roles Built Into Schema:** `CUSTOMER`, `ADMIN`, `SUPER_ADMIN`, `WAREHOUSE`, `ACCOUNTS`, `TECH_OPS`

---

## Quick Start (Local Development)

### 1. Start PostgreSQL
```bash
docker compose up -d
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your PostgreSQL connection string and strong `SESSION_SECRET`:
```bash
cp .env.example .env
```

### 3. Install Dependencies, Push Schema & Seed Placeholder Data
```bash
npm install
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
```

### 4. Run the Development Server
```bash
npm run dev
```
Open `http://localhost:3000`.

---

## Demo Development Accounts (Seeded — Development Only!)

> Never use these credentials in production. Change passwords and `SESSION_SECRET` before deployment.

| Role | Email | Password | Portal |
|---|---|---|---|
| Super Admin | `admin@example.com` | `Admin@12345` | `/admin/login` |
| Customer 1 | `customer@example.com` | `Customer@12345` | `/login` |
| Customer 2 | `ops.buyer@example.com` | `Customer@12345` | `/login` |

---

## Environment Variables Documentation

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection URL |
| `SESSION_SECRET` | Yes | 32+ character cryptographic secret for signing session JWTs |
| `NEXT_PUBLIC_APP_URL` | Yes | Base URL of the deployed application |
| `UPLOAD_DRIVER` | Optional | `local` (default dev) or `cloudinary` |
| `CLOUDINARY_*` | Optional | Required for cloud object storage image uploads |
| `SMTP_*` | Optional | Required to enable Email notification delivery |
| `WHATSAPP_*` | Optional | Required to enable WhatsApp Business API delivery |
| `PAYMENT_GATEWAY_*` | Optional | Server-side gateway keys & webhook secret (never exposed to browser) |

---

## Integrations Requiring Real Credentials

The following adapters are architected and ready, and intentionally report `PROVIDER_NOT_CONFIGURED` rather than faking delivery:
1. **Cloudinary / S3 Object Storage:** Currently stores validated uploads under `public/uploads/`. Configure `CLOUDINARY_*` and implement signed upload preset to switch to cloud storage.
2. **Email (SMTP):** Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`.
3. **WhatsApp Business API:** Set `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`.
4. **Online Payment Gateway (e.g., Razorpay/Stripe):** Currently uses full manual payment reference + proof submission verified atomically by an administrator. Add gateway webhook verification with `PAYMENT_WEBHOOK_SECRET`.

---

## Implemented Routes

### Customer Website
- `/` — Homepage (Hero, editable DB categories, featured products, why choose us, placeholder footer)
- `/products` — Filterable, searchable, sortable product catalogue with empty states & pagination
- `/products/[id]` — Gallery with zoom, Buy Now / Rent Now flows, expandable **Product Features** section & modal (`<FEATURES>`), technical specs, rental conditions, terms
- `/login` & `/register` — Auth pages supporting `?next=` return redirects
- `/my-bookings` — Customer dashboard & summary KPIs
- `/my-bookings/[id]` — 9-stage progress tracker, quotation, payment proof upload, shipment status, cancellation
- `/notifications` — In-app notification bell, unread counts, click-to-open booking
- `/profile` — Profile editor & saved delivery addresses

### Admin Dashboard (Role-Protected)
- `/admin/login` — Separate admin-only portal
- `/admin/dashboard` — 8 live DB KPIs, 4 live Recharts charts, low-stock & upcoming return alerts
- `/admin/products` & `/admin/products/add` — Full CRUD, multi-image upload, editable categories
- `/admin/bookings` & `/admin/bookings/[id]` — Live availability & rental conflict checker, atomic approval + quotation, rejection with mandatory reason, fulfilment lifecycle manager
- `/admin/inventory` — Full stock breakdown + row-locked stock adjustments + movement history
- `/admin/payments` — Payment verification queue (atomic confirmation commits inventory; rejected payments never confirm!)
- `/admin/shipments` — Separate purchase delivery & rental installation/return lifecycle tracking
- `/admin/customers` — Directory with booking counts & verified spend
- `/admin/notifications` — Admin notification feed
- `/admin/reports` — Live metrics + CSV export
- `/admin/settings` — Editable placeholders, provider readiness statuses, audit logs

---

## Key Safeguards
- **Row-level locking (`SELECT ... FOR UPDATE`)** in PostgreSQL transactions prevents concurrent approvals or payment verifications from double-allocating inventory.
- **Rental date-window conflict detection** accounts for `prepBufferDays` and sequential bookings cleanly.
- **Idempotency keys** prevent duplicate booking requests on repeated submissions.
- **Approval ≠ Confirmation:** Admin approval moves requests to `APPROVED_PAYMENT_PENDING`; bookings only become `CONFIRMED` after verified payment.
- **Strict RBAC & Ownership:** Middleware blocks non-admin access to `/admin/*`, and every API verifies ownership so customers cannot inspect or modify other customers' records.
