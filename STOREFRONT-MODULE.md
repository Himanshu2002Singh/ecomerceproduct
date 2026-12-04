# Customer storefront module

The storefront uses the existing FGE visual system and the Express REST API. Product, category, image, variant, price and stock information comes from MySQL through Prisma. The store deliberately shows empty/loading/error states when catalogue data is not configured; customer testimonials and promotions are only shown when an administrator supplies them.

## Public endpoints

- `GET /api/storefront/homepage` returns active categories, featured products, bestsellers, latest arrivals, and public promotion/testimonial settings.
- `GET /api/categories` returns active categories.
- `GET /api/categories/:slug` returns an active category.
- `GET /api/products` supports `category`, `search`, `featured`, `bestsellers`, `inStock`, `minPrice`, `maxPrice`, `sort`, `page`, and `pageSize`. Price filters use integer paise. Sort accepts `name`, `newest`, `featured`, `price-asc`, or `price-desc`.
- `GET /api/products/:slug` returns the product detail and active variants.
- `GET /api/products/:slug/related` returns published products in the same active category.
- `GET /api/search/suggestions?q=...` returns up to six matching product names.
- `GET /api/storefront/about` returns the public `about_page` setting, or `null` until configured.
- `POST /api/contact-inquiries` validates and stores customer inquiries as `NEW` records.
- `POST /api/newsletter` stores a normalized, unique email subscription.

Contact and newsletter submission routes have a rate limit. Request bodies are validated on the server. These endpoints do not require customer authentication.

## Editable public content

An authenticated administrator can use `PUT /api/admin/settings` to store JSON with `isPublic: true`. For example, configure `about_page` with `introduction`, `story` (array of paragraphs), `mission`, `vision`, `values` (array of `{ "title", "body" }`), and `qualityCommitment`. Use the keys `homepage_promotions` and `homepage_testimonials` for homepage content. Promotions use `{ "title", "body", "imageUrl", "href" }`; testimonials use `{ "quote", "name", "role" }`. Do not publish unverified claims or customer quotes.

Contact records are persisted for a later admin workflow. This module intentionally does not add an admin contact-inquiry screen or customer authentication, checkout, payment, or order features.
