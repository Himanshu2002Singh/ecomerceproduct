# Checkout and order placement

Checkout uses the authenticated customer's active server cart. The browser submits only a destination, the configured shipping method, an optional coupon, the selected payment method, and an idempotency key. Product lines, current prices, stock, shipping, tax, coupon eligibility, and the order total are calculated by the API.

## Setup

1. Configure `DATABASE_URL`, `JWT_SECRET`, and `FRONTEND_URL` in `backend/.env` using the template in `backend/.env.example`.
2. Add active shipping zones and tax rates through the authenticated administrator settings API before testing delivery quotes. Shipping is unavailable until a matching zone and tax rule exist.
3. Configure `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to expose online payment. Cash on delivery is shown only for a matching zone with COD enabled.
4. Generate the Prisma client and deploy migrations:

   ```sh
   npm --prefix backend run prisma:generate
   npm --prefix backend run db:deploy
   ```

5. Start the backend and frontend in separate terminals:

   ```sh
   npm --prefix backend run dev
   npm run dev
   ```

## API

- `GET /api/checkout/initialize` returns saved addresses and server cart availability.
- `POST /api/checkout/summary` returns the verified address, cart lines, configured shipping and payment options, and server-calculated totals.
- `POST /api/checkout/shipping-methods` and `POST /api/checkout/payment-methods` re-evaluate eligible options for the destination.
- `POST /api/orders/checkout` creates an idempotent pending order, snapshots address and product details, deducts available inventory in a serializable transaction, and clears the active server cart.
- `POST /api/payments/razorpay/verify` verifies the Razorpay signature and fetches the captured payment from Razorpay before confirming the order.
- `GET /api/orders/:id` returns the signed-in customer's order and status history.

The quote and placement requests require either an owned `addressId` or a validated inline `address`, never both. Order placement does not accept item IDs, quantities, or prices from the browser. An API integration test that exercises transactions and stock contention requires a configured MySQL database and is not run against a mocked substitute.

## Manual verification

With a configured MySQL database, a customer account, a published priced product with stock, a matching shipping zone, and a matching tax rate:

1. Add a product to the cart, sign in, and open `/checkout`.
2. Check both a saved address and a new address; verify an owned saved address can be selected and a new one can be optionally saved.
3. Confirm the shipping charge and tax match configured records and that no delivery date is invented.
4. Place a COD order only for a zone where COD is enabled. Confirm the order page shows the saved order snapshot and pending fulfilment/payment state.
5. With Razorpay test credentials, complete a test payment and verify the order changes to confirmed only after server verification.
6. Retry the same placement request with the same idempotency key and confirm it returns the same order. Try an unavailable stock quantity and confirm the transaction leaves inventory and cart unchanged.
