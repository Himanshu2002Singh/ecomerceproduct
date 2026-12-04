# Shopping cart module

Cart state is stored in MySQL and hydrated through the Express API. A guest gets a random 256-bit session token in the `HttpOnly`, `SameSite=Lax` `fge_guest_cart` cookie; only its SHA-256 hash is stored in the `Cart` row. Guest carts expire after 30 days of inactivity. Authenticated cart queries are always scoped to the signed-in customer ID.

## API

Cart routes accept an optional customer session. If a valid customer session exists, they operate on that customer’s cart; otherwise, they operate on the guest cart in the HTTP-only cookie.

- `GET /api/cart` returns live product and variant data, line availability, item prices, subtotal and discount summary.
- `GET /api/cart/summary` returns the current server-calculated totals.
- `POST /api/cart/items` with `{ "variantId": "…", "quantity": 2 }` adds units. Adding the same variant increments the existing line.
- `PUT /api/cart/items/:variantId` with `{ "quantity": 3 }` sets an absolute quantity.
- `DELETE /api/cart/items/:variantId` removes one line.
- `DELETE /api/cart` clears the current cart.
- `POST /api/cart/merge` requires customer authentication and merges a valid guest cart into that customer’s cart after sign-in or registration. Quantities are clamped to live stock; unavailable guest lines are dropped with a response summary.

Every add or quantity update rechecks product publication, category and variant availability, current price, and unreserved inventory inside a transaction. Cart writes lock the cart row to serialize concurrent changes; inventory is never reserved by adding to a cart. Prices submitted by the browser are ignored.

## Calculation and checkout readiness

`backend/src/services/cart-calculation.ts` uses integer paise and `BigInt` multiplication/accumulation for line totals, product savings and cart subtotal. Shipping and tax are `null` until an address is supplied to checkout. The cart labels the displayed amount as the product total, not the final payable amount. Coupon logic is excluded.

The storefront’s navbar opens a responsive, keyboard-accessible mini-cart drawer. The cart page supports quantity controls, direct quantity edits, item removal, clear cart, current stock and pricing details, empty-cart recommendations, and a checkout link. Updates render optimistically and reconcile to the API response; failures roll back and show an error.

## Database and verification

`backend/prisma/schema.prisma` makes `Cart.userId` nullable and adds the guest session hash, status, timestamps, and expiry index. Migration `202612030005_cart_sessions` updates existing customer carts and adds guest cart support. Apply committed migrations from `backend/` with `npm run db:deploy` after MySQL is configured.

Run `npm test`, `npm run typecheck`, and `npm run build` from the project root. Cart calculation and validation tests do not require a database; API, cookie, stock-locking, and merge integration checks require a running MySQL database and are not part of this local test suite.
