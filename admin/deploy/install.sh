#!/usr/bin/env bash
set -euo pipefail

# Package layout: publish/, auth-publish/, auth-config/ and deploy/.
package_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
mode="${1:---preflight}"
nginx_config=/etc/nginx/sites-available/awaqwq233-heartbeat
snippet=/etc/nginx/snippets/awa-site-platform.conf
unit=/etc/systemd/system/awa-site-admin.service
auth_unit=/etc/systemd/system/awa-site-auth.service
release_root=/srv/awa-site-admin
auth_release_root=/srv/awa-site-auth
backup_root=/var/backups/awa-site-platform

if [[ "$EUID" != 0 ]]; then echo 'Run with sudo.' >&2; exit 1; fi
if [[ "$mode" != --preflight && "$mode" != --apply ]]; then echo 'Usage: install.sh --preflight|--apply' >&2; exit 1; fi
test -f "$nginx_config"
test -f "$package_dir/publish/SiteAdmin.dll"
test -f "$package_dir/auth-publish/IdentityServer.dll"
test -x /usr/bin/dotnet
/usr/bin/dotnet --list-runtimes | grep -q 'Microsoft.AspNetCore.App 10\.'
systemctl is-active --quiet heartbeat
systemctl is-active --quiet nginx
systemctl is-active --quiet jishi-api
systemctl is-active --quiet jishi-web
nginx -t
python3 "$package_dir/deploy/patch-nginx.py" "$nginx_config" "$package_dir/deploy/nginx.candidate"
for env_file in /etc/awa-site-admin.env /etc/awa-site-auth.env; do
    test -f "$env_file" || { echo "Missing $env_file; fill the GitHub App configuration first." >&2; exit 1; }
    grep -Eq '^GitHub__ClientId=.+$' "$env_file"
    grep -Eq '^GitHub__ClientSecret=.+$' "$env_file"
    test "$(stat -c %a "$env_file")" = 600 || { echo "$env_file must have mode 600." >&2; exit 1; }
done
grep -Eq '^Mail__Username=.+@qq\.com$' /etc/awa-site-auth.env
grep -Eq '^Mail__AuthorizationCode=.+$' /etc/awa-site-auth.env
test -f /etc/awa-site-auth-clients.json
test "$(stat -c %a /etc/awa-site-auth-clients.json)" = 600
runuser -u awaqwq233 -- test -r /etc/awa-site-auth-clients.json
python3 -m json.tool /etc/awa-site-auth-clients.json > /dev/null
if ss -lnt '( sport = :5090 )' | grep -q LISTEN && ! systemctl is-active --quiet awa-site-admin; then
    echo 'Port 5090 is occupied by a different service.' >&2; exit 1
fi
if ss -lnt '( sport = :5092 )' | grep -q LISTEN && ! systemctl is-active --quiet awa-site-auth; then
    echo 'Port 5092 is occupied by a different service.' >&2; exit 1
fi
echo 'Preflight passed: runtime, existing services, nginx, preserved routes, OAuth/QQ mail configuration and ports.'
if [[ "$mode" == --preflight ]]; then exit 0; fi

stamp="$(date -u +%Y%m%d-%H%M%S)"
backup="$backup_root/$stamp"
release="$release_root/releases/$stamp"
auth_release="$auth_release_root/releases/$stamp"
install -d -m 700 "$backup"
cp -p "$nginx_config" "$backup/nginx.conf"
[[ ! -f "$snippet" ]] || cp -p "$snippet" "$backup/snippet.conf"
[[ ! -f "$unit" ]] || cp -p "$unit" "$backup/unit.service"
[[ ! -f "$auth_unit" ]] || cp -p "$auth_unit" "$backup/auth-unit.service"
readlink -e "$release_root/current" > "$backup/previous-release" || true
readlink -e "$auth_release_root/current" > "$backup/previous-auth-release" || true
systemctl is-enabled awa-site-admin > "$backup/previous-enabled" 2>/dev/null || true
systemctl is-enabled awa-site-auth > "$backup/previous-auth-enabled" 2>/dev/null || true
systemctl is-active awa-site-admin > "$backup/previous-active" 2>/dev/null || true
systemctl is-active awa-site-auth > "$backup/previous-auth-active" 2>/dev/null || true

rollback() {
    systemctl stop awa-site-admin || true
    systemctl stop awa-site-auth || true
    cp -p "$backup/nginx.conf" "$nginx_config"
    if [[ -f "$backup/snippet.conf" ]]; then cp -p "$backup/snippet.conf" "$snippet"; else rm -f -- "$snippet"; fi
    if [[ -f "$backup/unit.service" ]]; then cp -p "$backup/unit.service" "$unit"; else systemctl disable awa-site-admin || true; rm -f -- "$unit"; fi
    if [[ -f "$backup/auth-unit.service" ]]; then cp -p "$backup/auth-unit.service" "$auth_unit"; else systemctl disable awa-site-auth || true; rm -f -- "$auth_unit"; fi
    local previous
    previous="$(cat "$backup/previous-release")"
    if [[ -n "$previous" && "$previous" == "$release_root/releases/"* && -d "$previous" ]]; then
        ln -sfn "$previous" "$release_root/current"
    elif [[ -z "$previous" ]]; then
        rm -f -- "$release_root/current"
    fi
    previous="$(cat "$backup/previous-auth-release")"
    if [[ -n "$previous" && "$previous" == "$auth_release_root/releases/"* && -d "$previous" ]]; then ln -sfn "$previous" "$auth_release_root/current"; elif [[ -z "$previous" ]]; then rm -f -- "$auth_release_root/current"; fi
    systemctl daemon-reload
    if grep -qx active "$backup/previous-active"; then systemctl start awa-site-admin; fi
    if grep -qx active "$backup/previous-auth-active"; then systemctl start awa-site-auth; fi
    if [[ -f "$backup/unit.service" ]] && ! grep -qx enabled "$backup/previous-enabled"; then systemctl disable awa-site-admin || true; fi
    if [[ -f "$backup/auth-unit.service" ]] && ! grep -qx enabled "$backup/previous-auth-enabled"; then systemctl disable awa-site-auth || true; fi
    nginx -t && systemctl reload nginx
    echo "Rolled back. Backup retained at $backup" >&2
}
trap rollback ERR
echo "Backup: $backup"
echo "Rollback: sudo bash $package_dir/deploy/rollback.sh $stamp"
install -d -m 755 "$release" "$auth_release"
cp -a "$package_dir/publish/." "$release/"
cp -a "$package_dir/auth-publish/." "$auth_release/"
for target_release in "$release" "$auth_release"; do
    chown -R root:root "$target_release"
    find "$target_release" -type d -exec chmod 755 {} +
    find "$target_release" -type f -exec chmod 644 {} +
done
ln -sfn "$release" "$release_root/current.new"
mv -Tf "$release_root/current.new" "$release_root/current"
ln -sfn "$auth_release" "$auth_release_root/current.new"
mv -Tf "$auth_release_root/current.new" "$auth_release_root/current"
install -m 644 "$package_dir/deploy/awa-site-admin.service" "$unit"
install -m 644 "$package_dir/deploy/awa-site-auth.service" "$auth_unit"
install -m 644 "$package_dir/deploy/nginx-locations.conf" "$snippet.new"
mv -f "$snippet.new" "$snippet"
install -m 644 "$package_dir/deploy/nginx.candidate" "$nginx_config.new"
mv -f "$nginx_config.new" "$nginx_config"
nginx -t
systemctl daemon-reload
systemctl enable --now awa-site-admin
systemctl restart awa-site-admin
systemctl enable --now awa-site-auth
systemctl restart awa-site-auth
for attempt in {1..20}; do
    if curl -fsS http://127.0.0.1:5090/admin/health -H 'Host: awaqwq233.com' -H 'X-Forwarded-Proto: https' | grep -q '"githubConfigured":true'; then break; fi
    sleep 1
done
curl -fsS http://127.0.0.1:5090/admin/health -H 'Host: awaqwq233.com' -H 'X-Forwarded-Proto: https' | grep -q '"githubConfigured":true'
for attempt in {1..30}; do
    if curl -fsS http://127.0.0.1:5092/auth/health -H 'Host: awaqwq233.com' -H 'X-Forwarded-Proto: https' | grep -q '"githubConfigured":true'; then break; fi
    sleep 1
done
auth_health="$(curl -fsS http://127.0.0.1:5092/auth/health -H 'Host: awaqwq233.com' -H 'X-Forwarded-Proto: https')"
grep -q '"githubConfigured":true' <<< "$auth_health"
grep -q '"mailConfigured":true' <<< "$auth_health"
systemctl reload nginx
curl -fsS --resolve awaqwq233.com:443:127.0.0.1 https://awaqwq233.com/admin/health | grep -q '"githubConfigured":true'
curl -fsS --resolve awaqwq233.com:443:127.0.0.1 https://awaqwq233.com/auth/health | grep -q '"githubConfigured":true'
curl -fsS --resolve awaqwq233.com:443:127.0.0.1 https://awaqwq233.com/auth/.well-known/openid-configuration | grep -q '"issuer":"https://awaqwq233.com/auth/"'
systemctl is-active --quiet heartbeat
systemctl is-active --quiet jishi-api
systemctl is-active --quiet jishi-web
trap - ERR
echo "Deployment complete. Backup: $backup"
