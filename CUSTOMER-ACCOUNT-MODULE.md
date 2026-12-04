# Module 02 — Customer account

The module extends the existing MySQL, Prisma, Express, React, and cookie-session implementation. It does not create a second customer, order, cart, or wishlist system.

## Customer workflows

- Registration validates first/last name, normalized email, mobile, password, and required terms acceptance. Passwords are hashed with bcrypt; registration only creates the CUSTOMER role.
- Login and logout use the existing HTTP-only `fge_session` cookie. Remember-me controls a 30-day persistent session or a 12-hour session cookie. Resetting a password increments the customer session version and invalidates existing sessions.
- Forgot/reset uses a random 256-bit token. Only its SHA-256 hash is stored, the token expires after 30 minutes, each token is single use, and reset requests return a generic response that does not reveal account existence.
- Profile endpoints use the authenticated user ID. Login email is read-only because email verification for changes is not configured.
- Address operations are scoped to the authenticated customer. Default changes are serialized per customer, the first saved address becomes default, and deleting a default promotes the most recent saved address.
- Orders, order details, tracking, and wishlist reuse the existing commerce records and authenticated APIs.

## Account API

All routes are under `/api` and use the existing response/error format:

- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`
- `POST /auth/forgot-password`, `POST /auth/reset-password`
- `GET /profile`, `PUT /profile` (first name, last name, mobile; email cannot be changed)
- `GET /addresses`, `POST /addresses`, `PUT /addresses/:id`, `DELETE /addresses/:id`, `PATCH /addresses/:id/default`
- `GET /orders`, `GET /orders/:id`, `GET /orders/:id/tracking`
- Wishlist uses existing `GET /wishlist`, `PUT /wishlist/:productId` endpoints.

Authentication, registration, and password recovery routes have rate limits. Cookies are HTTP-only, secure in production, and SameSite=Lax. Profile, address, order, tracking, and wishlist queries derive ownership from the signed-in user; caller-supplied user IDs are not accepted.

## Recovery email configuration

Set `RESEND_API_KEY` and `AUTH_EMAIL_FROM` in `backend/.env` (or reuse `ORDER_EMAIL_FROM`) to send password recovery email through Resend. Without both values, the endpoint responds with service unavailable and does not claim a message was sent. On provider failure, the generated reset token is invalidated and the server logs only the provider error, not the reset link.

## Database migration

`202612020003_customer_account` adds session-version and terms-acceptance fields, address type/update timestamp, order-item image snapshots, and hashed password reset tokens. Apply all committed migrations with `npx prisma migrate dev` from `backend/` during development or `npm run db:deploy` in deployment.

The MySQL migration and authenticated end-to-end flows require a configured MySQL instance. Email recovery also requires valid Resend credentials and a verified sender.
