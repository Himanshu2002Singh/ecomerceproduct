# Fab Green Enterprises

Fab Green Enterprises is a single-vendor storefront built with React, TypeScript, Vite, and React Router, with a separate Node.js/Express REST API using TypeScript, Prisma, and MySQL.

## Project layout

- `frontend/` contains the responsive storefront, customer account and cart views, checkout, and authenticated admin workspace.
- `backend/` contains the REST API, authentication and authorization, Prisma schema and migrations, payment handling, and business services.
- `SETUP.md` contains MySQL installation, environment configuration, migration, administrator setup, development, and production build instructions.

## Quick start

1. Follow [SETUP.md](SETUP.md) to install MySQL, configure `backend/.env`, apply Prisma migrations, create the first administrator, and configure the catalog.
2. Start the API from `backend/` with `npm run dev`.
3. Start the storefront from `frontend/` with `npm run dev`.
4. Set `VITE_ADMIN_API_BASE_URL` in `frontend/.env.local` to the API's `/api` URL when it differs from `http://localhost:5000/api`.

## Quality checks

From `frontend/`, run `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build`. The test suite covers unit-level business rules; database-backed API and browser end-to-end checks require a configured MySQL database and payment-provider test credentials.

## Readiness notes

The storefront, account, cart, checkout, payments, shipping, inventory, coupons, reports, settings, customer admin, payment admin, and order status workspace use the API. The existing admin product/category screen currently creates records; complete product/category editing and listing UI is still needed. A review and ratings schema/API/UI is not present. Product media currently uses local disk storage, so production hosting needs a persistent media volume or a compatible storage adapter. Order email notifications are not wired. See [SETUP.md](SETUP.md) for configuration requirements and operational limits.
