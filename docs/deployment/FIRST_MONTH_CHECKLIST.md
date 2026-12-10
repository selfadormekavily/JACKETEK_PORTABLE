# JACKETEK — first-month checklist (one-month hosting trial)

Actual launch values (filled in 2026-12-10).

| | Date | Notes |
|---|---|---|
| Domain purchased | 2026-12-10 | registrar Cloudflare; term 1 year; US$11.17 paid at checkout; WHOIS redaction on |
| Domain expiry | 2027-12-10 | auto-renew: **keep ON** (losing a brand domain is worse than a $10 renewal) |
| Server created | 2026-12-10 | Hetzner Cloud `jacketek-prod-1`, plan **CX23** (CX33 was unavailable in NBG1/FSN1/HEL1), NBG1, Ubuntu 24.04, IPv4 167.233.81.143, IPv6 2a01:4f8:1c19:efd2::1 |
| Site live on the real domain | 2026-12-10 | https://jacketek.com via Cloudflare (Full strict, Origin CA cert, Authenticated Origin Pulls) |
| **Review date (launch + 25 days)** | 2027-01-04 | 📅 **"Review JACKETEK hosting before second month."** |
| First Hetzner invoice expected | early next calendar month | Hetzner invoices per calendar month (the FAQ says up to 28 days after the month ends); the first invoice may cover a partial month |

## How the one-month trial works

- Hetzner Cloud bills **per hour, capped at the monthly price**. There is **no minimum term** for cloud servers and no annual commitment.
- Billing runs until the server is **deleted**. A powered-off server is still billed. The Primary IPv4 is billed until it is deleted too (it can be deleted together with the server).
- Nothing renews "by contract": if the server exists on the 1st of a month, that month is billed (hourly, up to the cap).
- Hetzner backups / snapshots / volumes / Storage Box / Object Storage are separate products and keep billing after the server is deleted **if they still exist** — this plan uses none of them on Hetzner by default.
- Cloudflare Free plan: no charge. R2: free tier; charges only above 10 GB stored.
- The domain is annual and independent of the hosting.

## Review on day 25 — "Review JACKETEK hosting before second month."

1. Look at: orders, traffic (Cloudflare analytics), server load (`uptime`, `free -m`, `df -h`), backup history (`restic snapshots`), monitor alerts.
2. Decide: **keep** (do nothing — month 2 is billed hourly with the same cap), **resize** (Hetzner console → Rescale; disk can only grow), or **stop**.
3. To stop the trial (owner decides — never automatic):
   1. Take a final backup: `systemctl start jacketek-backup` and confirm `restic snapshots` shows today. Download a copy of the latest backup to the owner's PC.
   2. Keep `/etc/jacketek/jacketek.env` and the restic password in the password manager.
   3. Cloudflare: set the site to a maintenance page or remove the A/AAAA records.
   4. Hetzner Console → project → Servers → the server → **Delete** (also tick deleting its Primary IPs). Check Servers, Volumes, Snapshots, Backups, Primary IPs, Floating IPs, Object Storage are empty → billing stops.
   5. Keep the domain (auto-renew ON) unless the owner explicitly decides otherwise.

## Daily during the first month (2 minutes)

- healthchecks.io dashboard green; Cloudflare → Analytics; `/admin` orders and payments.
