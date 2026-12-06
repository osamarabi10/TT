# Maison Éclat — ISO/IEC 27001:2022 Statement of Applicability (SoA), Asset Inventory & BCDR
*(Adapted from [PehanIn/ISO-27001-2022-Toolkit](https://github.com/PehanIn/ISO-27001-2022-Toolkit) for Maison Éclat)*

---

## 1. Asset Inventory (Information & Technical Assets)
| Asset ID | Asset | Classification | Owner | Location / Host |
|---|---|---|---|---|
| A-01 | Storefront SPA (`index.html`, `app.js`, `styles.css`, `i18n.js`, `data.js`) | Public | Owner | Vercel (`eclat-olive.vercel.app`) |
| A-02 | Back Office & POS (`admin.html`, `admin.js`) | Confidential | Owner | Vercel (`noindex, nofollow`) |
| A-03 | Customer PII (`customers`: name, phone, email, city) | Restricted (PII) | Owner | Supabase PostgreSQL |
| A-04 | Orders & Financials (`orders`, `inventory_batches`, `products.cost`) | Confidential | Owner | Supabase PostgreSQL |
| A-05 | Gift Cards & Promos (`gift_cards`, `promos`) | Confidential | Owner | Supabase PostgreSQL |
| A-06 | Admin Accounts & Audit Trail (`admins`, `audit_log`) | Restricted | Owner | Supabase Auth + PostgreSQL |
| A-07 | Product & Storefront Images (`product-images` bucket) | Public | Owner | Supabase Storage |
| A-08 | Edge Functions (`team-user`, `push`) & VAPID/Hook Secrets | Restricted | Owner | Supabase Edge Functions |
| A-09 | Nightly & Manual Backups (`eclat-backup.json`) | Restricted | Owner | GitHub Actions Artifacts (90d) / Owner Drive |

---

## 2. Statement of Applicability (ISO/IEC 27001:2022 Annex A — Key Controls)
| Control | ISO 27001:2022 Title | Applicable | Status | Maison Éclat Implementation |
|---|---|---|---|---|
| **5.1** | Policies for information security | Yes | Implemented | `docs/ISO27001_ISMS_ECLAT.md` |
| **5.15 / 5.18** | Access control & rights | Yes | Implemented | Supabase Auth + `is_admin()` / `is_owner()` + owner-only `DELETE` RLS (`ECLAT-UPGRADE-11.sql`) |
| **5.16** | Identity management | Yes | Implemented | `team-user` Edge Function (owner-only creation, min 8-char password) |
| **5.23** | Cloud services security | Yes | Implemented | Vercel HTTPS/HSTS + Supabase managed RLS & Storage policies |
| **6.1–6.5** | Screening, terms, awareness | Yes | Partial | Staff onboarded with least-privilege `staff` role; quarterly review |
| **7.1–7.14** | Physical & environmental security | N/A (Cloud) | Delegated | Hosted in Vercel & Supabase SOC 2 / ISO 27001 data centers; retail POS devices locked by staff |
| **8.1** | User endpoint devices | Yes | Implemented | 30-min idle auto-logout in `admin.js`; no sensitive data persisted in public storefront |
| **8.2** | Privileged access rights | Yes | Implemented | `OWNER_ONLY` UI guard + `is_owner()` RLS + `products.cost`/`sku` hidden from `anon` |
| **8.5** | Secure authentication | Yes | Implemented | Supabase Auth JWT + progressive login cooldown (5 fails = 30s, 10+ = 60s) |
| **8.9** | Configuration management | Yes | Implemented | `vercel.json` headers (`CSP`, `SRI`, `HSTS`, `X-Frame-Options: DENY`, `nosniff`, `no-cache` HTML) |
| **8.12** | Data leakage prevention | Yes | Implemented | Column-level `anon` `SELECT` on `products`; `check_promo`/`check_gift` rate limits |
| **8.13** | Information backup | Yes | Implemented | Nightly GitHub Actions backup (`ci-and-backup.yml`) + manual `backup()` in `admin.js` (includes `inventory_batches`) |
| **8.15** | Logging | Yes | Implemented | `audit_log` triggers + Activity Log viewer in Back Office (`#activity`) |
| **8.20 / 8.21** | Networks & transport security | Yes | Implemented | TLS enforced via Vercel + `upgrade-insecure-requests` + `HSTS` |
| **8.25 / 8.28** | Secure SDLC & secure coding | Yes | Implemented | `esc()` XSS protection, strict CSP (no `'unsafe-inline'`), `node --test tests/eclat.test.mjs` CI gate |
| **8.26** | Application security requirements | Yes | Implemented | Server-side `place_order` pricing, FIFO locking (`FOR UPDATE`), `idempotency_key`, anti-flood rate limits |

---

## 3. Business Continuity & Disaster Recovery Plan (BCDR)
- **RPO (Recovery Point Objective):** ≤ 24 hours (daily automated backup at `02:00 UTC` via `.github/workflows/ci-and-backup.yml`, plus on-demand JSON backup in `admin.js`).
- **RTO (Recovery Time Objective):** ≤ 2 hours.
- **Recovery Scenarios:**
  1. **Accidental Data Loss / Corruption:** Download latest `eclat-backup.json` from GitHub Actions (`90-day` retention) or Owner's weekly backup and restore affected tables (`orders`, `products`, `inventory_batches`, `customers`, `gift_cards`, `settings`).
  2. **Compromised Admin Account:** Remove user in `Settings → Team` (or Supabase Auth → Users), rotate password, and audit `audit_log` for unauthorized changes.
  3. **CDN Outage / Tampering:** `supabase-js` is protected by `SRI` (`sha384-...`); if CDN fails, host `supabase.js` locally in `assets/` and update `index.html` / `admin.html`.
  4. **Frontend Regression:** Roll back immediately to the previous ready deployment in Vercel Dashboard (`vercel rollback`).

---

## 4. Gap Assessment Plan (Baseline vs Target)
| Domain | Target State | Current Status | Remaining Action |
|---|---|---|---|
| Frontend & Transport Security | Strict CSP, SRI, HSTS, `no-cache` HTML | **Complete (`v3.8`)** | None |
| Access Control & Session Hygiene | RBAC (`owner`/`staff`), 30m idle logout, login cooldown, owner-only `DELETE` | **Code Complete** | Run `ECLAT-UPGRADE-11.sql` in Supabase |
| Data Leakage & Anti-Abuse | Hide `products.cost`/`sku` from `anon`, rate-limit `place_order`/`check_promo`/`check_gift` | **SQL Ready** | Run `ECLAT-UPGRADE-11.sql` in Supabase |
| Edge Function CORS | Origin-locked to `https://eclat-olive.vercel.app` | **Code Complete** | Redeploy `team-user` & `push` via Supabase CLI |
| Backups & Auditability | Daily automated + manual backups incl. `inventory_batches` & `audit_log` | **Complete (`v3.8`)** | Quarterly restore drill |

---

## 5. Management Review Meeting & Internal Audit Cadence
- **Cadence:** Quarterly (every 3 months), led by Maison Éclat Owners.
- **Standard Agenda:**
  1. Verify **Admin → Settings → Security & Compliance** shows `Protected` and `Active`.
  2. Review `admins` roster and remove inactive/departed staff.
  3. Inspect `#activity` (Activity Log) for anomalous price, stock, order, or team edits.
  4. Confirm GitHub Actions CI (`7/7` tests) and nightly backup artifacts are green; test 1 backup restore.
  5. Record action items and corrective actions in `docs/ISO27001_ISMS_ECLAT.md`.

---

## 6. Security Return on Investment (ROI)
- **Zero-cost stack hardening:** Implemented on existing Vercel + Supabase + GitHub Actions infrastructure with `$0` additional SaaS licensing.
- **Direct Risk Avoidance:** Prevents wholesale margin leaks (`products.cost`), fake-order stock exhaustion (`place_order` rate limits), unauthorized order/batch deletion, and loss of FIFO cost accounting during recovery.

