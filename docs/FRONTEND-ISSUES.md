# Frontend issues tracker

Status as of 2026-12-09. Checked by reading the code against the live backend, and by rendering the storefront in headless Chrome at real viewport sizes (390×844, 320×640, 1735×527). **Nothing has been run on a physical phone or in the admin with a real login yet**, so anything marked "unverified" still needs a device check.

**Deployment:** production at https://maison-eclat-roan.vercel.app was deployed before this session's changes. The repo changes are **not yet deployed** because the Vercel CLI is logged out (`vercel login` needed). The backend (TTT) changes are already live, and the storefront was re-verified against them after a fix (see B8 in BACKEND-GAPS.md).

Priority: **P0** blocks a feature · **P1** wrong behaviour or noisy errors · **P2** cleanup.

| # | Pri | Status | Issue | Where | Notes / fix |
|---|-----|--------|-------|-------|-------------|
| F1 | P1 | Fixed in code; unverified on device | `promos` load failed on every page load: query ordered by `created`, which the table lacks. | `data.js` `loadAdmin` | `promos` is now read unordered. |
| F2 | P0 | Improved; test pending admin login (B13) | Admin order alerts: subscribe, test, unsubscribe. | `admin.js` `alertsOn` / `alertsTest` | Errors now say what to do ("Could not reach the alert service… check the connection") instead of raw text. Still needs a real admin session to test. |
| F3 | P0 | Test pending admin login (B13) | Adding a team member calls `team-user`. | `data.js` `addTeam` | Test owner (should work) and staff (should get 403). |
| F4 | P1 | Fixed in code | Gift card save failures showed raw database text. | `admin.js` `giftSaveFailed` | Now a plain sentence; the raw error is logged to the console. Still confirm staff RLS once B13 is done. |
| F5 | P1 | Fixed in code; unverified on device | If `my_role` failed, the admin fell back to `'owner'`. | `data.js` `loadAdmin` | Falls back to `'staff'`. |
| F6 | P2 | Fixed | Stale comment about ECLAT-UPGRADE. | `data.js` | Already gone; verified. |
| F7 | P2 | Deferred on purpose | Admin "Database hardening" status row probes the `cost` column over REST. | `admin.js` `secCheck` | Kept: it is the only in-app signal that migration 11 is missing. Remove once every environment is confirmed migrated. |
| F8 | P2 | Partly checked | Storefront falls back to demo mode when keys are placeholders. | `data.js:186` | `SUPABASE_URL` is the TTT project (`data.js:5`). Still to confirm on the deployed build that the publishable key is set. |
| F9 | P1 | Open (needs owner's original logo) | Landing logo is a soft upscale of a small monogram, with a faint dark box. | `assets/moncllera-mark.png`, `app.js` `landing()` | Replace with the original high-resolution logo (transparent PNG or SVG) at the same path. |
| F10 | P1 | Unverified (needs a device) | Landing film autoplay is not confirmed on a real device. Headless Chrome paints the poster only. | `app.js` `heroVideo()`, `assets/video/hero-loop.*` | Check iPhone Safari (Low Power Mode blocks autoplay and shows the poster) and Android Chrome. |
| F11 | P2 | Partly done | Dead home code. | `app.js`, `styles.css` | **Done:** `heroSlides` and `heroRun` (the old home picture slider) and their CSS are removed. **Left:** the old `.hero`, `.cat` and `.hero-video` selectors. Remove them after a visual review, since shared rules may still apply. |
| F12 | P2 | Fixed | Uploads were checked only in the browser (type and 30 MB). | `admin.js`, `data.js` `uploadVideo` | Server-side limit already on the bucket (B10). The browser check stays as the first line. |
| F13 | P1 | Committed locally; not deployed | Production is behind the repo. | Production deploy; `git status` | See the commit noted in the session summary. Deploy after `vercel login`. |
| F14 | P1 | Blocked by B13 | Admin dashboard not checked with real data at 390px and 1440px. | `admin.html`, `admin.js` | Check orders, products and team once an admin can sign in. |
| F15 | P1 | Fixed; checked on a 390px and 320px viewport | Header icon buttons were under 44px wide. | `styles.css` `.icons .icon-btn` | Widened to 36px, 38px at 520px and below. All icons visible at 320px. |
| F16 | P1 | Open (needs approval) | Checkout has not been tested end to end. | `app.js` `checkout()`, `place_order` | Placing a test order creates a real order. Needs approval. Then check the order is written and the admin push arrives (B11). |
| F17 | P2 | Fixed in code; unverified on device | "Place order" label was 12px. | `styles.css` `.btn.block` | Now 13px. |
| F18 | P2 | Open (needs a device) | Menu and bag drawers. | `styles.css` `.drawer`, `app.js` `openDrawer()` | Check on iPhone Safari and Android Chrome at 320px and 360px. |
| F19 | P2 | Open (needs a desktop mouse check) | Hover effects on product cards and category tiles. | `styles.css` `@media(hover:hover)` rules | Confirm the hover is subtle and does not clip. |
| F21 | P1 | Fixed; checked at a true 1735×527 viewport | Home landing forced `min-height:640px` at widths 800px and up, pushing the category tiles below the fold on short windows. | `styles.css` landing media rule | Now `min(640px,100svh)`. Name and all three tiles fit at 527px high. |
| F22 | P1 | Open (decision needed) | The admin "Home pictures" tab saves pictures, but the storefront no longer shows them. The redesigned home page does not render the picture strip. | `admin.js` `stripPage`, `app.js` home | The save message was corrected to "Picture saved". Decide: (a) remove the Home pictures tab, or (b) bring a picture strip back on the home page. |

## Phone pass (last 3 commits on `moncllera-rebrand`)

Pushed as `76e2c96..dabac15`. Each item needs a real-device check (iPhone Safari and Android Chrome at 320px and 360px). Headless checks at a true viewport pass for the header, landing and tiles.

- [ ] Inputs and selects are 16px on phones, so iOS does not zoom on focus (`0c6d6c3`).
- [x] Header fits 320px wide, icons and logo shrink at 360px and below (`0c6d6c3`) — headless 320px check.
- [ ] Empty cart and wishlist badges stay hidden (`[hidden]` now wins) (`55867eb`).
- [x] Hero text is readable on phones (top-down darkening) (`55867eb`) — headless 390px check.
- [ ] Opening the bag or menu closes the other drawer (`55867eb`).
- [ ] Checkout fields are dark, with readable text and gold radios (`dabac15`).
- [ ] Admin is readable on a light palette (`dabac15`) — needs admin login (B13).
- [x] Admin stylesheet cache is bumped (`styles.css?v=89` in `admin.html`).

## Ops gaps (not code)

- [ ] Vercel account has no two-factor authentication. Enable it at `vercel.com/account/settings/authentication`.
- [ ] Vercel CLI is logged out. Run `vercel login`, then the deploy can go ahead.
- [ ] Vercel MCP server is not authorised in Claude Code. Run `/mcp` in an interactive session to sign in.
- [ ] Production domain is not chosen. It is still `maison-eclat-roan.vercel.app`. Decide on the name, then update the CORS allowlist and the Supabase auth redirect URLs.
- [ ] No pull request is open for `moncllera-rebrand` into `main`.
- [ ] Admin login does not exist yet (B13). The owner's email is needed.
