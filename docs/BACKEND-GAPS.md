# Backend gaps tracker

Supabase project: **TTT** (`izzohodncgildtvrjanl`, ap-south-1). This is the project `data.js` points to.
Status as of 2026-12-09. Checked by reading the live database (RPCs, policies, triggers, storage, edge functions) and the local repo. Changes were applied to TTT and read back; no real order was placed.

Priority: **P0** blocks a feature now · **P1** breaks something silently or on a path users hit · **P2** cleanup.

| # | Pri | Status | Gap | Where | Fix / result |
|---|-----|--------|-----|-------|-----|
| B1 | P0 | Done 2026-12-09 | Edge function `push` was not deployed to TTT. | `supabase/functions/push/index.ts` | Deployed (`push` v3, verify_jwt off; it checks its own secret or admin session). |
| B2 | P0 | Done 2026-12-09 (deployed; owner/staff 403 test pending admin login, see B13) | Edge function `team-user` was not deployed to TTT. | `supabase/functions/team-user/index.ts` | Deployed (`team-user` v2). Unauthenticated call returns 401. |
| B3 | P1 | Done in code 2026-12-09 (end-to-end test order pending) | Order push alerts failed silently. | DB trigger `eclat_notify` → `eclat_notify_order()` | Same change as B11: a failed push is now written to `audit_log`. Confirm with one test Online order. |
| B4 | P1 | Done 2026-12-09 | Migration `20261208120000_moncllera_brand_text` was applied outside the migration history. | `supabase/migrations/` | Registered in `schema_migrations`. |
| B5 | P2 | Open | Remote migration history (`eclat_setup`, `eclat_upgrade_2`, `eclat_upgrades_3_to_13`, `eclat_pin_search_path`, `eclat_gift_cards_five_years`, plus `eclat_hardening_b8_b11` and `eclat_restore_is_admin_anon_execute` from this session) does not match the 10 local files by name. | `supabase/migrations/` | Diff local files against remote schema; agree one source of truth. Not blocking production. |
| B6 | P2 | Done 2026-12-09 | `anon` had table-level SELECT on sensitive tables. | Table grants | Revoked. Anon now has only: SELECT on `products`, `settings`, `feedback`; INSERT on `feedback`, `messages`, `subscribers`. |
| B7 | P2 | Done (frontend workaround, F1); DB unchanged | Frontend ordered `promos` by `created`, which the table does not have. | `data.js` `loadAdmin` | The frontend no longer orders `promos`. Adding the column is not needed. |
| B8 | P2 | **Attempted and reverted. Open.** | `is_admin()` is executable by `anon` and PUBLIC. | `public.is_admin()` | Revoking execute from anon **broke the storefront**: policies that anon queries evaluate `is_admin()` as anon, and the products page returned "permission denied for function is_admin". Reverted the same day (migration `eclat_restore_is_admin_anon_execute`). The real fix is to rewrite those policies so anon paths do not call `is_admin()`, then revoke. Test with the storefront and an admin login before and after. |
| B9 | P2 | Done (already in place; verified in the function body) | `track_order` anon-callable; could be guessed. | `public.track_order` | Already calls `eclat_check_rate`: 25 calls per minute overall, and 8 per 10 minutes per phone number's last 8 digits. |
| B10 | P2 | Done (already in place; verified on the bucket) | Storage upload had no server-side type or size limit. | bucket `product-images` | Bucket already has `file_size_limit` = 31457280 (30 MB) and `allowed_mime_types` = JPEG, PNG, WebP, GIF, MP4, WebM. |
| B11 | P0 | Done 2026-12-09 (end-to-end test pending) | `eclat_notify_order()` swallowed push errors (`exception when others then null`). | DB function `eclat_notify_order` | Now, on failure, inserts an `audit_log` row (`action='push_failed'`, `tbl='orders'`, `changes` = error and SQLSTATE). It still never blocks the order insert. Check with a test Online order (needs approval; creates a real order). |
| B12 | P2 | Accepted | Advisor INFO: `push_keys` and `rpc_rate_limits` have RLS on and no policies. Intentional: only the service role and SECURITY DEFINER functions read them. | `push_keys`, `rpc_rate_limits` | No change. Keep it that way. |
| B13 | P0 | Open (needs owner email) | No admin login exists on TTT. `auth.users` and `admins` have 0 rows, so `is_admin()` is false for everyone and the admin page cannot be used. | `auth.users`, `public.admins`, `admin.js` `loginView` / `start` | In Supabase Auth, add the admin user with "Auto Confirm User" ticked, then `insert into public.admins (email, role) values ('<email>', 'owner')`. The owner's email is needed to do this. |
| B14 | P1 | Done 2026-12-09 | CORS allowlist did not include the production host. | `push` and `team-user` `ALLOWED_ORIGINS` | Added `maison-eclat-roan\.vercel\.app` and the `maison-eclat-*-o-studio-s-projects` preview pattern; both functions redeployed and verified. |

## Changes made 2026-12-09

- Deployed edge functions `push` (verify_jwt off: function checks its own secret/admin token) and `team-user` (verify_jwt off: function checks its own owner token) to TTT.
- Registered migration `20261208120000_moncllera_brand_text` in `supabase_migrations.schema_migrations`.
- Revoked all table grants from `anon`, then re-granted only: SELECT on products, settings, feedback; INSERT on feedback, messages, subscribers.
- Revoked TRUNCATE, REFERENCES, TRIGGER from `authenticated` on all public tables. TRUNCATE bypasses RLS, so anon previously held a path to wipe tables.
- Verified over REST: products and settings read 200 as anon; orders, admins, subscribers return 401; health_check and track_order respond.
- Moved `pg_net` out of `public` into `extensions`. Verified with a live net.http_get to the push function (status 200).
- Revoked EXECUTE on `rls_auto_enable()` from anon/authenticated.
- **Migration `eclat_hardening_b8_b11`:** (1) `is_admin()` revoke from PUBLIC and anon. **This broke the storefront and was reverted in the next migration.** (2) `eclat_notify_order()` now records failed pushes in `audit_log` (B11).
- **Migration `eclat_restore_is_admin_anon_execute`:** restored EXECUTE on `is_admin()` for public, anon, authenticated, service_role. Verified: anon product REST read returns 200 and the storefront loads with no startup error.

## Lesson

- Before revoking EXECUTE on a helper used by RLS, check which roles the policies run as. Anon storefront policies call `is_admin()`. A revoke that looks safe on paper stopped the whole storefront. Always re-test an anon REST read after a grant change.

## Security review 2026-12-09

Checked: table grants and RLS per table, storage policies, every `SECURITY DEFINER` function's role guard and pinned `search_path`, the Supabase security advisor, edge function auth (`push`, `team-user`), and the CSP in `vercel.json`.

- **Anon grants (live):** anon can SELECT only `products`, `settings`, `feedback`. It can INSERT only `feedback`, `messages`, `subscribers`. Everything else returns no access.
- **Role guards:** the admin-only write RPCs (`manage_team_member`, `process_return`, `receive_batch`, `toggle_cancel_order`) check the caller's role. `place_order` is anon by design and validates its own input.
- **`search_path` pinned** on all 12 functions checked.
- **Edge functions:** `team-user` checks the session, then requires owner; `push` requires an admin session or the hook secret. Both correct.
- **CSP:** `media-src 'self' blob: https://*.supabase.co` for the landing film and hero video uploads. `style-src 'unsafe-inline'` is still needed by the inline styles.
- **Advisor, intentional:** the storefront RPCs (`place_order`, `track_order`, `check_promo`, `check_gift`, `health_check`) are anon-callable on purpose. Their guards are B9 and the rate limits.

Priority order to close what's left: **B13** (admin login, blocks all admin testing), **B8** (needs policy rewrite first), **B5** (migration history).

## Verified OK (no action)

- All 11 RPCs the frontend calls exist and are executable by the right role.
- Every table the frontend reads or writes exists with RLS enabled and policies for the operations it performs.
- `products.cost` is column-revoked from `anon`. `push_keys` is unreadable by `anon` (RLS, no policy).
- Storage bucket `product-images` exists with a size and type limit. Upload and delete are admin-only.
- `settings` public read returns only the storefront keys.
- Audit triggers exist on `products`, `orders`, `customers`, `gift_cards`, `promos`, `settings`, `admins`.
