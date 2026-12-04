# Payment gateway and payment management

Fab Green uses Razorpay as its single gateway. The official Razorpay Node SDK creates gateway orders, fetches captured transactions, and creates/fetches refunds. Razorpay Checkout renders only the payment methods enabled for the merchant account (such as UPI, cards, net banking, and eligible wallets). The server never receives or stores card numbers or CVV values.

## Environment

Set these values in `backend/.env`:

```dotenv
RAZORPAY_ENVIRONMENT="test"
RAZORPAY_KEY_ID="rzp_test_..."
RAZORPAY_KEY_SECRET="..."
RAZORPAY_WEBHOOK_SECRET="..."
PAYMENT_CURRENCY="INR"
```

The default gateway environment is `test`. The API rejects live keys unless `RAZORPAY_ENVIRONMENT=live` is explicitly configured. Keep API and webhook secrets on the backend only. The webhook secret is configured separately in Razorpay Dashboard and does not have to match the API key secret. Configure the public webhook URL as `https://your-domain/api/webhooks/razorpay` and enable `payment.authorized`, `payment.captured`, `payment.failed`, `refund.created`, `refund.processed`, and `refund.failed` events.

Install database changes before running the backend:

```sh
npm --prefix backend run prisma:generate
npm --prefix backend run db:deploy
```

## API surface

Customer-authenticated endpoints:

- `POST /api/orders/checkout` creates the pending order and initializes its Razorpay order using the server-calculated amount.
- `POST /api/payments/razorpay/verify` verifies the checkout HMAC, then fetches the gateway payment and checks order, amount, currency, and captured status.
- `GET /api/payments/orders/:orderId/status` returns the signed-in customer's payment status and transaction/refund references; pending states reconcile against Razorpay when available.
- `POST /api/payments/orders/:orderId/retry` creates a fresh gateway attempt for an eligible unpaid order. Its idempotency key is scoped to the payment attempt.

Gateway webhook:

- `POST /api/webhooks/razorpay` validates the HMAC signature against the exact raw request bytes before accepting event data. Event IDs are unique and duplicate deliveries do not repeat payment updates. Only payment captures verified against the order amount and INR currency can mark an online order paid.

Admin-authenticated endpoints (all under `/api/admin`):

- `GET /payments` and `GET /payments/:id` expose payment, transaction, refund, and gateway references for the future back office.
- `POST /payments/:id/refunds` initiates a full or partial Razorpay refund for a captured payment. Refund capacity includes pending reservations. The local refund is marked processed only after fetching verified gateway status or receiving a verified webhook.
- `POST /payments/:id/cod-collected` records full COD collection as a separate authorized operation.

`Payment`, `PaymentTransaction`, `RefundRecord`, and `WebhookEvent` store the payment lifecycle, attempt references, refund lifecycle, and webhook processing state. Webhook payloads are not retained; payment credentials are never stored. Order fulfilment status remains separate from payment status.

## Verification

Automated tests verify checkout/webhook HMAC behavior, including raw-byte tampering, plus the existing checkout and account suites. End-to-end success, failure, cancellation, webhook replay, COD collection, and refund flows require configured Razorpay test credentials, a reachable webhook URL, and a migrated MySQL database. Use Razorpay Test Mode before any production credentials are configured.
