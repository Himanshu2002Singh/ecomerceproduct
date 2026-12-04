# Admin and Customer Management

> **Current frontend mode:** the customer-facing site is now a static preview and is disconnected from the backend. Admin pages and account/checkout flows are disabled there. The implementation below remains in the separate backend/frontend source files for a future reconnection.

This module adds the authenticated FGE administration workspace, operational dashboard, customer directory and profiles, payment actions, administrator activity history, and administrator password updates.

## Setup

1. Set `DATABASE_URL`, `JWT_SECRET`, and the payment environment variables in `backend/.env` using the project setup guide.
2. From `backend`, install dependencies and apply the Prisma migration:

   ```sh
   npm install
   npx prisma migrate deploy
   npx prisma generate
   ```

3. Start the API and Vite frontend using the project setup guide. Open `/admin/login` and sign in with an existing active account that has the `ADMIN` role.

The new migration adds `User.isActive` and the `AdminActivityLog` table. A deactivated account is rejected during authentication and existing sessions are invalidated by incrementing its session version.

## Admin routes

- `/admin` — live revenue, orders, customers, low stock, top products, and recent administrative actions.
- `/admin/customers` — database search, active status, order count, verified spend, sorting, and pagination.
- `/admin/customers/:id` — customer profile edit, activation state, addresses, order history, payments, transactions, and refunds.
- `/admin/payments` — payment records, COD collection, and Razorpay refunds through the existing server-side verification flow.
- `/admin/activity` — the latest audit records.
- `/admin/account` — authenticated administrator password change.
- `/admin/products`, `/admin/categories`, and `/admin/orders` — existing store operations tools.
- `/admin/settings` — existing shipping zones, tax rates, and coupons.

Admin JSON APIs are under `/api/admin` and require an authenticated administrator session. The customer endpoints are `GET /customers`, `GET /customers/:id`, `PATCH /customers/:id`, and `PATCH /customers/:id/status`. Dashboard, activity, and account endpoints are `/dashboard`, `/activity`, `/me`, and `/change-password`. All account and payment changes are validated on the server; customer profile, access, order, COD, refund, and password actions are written to the audit log.

## Verification

Run frontend checks with `npm run typecheck`, `npm run build`, and `npm run lint`; run `npm test` for the backend build and unit tests. Database-backed flows require a reachable configured MySQL database and working Razorpay credentials for actual gateway refunds.
