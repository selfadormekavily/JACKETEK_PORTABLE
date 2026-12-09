# JACKETEK Hosting Requirements

Prepared 2026-12-09 from measurements of the real application (details and method:
[DEPLOYMENT_AUDIT.md](DEPLOYMENT_AUDIT.md)). It does not name or compare hosting companies. The goal is
to state exactly **what JACKETEK needs**, so providers can be compared against it. Values marked *estimate* or
*assumption* are projections. Everything else was measured.

## Application overview

- **What JACKETEK is.** An online shop for custom graduation / varsity jackets, aimed at customers in **Iraq** (Arabic and English).
- **What customers do.**
  - Design a jacket in a **3D configurator** in the browser: colours, materials, embroidery from a library of 1,866 designs, their own uploaded artwork, text, and size.
  - Order, with a deposit paid either in cash at a payment point (a QR code the cashier confirms with a PIN) or by Qi Card transfer (the customer uploads a screenshot of the receipt).
  - Use support chat and group orders.
- **What staff use.** An admin area for orders, payments, support and production documents (PDFs).
- **Payments.** No online payment gateway. No email or SMS sending.

## Architecture

- **Browser side.**
  - A static website (React, built with Vite) and a 3D viewer (three.js).
  - No server-side rendering.
  - All website files are static and can be served by a CDN.
- **Server side.**
  - **One long-running Node.js process.** Node **24.7 or newer** is required. It is tested on 24.19.
  - It serves the website and a JSON API on one HTTP port.
  - No WebSockets. Support chat uses polling: every 6 s while open, every 60 s otherwise.
  - No background workers or cron jobs inside the app.
- **Database.**
  - **SQLite**: a single file on the server's disk, in WAL mode.
  - No separate database server is needed at launch.
- **Files on disk.** Payment receipt images, generated PDFs and small generated secret keys sit in one data folder.
- **Headless Chromium.**
  - **Must be installable on the server.** The admin "production PDF" and "Tech Pack" features print HTML to PDF with headless Chrome/Chromium.
  - Customer-facing pages do not need it.
- **HTTPS.** Node does not do TLS itself. It must run **behind a reverse proxy** (for example nginx or Caddy) that terminates HTTPS on 443.
- **Instances.**
  - **One instance only.** SQLite and the in-memory admin sessions mean one server process per data folder: no load-balanced replicas.
  - A restart takes about 0.35 s.

```
Visitors ── HTTPS ──► [CDN for static files, recommended] ──► reverse proxy (TLS) ──► Node.js (1 process)
                                                                                     ├─ SQLite file
                                                                                     ├─ data folder (receipts, PDFs)
                                                                                     ├─ embroidery library (read-only files)
                                                                                     └─ headless Chromium (admin PDFs only)
```

## Production deployment size

| Part | Size |
|---|---:|
| Application release (website build + server code), produced by `npm run package:production` | **43.6 MB** (506 files) |
| Production Node.js dependencies (`npm ci --omit=dev`) | **19.3 MB** |
| **Total per release** | **62.9 MB** |
| Embroidery library + colour layers, uploaded once and kept between releases | **1.69 GB** |
| Optional "manufacturing" add-on (only if Tech Packs are generated on this server) | +71.4 MB |
| Chromium (installed from the OS package manager) | ≈0.5 GB *estimate* |

For comparison, the whole development folder is 5.09 GB. Most of it is manufacturing source files that never go
to the web server.

## Runtime assets

| Asset | Size | Served to visitors | Caching |
|---|---:|---|---|
| 3D jacket model (one GLB file) | 13.8 MB | yes, on every first visit | cacheable. Revalidated with ETag, so returning visitors do not download it again. |
| JavaScript + CSS (35 files) | 1.94 MB raw / ≈0.58 MB compressed | yes | file names carry a content hash: cache for 1 year (immutable) |
| Site images | 1.75 MB | yes (≈1.45 MB on the homepage) | cacheable |
| Embroidery fonts | 5.7 MB | per chosen font | cacheable |
| Embroidery library: index | 2.8 MB (0.11 MB compressed) | when the library opens | cache 1 day |
| Embroidery library: thumbnails (1,866) | 39 MB (≈22 KB each) | while browsing | cache 1 day |
| Embroidery library: 1920 px designs | 1.49 GB (≈0.85 MB each) | only the designs a customer places | cache 1 day |
| Letter templates, colourways, colour layers | 151 MB | on demand | cache 1 day |

## Persistent data

Everything below must **survive restarts and redeploys**. It lives in one data folder (`DATA_DIR`), which needs a
persistent disk.

| Data | Size today | Growth (*estimate*) |
|---|---:|---|
| SQLite database (orders, customers, payment ledger, support, groups, approvals) | starts empty (the test database is 112 MB) | a few KB per order without uploaded artwork. ≈3 MB per order measured on test orders with artwork, up to ≈40 MB for an order with several large uploads (artwork is stored inside the database, twice) |
| Qi Card receipt images (private) | 0 | 1 image per Qi order, ≤ 6 MB |
| Generated production PDFs / Tech Packs (admin, on demand) | 0 | 0.5–23 MB per jacket, ≈12 MB per order *assumption* |
| Database migration backups (written automatically on upgrades) | 0 | one full database copy per schema upgrade, until pruned |
| Generated secret keys | < 1 KB | — |

## Database

- **Type:** SQLite, accessed through Node's built-in driver. No database server, no credentials, one file plus its WAL.
- **Suitable for launch:**
  - The workload is small: hundreds to low thousands of orders per month.
  - It needs a local SSD-backed **persistent** filesystem with normal file locking.
  - **Network file systems (NFS/SMB) and ephemeral container disks are not acceptable.**
- **Backups:** an online SQLite backup (consistent snapshot) on a schedule. A plain file copy of a live database is not safe.
- **Managed database service:** not needed at launch. PostgreSQL becomes worthwhile only on the triggers in "Scaling triggers".

## Upload/storage requirements

| Upload | Limit | Where it goes | Public? |
|---|---|---|---|
| Qi Card transfer screenshot | JPEG/PNG/WebP, **≤ 6 MB** each, one per Qi order (+ resubmissions after a rejection) | data folder, `payment-receipts/` | **Never.** Admin-only download. |
| Customer artwork for embroidery | **≤ 15 MB** per image | inside the order record in the database | No |
| Order request size | up to **100 MB** per order request (several artworks) | — | — |

**Receipt storage projection:**

| Average receipt | 100 orders | 1,000 orders | 10,000 orders |
|---:|---:|---:|---:|
| 0.5 MB | 50 MB | 0.5 GB | 5 GB |
| 1 MB | 100 MB | 1 GB | 10 GB |
| 2 MB | 200 MB | 2 GB | 20 GB |

**Production files projection:** 0.05–2.3 GB per 100 orders, 0.5–23 GB per 1,000, 5–230 GB per 10,000. At ≈12 MB per order: 1.2 / 12 / 120 GB.
They can be regenerated and only need to stay on the server until production is done.

- **Object storage** (S3-compatible, private) is **not required at launch**. Plan for it later; see Scaling triggers.
- Receipts must stay **private** wherever they are stored.

## Bandwidth estimates

The per-visit transfers were measured in a real browser, empty cache, desktop.

| Visitor type | Transfer per visit |
|---|---:|
| Homepage, first visit | 15.8 MB (13.8 MB of it is the 3D model) |
| Opening the configurator, first visit | 14.7 MB (0.05 MB if the homepage was seen first) |
| Full design session (homepage → configurator → library → 2 designs placed → checkout) | 19.1 MB *(estimate from measured parts)* |
| Returning visitor (browser cache kept) | 0.14 MB |

*Assumed mix:* 50 % homepage-only, 25 % full sessions, 25 % returning, which averages **12.8 MB per visit**.

| Visits per month | Total transfer | Worst case (all full first sessions) | Origin traffic if a CDN serves static files *(estimate)* |
|---:|---:|---:|---:|
| 1,000 | 13 GB | 19 GB | 0.2 GB |
| 10,000 | 128 GB | 191 GB | 1.5 GB |
| 50,000 | 642 GB | 954 GB | 7.5 GB |
| 100,000 | 1.28 TB | 1.91 TB | 15 GB |

About 99 % of the transfer is static and CDN-cacheable: the 3D model, JS/CSS, images, fonts and library files.
A planned, *not yet applied* optimisation of the 3D model texture would cut the total by 25 % with identical
quality, or by about 60 % with a visually approved lower-resolution texture.

## Expected traffic scenarios

*Assumptions:*

- 1 visitor/day ≈ 30 visits/month.
- The peak hour carries 15 % of a day's visits.
- An average session lasts 8 minutes.
- One order is ≈1 MB receipt + ≈3 MB database + ≈12 MB production files if those are kept on the server.

| | A. Launch / small | B. Growing | C. Campaign / season |
|---|---|---|---|
| Visitors | 50–200 / day | 500–2,000 / day | 5,000+ / day, campaign spikes |
| Visits / month | 1,500–6,000 | 15,000–60,000 | 150,000+ |
| Concurrent visitors at peak (*estimate*) | 1–5 | 10–40 | 100+ |
| Orders / month | < 100 | 100–1,000 | 1,000–5,000 |
| CPU | 1 vCPU | 2 vCPU | 2–4 vCPU |
| RAM | 2 GB | 4 GB | 4–8 GB |
| Persistent disk growth / month | ≤ 1.6 GB | 1.6–16 GB | 16–80 GB |
| Total persistent disk | 30 GB | 80 GB | 160 GB+, or object storage |
| Bandwidth / month | 19–77 GB (worst 115 GB) | 190–770 GB (worst 1.15 TB) | ≈1.9 TB+ (worst 2.9 TB) |
| Database | SQLite | SQLite (move artwork out of the DB) | SQLite with one server; PostgreSQL if a 2nd server is needed |
| Object storage | not needed | for receipts + production files once they pass ≈25 % of disk | yes, for receipts + production files |
| CDN | recommended | strongly recommended | required |

Measured server capacity:

- About **1,240 requests/second** at 50 concurrent users, p95 196 ms, no errors.
- Node used only about 0.3 CPU core.

Visitor traffic is therefore not what limits the server. **Admin PDF generation (RAM)** and
**bandwidth for the 3D model** are.

## Minimum server specification

```
CPU: 1 vCPU (shared acceptable)
RAM: 2 GB (+ 2 GB swap)
Storage: 30 GB
Storage type: SSD, local block storage (not network file storage), persistent across restarts and redeploys
Monthly bandwidth: 100 GB (launch scenario A, worst case 115 GB) — with a CDN in front, ≈5 GB at the origin
Node support: long-running Node.js process (not serverless, not shared PHP hosting)
Node version: 24.7 or newer (24 LTS)
Persistent filesystem: yes — database, receipts, generated files and keys must survive restart and redeploy
Database: SQLite on the local persistent disk (no database server needed)
SSL: yes — free automatic certificates (e.g. Let's Encrypt) acceptable; HTTPS terminated by a reverse proxy
Custom domain: yes
CDN: optional at this size, but strongly recommended because 87 % of a first visit is the 3D model
Object storage: not needed
Backups: daily database + receipts backup copied off the server, 14 days retained
Region: Middle East (e.g. UAE / Bahrain) preferred, Europe acceptable — see "Preferred server region"
IPv4 requirement: yes, one public IPv4 address (many Iraqi mobile/fixed users have no IPv6)
Other: ability to install Chromium (headless, for admin PDFs); root/sudo or equivalent to install system packages; firewall control (only 80/443 public)
```

Why it is enough:

- Node idles at 81 MB.
- The heaviest operation measured, an artwork-heavy Tech Pack, peaks at 1.12 GB (Node 470 MB + Chromium 704 MB).
- 2 GB leaves room for the OS and reverse proxy if only one PDF is generated at a time.
- Disk: 30 GB = OS ≈5 GB + Chromium ≈0.5 GB + 3 releases 0.2 GB + library 1.7 GB + ≈20 GB for data.

## Recommended launch specification

```
CPU: 2 vCPU
RAM: 4 GB
Storage: 80 GB SSD (persistent block storage, expandable)
Monthly transfer: 1 TB included at the origin, or a CDN carrying the static files
Database: SQLite on the local SSD, with scheduled online backups
Object storage: not at launch; keep the option available from the same provider (private, S3-compatible)
Backup retention: daily, 14 daily + 8 weekly copies, stored off the server (different location)
CDN: yes, in front of static files (3D model, JS/CSS, images, fonts, embroidery library)
Server region: Middle East (UAE or Bahrain) if available; otherwise Central Europe
Operating system: Ubuntu 24.04 LTS or Debian 12 (Linux x64)
Reverse proxy: nginx or Caddy (TLS, HTTP/2, body limit, per-IP rate limits, security headers)
Node process manager/container: systemd service (or PM2 / one Docker container with a mounted data volume), auto-restart, log rotation
Monitoring: uptime check on /api/auth/session, disk-usage alert at 70 %, memory alert, backup-success check
```

Why each item:

- **2 vCPU.** Generating a PDF takes a full core for ≈15 s. A second core keeps the shop responsive meanwhile.
- **4 GB RAM.** One artwork-heavy PDF needs ≈1.1 GB. 4 GB leaves headroom for two at once, large order uploads (up to 100 MB requests are parsed in memory), the compression cache (48 MB) and the OS.
- **80 GB.** Covers scenario B for 6–12 months, with the library and generated files on the same disk. Then expand the disk or move files to object storage.
- **1 TB / CDN.**
  - The 3D model dominates traffic.
  - A CDN cuts origin traffic by ≈99 % and brings files closer to Iraq.
  - Without a CDN, 1 TB covers ≈75,000 visits per month.
- **Off-server backups.** Orders and payment proof exist only on this server.
- **Linux + nginx/Caddy + systemd.**
  - Simple, standard, single-process.
  - Chromium is available from the OS package manager.
  - The proxy provides TLS and the request limits the app expects.

## Growth specification

| When | Change to |
|---|---|
| Scenario B (100–1,000 orders/month) | 2 vCPU / 4 GB / 80–160 GB SSD, CDN required, private object storage for receipts and production files |
| Scenario C (campaign, 1,000+ orders/month) | 4 vCPU / 8 GB, object storage for all uploads and generated files, CDN required; keep SQLite on one server unless a second server is needed |
| Second app server or zero-downtime rolling deploys needed | PostgreSQL (managed), shared object storage, shared session store (code changes required) |

## CDN requirements

**Put behind a CDN (cacheable):**

| Content | Header the server already sends |
|---|---|
| `/assets/*`: hashed JS, CSS, images | `public, max-age=31536000, immutable` |
| `/models/*.glb`: 3D model, 13.8 MB | `no-cache` + ETag (CDN revalidates cheaply) |
| `/fonts/*`, `/assets/fonts/*` | `no-cache` + ETag |
| Site images | `no-cache` + ETag |
| `/embroidery-library/*`: index, thumbnails, designs, templates | `public, max-age=86400` |

**Never cache in a CDN:**

- `/api/*`, which includes the admin API, customer orders, payments, support and auth
- `/cash-payment/*`, sent `no-store`
- receipt downloads, which are admin API and `no-store`

**The CDN must:**

- honour the origin's `Cache-Control`
- pass `Accept-Encoding` (the origin sends Brotli/gzip with `Vary: Accept-Encoding`)
- support files of 15 MB or more
- support custom-domain HTTPS
- have points of presence close to Iraq (Middle East or nearby)

Optionally, set a longer edge TTL for `/models/*` and purge it on each release.

## Backup requirements

| What | How often | Retention | Where |
|---|---|---|---|
| Database: orders, customers, **payment ledger**, receipt records, **support** threads, group orders, approvals | daily (hourly in campaigns) using SQLite online backup | 14 daily + 8 weekly | off the server, different location |
| Qi Card **receipt images** | daily (incremental) | as long as the orders (≥ 1 year *business decision*) | off the server |
| **Production order files** (PDFs / Tech Packs sent to factories) | after generation, or weekly | until the order is closed + agreed period | off the server; can then be deleted from the server |
| Generated secret keys + environment settings | on change | indefinitely | password manager / secure store |
| Embroidery library | on change | latest + previous | office copy |
| Application code | — | — | already in Git (no server backup needed) |

**Restore test:** restore the latest backup to a test machine once a month.

## Required hosting features

- [ ] Long-running Node.js 24.7+ process with automatic restart
- [ ] Persistent local SSD storage that survives restarts and redeploys (≥ 30 GB, expandable)
- [ ] Root / package-install access, so Chromium can be installed (or a container image you control)
- [ ] One public IPv4 address, plus a custom domain with HTTPS
- [ ] Reverse proxy you can configure: TLS, body size, per-IP rate limits, headers
- [ ] Firewall: only ports 80/443 public; the Node port reachable only from the proxy
- [ ] Scheduled off-server backups or snapshots
- [ ] Ability to add a CDN in front
- [ ] Ability to add private S3-compatible object storage later
- [ ] Basic monitoring / alerts (uptime, disk, RAM)

## Preferred server region

*Not measured from Iraq.* Verify by pinging a test server from Iraqi networks before deciding.

| Region | Latency characteristics for Iraq | Assessment |
|---|---|---|
| Middle East / Gulf (UAE, Bahrain) | Geographically closest of the common hosting regions. Expected lowest round-trip for Iraqi users. | **Preferred** for the server |
| Europe (e.g. Frankfurt, Amsterdam) | Further away, but a common, well-connected transit region | **Acceptable**, especially with a CDN |
| Other (US, Asia) | Much higher latency | Avoid |

With a CDN, the static files (about 99 % of the bytes) come from the CDN's nearest location, so the server's region matters much
less. Only API calls hit the server: a few per page, plus 60-second support polling, and orders. Choose the CDN by its
presence near Iraq. Choose the server region by latency, price and data-handling preference. Payment receipts and
customer data are stored where the server is.

## Features we DO NOT need

- Shared PHP hosting, cPanel website builders
- Serverless / function hosting. The app needs a long-running process, a persistent disk and Chromium.
- A managed database server at launch (SQLite)
- WebSockets support
- Multiple servers, load balancers, Kubernetes
- GPU
- Email/SMS sending (none today)
- Windows server
- Large amounts of RAM (8 GB+) at launch

## Expected monthly resource usage

| | Launch (A) | Growing (B) | Campaign (C) |
|---|---|---|---|
| CPU average | < 5 % of 1 vCPU | < 10 % of 2 vCPU | 10–30 % of 2–4 vCPU, with peaks during PDF generation |
| RAM | ≈0.1 GB normal, ≈1.2 GB peak during a PDF | same, peaks overlap more often | up to 2–3 GB with parallel PDFs |
| Disk growth | ≤ 1.6 GB | 1.6–16 GB | 16–80 GB |
| Transfer (no CDN) | 19–115 GB | 0.19–1.15 TB | 1.9–2.9 TB+ |
| Transfer at origin (with CDN) | < 2 GB | 2–10 GB | 20 GB+ |
| Backup storage (14 daily + 8 weekly) | ≈5–15 GB | 20–150 GB | object storage |

## Scaling triggers

| Upgrade | When |
|---|---|
| RAM 2 GB → 4 GB | memory use above 75 % during PDF generation, any out-of-memory restart, or regular admin PDF use |
| RAM 4 GB → 8 GB | several admins generate Tech Packs at once, or orders with many large uploads are common |
| CPU 1 → 2 vCPU | pages slow down while a PDF is generated, or CPU sustained above 60 % |
| CPU 2 → 4 vCPU | sustained CPU above 60 % in a campaign |
| Add a CDN | above ≈5,000 visits per month, or when transfer passes 50 % of the included bandwidth (the 3D model is ≈81 % of traffic) |
| Disk expand | data folder above 70 % of the disk |
| Receipts → object storage | receipts above ≈25 % of disk, or before adding a 2nd server |
| Production files → object storage / off-server archive | generated files above ≈25 % of disk (≈12 GB per 1,000 orders) |
| Artwork out of the database (code change) | database above ≈5 GB, or backups taking minutes |
| SQLite → PostgreSQL | a second app server or zero-downtime rolling deploys are required; "database is locked" errors appear; database above ≈10–20 GB; managed point-in-time recovery wanted |

## Important provider questions

- [ ] Is persistent disk included? Is it local SSD (not network storage)?
- [ ] Is bandwidth included? How much per month?
- [ ] What is the bandwidth overage cost (per GB / TB)?
- [ ] Is a Node.js long-running process supported (not only serverless functions)?
- [ ] Can we run our required Node version (24.7 or newer)?
- [ ] Is SQLite persistent and safe on this platform (local disk, file locking, survives redeploy)?
- [ ] Can we install Chromium (headless) and other OS packages?
- [ ] Are backups included? How often, kept how long, stored where?
- [ ] Snapshot cost?
- [ ] Object storage available (private, S3-compatible)? Price per GB stored and per GB transferred?
- [ ] CDN included? Points of presence near Iraq / the Middle East?
- [ ] DDoS protection?
- [ ] Server region: Middle East / UAE / Bahrain available? Europe?
- [ ] IPv4 extra cost?
- [ ] SSL included (automatic renewal)?
- [ ] CPU shared or dedicated?
- [ ] RAM guaranteed?
- [ ] Can storage be expanded without migrating the server?
- [ ] What happens during deploy/restart? Is there downtime, and is the disk kept?
- [ ] Are uploaded files preserved across redeploys and restarts?
- [ ] Can we configure the reverse proxy (body size, rate limits) and the firewall?
- [ ] Is SMTP/email available if needed later? Is outbound port 25 blocked?
- [ ] Monitoring and alerts included (uptime, disk, RAM)?
- [ ] Data-protection terms and where the data is physically stored?
