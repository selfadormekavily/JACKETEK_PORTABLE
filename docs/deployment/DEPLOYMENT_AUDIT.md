# JACKETEK — Pre-launch Deployment Audit

Date 2026-12-09 · branch `deployment-audit-cleanup` (from `31dee8f`) · measured on the development PC
(Windows 11, 20 cores, Node 24.19.0). Every number is measured unless marked *estimate* or *assumption*.
Companion documents: [DEPLOYMENT_FILE_INVENTORY.md](DEPLOYMENT_FILE_INVENTORY.md) (every directory classified),
[PRODUCTION_ARCHITECTURE.md](PRODUCTION_ARCHITECTURE.md) (how it runs),
[HOSTING_REQUIREMENTS.md](HOSTING_REQUIREMENTS.md) (for the provider comparison).

## 1. Summary

| | Before | After |
|---|---:|---:|
| Whole project folder | 5,091.97 MB (22,880 files) | unchanged. Nothing deleted; exclusion instead of deletion |
| What a naive upload of the app would be (dist + full node_modules + server + src + scripts + production-drawing + fonts) | 437.39 MB | — |
| **Clean deployment package** (`npm run package:production`) | — | **62.93 MB** = 43.61 MB app (506 files) + 19.32 MB production `node_modules` |
| Reduction vs. naive app upload / vs. whole folder | | **−85.6 % / −98.8 %** |
| Runtime volumes provisioned separately (embroidery library + layers) | 1,685.63 MB | 1,685.63 MB (unchanged; see §5 for the 1024 px option) |
| First visit, homepage (network transfer) | 16.91 MB | 15.80 MB |
| Opening the configurator after the homepage | 13.91 MB | **0.05 MB** |
| Returning visitor (homepage + configurator) | 27.69 MB | **0.14 MB** |

The three biggest wins came from server fixes:

- Static files were sent with `no-cache` and no validators, so the 13.8 MB jacket model downloaded again on every page and every visit. They now get `ETag`/`Last-Modified` and a 304 reply.
- Nothing was compressed. HTML/JS/CSS/JSON/SVG/fonts now go out as Brotli or gzip, so the main JS drops from 390 KB to 118 KB.
- The 141 MB of legacy 3D models that Vite copies into `dist/` are no longer deployed.

**Critical issues: none.** Two HIGH items (§14) need reverse-proxy configuration at launch. They need no code change.

## 2. What changed in this branch

| Change | Files |
|---|---|
| Static files: weak ETag + Last-Modified, 304 revalidation, HEAD, Brotli/gzip with a 48 MB in-memory cache, `Vary: Accept-Encoding` | `server/staticFiles.mjs` (new), `server/index.mjs` |
| Correct per-visitor rate limits behind a reverse proxy (`TRUST_PROXY=1`; `X-Forwarded-For` is trusted only from 127.0.0.1/::1) | `server/http.mjs` (`clientIp`), `server/index.mjs`, `server/auth.mjs`, `server/groupRoutes.mjs`, `server/support.mjs` |
| `esbuild` declared as a runtime dependency. The server compiles `src/` TypeScript with it at runtime, and before this change it arrived only through Vite (a dev dependency), so `npm ci --omit=dev` produced a server that could not start. Pinned to the installed 0.21.5; the lockfile change only removes 24 `"dev": true` flags. | `package.json`, `package-lock.json` |
| `engines.node >= 24.7` (built-in `crypto.argon2`, used for passwords) | `package.json` |
| Deployment manifest, package builder, audit, isolated smoke test, transfer measurement, load test | `scripts/deployment/*.mjs` |
| `npm run package:production`, `npm run audit:production` | `package.json` |
| Git-ignore `deployment-package/`, `coverage/`, and the two licensed Blender 3D-model folders | `.gitignore` |
| `TRUST_PROXY` documented (name only, no values) | `.env.example` |

## 3. Runtime dependency trace (what the live system really reads)

**Browser:**

- Homepage: `index.html`, the entry JS, the three.js chunk (`StudioLighting-*.js`) and CSS; `/models/fidelio_varsity_v09.glb`; `/assets/embroidery/jacketek-wordmark-silver@2x.webp`, `/assets/texture/grain-soft-240.png`, `/assets/stitch/*`, `/assets/auth/jacket.webp`; Google Fonts (Noto Sans Arabic, external).
- Configurator: `DesignPage-*.js` (lazy), the same GLB (cached), `/fonts/embroidery/<id>.ttf` (dynamic, per chosen font), `/embroidery-library/library.json`, thumbnails while browsing, one 1920 px master per placed design, letter templates for front letters, colourway files.
- Cart and checkout: `parsePhoneNumber` chunk (lazy). Order confirmation: `qrcode` (lazy). Admin: lazy chunks, only for admins.

**Server:**

- Its own `server/` modules.
- `src/` TypeScript bundled by esbuild at runtime (`server/tsModule.mjs`, `colourways.mjs`, `textArtwork.mjs`, `productionTechpack/geometry.mjs`, `techpack/development.mjs`).
- `public/fonts/embroidery/*.ttf`.
- `scripts/production-pdf.mjs` + `production-drawing/{build,data,flats,images,template}`.
- The library and layers volumes.
- `DATA_DIR`.
- Optionally, manufacturing: `garment-spec/ACTIVE_TECHPACK_MASTER.json` + 54 SHA-pinned files (70.5 MB), master specs v0.1/v0.2, the dev size chart, `working-varsity-flat/`.
- Headless Chromium for PDFs.

**npm packages used by the server:** `esbuild`, `libphonenumber-js`. The server-side esbuild bundles pull in no npm packages.

## 4. Verification of the clean package (not the development folder)

`scripts/deployment/smoke-package.mjs` starts `deployment-package/app` alone. It gets a minimal environment, an empty temporary `DATA_DIR`, no `.env`, and the library mounted as an external volume.

- **Web profile: 25/25 passed.** Checks:
  - start in 337 ms; homepage served with Brotli; SPA routes
  - 3D model (13.8 MB) and its 304 revalidation; legacy models absent
  - library index (1,866 designs), thumbnail, master; traversal refused; embroidery font
  - immutable hashed bundles; no source maps; private paths not served
  - an order with a cash deposit, priced and validated by the shared TypeScript inside the package
  - owner view with payment QR; XXL refused
  - admin sign-in, order list, payment ledger, legacy production PDF (headless Chrome)
  - Tech Pack list; Tech Pack generation refused cleanly without the master, with the server still up
  - support message; auth session
- **Manufacturing profile: 26/26 passed**, including a real Production Tech Pack (R2-CHG07 master verified, a 0.5 MB PDF downloaded).
- **Browser QA against the package** (`scripts/qa/sizing-room.mjs` on the package server): 279 steps, 0 failures, no page errors. Desktop + mobile, EN + AR. Covers 3D measurement overlay, size chart, size selection, add to cart and the login redirect.
- **`npm run audit:production`:** 7/7 required runtime paths present, no forbidden/private paths, exit 0.

## 5. Embroidery library

| Part | Files | MB | Browser downloads? |
|---|---:|---:|---|
| `library.json` | 1 | 2.82 (111 KB Brotli) | once, when the library opens |
| `thumb.webp` 256 px | 1,866 | 39.4 (≈22 KB each) | while browsing |
| `full.webp` 1920×1920 masters | 1,823 | 1,457.7 (≈849 KB each) | **only for a design the customer places** |
| `full.png` masters | 49 | 34.5 | same |
| letter templates (PNG) | 618 | 124.3 | front letters, on demand |
| colourways | — | 3.2 | on demand |
| colour layers (`embroidery-library-layers`) | 690 | 23.4 | on demand |

The browser never downloads the whole library, so it does not cost bandwidth. It costs **storage**: 1.69 GB
that the server must hold. The masters are also what the order and production pipeline records as the design source, so they
**must stay available on the server** (they were not touched).

*Option, not implemented:* a separate 1024 px display variant would average about 220 KB instead of 849 KB, which is −74 % per placed design. Production would still use the 1920 px master. That needs a code change and a visual check, so it is left for a later task.

Thumbnails and masters are already separate files. A design library split "public previews / private masters" would only help if masters were not needed in the browser. Today they are needed, because they are drawn on the 3D jacket.

## 6. 3D assets

| File | Size | Loaded? |
|---|---:|---|
| `fidelio_varsity_v09.glb` | 13.77 MB (gzip would save only 3 %) | **yes**: homepage and configurator, 92,632 triangles, 49,796 vertices, 5 materials |
| 3 × `fidelio jacket_REALISM_PHASE*.glb` | 141.23 MB | **no**: kept as local backups (git-ignored), named in `src/three/assets.ts` but never requested; **excluded from the package** |

11.72 MB of the live GLB is **one 4096×4096 RGBA PNG normal map** whose alpha channel is fully opaque.
Measured alternatives for that texture (**not applied**; the model was not replaced, per instruction):

| Normal map as… | Texture | GLB would be | Quality |
|---|---:|---:|---|
| today: PNG RGBA 4096 | 11.72 MB | 13.77 MB | — |
| PNG RGB, optimised, 4096 | 10.28 MB | ≈12.3 MB | identical pixels |
| **WebP lossless 4096** | 7.48 MB | **≈9.5 MB (−31 %)** | identical pixels (needs `EXT_texture_webp`, which three.js supports) |
| WebP q92 4096 | 1.21 MB | ≈3.3 MB (−76 %) | lossy: needs a side-by-side visual check |
| WebP lossless 2048 | 1.46 MB | ≈3.5 MB (−75 %) | half resolution: needs a visual check |

This is the single largest bandwidth lever (§10). Recommended next step: make a WebP-lossless GLB, compare
renders side by side, then decide on 2048 or q92 after a visual review. Draco/Meshopt would shrink only the
≈2 MB of geometry, and KTX2 needs a transcoder (~0.5 MB). Neither is worth it before the texture change.

## 7. Images

- Runtime site images (`public/assets`) total 1.75 MB.
- Measured lossless WebP gains: `grain-soft-240.png` 184 → 76 KB, the three back-motif PNGs about 109 KB → 24 KB, the wordmark 599 → 524 KB. That is ≈0.4 MB at most, and it needs code references changed.
- Not applied: small next to the 13.8 MB GLB, and the homepage already downloads only 1.45 MB of images.
- Unused images: `assets/texture/grain-240.png` and `jacketek-icon-source.png`. Both are excluded from the package and kept in the source.
- Favicons (16/32/ico/192/512/apple) are all referenced.

## 8. JavaScript bundle

| Chunk | Raw | gzip | Loaded |
|---|---:|---:|---|
| `StudioLighting-*` (three.js + R3F) | 993 KB | 278 KB | homepage (the hero shows the 3D jacket) |
| `index-*` (entry) | 381 KB | 125 KB | always |
| CSS | 141 KB | 27 KB | always |
| `parsePhoneNumber-*` | 117 KB | 28.5 KB | checkout / auth only |
| `DesignPage-*` | 96 KB | 31 KB | configurator |
| `AuthPage-*` | 52 KB | — | sign-in |
| Admin chunks | — | — | admins only (lazy) |
| **All JS + CSS** | **1,986 KB** | **579 KB** | |

- No source maps in `dist/`.
- three.js is already isolated in its own chunk, and admin code is not loaded for customers.
- Every declared dependency is used: `qrcode` lazily on the order page, `country-flag-emoji-polyfill` for flags. Nothing was removed.
- `react`, `three` and the rest are bundled into `dist/`, so production installs only `esbuild` and `libphonenumber-js`. That is **19.32 MB**, 966 files (esbuild's platform binary is most of it), from `npm ci --omit=dev`.

## 9. Measured transfer (headless browser, desktop, empty cache)

| Journey | Before | After |
|---|---:|---:|
| A. Homepage, first visit | 16.91 MB | 15.80 MB (GLB 13.8, images 1.45, JS ≈0.4) |
| B. Configurator after the homepage | 13.91 MB | 0.05 MB |
| C. Embroidery step + library index | — | 0.11 MB (+ ≈22 KB per thumbnail seen, ≈0.85 MB per placed design) |
| D. Returning visitor (homepage + configurator) | 27.69 MB | 0.14 MB |
| E. Configurator opened directly, empty cache | 15.83 MB | 14.73 MB |

## 10. Bandwidth model

The per-visit transfers below are built from the measurements in §9. Two are *assumptions*: a full session views 60 thumbnails and places 2 library designs, and checkout plus API traffic adds about 0.1 MB.

| Visitor type | MB per visit |
|---|---:|
| A. Homepage visitor (first visit) | 15.8 |
| B. Visitor opening the configurator (first visit, direct) | 14.7 |
| C. Full design session (homepage → configurator → library → 2 placed designs → checkout) | 19.1 |
| D. Returning visitor with browser cache | 0.14 (+0.5 if new thumbnails) |

*Assumed mix*: 50 % A, 25 % C, 25 % D, which averages **12.8 MB per visit**. Worst case, every visit a full first session: 19.1 MB.

| Visits / month | Total transfer (mix) | Worst case | Of which CDN-cacheable static | Origin if a CDN is used* |
|---:|---:|---:|---:|---:|
| 1,000 | 12.8 GB | 19.1 GB | ≈99 % | ≈0.15 GB |
| 10,000 | 128 GB | 191 GB | ≈99 % | ≈1.5 GB |
| 50,000 | 642 GB | 954 GB | ≈99 % | ≈7.5 GB |
| 100,000 | 1,283 GB | 1,908 GB | ≈99 % | ≈15 GB |

\* *Estimate.* Origin traffic is HTML (≈1 KB compressed), API JSON and polling (≈0.15 MB per visit), plus a one-time fill of each CDN location per release (≈16 MB). Admin downloads of PDFs (0.5–23 MB each) come on top. Without a CDN, the origin serves the whole "total" column.

With the lossless WebP normal map (§6), the mix average falls to ≈9.7 MB (−25 %). With a visually approved 2048 or q92 texture it falls to ≈5.1 MB (−60 %).

## 11. Server performance

| Measure | Result |
|---|---|
| Start-up (package, cold) | 332–339 ms to listening |
| Idle RSS (Node) | 81 MB |
| Load test, read-only mix (`/`, `/design`, JS, CSS, `library.json`, `/api/auth/session`, GLB with revalidation), 15 s per level | 1 user: 67 req/s, p95 29 ms · 10: 1,222 req/s, p95 40 ms · 25: 1,253 req/s, p95 102 ms · 50: 1,244 req/s, p95 196 ms · **0 errors** |
| CPU during load | ≈0.27 core for Node. The load generator on the same PC was the limit, not the server. |
| RSS under load | 82 MB peak |
| Production Tech Pack generation (artwork-heavy order, e2e suite) | Node peak **470 MB** + Chromium **704 MB** (10 processes) = **1.12 GB combined**; ≈15 s per jacket |
| Production Tech Pack, text-only order | ≈1 s, 0.5 MB PDF |
| Argon2id per password hash | 19 MB memory (OWASP parameters) |

API speed is not the constraint. **RAM during PDF generation** and **bandwidth for the GLB** are.

## 12. Database (SQLite, read-only profiling of the local test database)

- `DATA_DIR/jacketek.db`: **112 MB** + 21 MB WAL; page size 4096; 28,387 pages; **20 tables**. All rows are test data (8 orders, Oct–Dec 2026).

| Table | Rows | Size | Note |
|---|---:|---:|---|
| `embroidery_designs` | 48 | 83.1 MB | digitized designs: `preview_svg` 30.1, `stitches` 24.8, `metadata` 24.2, `dst` 4.0 MB (≈1.7 MB each) |
| `orders` | 8 | 11.9 MB in `data` | uploaded artwork stored inline as base64 |
| `order_items` | 11 | 11.9 MB in `customization` | **the same artwork again**: 25 data-URL images = 11.85 MB, duplicated across the two tables |
| `group_items` | 5 | 3.4 MB | group designs |
| `payment_codes` | 100 | small | |
| `users` / `user_sessions` | 8 / 3 | small | |
| support threads/messages, payment receipts, payment transactions | 0 | — | |

- **Growth drivers:**
  - Customer artwork: each upload keeps the original, up to 15 MB, so ≈20 MB as base64. It is stored twice.
  - Digitized designs: ≈1.7 MB each.
  - Orders without uploads: a few KB.
  - In this test data the average is ≈3 MB per order.
- **Is SQLite right for launch?** Yes:
  - one server process
  - short write transactions (orders, payments, messages)
  - WAL allows reads during a write
  - expected volume is tiny for SQLite (hundreds to thousands of orders per month)
- **Limits:**
  - one writer at a time
  - one process only: no replicas, no rolling deploys
  - backups need SQLite's online backup, not a file copy
- **Move to PostgreSQL when any of these happens:**
  - you need a second app server, or zero-downtime rolling deploys
  - "database is locked" / `SQLITE_BUSY` errors appear in the logs
  - you want managed point-in-time recovery or high availability
  - the DB passes ≈10–20 GB and backups get slow

  Do this first, before any migration: store artwork once, as files or object storage, instead of inline base64.

## 13. Persistent data and growth

| Data | Path | Now (local, test) | Growth per order (*estimate*) | Local disk OK? |
|---|---|---:|---|---|
| Database | `DATA_DIR/jacketek.db` | 112 MB | few KB (no upload) … ≈3 MB measured avg … up to ≈40 MB (several large uploads, stored twice) | yes at launch |
| Qi receipts | `DATA_DIR/payment-receipts/<order>/` | 0 | 1 image ≤ 6 MB (resubmissions add more) | yes at launch → object storage later |
| Legacy production PDFs | `DATA_DIR/production/` | 34 MB | 0.3–19 MB per order (admin, on demand) | yes |
| Production Tech Packs | `DATA_DIR/production-techpacks/<order>/<jacket>/<rev>/` | — | 0.5 MB (text only) … ≈23 MB (artwork-heavy) per jacket | yes; archive off-server after production |
| RFQ / Development Tech Packs | `DATA_DIR/techpacks`, `development-techpacks` | <1 MB | admin, occasional | yes |
| Migration backups | `DATA_DIR/backups/` | 135.55 MB | one full DB copy per schema migration, **never pruned** | needs a retention rule |
| Secrets | `DATA_DIR/group-invite.key`, `DATA_DIR/secrets/` | <1 KB | — | must persist |

**Qi receipts projection** (one receipt per order):

| Average receipt | 100 orders | 1,000 orders | 10,000 orders |
|---:|---:|---:|---:|
| 0.5 MB | 50 MB | 0.5 GB | 5 GB |
| 1 MB | 100 MB | 1 GB | 10 GB |
| 2 MB | 200 MB | 2 GB | 20 GB |

Receipts are **never public**. They are served only through the admin API with `no-store` and a sandbox CSP. Keep them on the
persistent disk at launch. Move them to private S3-compatible object storage when they pass ≈25 % of the disk, or when
you add a second server.

**Production artifacts projection.** Measured per jacket: 0.5 MB without uploaded artwork, ≈23 MB with heavy artwork. A legacy PDF adds 0.3–19 MB per order. Assume ≈12 MB per order:

| | 100 orders | 1,000 orders | 10,000 orders |
|---|---:|---:|---:|
| Range | 0.05–2.3 GB | 0.5–23 GB | 5–230 GB |
| At ≈12 MB per order | 1.2 GB | 12 GB | 120 GB |

These files can be regenerated: Tech Packs are keyed to the order snapshot and the pinned master. They do not need to stay
on the web server after the factory has them. Download, archive off-server, and delete after a retention period.

## 14. Security and production readiness

**CRITICAL:** none found.

**HIGH:**

1. **Anonymous large requests.**
   - **Problem.** `POST /api/orders` and `POST /api/orders/:id/payment/receipt` accept JSON bodies up to **100 MB**. They are buffered in memory and parsed, and order creation has **no per-IP rate limit**. The size is deliberate: a legitimate order can carry several original artwork files of up to 15 MB each.
   - **Risk.** A few parallel 100 MB requests can exhaust a 2–4 GB server. Repeated orders fill the disk.
   - **At launch, no code change.** Configure the reverse proxy:
     - a per-IP request rate limit on those two paths (a few per minute)
     - per-IP connection limits
     - request buffering
     - a body limit no larger than 100 MB
   - **Later (business decision).** An app-level order rate limit; storing artwork once, as files.
2. **HTTPS is not built in.**
   - **Problem.** Node serves plain HTTP. Session cookies get `Secure` only when the proxy sends `X-Forwarded-Proto: https`.
   - **Required.** A TLS reverse proxy that sets that header, redirects HTTP to HTTPS and sends HSTS.

**MEDIUM:**

1. **The app port is open on all interfaces.**
   - **Problem.** Node listens on every interface, so a direct connection bypasses TLS and the proxy limits.
   - **Fix.** Firewall everything except 80/443. Rate limits cannot be spoofed: `X-Forwarded-For` is trusted only from loopback.
2. **Single process.**
   - **Effect.** Admin sessions and rate-limit counters live in memory. A restart signs admins out and resets the counters.
   - **Rule.** Never run replicas against one SQLite file.
3. **Migration backups are never pruned.** Each schema migration copies the whole DB into `DATA_DIR/backups/`. Keep the last N.
4. **Chromium renders customer artwork for PDFs.** Run Node and Chromium as a non-root user with the Chromium sandbox on, and keep Chromium updated.
5. **No built-in backup.** The host must schedule SQLite online backups plus a receipts copy off-server (see HOSTING_REQUIREMENTS).

**LOW:**

1. **No security headers on HTML pages.** There is no HSTS, `frame-ancestors`/`X-Frame-Options` or `Referrer-Policy` on HTML pages. Add them at the proxy.
2. **Unclear admin error in the web profile.** Tech Pack generation answers a generic HTTP 500. The log says "No active Tech Pack master", and a 503 with that message would be clearer. That code has uncommitted sizing work, so it was not changed here.
3. **Logs go to stdout only.** The server writes no log files. Cap or rotate them in the process manager (journald or container log limits).

**Verified OK:**

- **CORS and errors.** No CORS headers (same-origin only). 500 responses say only "Something went wrong."
- **Admin.**
  - Admin sign-in: 10 tries per minute per IP, timing-safe comparison.
  - Admin writes need a custom header (CSRF guard).
  - The admin cookie is `HttpOnly; SameSite=Strict; Path=/api/admin`.
- **Cash deposits.** Cashier PIN: 5 tries per QR and per IP per 15 minutes, timing-safe.
- **Receipts and private paths.**
  - Receipts are admin-only, `no-store`, with a sandbox CSP.
  - Library traversal returns 404; `/server-data/…` and `/.env.example` are not served.
  - No source maps.
- **Logging.** Logs contain no PIN, secrets or receipt contents.
- **Secrets audit.**
  - `ADMIN_KEY`, `BOOK_CENTER_CASHIER_PIN`, `PAYMENT_CODE_SECRET` and `GROUP_INVITE_SECRET` values: **NOT FOUND** in the current tree or anywhere in Git history (all refs).
  - Same result for API-key, token and private-key patterns.
  - `.env.local`, `.env`, `server-data/group-invite.key` and `server-data/secrets` are git-ignored.
  - `.env.example` holds names only.

## 15. Cleanup

| Item | Action |
|---|---|
| Legacy GLBs (141.23 MB), unused images, docs/tests under runtime paths | **Excluded** from the package (kept on disk) |
| `dev-output/` 133 MB, `archive/` 341 MB, `server-data/backups` 136 MB, `design-refs/`, `research/` | Kept: all git-ignored and never packaged. `dev-output/` is safe to clear once you have reviewed the samples. The rest is owner data. |
| Licensed / manufacturing sources (S.i. Graphics, CLO, supplier packages, simulations, 3D model folders) | Kept, NOT FOR LIVE HOST. The two 3D model folders are now git-ignored. |
| Dependencies | None removed (all proven used). `esbuild` moved into runtime dependencies. |

The local working folder is unchanged in size. `deployment-package/` (62.93 MB) is regenerable output and can be deleted at any time.

## 16. Before / after (exact)

```
FULL WORKING PROJECT
Before: 5,091.97 MB (4.97 GB), 22,880 files
After safe local cleanup: 5,091.97 MB — nothing deleted (+62.93 MB regenerable deployment-package/, git-ignored)

PRODUCTION APPLICATION PACKAGE
Before optimization estimate: 437.39 MB  (dist 164.86 + dev node_modules 249.93 + server 0.50 + src 1.48
                                          + scripts 2.36 + production-drawing 12.57 + public/fonts 5.69)
Final deploy package: 62.93 MB  (−85.6 %)

Breakdown:
Frontend build:           23.34 MB  (3D 13.77, fonts 5.69, bundles + site images 3.74, root files 0.14)
Backend source:           14.55 MB  (server 0.50, shared TypeScript 1.48, production-drawing 12.57)
Production dependencies:  19.32 MB  (esbuild + libphonenumber-js)
Runtime public assets:     1.75 MB  site images (inside the frontend build)
3D:                       13.77 MB  (was 155.00 MB in dist/models: −91.1 %)
Embroidery previews:      39.4 MB thumbnails — in the library volume, not the package
Fonts:                    11.38 MB  (5.69 browser copy in dist + 5.69 server copy)
Other:                     0.04 MB  package.json, lockfile, .env.example

RUNTIME VOLUMES (provisioned once, not per release):
Embroidery library:     1,662.22 MB   Colour layers: 23.41 MB

PERSISTENT DATA (this PC's test instance; production starts empty):
Database:        112 MB (+21 MB WAL)  of which 83 MB digitized designs, 23.8 MB inline artwork (duplicated)
Uploads:         receipts 0 MB; customer artwork is inside the database
Order artifacts: 34 MB legacy production PDFs, <1 MB tech packs
Migration backups: 135.55 MB
```

## 17. Cost drivers, ranked by measured weight

1. **Bandwidth from the 3D jacket.**
   - The GLB is 13.8 MB of the 15.8 MB first visit, about 87 %.
   - It is about 81 % of all traffic under the assumed visit mix (§10).
   - The normal-map texture alone is 11.7 MB. Fix: §6. Serve it from a CDN.
2. **Storage of generated production files.**
   - 0.5–23 MB per jacket plus legacy PDFs, about 12 GB per 1,000 orders if kept on the server.
   - Fix: archive off-server.
3. **RAM for PDF generation.**
   - 1.12 GB peak per artwork-heavy Tech Pack. This sets the server's RAM size, not visitor traffic.
   - Alternative: generate Tech Packs on an office PC, using the manufacturing profile off the web server.
4. **Database growth from inline, duplicated customer artwork.**
   - Up to ≈40 MB per order with large uploads; ≈3 MB average in the test data.
   - Every backup copy multiplies it.
5. **Embroidery library storage.** 1.69 GB fixed, plus ≈0.85 MB of transfer per placed design.
6. **Qi receipt storage.** ≤6 MB per order: 0.5–2 GB per 1,000 orders.
7. **Backup storage.** A multiple of items 2, 4 and 6, set by the retention you choose.
8. **CPU for the API.** Negligible: about 0.27 core at 1,244 requests/s.

## 18. Tests run after the changes

| Suite | Result |
|---|---|
| `test:pricing` | 30/30 |
| `test:sizing` | 23/23 |
| `test:payments` (covers checkout, cash QR + PIN, Qi receipts, support) | 37/37 |
| `test:groups` (group orders) | 47/48 passed, 1 skipped by design (pre-fix control not available) |
| `test:techpack` (RFQ) | 36/36 |
| Production Tech Pack unit / e2e | 15/15 · 5/5 |
| `eslint .` · `tsc -b` · `npm run build` | pass · pass · pass |
| Browser QA (`scripts/qa/sizing-room.mjs`) **against the clean package** | 279 steps, 0 failures, no page errors |
| Clean package smoke test: web / manufacturing | 25/25 · 26/26 |
| `npm run audit:production` | exit 0, no forbidden paths |
