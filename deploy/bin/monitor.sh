#!/usr/bin/env bash
# Every 5 minutes (jacketek-monitor.timer). Checks the service, API, disk, memory and backup age; reports
# to a free dead-man's-switch check (HC_PING_URL in /etc/jacketek/monitor.env, e.g. healthchecks.io):
# a success ping when all is well, a /fail ping with the reasons otherwise. The provider emails the owner
# on /fail or when pings stop (server down).
set -uo pipefail
[ -f /etc/jacketek/monitor.env ] && . /etc/jacketek/monitor.env
problems=()
systemctl is-active --quiet jacketek || problems+=("service jacketek is not running")
curl -fsS -m 5 http://127.0.0.1:8787/api/health >/dev/null || problems+=("API health check failed")
disk=$(df --output=pcent / | tail -1 | tr -dc '0-9'); [ "$disk" -gt 70 ] && problems+=("disk ${disk}% used (> 70%)")
mem_avail=$(awk '/MemAvailable/ {print $2}' /proc/meminfo); mem_total=$(awk '/MemTotal/ {print $2}' /proc/meminfo)
used=$(( 100 - 100 * mem_avail / mem_total )); state=/var/lib/jacketek/mem-high-count
if [ "$used" -gt 85 ]; then c=$(( $(cat "$state" 2>/dev/null || echo 0) + 1 )); echo $c > "$state"; [ $c -ge 3 ] && problems+=("memory ${used}% used for 15+ min"); else echo 0 > "$state"; fi
last=/var/lib/jacketek/last-backup-ok
if [ ! -f "$last" ] || [ $(( $(date +%s) - $(stat -c %Y "$last") )) -gt 93600 ]; then problems+=("no successful backup in 26 h"); fi
if [ ${#problems[@]} -eq 0 ]; then
  [ -n "${HC_PING_URL:-}" ] && curl -fsS -m 10 --retry 3 "$HC_PING_URL" >/dev/null
else
  msg=$(printf '%s; ' "${problems[@]}"); logger -t jacketek-monitor "$msg"
  [ -n "${HC_PING_URL:-}" ] && curl -fsS -m 10 --retry 3 --data-raw "$msg" "$HC_PING_URL/fail" >/dev/null
fi
exit 0
