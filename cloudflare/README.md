# Cloudflare store — work in progress

This separate copy is being migrated to Cloudflare Workers and D1. The original PHP/MySQL store is unchanged. The catalog contains 20 imported products, each with three photographs, factual specifications and sample/roll variants. Data and prices were fetched from the reference catalog for sandbox demonstration and must be verified before real sales. The real sandbox provider tests and production hosting setup remain incomplete.

The Worker is sandbox-only and requires a D1 database bound as `DB`, static assets bound as `ASSETS`, and a canonical HTTPS `PUBLIC_ORIGIN`. The project configuration refers to its Cloudflare D1 database; replace the `PUBLIC_ORIGIN` placeholder with the actual deployment URL before testing checkout. For a different Cloudflare account, create a new D1 database, change its database ID, and apply `schema.sql`, then `catalog-seed.sql`. The seed is a snapshot, not a live inventory service. Product details and sale prices may change at the reference site and must be reviewed before use.

Set `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `AUTHORIZE_LOGIN_ID`, and `AUTHORIZE_TRANSACTION_KEY` as Worker secrets, not in GitHub. The current integration targets sandbox endpoints only. A mock test never proves that a real provider account is configured or that a live provider transaction will succeed. Payments require provider test accounts and end-to-end testing.

Run the local checks from the copy's root with Node.js:

```
node --test tests/cloudflare-catalog.test.mjs tests/cloudflare-cart.test.mjs tests/cloudflare-payments.test.mjs tests/cloudflare-worker.test.mjs
```

Run `node cloudflare/preview.mjs` from the copy's root to preview the catalog in a temporary local database at `http://127.0.0.1:18765`. Local preview deliberately disables checkout. While it is running, `node tests/browser-smoke.mjs` runs the mobile catalog and cart smoke test when Chrome is available.

Order totals are computed from active server-side variants, and sandbox payments are marked paid only after validating provider responses. Sandbox returns currently depend on the buyer returning in the same browser; Authorize.Net requires the receipt transaction ID. Webhooks, reconciliation, shipping, tax, fulfillment, real payment support, and operational hardening are not implemented.
