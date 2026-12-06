# Maison Éclat — ISO/IEC 27001 ISMS Compliance Pack
*(Adapted from [ISO27001_Compliance_Document_Templates](https://github.com/umarmusman/ISO27001_Compliance_Document_Templates) for Maison Éclat E-Commerce & Back Office)*

---

## 00. Company Outline
- **Organization:** Maison Éclat (waterproof, gold-plated jewelry e-commerce & POS retail, Lebanon).
- **Production URL:** `https://eclat-olive.vercel.app`
- **Primary Systems:**
  - **Storefront SPA:** `index.html`, `app.js`, `styles.css`, `i18n.js`, `data.js` (hosted on Vercel).
  - **Back Office & POS:** `admin.html`, `admin.js` (protected by Supabase Auth + `is_admin()`/`is_owner()`, `X-Robots-Tag: noindex, nofollow`).
  - **Backend & Database:** Supabase PostgreSQL (RLS + `SECURITY DEFINER` RPCs), Supabase Auth, Supabase Storage (`product-images`), and Edge Functions (`team-user`, `push`).
  - **CI/CD & Backups:** GitHub Actions (`.github/workflows/ci-and-backup.yml`).

---

## 02. ISMS Scope
The Information Security Management System (ISMS) covers all customer PII, order/payment records, FIFO inventory & cost data, gift cards, discount codes, and admin accounts processed across:
1. Vercel static hosting & HTTP security headers (`vercel.json`).
2. Supabase PostgreSQL tables (`products`, `customers`, `orders`, `promos`, `gift_cards`, `inventory_batches`, `subscribers`, `messages`, `settings`, `admins`, `audit_log`, `rpc_rate_limits`).
3. Supabase Storage (`product-images`, 5 MB max, image MIME types only) and Edge Functions (`team-user`, `push`).
4. GitHub Actions automated testing & nightly encrypted-at-rest backup artifacts (90-day retention).

---

## 03. Information Security Policy
1. **Least Privilege & RBAC:** Access is divided into `anon` (public storefront), `staff` (POS, orders, inventory adjustments), and `owner` (wholesale FIFO costs, profit reports, promos, settings, team management, audit logs, and `DELETE` on `orders`/`customers`/`inventory_batches`).
2. **Server-Side Authority:** All pricing, discounts, gift card balances, and FIFO stock deductions are calculated and locked inside PostgreSQL `SECURITY DEFINER` transactions (`place_order`, `process_return`, `toggle_cancel_order`, `receive_batch`).
3. **Zero Trust Frontend:** Untrusted inputs are escaped via `esc()`; strict CSP (`script-src 'self' https://cdn.jsdelivr.net`, no `'unsafe-inline'`, `frame-ancestors 'none'`) and SRI (`sha384-...`) are enforced.
4. **Session & Access Hygiene:** Back-office sessions auto-sign out after 30 minutes of inactivity and enforce progressive login cooldown after 5 failed attempts.

---

## 04 & 10. Risk Assessment & Results
| Risk ID | Threat / Vulnerability | Likelihood | Impact | Existing Control | Residual Risk |
|---|---|---|---|---|---|
| R-01 | Stored/Reflected XSS in storefront or admin | Low | High | `esc()` escaping + strict `CSP` without `'unsafe-inline'` in `vercel.json` | Low |
| R-02 | CDN script tampering (`supabase-js`) | Low | Critical | Subresource Integrity (`integrity="sha384-..."`) in `index.html` & `admin.html` | Low |
| R-03 | Wholesale cost / SKU leak via public `anon` API | Medium | High | Column-level `GRANT SELECT` in `ECLAT-UPGRADE-11.sql` (excludes `cost`, `sku`) | Low |
| R-04 | Fake online COD order flood / inventory exhaustion | Medium | High | `eclat_check_rate` in `place_order` (5/phone or email, 30 global per 10 min) | Low |
| R-05 | Promo / gift card code brute-force enumeration | Medium | Medium | `eclat_check_rate` on `check_promo` (25/min) and `check_gift` (20/min) | Low |
| R-06 | Unauthenticated customer PII overwrite | Medium | Medium | `place_order` skips updating existing customer `name`/`phone`/`city` when `p_mode = 'online'` | Low |
| R-07 | Accidental/malicious deletion by `staff` | Low | High | Owner-only `DELETE` RLS on `orders`, `customers`, `inventory_batches` (`ECLAT-UPGRADE-11.sql`) | Low |
| R-08 | Loss of FIFO batch history on backup restore | Medium | High | `inventory_batches` & `audit_log` added to `ci-and-backup.yml` and `admin.js` `backup()` | Low |
| R-09 | Cross-origin abuse of Edge Functions | Low | Medium | Origin-restricted CORS (`https://eclat-olive.vercel.app`) on `team-user` & `push` | Low |

---

## 05 & 11. Risk Treatment Plan & Decisions
- **Implemented in Code (`v3.7`):** Strict CSP, SRI, `no-cache` on HTML, `X-Robots-Tag: noindex`, 30-min idle timeout, 5-attempt login cooldown, CORS restriction in Edge Functions, complete backups (`inventory_batches` + `audit_log`).
- **Database Migration Required (`ECLAT-UPGRADE-11.sql`):** Execute in Supabase SQL Editor to activate column-level `products` grants, `place_order` anti-flood & PII protection, `check_promo`/`check_gift` rate limits, and owner-only `DELETE` RLS.
- **Accepted Residual Risks:** Password-only login (no 2FA UI per owner usability decision), mitigated by strong passwords (min 8 chars), Supabase Auth rate limits, and login cooldown.

---

## 06. Information Security Objectives
1. **Zero** unauthorized exposure of `products.cost`, customer PII, or admin credentials.
2. **100%** of automated security & integrity tests (`node --test tests/eclat.test.mjs`) passing before every production deployment.
3. **Daily** automated database backups retained for 90 days, covering all transactional and FIFO batch tables.
4. **100%** auditability of privileged changes via `audit_log` (Activity Log).

---

## 07 & 08. Competence, Awareness & Supporting Controls
- **Team Onboarding:** Only owners create/remove team accounts (`team-user` Edge Function / Back Office Settings). Staff receive least-privilege `staff` role.
- **Privacy & GDPR Alignment:** Privacy Policy published in storefront (`#/privacy`), data collected solely for order fulfillment and customer support.
- **Upload Hygiene:** Images auto-resized client-side (`shrink()`, max `1200px` JPEG) and restricted server-side on `product-images` bucket (`5 MB` max, image MIME types only).

---

## 09 & 12. Operational Planning, Monitoring & Measurement
- **Change Control:** Every release increments `VERSION` (`data.js`), updates cache-busters (`admin.html`, `index.html`), passes `node --test tests/eclat.test.mjs`, and deploys to Vercel.
- **Monitoring:** Owners review **Activity log** (`#activity` in `admin.html`) for unexpected stock, price, order, or team changes, and monitor GitHub Actions nightly backup status.

---

## 13, 14 & 15. Internal Audit, Management Review & Corrective Actions
- **Quarterly Audit Checklist:**
  1. Verify `admins` table has only active Maison Éclat owners/staff (`SELECT email, role FROM public.admins`).
  2. Confirm `ECLAT-UPGRADE-11.sql` is applied and `anon` cannot `SELECT cost FROM public.products`.
  3. Test restoring a recent `eclat-backup.json` artifact from GitHub Actions.
  4. Rotate Supabase `service_role` / Edge Function secrets if any team member with infrastructure access leaves.
- **Nonconformity & Incident Response:**
  1. Revoke compromised admin in Back Office (`Settings → Team`) or Supabase Auth immediately.
  2. Inspect `audit_log` for unauthorized edits around the incident window.
  3. Restore affected records from the latest nightly backup if needed and document root cause + fix.
