This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Ready-made inventory

The live storefront is available at `/store`; administrators manage products and sell them from `/pos`. The `products` table must contain `id` (UUID), `name` (text), `description` (text), `price` (numeric), `stock` (integer), and `image_url` (text). Product image URLs must use HTTPS on `res.cloudinary.com`.

Before using the inventory, run [`supabase/migrations/202610140001_ready_made_inventory.sql`](./supabase/migrations/202610140001_ready_made_inventory.sql) in the Supabase SQL Editor. It grants public read access for the storefront, restricts product changes and stock deduction to profiles whose role is `admin`, and creates the transactional `deduct_product_stock` RPC used at checkout. The application server also checks the signed-in user's `profiles.role` before serving POS inventory APIs.

For guest checkout, POS orders, and digital vouchers, run [`supabase/migrations/202610140002_store_checkout_receipts.sql`](./supabase/migrations/202610140002_store_checkout_receipts.sql) after the inventory migration. If this migration was previously applied, rerun it in the Supabase SQL Editor to install the latest order, profile, and fulfillment functions. It adds customer delivery and discount fields, customer profile phone/address fields, transactional order/receipt/POS RPCs, configures the `public-assets` bucket for payment-slip images up to 5 MB, and only permits guest uploads under `payment-slips/` with UUID filenames and supported image extensions. Store orders are ready-made products only and use retail statuses (`pending`, `packed`, `shipped`, `completed`, `cancelled`); customer details are saved locally and synced to the profile for signed-in customers. The POS production board uses Supabase for its order queue and status, and stores receipt links by order UUID; share those links only with the customer and store staff.

## Quotation, payment, and P&L updates

Run these migrations in the Supabase SQL Editor, in this order. They are safe to rerun.

1. [`20261212024722_print_run_pnl_exclusion.sql`](./supabase/migrations/20261212024722_print_run_pnl_exclusion.sql) — lets selected Bambuddy print runs be excluded from P&L.
2. [`20261213001825_order_document_type.sql`](./supabase/migrations/20261213001825_order_document_type.sql) — marks POS orders as `quotation` or `receipt`.
3. [`20261213002455_order_payment_history.sql`](./supabase/migrations/20261213002455_order_payment_history.sql) — adds the `order_payments` ledger and backfills existing paid orders.
4. [`20261213004500_fix_pos_actual_cost.sql`](./supabase/migrations/20261213004500_fix_pos_actual_cost.sql) — stores production cost plus manual extra cost in `actual_cost`, and keeps linked print-run cost from being wiped.
5. [`20261213010000_record_order_payment_details.sql`](./supabase/migrations/20261213010000_record_order_payment_details.sql) — records the payment note and a backdated payment time.
6. [`20261213011500_quotation_lifecycle_and_payment_backdate.sql`](./supabase/migrations/20261213011500_quotation_lifecycle_and_payment_backdate.sql) — adds the quotation lifecycle (`draft`, `quoted`, `confirmed`, `converted`, `cancelled`, `expired`), keeps cancelled/expired quotations visible, restores ready-made stock for quotations, and returns payments with POS board/receipt data.
7. [`20261215093000_order_channel_naming.sql`](./supabase/migrations/20261215093000_order_channel_naming.sql) — names orders `YEIN-<channel>-<dd/mm/yy>-ORD-####` with a trigger, backfills existing orders, and makes `create_store_order` return the stored `order_number`.
8. [`20261219090000_audit_hardening.sql`](./supabase/migrations/20261219090000_audit_hardening.sql) — enables row level security for `orders`, `order_items`, and `profiles`, adds admin guards and the admin-only `reject_store_order_payment` RPC, records signed payment adjustments, keeps quotations stock-safe on create/delete/archive, and adds payment method/slip fields to the public receipt RPC.
9. [`20261219093000_enforce_orders_rls.sql`](./supabase/migrations/20261219093000_enforce_orders_rls.sql) — re-asserts RLS and removes any legacy permissive policies on `orders`, `order_items`, and `profiles` so anonymous requests can no longer read customer orders or order lines.

After applying the last migration, reload the POS page. Quotation cards show a status selector, an archive button, and a payment history. **Record Payment** opens a dialog where you can enter the amount, note/method, and a backdated local time. The saved `/receipt/[id]` page also lists the recorded payments. A quotation voucher shows the requested deposit (for example, 50% of the total) as the amount due now, not the full total. The old `/admin` page redirects signed-in administrators to the unified `/pos` workspace.

## Bambuddy and Spoolman sync

After migrations `202610140001` and `202610140002`, run [`supabase/migrations/202610140003_bambuddy_spoolman_sync.sql`](./supabase/migrations/202610140003_bambuddy_spoolman_sync.sql). It adds `ORD-####` identifiers, print-run cost tracking, the public filament stock cache, and admin-only sync health data. POS custom-print filenames should include their order code, for example `ORD-1042_part.3mf`.

Configure these server-side variables in Vercel:

- `SUPABASE_SERVICE_ROLE_KEY` — required for the private server-side sync APIs. Never expose it with a `NEXT_PUBLIC_` prefix.
- `STUDIO_SYNC_SECRET` — required shared bearer secret for Bambuddy webhooks and the local studio sidecar.
- `BAMBUDDY_BASE_URL` — optional fallback if the filament cache is empty and the materials API should query Bambuddy directly. The POS otherwise uses the synced cache or its local quote defaults.

For a local Docker deployment, copy [`studio-sync/.env.example`](./studio-sync/.env.example) to `studio-sync/.env`, fill in the Bambuddy API key and a matching studio sync secret, and follow [`studio-sync/README.md`](./studio-sync/README.md). The sidecar polls local Bambuddy and Spoolman services and retries failed network syncs without advancing its persisted cursor.

Bambuddy's archived print `cost` is filament only: electricity (`energy_cost`) and wear (`wear_cost`) are separate fields. The sidecar therefore maps `cost` to `filament_cost`, forwards Bambuddy's measured `energy_cost`/`wear_cost` when a run has them, and only falls back to a flat hourly electricity+wear estimate when neither was recorded. That way a print is never charged twice, even after a smart plug or printer wear rate is configured in Bambuddy. In-progress prints are synced from the printer's `current_archive_id` and appear in Print History as `printing`; their duration is the slicer estimate (for example 5h 32m) and their cost is left out of P&L until the print finishes. Runs marked excluded in Print History are also left out of report totals. The POS header shows **Sync stale** when the last sidecar sync is older than 20 minutes; hover the badge to see the last sync time and the newest Bambuddy archive.


To receive Telegram order alerts, set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_ADMIN_CHAT_ID` as server-side environment variables. If either is missing, checkout still succeeds and the notify endpoint reports that no Telegram alert was sent. The checkout notification uses the stored order receipt as its source of truth. The same migration enables `public.orders` in Supabase Realtime; POS shows an in-page alert and plays a browser chime for newly placed store orders while the page is open. Browser notifications are optional and require clicking **Enable Browser Notifications** and granting browser permission. Telegram payment actions are authenticated with `TELEGRAM_WEBHOOK_SECRET`, and the Google Sheets sync webhook uses `GOOGLE_SHEETS_WEBHOOK_URL` plus `GOOGLE_SHEETS_SYNC_SECRET`.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
