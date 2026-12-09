#!/usr/bin/env bash
# One-time server setup — Ubuntu 24.04 LTS, run as root ONCE on a fresh server:
#   DOMAIN=jacketek.com bash provision.sh
# Idempotent where practical. Installs: updates + unattended security upgrades, Node.js 24 (NodeSource),
# Google Chrome (headless PDFs; Ubuntu's chromium is a snap and does not run well under systemd), nginx,
# sqlite3, restic, ufw. Creates the jacketek user and the release / data layout:
#   /srv/jacketek/releases/<id>   application releases (replaced on deploy)
#   /srv/jacketek/current         → symlink to the live release
#   /srv/jacketek/library/        embroidery library + layers + display copies (read-only, uploaded once)
#   /srv/jacketek/deploy/         these scripts
#   /var/lib/jacketek/data        DATA_DIR: SQLite (WAL), receipts, PDFs, generated keys — NEVER replaced
#   /etc/jacketek/                jacketek.env (secrets), restic.env, monitor.env — root:jacketek 0640
set -euo pipefail
: "${DOMAIN:?set DOMAIN=yourdomain}"
HERE=$(cd "$(dirname "$0")" && pwd)
export DEBIAN_FRONTEND=noninteractive

timedatectl set-timezone Asia/Baghdad
apt-get update && apt-get -y upgrade
apt-get -y install ca-certificates curl gnupg nginx sqlite3 restic ufw unattended-upgrades logrotate jq
dpkg-reconfigure -f noninteractive unattended-upgrades

# Node.js 24 (crypto.argon2 needs ≥ 24.7)
if ! node -v 2>/dev/null | grep -q '^v24'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get -y install nodejs
fi
# Google Chrome stable (headless, for admin PDFs / Tech Packs)
if ! command -v google-chrome >/dev/null; then
  curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/google-chrome.gpg
  echo "deb [arch=amd64 signed-by=/usr/share/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" > /etc/apt/sources.list.d/google-chrome.list
  apt-get update && apt-get -y install google-chrome-stable fonts-noto-core fonts-noto-ui-core
fi

# User + layout
id jacketek >/dev/null 2>&1 || useradd --system --home-dir /var/lib/jacketek --create-home --shell /usr/sbin/nologin jacketek
install -d -o root -g root -m 0755 /srv/jacketek /srv/jacketek/releases /srv/jacketek/library
install -d -o jacketek -g jacketek -m 0750 /var/lib/jacketek /var/lib/jacketek/data
install -d -o root -g jacketek -m 0750 /etc/jacketek
rm -rf /srv/jacketek/deploy && cp -r "$HERE" /srv/jacketek/deploy && chmod 0755 /srv/jacketek/deploy/bin/*.sh
if [ ! -f /etc/jacketek/jacketek.env ]; then
  sed "s/__DOMAIN__/$DOMAIN/g" "$HERE/jacketek.env.template" > /etc/jacketek/jacketek.env
  chown root:jacketek /etc/jacketek/jacketek.env; chmod 0640 /etc/jacketek/jacketek.env
fi
for f in restic.env monitor.env; do [ -f /etc/jacketek/$f ] || install -o root -g root -m 0600 /dev/null /etc/jacketek/$f; done

# SSH: keys only
sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/; s/^#\?PermitRootLogin .*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
systemctl reload ssh

# Firewall: SSH + (Cloudflare-only) 80/443. Node's port is never opened.
ufw default deny incoming; ufw default allow outgoing
ufw allow OpenSSH
ufw --force enable

# nginx
install -d -m 0755 /etc/ssl/jacketek
sed "s/__DOMAIN__/$DOMAIN/g" "$HERE/nginx/jacketek.conf" > /etc/nginx/sites-available/jacketek.conf
ln -sf /etc/nginx/sites-available/jacketek.conf /etc/nginx/sites-enabled/jacketek.conf
rm -f /etc/nginx/sites-enabled/default
sed -i 's/^\s*# server_tokens off;/server_tokens off;/' /etc/nginx/nginx.conf

# systemd units
cp "$HERE"/systemd/*.service "$HERE"/systemd/*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable jacketek.service jacketek-monitor.timer jacketek-backup.timer cloudflare-ips.timer

# Journald: keep logs bounded
mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=500M\nMaxRetentionSec=1month\n' > /etc/systemd/journald.conf.d/jacketek.conf
systemctl restart systemd-journald

echo "Provisioned. Next (see deploy/README.md):"
echo " 1. put the Cloudflare Origin CA cert/key in /etc/ssl/jacketek/origin.pem|origin.key (0600) and"
echo "    the origin-pull CA as /etc/ssl/jacketek/cloudflare-origin-pull-ca.pem, then run deploy/bin/cloudflare-ips.sh"
echo " 2. bash /srv/jacketek/deploy/bin/make-secrets.sh"
echo " 3. upload the library to /srv/jacketek/library, then deploy a release with deploy/bin/deploy-release.sh"
