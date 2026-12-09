# JACKETEK — Production Architecture

How the live JACKETEK system is built, what runs where, and how a release is produced and deployed.
Facts come from the code as of 2026-12-09 (branch `deployment-audit-cleanup`). Measurements are in
[DEPLOYMENT_AUDIT.md](DEPLOYMENT_AUDIT.md). Hosting needs are in [HOSTING_REQUIREMENTS.md](HOSTING_REQUIREMENTS.md).

## 1. Components

```
 Browser (React SPA + three.js 3D)
    │  HTTPS
    ▼
 Reverse proxy (TLS, HTTP/2, body limit, per-IP limits)  ──►  optional CDN in front for static files
    │  HTTP on 127.0.0.1:PORT, with X-Forwarded-For / X-Forwarded-Proto
    ▼
 ONE Node.js process  —  server/index.mjs  (node:http, no framework)
    ├── static website        dist/  (+ /embroidery-library/ from the library volume)
    ├── JSON API              /api/…  (orders, payments, auth, groups, support, admin)
    ├── SQLite                DATA_DIR/jacketek.db  (node:sqlite, WAL)
    ├── files                 DATA_DIR/payment-receipts, production, production-techpacks, techpacks, …
    ├── esbuild (in-process)  compiles shared TypeScript from src/ at runtime (pricing, catalogue, embroidery)
    └── headless Chromium     spawned only for admin PDF / Tech Pack generation
```

| Question | Answer (from the code) |
|---|---|
| Frontend | Static single-page app built by **Vite** (React 18, three.js via @react-three/fiber). No SSR. `dist/` can be served by any static host or CDN. Client routes (`/design`, `/cart`, …) fall back to `index.html`. |
| Backend runtime | **Node.js ≥ 24.7** (uses built-in `node:sqlite`, available from 22.5, and built-in `crypto.argon2` for passwords, added in **24.7**). Tested on 24.19.0. No web framework: `node:http` only. |
| Long-running server | **Yes.** One always-on process. It holds admin sessions, rate-limit counters and a compressed-file cache in memory. |
| Ports | One HTTP port, `PORT` (default 8787). HTTPS must be terminated in front of it. |
| WebSockets | **None.** |
| Polling | Support chat: every 6 s while the chat panel is open, every 60 s for the unread dot. Order status page: on demand. |
| Background jobs | One in-process timer: expired user sessions are purged every 24 h. No queue, no worker. |
| Scheduled jobs (cron) | None required by the app. Backups must be scheduled by the host (§6). |
| Database | **SQLite** file `DATA_DIR/jacketek.db` (WAL journal, `busy_timeout` 5 s). A migration on start-up backs the DB up into `DATA_DIR/backups/` first. |
| Persistent files | Under `DATA_DIR`: Qi receipt images, generated PDFs and Tech Packs, generated secrets (`group-invite.key`, `secrets/`), migration backups. |
| 3D | One static GLB (`/models/fidelio_varsity_v09.glb`, 13.77 MB), fully CDN-compatible. |
| Uploads | Qi Card transfer screenshots: JPEG/PNG/WebP, max **6 MB** each, sent inside the order JSON, stored as files, **admin-only** download. Customer artwork for embroidery: max **15 MB** per image, kept unchanged inside the order record (base64). |
| PDF generation | `server/productionTechpack/generate.mjs`, `server/rfq/*`, `server/techpack/development.mjs` and `scripts/production-pdf.mjs` run **headless Chrome/Chromium** (`execFile`). The host needs Chromium installed. Admin-only, on demand. |
| Outbound network | None required. No payment-gateway API, email or SMS integration. Google Fonts are loaded by the browser, not by the server. |
| Process model | **Single process per `DATA_DIR`.** Do not run a cluster or several replicas against one SQLite file. In-memory admin sessions and rate limits are per process. |

## 2. What the live server needs (`scripts/deployment/manifest.mjs`)

**Application (the release, 43.6 MB + 19.3 MB production dependencies):**

| Path | Why |
|---|---|
| `dist/` (legacy GLBs, `grain-240.png` and `jacketek-icon-source.png` excluded) | The website |
| `server/` | The Node server |
| `src/` | Shared TypeScript the server compiles at runtime with esbuild (order validation, pricing, embroidery, payment rules) |
| `scripts/production-pdf.mjs`, `production-drawing/` | Admin "production PDF" for an order (imported by the server) |
| `public/fonts/` | Embroidery fonts read by the server for text artwork and PDFs |
| `package.json` (generated, runtime deps only) | `esbuild` and `libphonenumber-js`. Everything else is bundled into `dist/`. |

**Volumes (provisioned once, kept across releases, never inside a release):**

| Setting | Default | Content | Size today | Access |
|---|---|---|---:|---|
| `DATA_DIR` | `server-data` | DB, receipts, generated PDFs/Tech Packs, secrets, migration backups | starts empty | private, **persistent, backed up** |
| `EMBROIDERY_LIBRARY_DIR` | `runtime-assets/embroidery-library` | 1,866 designs: `library.json`, thumbnails, 1920 px masters, letter templates, colourways | 1,662 MB | read-only, served publicly at `/embroidery-library/` |
| `EMBROIDERY_LAYERS_DIR` | `embroidery-library-layers` | Colour-layer overlay for the library | 23.4 MB | read-only, served publicly |

**Optional "manufacturing" profile (+71.4 MB).** It adds `garment-spec/ACTIVE_TECHPACK_MASTER.json`, its 54
SHA-pinned files (including the licensed supplier package and ZIP), the master specs v0.1/v0.2, the development
size chart and the RFQ flat. Without it, the site, checkout, payments, support, groups and admin orders all work.
Only server-side **Production / RFQ / Development Tech Pack generation** is refused, and the server stays up
(verified). Use it only on a private server you control, or generate Tech Packs on an office machine.

## 3. Settings (environment variables — names in `.env.example`)

| Name | Required | Purpose |
|---|---|---|
| `ADMIN_KEY` | yes | Admin sign-in key, 16+ characters. Admin is disabled without it. |
| `BOOK_CENTER_CASHIER_PIN` | yes (cash deposits) | Cashier PIN for the QR cash-deposit page |
| `PAYMENT_CODE_SECRET` | recommended | Derives payment QR tokens and references (32+ characters). If unset, a random key is created once in `DATA_DIR/secrets/`. **Losing or changing it breaks the QR codes of unpaid cash orders.** |
| `GROUP_INVITE_SECRET` | recommended | Group invite signing (32+ characters); if unset, a key is generated into `DATA_DIR` |
| `PUBLIC_APP_URL` | strongly recommended | Public `https://` origin, used to print full URLs in payment QR codes. Without it, only the path is known server-side. |
| `PORT` | no | HTTP port (default 8787) |
| `DATA_DIR`, `EMBROIDERY_LIBRARY_DIR`, `EMBROIDERY_LAYERS_DIR` | yes on a server | Volume locations (§2) |
| `TRUST_PROXY` | behind a proxy | `1` = take the visitor address from `X-Forwarded-For`, but **only** when the connection comes from the local proxy (127.0.0.1/::1). Without it, every visitor shares one rate-limit bucket behind a proxy. |
| `NODE_ENV` | no | `production` |

Secrets are environment variables (or server-side files the app generates inside `DATA_DIR`). Never use a
committed file. The server loads `.env.local`/`.env` only if present. Production should set real environment
variables instead.

## 4. HTTP caching (implemented in `server/staticFiles.mjs` + `server/index.mjs`)

| Resource | Cache-Control | Notes |
|---|---|---|
| `/assets/*` (hashed JS/CSS/images) | `public, max-age=31536000, immutable` | Safe for any CDN |
| `/models/*.glb`, `/fonts/*`, `/assets/...` un-hashed images, `index.html` | `no-cache` + `ETag`/`Last-Modified` | Revalidates: 304 when unchanged (the 13.8 MB GLB is not re-downloaded) |
| `/embroidery-library/*` | `public, max-age=86400` + sandbox CSP | CDN-cacheable |
| `/cash-payment/*` | `no-store`, `Referrer-Policy: no-referrer` | Never cache |
| `/api/*` | not cached (`no-store` on payment/admin responses) | **Never CDN-cache** |
| Receipts | admin API only, `no-store`, sandbox CSP | Never public |

Text files (HTML, JS, CSS, JSON, SVG, fonts) are compressed with Brotli or gzip when the browser accepts it. The
compressed copies are kept in memory (48 MB budget).

## 5. Release layout on the server

```
/srv/jacketek/
  releases/2026-12-09_31dee8f/      ← contents of deployment-package/app/  (+ node_modules from npm ci --omit=dev)
  current -> releases/2026-12-09_31dee8f
  data/                             ← DATA_DIR       (persistent volume, backed up)
  embroidery-library/               ← EMBROIDERY_LIBRARY_DIR  (uploaded once; updated only when the library changes)
  embroidery-library-layers/        ← EMBROIDERY_LAYERS_DIR
```

1. On a build machine: `npm ci && npm run package:production` creates `deployment-package/` (git-ignored)
   with `MANIFEST.json` (sha256 of every file, source commit, what was excluded and why).
2. Check it: `npm run audit:production` (exit 1 if any forbidden/private path is inside), and
   `node scripts/deployment/smoke-package.mjs` (runs the package alone against a temporary DATA_DIR; needs
   `npm run package:production -- --install`).
3. Upload `deployment-package/app/` as a new release folder. Run `npm ci --omit=dev` there, switch `current`,
   and restart the one process. A restart takes about 0.35 s. The library and DATA_DIR are untouched.
4. Install Chromium on the host once (for admin PDFs). Run Node as a non-root user.

## 6. What must be backed up

| Data | Where | Why |
|---|---|---|
| Database (orders, customers, payment ledger, receipts metadata, support, groups, approvals, digitized designs) | `DATA_DIR/jacketek.db` (+ `-wal`) | The business record. Back up with SQLite's online backup (`VACUUM INTO` or `.backup`), not a plain copy of a live file. |
| Qi receipt images | `DATA_DIR/payment-receipts/` | Proof of payment |
| Generated production files | `DATA_DIR/production*`, `techpacks`, `development-techpacks` | Re-creatable, but keep what was sent to a factory |
| Generated secrets | `DATA_DIR/group-invite.key`, `DATA_DIR/secrets/` | Losing them invalidates existing invite links / codes |
| Environment variables | host configuration | Keep a copy in a password manager |

The application code is in Git. The embroidery library is restored from the office copy.
