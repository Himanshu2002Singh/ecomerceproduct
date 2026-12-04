# Product catalog module

The catalog is served by the Express API and persisted through Prisma to MySQL. Public routes only return active categories and published products. Catalog inputs are validated with Zod; search, filters, paging, and sorting run on the server.

## Public APIs

- `GET /api/categories` and `GET /api/categories/:slug` return active categories, including hierarchy metadata.
- `GET /api/products` accepts `search`, `category`, `featured`, `bestsellers`, `inStock`, `minPrice`, `maxPrice`, `sort`, `page`, and `pageSize`. Price bounds are integer paise. Sort values: `name`, `newest`, `featured`, `price-asc`, `price-desc`.
- `GET /api/products/:slug` returns the product, primary-first image gallery, structured specifications, SEO fields, and active variants with inventory.
- `GET /api/products/:slug/related` returns other published items from the same category; `limit` is bounded from 1 to 12.
- `GET /api/search/suggestions?q=...` returns matching product names and slugs.

The storefront includes category descriptions, search/filter controls, pagination, stock and price context, zoomable product imagery, specifications, related items, and a local recently viewed list.

## Administrator APIs

All `/api/admin/*` routes require an authenticated administrator session.

- Categories: `GET/POST /categories`, `GET/PATCH/DELETE /categories/:id`, and `PATCH /categories/:id/status`. Categories support parent links, display order, descriptions, images, and active state. Cyclic parent updates and deletion while products remain assigned are rejected.
- Products: `GET/POST /products`, `GET/PATCH/DELETE /products/:id`, and `PATCH /products/:id/status`. Product records include search keywords, JSON specifications, and SEO title/description. New records start as drafts with an inactive unpriced variant and zero inventory.
- Images: `POST /products/:id/images` accepts a JPEG, PNG, or WebP binary body (`application/octet-stream`) up to 5 MB; optional alt text is sent in the `alt` query parameter. `PUT /products/:id/images/:imageId/file` replaces a file. `PATCH` and `DELETE /products/:id/images/:imageId` update metadata or remove an image; `PUT /products/:id/images/order` reorders the complete gallery.
- Variants and inventory remain editable through `PATCH /variants/:id`. Price, original-price, and reserved-stock constraints are checked on the server.

Uploaded files are stored in `backend/storage/products/` with generated names, served from `/api/media/products/`, and excluded from version control. Keep this directory on persistent storage in deployments and back it up with the database.

## Migration and checks

The schema changes are in `backend/prisma/schema.prisma`; migration `202612030004_product_catalog` adds category hierarchy fields, search/specification data, primary-image flags, and backfills existing primary images. After configuring `backend/.env` for MySQL, apply the committed migrations with `npm run db:deploy` from `backend/`, or use `npm run db:migrate` during local development. Then run `npm run prisma:generate`.

From the project root, `npm test`, `npm run typecheck`, and `npm run build` cover catalog validators, backend compilation, the React typecheck, and the production frontend bundle. Database-backed API behavior still requires a configured MySQL instance.
