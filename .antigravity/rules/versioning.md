---
trigger: always_on
---

# Maison Éclat Versioning Rule

- Track the app version in `data.js` (`VERSION`) and display it in the Back Office (`admin.js`).
- Current starting version: `1.1`.
- **On every new update or deployment**, increment `VERSION` by `+0.1` (for example: `1.1` → `1.2` → `1.3` ...).
- Always bump the cache-busting query string (`?v=N`) in `admin.html` and `index.html` for any edited script (`data.js`, `admin.js`, `app.js`).
