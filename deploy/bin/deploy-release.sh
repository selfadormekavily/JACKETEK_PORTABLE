#!/usr/bin/env bash
# Installs a release from a package tarball (npm run package:production → tar) and switches to it.
#   bash deploy-release.sh /tmp/jacketek-<id>.tar.gz
# The data folder (/var/lib/jacketek/data) and the library are never touched. The previous release stays
# in /srv/jacketek/releases for an instant rollback:  ln -sfn <old> /srv/jacketek/current && systemctl restart jacketek
set -euo pipefail
TAR=${1:?tarball}
ID=$(date +%Y%m%d-%H%M%S)
DIR=/srv/jacketek/releases/$ID
mkdir -p "$DIR"
tar -xzf "$TAR" -C "$DIR"
[ -f "$DIR/app/server/index.mjs" ] && { shopt -s dotglob; mv "$DIR/app"/* "$DIR/"; rmdir "$DIR/app"; }
cd "$DIR"
# Linux dependencies (a package built on Windows must not bring its node_modules).
rm -rf node_modules
npm ci --omit=dev --no-audit --no-fund
chown -R root:root "$DIR"; chmod -R go-w "$DIR"
# Manufacturing master (manufacturing profile): pattern / supplier files, private to root + the service.
# Not reachable over HTTP either way (Node serves dist/ and the library only).
if [ -d "$DIR/garment-spec" ]; then chown -R root:jacketek "$DIR/garment-spec"; chmod -R u=rwX,g=rX,o= "$DIR/garment-spec"; fi
ln -sfn "$DIR" /srv/jacketek/current.new && mv -Tf /srv/jacketek/current.new /srv/jacketek/current
systemctl restart jacketek
for i in $(seq 1 30); do curl -fsS -m 2 http://127.0.0.1:8787/api/health >/dev/null && { echo "release $ID live"; break; }; sleep 1; done
curl -fsS -m 2 http://127.0.0.1:8787/api/health >/dev/null || { echo "health check FAILED — roll back"; exit 1; }
# Keep the last 5 releases.
ls -1dt /srv/jacketek/releases/* | tail -n +6 | xargs -r rm -rf
