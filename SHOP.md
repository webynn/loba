# CongoLingo store

The merchandise storefront lives at `/learn/store`. The rewards shop remains at `/learn/shop`. Studio → Products manages merchandise, photos, visibility and USD prices. PostgreSQL imports `data/shop.json` once as the initial catalog. See `admin/README.md` for access and editing. The storefront and checkout use the published database catalog. Confirm designs, actual specs, stock, pricing, delivery regions and policies before enabling sales. Collect adult launch enquiries through Studio feedback in preview mode. Follow-up is manual.

## Checkout

The API defaults to preview. Set server-only environment variables for a Stripe sandbox.

- SHOP_MODE=test
- SHOP_STRIPE_KEY set to the merchant's test secret in the deployment secret manager
- SHOP_SHIPPING_RATE set to a configured Stripe shipping rate ID in the same sandbox
- SHOP_COUNTRIES set to approved comma-separated country codes

Configure Stripe Tax and verify the shipping rate, tax treatment, successful checkout, cancellation, receipt and order handling with sandbox data. Live mode requires SHOP_MODE=live and matching live credentials and shipping rate. Remove SHOP_MODE to disable new sessions. Existing Stripe sessions can remain active.

Cart and favourites are local to the browser. Stripe hosts payment and shipping details. Use the merchant dashboard to reconcile paid sessions, line items and shipping addresses and handle fulfilment and refunds manually. No automatic stock reservation or shipping integration. Do not rely on the customer returning to the site for fulfilment.

Run node --test tests/shop.test.js for the simulated payment adapter tests. Run npm run build --prefix learn and npm test --prefix learn for the web app.
