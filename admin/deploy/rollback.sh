#!/usr/bin/env bash
set -euo pipefail
stamp="${1:-}"
if [[ "$EUID" != 0 || ! "$stamp" =~ ^[0-9]{8}-[0-9]{6}$ ]]; then
    echo 'Usage: sudo bash rollback.sh YYYYMMDD-HHMMSS' >&2; exit 1
fi
backup="/var/backups/awa-site-platform/$stamp"
test -f "$backup/nginx.conf"
test -f "$backup/previous-release"
test -f "$backup/previous-auth-release"
test -f "$backup/previous-active"
test -f "$backup/previous-auth-active"
test -f "$backup/previous-enabled"
test -f "$backup/previous-auth-enabled"
systemctl stop awa-site-admin || true
systemctl stop awa-site-auth || true
cp -p "$backup/nginx.conf" /etc/nginx/sites-available/awaqwq233-heartbeat
if [[ -f "$backup/snippet.conf" ]]; then
    cp -p "$backup/snippet.conf" /etc/nginx/snippets/awa-site-platform.conf
else
    rm -f -- /etc/nginx/snippets/awa-site-platform.conf
fi
if [[ -f "$backup/auth-unit.service" ]]; then
    cp -p "$backup/auth-unit.service" /etc/systemd/system/awa-site-auth.service
else
    systemctl disable awa-site-auth || true
    rm -f -- /etc/systemd/system/awa-site-auth.service
fi
if [[ -f "$backup/unit.service" ]]; then
    cp -p "$backup/unit.service" /etc/systemd/system/awa-site-admin.service
else
    systemctl disable awa-site-admin || true
    rm -f -- /etc/systemd/system/awa-site-admin.service
fi
previous="$(cat "$backup/previous-release")"
if [[ -n "$previous" && "$previous" == /srv/awa-site-admin/releases/* && -d "$previous" ]]; then
    ln -sfn "$previous" /srv/awa-site-admin/current
elif [[ -z "$previous" ]]; then
    rm -f -- /srv/awa-site-admin/current
fi
previous="$(cat "$backup/previous-auth-release")"
if [[ -n "$previous" && "$previous" == /srv/awa-site-auth/releases/* && -d "$previous" ]]; then ln -sfn "$previous" /srv/awa-site-auth/current; elif [[ -z "$previous" ]]; then rm -f -- /srv/awa-site-auth/current; fi
systemctl daemon-reload
if [[ -f "$backup/previous-active" ]] && grep -qx active "$backup/previous-active"; then systemctl start awa-site-admin; fi
if [[ -f "$backup/previous-auth-active" ]] && grep -qx active "$backup/previous-auth-active"; then systemctl start awa-site-auth; fi
if [[ -f "$backup/unit.service" ]] && ! grep -qx enabled "$backup/previous-enabled"; then systemctl disable awa-site-admin || true; fi
if [[ -f "$backup/auth-unit.service" ]] && ! grep -qx enabled "$backup/previous-auth-enabled"; then systemctl disable awa-site-auth || true; fi
nginx -t
systemctl reload nginx
echo "Restored the previous nginx configuration and admin release from $backup."
