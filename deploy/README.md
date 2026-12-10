# JACKETEK production deployment runbook

Target: one Ubuntu 24.04 LTS cloud server (x86-64 — Google Chrome for the PDFs has no Linux ARM build, so **not** an Arm/CAX plan) behind Cloudflare (Free plan). Node listens on 127.0.0.1:8787 only; nginx on 443 accepts Cloudflare only.

```
visitor ─HTTPS─▶ Cloudflare (DNS, CDN cache, TLS, WAF) ─HTTPS (Origin CA cert, Full strict,
        Authenticated Origin Pulls)─▶ nginx :443 (ufw: Cloudflare ranges only) ─▶ Node 127.0.0.1:8787
                                                                                    │
             /srv/jacketek/current → releases/<id>   (replaced on every deploy)     │
             /srv/jacketek/library/…                  (uploaded once, read-only)    │
             /var/lib/jacketek/data                   (DATA_DIR: SQLite WAL, receipts, PDFs, keys — never replaced)
             /etc/jacketek/*.env                      (secrets, 0640 root:jacketek)
```

## 1. Server (after the owner approves and creates it)

1. Create the server with the owner's SSH public key (no password login), Ubuntu 24.04, public IPv4 + IPv6. Add a Hetzner Cloud Firewall: inbound TCP 22 (SSH), 80, 443; everything else closed (ufw on the server restricts 80/443 to Cloudflare as a second layer).
2. Copy this folder and run once: `scp -r deploy root@SERVER:/root/ && ssh root@SERVER 'DOMAIN=jacketek.com bash /root/deploy/provision.sh'`.
3. (Used at launch: create the key + CSR on the server so the key never leaves it — `openssl req -new -newkey rsa:2048 -nodes -keyout origin.key -out origin.csr -subj /CN=jacketek.com -addext subjectAltName=DNS:jacketek.com,DNS:*.jacketek.com` — and choose "Use my private key and CSR"; Authenticated Origin Pulls = the **Global** toggle, which matches the origin-pull CA below.) Cloudflare → SSL/TLS → Origin Server → **Create certificate** (RSA, hostnames `jacketek.com, *.jacketek.com`, 15 years). Put the certificate in `/etc/ssl/jacketek/origin.pem` and the key in `/etc/ssl/jacketek/origin.key` (chmod 600). Download Cloudflare's origin-pull CA (`https://developers.cloudflare.com/ssl/static/authenticated_origin_pull_ca.pem`) to `/etc/ssl/jacketek/cloudflare-origin-pull-ca.pem`. Then run `/srv/jacketek/deploy/bin/cloudflare-ips.sh` (loads nginx, opens 80/443 for Cloudflare only).
4. Secrets: `bash /srv/jacketek/deploy/bin/make-secrets.sh` — generates ADMIN_KEY / PAYMENT_CODE_SECRET / GROUP_INVITE_SECRET, asks for the cashier PIN (hidden input). Nothing is printed. The owner copies `/etc/jacketek/jacketek.env` into their password manager (the ADMIN_KEY is needed to sign in to /admin).

## 2. Library (once, ~2.1 GB)

From the owner's PC (only the runtime library, its colour layers and the display copies — never CLO sources, A0 packages, DXFs, backups, dev-output, archives):

```
scp -r runtime-assets/embroidery-library            root@SERVER:/srv/jacketek/library/
scp -r embroidery-library-layers                    root@SERVER:/srv/jacketek/library/
scp -r runtime-assets/embroidery-library-display    root@SERVER:/srv/jacketek/library/
```

(`tar` + one `scp` is faster for 4,400 files.) Rebuild the display copies after a library import: `node scripts/deployment/build-display-library.mjs`.

## 3. Release

On the PC, from a clean checkout of the release branch:

```
npm ci && npm run package:production -- --profile manufacturing   # → deployment-package/ (no secrets, DB, receipts)
npm run audit:production -- --package deployment-package
tar -czf jacketek-release.tar.gz -C deployment-package .
scp jacketek-release.tar.gz root@SERVER:/tmp/
ssh root@SERVER 'bash /srv/jacketek/deploy/bin/deploy-release.sh /tmp/jacketek-release.tar.gz'
```

Use the **manufacturing** profile: it adds the active Tech Pack master (`garment-spec/ACTIVE_TECHPACK_MASTER.json`, R2-CHG07) and every file it pins — the S/M/L/XL patterns, the size registry, the supplier package R2 and its ZIP, the licensed technical flat. The checkout must have the supplier package provisioned (`scripts/techpack-master/provision-external-assets.mjs`) and `garment-spec/working-varsity-flat/`; packaging refuses if a pinned file is missing. The web profile has no master, so the current-spec Tech Pack would fail with "No active Tech Pack master". On the server these files sit in `<release>/garment-spec/` (root:jacketek, no access for others), outside `dist/`, so they are never served.

`deploy-release.sh` installs Linux dependencies (`npm ci --omit=dev`), switches `/srv/jacketek/current`, restarts the service and checks `/api/health`. Rollback: `ln -sfn /srv/jacketek/releases/<previous> /srv/jacketek/current && systemctl restart jacketek`. The data folder is never touched.

## 4. Cloudflare (Free plan)

- DNS: `A jacketek.com → server IPv4` and `AAAA → IPv6`, **Proxied**; `CNAME www → jacketek.com`, Proxied. Do not add other records that point at the server unproxied (that would reveal the origin). Email records (MX/TXT), if any, are DNS-only by nature.
- SSL/TLS: **Full (strict)**; Edge certificates: **Always Use HTTPS ON**, **Automatic HTTPS Rewrites ON**, minimum TLS 1.2; **Authenticated Origin Pulls ON** (zone-level) — nginx refuses connections without Cloudflare's client certificate.
- Speed / Network: HTTP/2 and HTTP/3 ON; Brotli is applied automatically by Cloudflare (the origin already sends Brotli for text).
- Cache Rules (Free: 10 rules), in this order:
  1. **Bypass cache**: URI path starts with `/api/` OR starts with `/cash-payment` OR starts with `/admin` → *Bypass cache*.
  2. **Cache everything, respect origin**: URI path starts with `/assets/` OR `/models/` OR `/fonts/` OR `/embroidery-library/` → *Eligible for cache*, Edge TTL *Use cache-control header if present* (hashed JS/CSS and the hashed GLB are `immutable`, 1 year; library files 1 day).
  - HTML (`/`, client routes) is `no-cache` at the origin and is not cached by Cloudflare by default.
- Security: WAF custom rule (Free: 5) — e.g. *Managed Challenge* for `/api/admin/login` from outside Iraq if wanted; Rate limiting rule (Free: 1, 10 s window) — `/api/orders` POST, 5 requests / 10 s per IP → Block (nginx enforces the finer limits).
- Purge: not needed for hashed files. After replacing a non-hashed public file (e.g. favicon), purge that URL.

## 5. After DNS + HTTPS work

1. Set `PUBLIC_APP_URL=https://jacketek.com` (already in the template) → `systemctl restart jacketek`.
2. Place a test cash order, open its payment QR, confirm the QR link starts with `https://jacketek.com/cash-payment/verify/` (not localhost / ngrok). Do not confirm a real payment; delete the test order in admin afterwards.
3. Backups: owner chooses the off-server target (see `docs/deployment/FIRST_MONTH_COSTS.md`), fills `/etc/jacketek/restic.env`:
   ```
   RESTIC_REPOSITORY=s3:https://<account>.r2.cloudflarestorage.com/jacketek-backups   (or sftp:uXXXX@uXXXX.your-storagebox.de:/jacketek)
   RESTIC_PASSWORD=<long random — also in the owner's password manager; without it backups cannot be restored>
   AWS_ACCESS_KEY_ID=…  AWS_SECRET_ACCESS_KEY=…   (R2 only)
   ```
   then `restic init`, `systemctl start jacketek-backup.service`, check `journalctl -u jacketek-backup`.
   Restore test: `restic restore latest --target /tmp/restore-test` and `sqlite3 /tmp/restore-test/var/lib/jacketek/backup-stage/jacketek.db 'PRAGMA integrity_check'`.
4. Monitoring (free): create a check at healthchecks.io (period 5 min, grace 10 min) → put `HC_PING_URL=https://hc-ping.com/<uuid>` in `/etc/jacketek/monitor.env`. Add an external uptime check (UptimeRobot / healthchecks HTTP) for `https://jacketek.com/api/health` and `https://jacketek.com/`.

## Operations

| Task | Command |
|---|---|
| Status / logs | `systemctl status jacketek` · `journalctl -u jacketek -f` |
| Health | `curl -s 127.0.0.1:8787/api/health` |
| Backup now | `systemctl start jacketek-backup` |
| Last backup | `cat /var/lib/jacketek/last-backup-ok` · `restic snapshots` |
| Security updates | automatic (unattended-upgrades); reboot when `/var/run/reboot-required` exists |

SQLite: one Node process only (the unit is a single service); the DB lives on the server's local NVMe in WAL mode; never on NFS/SMB; never copy the live `.db` file — use `backup.sh` (SQLite online backup).
