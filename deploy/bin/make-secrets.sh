#!/usr/bin/env bash
# Fills the random secrets in /etc/jacketek/jacketek.env (only the empty ones) and asks for the cashier
# PIN without echoing it. Never prints a secret value.
set -euo pipefail
ENV=/etc/jacketek/jacketek.env
[ -f "$ENV" ] || { echo "missing $ENV"; exit 1; }
fill() { # name value — sets NAME= only when empty
  if grep -q "^$1=$" "$ENV"; then sed -i "s|^$1=$|$1=$2|" "$ENV"; echo "$1: generated"; else echo "$1: already set (kept)"; fi
}
fill ADMIN_KEY "$(openssl rand -base64 36 | tr -d '/+=\n' | cut -c1-40)"
# PAYMENT_CODE_SECRET / GROUP_INVITE_SECRET: if the data folder already has generated keys (a migrated
# DATA_DIR), leave these empty so the existing QR codes / invite links keep working.
if [ ! -f /var/lib/jacketek/data/secrets/payment-code.key ]; then fill PAYMENT_CODE_SECRET "$(openssl rand -hex 32)"; else echo "PAYMENT_CODE_SECRET: data folder key in use (kept empty)"; fi
if [ ! -f /var/lib/jacketek/data/group-invite.key ]; then fill GROUP_INVITE_SECRET "$(openssl rand -hex 32)"; else echo "GROUP_INVITE_SECRET: data folder key in use (kept empty)"; fi
if grep -q "^BOOK_CENTER_CASHIER_PIN=$" "$ENV"; then
  read -r -s -p "Cashier PIN (input hidden): " PIN; echo
  [ -n "$PIN" ] && sed -i "s|^BOOK_CENTER_CASHIER_PIN=$|BOOK_CENTER_CASHIER_PIN=$PIN|" "$ENV" && echo "BOOK_CENTER_CASHIER_PIN: set"
fi
chown root:jacketek "$ENV"; chmod 0640 "$ENV"
echo "done (values not shown). Keep an offline copy of $ENV in the owner's password manager."
