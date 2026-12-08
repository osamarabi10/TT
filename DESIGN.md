# DESIGN.md — MONCLLÉRA

Design system for the MONCLLÉRA luxury moissanite storefront and admin. Use this as the reference when generating or changing UI so new screens match the existing look.

Source of truth: the `MONCLLÉRA theme` block near the end of `styles.css`. If the tokens below and the CSS disagree, the CSS wins — update this file.

## Feel

Matte black and warm gold. Quiet, editorial, jewellery-catalogue. Sharp corners, generous spacing, large display type for headings, small tracked capitals for labels. No playful colour, no gradients except the gold metal sheen on the wordmark and accents.

## Colour

| Token | Hex | Use |
| --- | --- | --- |
| `--ivory` | `#0B0B0B` | Page background (matte black) |
| `--pearl` | `#111111` | Raised surfaces: cards, drawers, bands |
| `--ink` | `#EDE4D3` | Primary text (warm off-white) |
| `--ink-muted` | `#9A917F` | Secondary text, captions, labels |
| `--hairline` | `#26221B` | Borders and dividers |
| `--gold` / `--brand` / `--sage-deep` / `--rose-deep` | `#C6A15B` | Primary accent: buttons, active states, links, focus |
| `--gold-ink` | `#D4B373` | Gold text on dark (logo, eyebrow labels) |
| `--on-brand` | `#0B0B0B` | Text on gold buttons |
| `--gold-metal` | `linear-gradient(180deg,#F1D998 0%,#C6A15B 45%,#8E6B30 100%)` | Wordmark and rare highlights only |

Status colours (`--success` `#3F6E4A`, `--warning` `#8A6416`, `--danger` `#A23B3B`) are defined in the base `:root`. Use them only for status, never decoration.

Rules:
- Gold is the only accent. Do not introduce new hues.
- Body text must stay `--ink` on `--ivory`/`--pearl` for contrast.
- Gold on black is for accents and buttons, not long paragraphs.

## Typography

| Role | Family | Notes |
| --- | --- | --- |
| Display / headings | `Cormorant Garamond`, fallback `Didot`, `serif` | `--display`. Headings and product names. |
| Caps / logo / labels | `Cinzel`, `serif` | `--caps`. Wordmark, tracked small caps. |
| Body / UI | `Montserrat`, `system-ui`, `sans-serif` | `--sans`. Body copy, buttons, form fields. |
| Arabic | `Tajawal`, sans-serif | Used for `html[lang=ar]`. Logo switches to `--serif`. |

Scale (approximate, from the CSS): page headings 32px desktop / 26px phone; section labels 11–12px uppercase, letter-spacing `.12em`–`.24em`; body 14–16px. Logo: 28px with `.24em` tracking; 23px on phones; 18px at ≤400px.

Inputs and selects use 16px on phones so iOS does not zoom on focus.

## Shape and spacing

- **Radii are 0** in the MONCLLÉRA theme (`--r-sm`, `--r-md`, `--r-pill` all `0`). Keep corners square. Do not add rounded pills or soft cards.
- **Borders:** 1px `--hairline` dividers. Form panels use a 1px border in `#3A3123` on dark.
- **Spacing:** 4-px based. Page padding 16px on phones, 40px on desktop. Card and panel padding 16–28px.
- **Breakpoints:** 400px (tiny phones), 520px, 599px, 700px, 800px, 900px. Admin switches from stacked to two-column at 900px.

## Components

**Buttons.** Solid gold (`--gold` background, `--on-brand` text), square corners, uppercase tracked label, min height 44–48px on touch. Secondary buttons: transparent with a gold or hairline border.

**Header.** Three zones on phones: menu button, centred wordmark, icon row (AR toggle, search, wishlist, bag). Icons are 31–34px on small phones. Cart count is a small gold badge.

**Product cards.** Square image, name in display type, price beneath. Hover effects apply only on fine pointers (`@media(hover:hover)`). Keep them subtle.

**Category tiles.** Full-bleed image with a dark gradient and the category name in display type. Hover reveals the sub-categories (`.cf-subs`).

**Drawers (menu, bag).** Slide from edge, `visibility:hidden` when closed so they never leak onto the page.

**Forms.** Dark fields (`#0F0F0F` background, `#3A3123` border, `--ink` text), 46px min height, gold focus outline (`outline:1px solid #C6A15B`).

**Newsletter band.** Full-width block on `--pearl`. Stacks vertically under 600px. The consent checkbox sits beside its label.

**Admin.** Sidebar nav on desktop, sticky compact menu on phones. Tables turn into stacked cards under 700px. KPI tiles are square-cornered panels with display-type numbers.

**Sign-in (admin).** Full-viewport black, centred 380px panel, gold wordmark with `.2em` tracking, gold "SIGN IN" button.

## Motion

Short and quiet: `transition` around `.3s ease`, `--ease: cubic-bezier(.22,.61,.36,1)`. Respect `prefers-reduced-motion`. No autoplay, no bounce.

## Language

- English is default. Arabic (`html[lang=ar]`) mirrors layout with `dir="rtl"`. Keep icons' direction correct and reverse chevrons.
- Use the `AR` dictionary in `i18n.js` for any new UI string; add the English key and the Arabic text together.

## Do / Don't

- Do keep one gold accent, square corners, and generous black space.
- Do use Cinzel for labels and Cormorant for headings.
- Don't add rounded corners, new colours, drop shadows, or stock "tech" gradients.
- Don't use the older Maison Éclat palette (`#FAF6F0` ivory, `#A9466B` rose, `#C9DCC6` sage). Those values remain in the base `:root` for reference but are overridden.
