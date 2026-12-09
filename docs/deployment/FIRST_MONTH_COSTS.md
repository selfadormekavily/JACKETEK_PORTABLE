# JACKETEK — first-month costs

Status 2026-12-10: **nothing purchased yet.** Prices below were read live on 2026-12-10 and must be re-checked on the checkout page before the owner approves. Hetzner prices exclude VAT (whether VAT applies depends on the billing country of the owner's account).

## One-time / annual

| Item | Provider | Price | Term | Renewal | Status |
|---|---|---|---|---|---|
| Domain `jacketek.com` | Cloudflare Registrar (at cost, no markup) | **US$10.46** (third-party tracker of Cloudflare's price, updated 2026-12-09; confirm at checkout) | 1 year | US$10.46/yr at registry list price; auto-renew ON by default, charged ~30 days before expiry | PENDING owner approval |
| WHOIS privacy | Cloudflare | free (redaction) | — | — | included |
| SSL certificates | Cloudflare Universal SSL + Origin CA | free | — | — | included |

## Monthly (recurring)

| Item | Provider | Price / month | Hourly | Status |
|---|---|---|---|---|
| Server **CX33** — 4 vCPU (shared x86), 8 GB RAM, 80 GB NVMe, 20 TB traffic, Nuremberg (NBG1) | Hetzner Cloud | **€8.99** cap | €0.0144 | PENDING — public page showed the plan as "currently unavailable" on 2026-12-10; verify in the console |
| Primary IPv4 | Hetzner | **€0.50** (docs: "additional"; the plan page also has a "Price incl. IPv4" toggle — check the console total) | — | PENDING |
| IPv6 | Hetzner | free | — | — |
| Hetzner server backups (optional, 20 % of server) | Hetzner | €1.80 | — | **Not planned** (off-server restic backups instead; on-provider backups are not off-server) |
| Off-server backups | Cloudflare R2 (free tier 10 GB-month, 1 M class-A ops, free egress; above: $0.015/GB-month, $0.0185 for new subscriptions from 2027-01-01) **or** Hetzner Storage Box BX11 1 TB €3.20/mo (setup fee not shown on the page) | **$0** expected in month 1 (DB + receipts ≪ 10 GB) | — | PENDING owner choice — R2 requires enabling R2 (payment method on file) |
| CDN, DNS, WAF, DDoS | Cloudflare Free | $0 | — | — |
| Monitoring | healthchecks.io free / UptimeRobot free | $0 | — | owner sign-up |

## First month total (expected)

| | Amount |
|---|---|
| Hosting (CX33 + IPv4), full month | **€9.49** excl. VAT (max; hourly billing → less if deleted earlier) |
| Backups / object storage | €0 (R2 free tier) — or €3.20 with a Storage Box |
| CDN | $0 |
| **Recurring infrastructure, month 1** | **≈ €9.49** (+ VAT if applicable) |
| Domain (annual, paid once) | US$10.46 |

Fallbacks if CX33 cannot be ordered (same location, x86): **CX23** 2 vCPU / 4 GB / 40 GB, €5.99 + €0.50 IPv4 (meets the recommended RAM; disk is enough at launch: app ≈ 0.1 GB, library ≈ 2.1 GB); **CPX22** 2 vCPU / 4 GB / 80 GB, €19.99. Arm plans (CAX) are not suitable: Google Chrome (admin PDFs) has no Linux Arm build.

Traffic: 20 TB/month included; expected ≈ 50 GB/month at 10,000 visits with the optimized model, most of it served by Cloudflare's cache.
