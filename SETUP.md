# Fab Green Enterprises — local setup

The project keeps the React/Vite storefront and the Express/Prisma/MySQL API in separate top-level folders. The homepage and editorial pages can render from bundled content, while customer accounts, product/cart APIs, checkout, offers and the `/admin/*` workspace require the Express API and MySQL.

## 1. Install MySQL and create the database

Install MySQL Community Server 8.0.16 or newer with the MySQL Installer for Windows, or use the package for your operating system from the MySQL downloads page. Start the MySQL service and create a dedicated database and user. In a MySQL shell as a database administrator, run:

```sql
CREATE DATABASE fge_ecommerce CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'fge_app'@'localhost' IDENTIFIED BY 'SET_A_LONG_UNIQUE_PASSWORD';
GRANT ALL PRIVILEGES ON fge_ecommerce.* TO 'fge_app'@'localhost';
FLUSH PRIVILEGES;
```

Use the account values above in the backend connection string. Do not commit your `.env` file.

## 2. Configure and migrate the API

From a terminal in `backend/`:

```powershell
Copy-Item .env.example .env
```

Set these values in `backend/.env`:

```dotenv
DATABASE_URL="mysql://fge_app:URL_ENCODED_PASSWORD@localhost:3306/fge_ecommerce"
JWT_SECRET="REPLACE_WITH_A_RANDOM_SECRET_AT_LEAST_32_CHARACTERS"
PORT=5000
FRONTEND_URL="http://localhost:5173"
NODE_ENV=development
RAZORPAY_KEY_ID=""
RAZORPAY_KEY_SECRET=""
RAZORPAY_WEBHOOK_SECRET=""
RESEND_API_KEY=""
ORDER_EMAIL_FROM=""
AUTH_EMAIL_FROM=""
```

Generate a JWT secret locally with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. URL-encode reserved characters in the MySQL password.

Install and generate Prisma Client, then create/apply the initial database migration:

```powershell
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run seed:catalog
```

Prisma migrations are committed under `backend/prisma/migrations/`. For production deployment, set environment variables in the host and run `npm run db:deploy`; do not use `migrate dev` against production.

## 3. Create an administrator safely

After migrations, run `npm run admin:create` from `backend/`. Enter the admin email and a unique password of at least 10 characters at the prompts. Password input is masked. The script hashes it with bcrypt and adds the administrator role in a transaction; there is no default admin password and registration can only create customer roles.

## 4. Run the frontend

From `frontend/`, run:

```powershell
npm install
npm run dev
```

Vite serves the website at `http://localhost:5173`. Set up and start the API and MySQL database before using customer accounts, cart, checkout, offers, or admin tools. Product prices and inventory must be configured in the database before checkout can proceed.

The backend can be started separately from `backend/` after MySQL and `backend/.env` are configured. Copy `frontend/.env.example` to `frontend/.env.local` and set `VITE_ADMIN_API_BASE_URL=http://localhost:5000/api`; restart Vite after changing it. This API base URL is used for both customer commerce and admin API requests.

## 5. Optional backend smoke checks

From PowerShell, check health and the seeded catalog:

```powershell
Invoke-RestMethod http://localhost:5000/api/health
Invoke-RestMethod http://localhost:5000/api/products
Invoke-RestMethod http://localhost:5000/api/categories
```

Account, checkout, and admin endpoints use the `fge_session` HTTP-only cookie. Customer registration is `POST /api/auth/register` with first name, last name, email, phone, password, accepted terms, and optional remember-me fields; login is `POST /api/auth/login`. Account recovery uses `POST /api/auth/forgot-password` and `POST /api/auth/reset-password`. Set `RESEND_API_KEY` and `AUTH_EMAIL_FROM` (or `ORDER_EMAIL_FROM`) to enable reset emails; recovery returns a service-unavailable response while email delivery is unconfigured. Admin endpoints are under `/api/admin/*` and require a database-backed ADMIN role. Orders use `POST /api/orders/checkout`; the server reloads current product prices, validates inventory, shipping, tax and coupon rules, and creates order/payment rows in a Prisma transaction. Razorpay verification is `POST /api/payments/razorpay/verify`.

## 6. Backend catalogue setup

`npm run seed:catalog` creates the 18 items in the FGE range, categories, and local product image references. Pack sizes, product weights, prices, and stock start unconfirmed/inactive; no prices or business claims are invented. Sign into the admin account and configure product variants/inventory, then configure a matching shipping zone and tax rate in `/admin`. COD is off until explicitly enabled on a shipping zone. Checkout refuses an unconfigured address.

Set Razorpay test credentials in the backend `.env` before testing online checkout. Configure the Razorpay account to capture payments; the API verifies the HMAC and independently checks order, amount, currency, and captured status before confirming an order. Email variables are provided for future notification delivery; transactional email events are not yet wired to the order lifecycle.

## 7. Inventory administration

Apply the committed inventory migration with `npx prisma migrate dev` (or `npm run db:deploy` in production), then regenerate Prisma Client using `npx prisma generate`. The optional `INVENTORY_RESERVATION_MINUTES` setting controls online checkout stock reservations and defaults to 30 minutes. COD reservations remain active until the administrator confirms or cancels the order.

Sign in at `/admin/login` with the initial administrator account. The Inventory page uses live endpoints under `/api/admin/inventory/*` for stock overview, search, adjustments, thresholds, alerts and movement history. Stock changes require the admin role and write immutable movement records. Admin endpoints require MySQL and the backend to be running.

## 8. Discounts and coupons

Apply the promotions migration with `npx prisma migrate dev` in `backend/` (or `npm run db:deploy` in production), then regenerate Prisma Client. In the admin workspace, open **Discounts & coupons** to create coupon or automatic percentage, fixed-amount, and free-shipping promotions. Customers can browse current offers at `/offers`, validate coupon codes against their cart, and carry an applied code into checkout. `POST /api/promotions/cart/validate` checks the signed-in customer's current cart; checkout reloads prices and recomputes the final item, shipping, and tax totals before order placement. Redemptions are reserved transactionally for outstanding payment attempts and marked redeemed only after payment succeeds or COD order placement; cancellation reverses the reservation. Historical order details and redemption records are retained if a campaign is later edited or paused.

## 9. Shipping and delivery

Apply the shipping migration from `backend/` after configuring the MySQL connection:

```powershell
npx prisma migrate dev
npx prisma generate
```

The migration adds the Standard Delivery method and links existing Standard orders to its historical method snapshot. Existing `ShippingZone` records continue to define serviceable destinations, shipping charges, free-shipping thresholds and COD eligibility. Sign in as an administrator and open **Shipping & delivery** to configure other methods, rate rules, serviceable or blocked postal codes, and shipment records. Weight-based rates are only offered when every product pack in the cart has its weight configured in the same page.

Checkout quotes and revalidates available methods and totals on the API. Admins can record manual carrier and tracking details, shipment dates and status changes; customer tracking is available only to the authenticated owner of the order. No live courier events are generated. The shipping dashboard and checkout require the API, MySQL and the migration to be available.

## 10. Reports and analytics

Apply the reports analytics migration from `backend/` after setting `DATABASE_URL`:

```powershell
npx prisma migrate dev
npx prisma generate
```

The admin **Reports & analytics** workspace reads orders, payments, processed refunds, customers, products, stock movements, promotions, and shipments from MySQL. Reports use the India business-day boundary and allow up to 366 days per query. Net revenue means product line revenue after product and product-promotion discounts, less successfully processed refunds; it excludes shipping and tax. Gross sales use the saved original item prices before discounts. Total discounts include product, promotion, and shipping discounts from paid orders. Orders count as revenue only after payment succeeds (including COD collection); pending, failed, and cancelled orders are excluded. The dashboard includes a prior-period comparison of equal length. Product cost and product view metrics are omitted because the database has no verified cost or view tracking.

Sales, revenue, customer, product, inventory, payment, discount, and shipping report tables are server-filtered and paginated. CSV and Excel-compatible `.xls` downloads use the active date range and filters. PDF export uses the browser print dialog; choose **Save as PDF** there. Analytics endpoints require an authenticated administrator. Applying this migration adds report-focused indexes; it does not create duplicate transactional tables.

## 11. Store settings and configuration

Apply the store settings migration from `backend/` after configuring `DATABASE_URL`:

```powershell
npx prisma migrate dev
npx prisma generate
```

The admin **Store settings** page stores category-based configuration in the existing `SiteSetting` table and writes administrator audit events. Initial values are supplied by the backend settings service; saving a category persists it. Tax rates continue to use the existing jurisdictional `TaxRate` records. New orders store their CGST/SGST or IGST breakdown in an order snapshot so later configuration changes do not rewrite historical orders.

Shipping methods and service areas remain managed by **Shipping & delivery**. Razorpay credentials remain backend environment variables and are never returned by settings APIs; the interface reports only configured status. Currency and payment currency are currently INR, and guest checkout remains disabled because order ownership requires an authenticated customer. Notification preferences are saved, but delivery still requires the existing email provider configuration. Logo and favicon uploads accept validated images up to 2 MB and use the existing local product-media storage.

Customer cancellation follows the configured enable flag and time window. It is available for eligible unpaid COD or failed-payment orders with no shipment record; captured payments and active Razorpay sessions require support/refund handling. Cancellation releases or restocks reserved inventory and reverses promotion usage in the same database transaction.

Public storefront configuration returns only allow-listed branding, regional, footer, banner, policy, delivery-copy, and maintenance fields. Policy content is saved and rendered as plain text paragraphs rather than executable HTML. The migration adds the nullable historical tax breakdown column to `Order`.

## 12. Frontend checks

From `frontend/`, run:

```powershell
npm install
npm run typecheck
npm run lint
npm run test
npm run build
```

Testing authenticated order, inventory, payment, and admin paths requires a running MySQL instance and the corresponding credentials.

## 13. Integration readiness and current limits

The API includes protected product and category CRUD endpoints, customer and payment management, order status updates, and promotion/redemption management. The admin navigation is connected to the implemented customer directory and detail, payment records, order status workspace, catalogue creation tools, inventory, shipping, reports, discounts, and store settings. Product and category listing/editing workflows remain incomplete in the admin UI; the current catalogue screen creates categories and draft products. Product image uploads use the API's validated local media storage.

The current schema, API, and storefront do not include a reviews and ratings module. Order email notifications are not connected. Local product media must be placed on persistent storage in production, or the media adapter must be replaced with a persistent object store before using ephemeral hosting. Configure a production MySQL database, HTTPS frontend/API origins, live Razorpay credentials and webhook secret, email delivery, and persistent media before deployment. No production deployment or live payment was performed as part of local validation.

Unit tests, TypeScript checks, lint, Prisma schema validation, and production builds do not replace authenticated end-to-end tests. Those require a configured MySQL database, seeded/configured catalog, shipping and tax rules, test Razorpay credentials, and browser testing against the running application.
