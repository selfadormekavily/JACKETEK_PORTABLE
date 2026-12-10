# JACKETEK — first-month costs

Status 2026-12-10: **domain and server purchased by the owner.** The Hetzner account is billed in **US dollars**; prices below are the ones shown in the owner's console and Cloudflare checkout on 2026-12-10. Hetzner prices exclude VAT (whether VAT applies depends on the billing country of the owner's account).

## One-time / annual

| Item | Provider | Price | Term | Renewal | Status |
|---|---|---|---|---|---|
| Domain `jacketek.com` | Cloudflare Registrar (at cost, no markup) | **US$11.17** (checkout, 2026-12-10) | 1 year (2026-12-10 → 2027-12-10) | US$11.17/yr; auto-renew ON, charged ~30 days before expiry | PURCHASED 2026-12-10 |
| WHOIS privacy | Cloudflare | free (redaction) | — | — | included |
| SSL certificates | Cloudflare Universal SSL + Origin CA | free | — | — | included |

## Monthly (recurring)

| Item | Provider | Price / month | Hourly | Status |
|---|---|---|---|---|
| Server **CX23** `jacketek-prod-1` — 2 vCPU (shared x86 Intel/AMD), 4 GB RAM, 40 GB SSD, 20 TB traffic, Nuremberg (NBG1). CX33 (4 vCPU / 8 GB, $9.99) was unavailable in NBG1, FSN1 and HEL1 | Hetzner Cloud | **$6.49** cap | $0.010 | CREATED 2026-12-10 (owner) |
| Primary IPv4 | Hetzner | **$0.60** | $0.001 | billed until the IP is deleted |
| IPv6 | Hetzner | free | — | — |
| Hetzner server backups (optional, 20 % of server) | Hetzner | $1.30 | — | **Not planned** (off-server restic backups instead; on-provider backups are not off-server) |
| Off-server backups | Cloudflare R2 (free tier 10 GB-month, 1 M class-A ops, free egress; above: $0.015/GB-month, $0.0185 for new subscriptions from 2027-01-01) **or** Hetzner Storage Box BX11 1 TB €3.20/mo (setup fee not shown on the page) | **$0** expected in month 1 (DB + receipts ≪ 10 GB) | — | PENDING owner choice — R2 requires enabling R2 (payment method on file) |
| CDN, DNS, WAF, DDoS | Cloudflare Free | $0 | — | — |
| Monitoring | healthchecks.io free / UptimeRobot free | $0 | — | PENDING owner sign-up |

## First month total (expected)

| | Amount |
|---|---|
| Hosting (CX23 + IPv4), full month | **$7.09** excl. VAT (max; hourly billing → less if deleted earlier) |
| Backups / object storage | $0 (R2 free tier) — or €3.20 with a Storage Box |
| CDN | $0 |
| **Recurring infrastructure, month 1** | **≈ $7.09** (+ VAT if applicable) |
| Domain (annual, paid once) | US$11.17 |

Upgrade path: rescale in place to **CX33** ($9.99) when it is back in stock, or **CPX32** 4 vCPU / 8 GB / 160 GB ($41.99); a few minutes of downtime, data kept; disk can only grow. Other x86 options seen 2026-12-10: CPX22 2 vCPU / 4 GB / 80 GB $22.99 (NBG1) / $19.49 (HEL1). Arm plans (CAX) are not suitable: Google Chrome (admin PDFs) has no Linux Arm build.

Traffic: 20 TB/month included; expected ≈ 50 GB/month at 10,000 visits with the optimized model, most of it served by Cloudflare's cache.
