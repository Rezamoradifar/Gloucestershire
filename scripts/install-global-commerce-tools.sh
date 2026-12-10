#!/usr/bin/env bash
# Deploy the separate commercial tools, not financial operations.
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $(id -u) == 0 && $# == 2 && $2 =~ ^[0-9a-f]{64}$ ]] || { echo ROOT_AND_PACKAGE_SHA_REQUIRED; exit 1; }
PKG=$1
HASH=$2
DOMAIN=globaldroptrade.online
WEB=/var/www/globaldroptrade-status
SITE=/etc/nginx/sites-available/globaldroptrade.online
DEST=/opt/global-commerce-tools
CONF=/etc/global-commerce
LAB=$WEB/commerce-lab
UNITS=/etc/systemd/system
NODE=/opt/globaldroptrade-node/node-v22.23.3-linux-x64/bin/node
fail(){ echo "$*" >&2; exit 1; }
exec 9>/run/lock/global-editorial-preview-online.lock
flock -n 9 || fail ANOTHER_INSTALL_ACTIVE
[[ -x $NODE && -d $WEB && ! -L $WEB && -f $SITE && ! -L $SITE ]] || fail INVALID_EXISTING_SERVER
[[ $(stat -c %u "$WEB") == 0 && $(stat -c %u "$SITE") == 0 ]] || fail INVALID_EXISTING_OWNERSHIP
grep -Fq 'ai-commerce-emerald' "$WEB/index.html" || fail CURRENT_EDITION_MISMATCH
grep -Fq 'Read-only contract views.' "$WEB/index.html" || fail NOT_A_TESTNET_PREVIEW
for p in "$DEST" "$CONF" "$LAB" "$UNITS/global-commerce-catalog.service" "$UNITS/global-commerce-backup.service" "$UNITS/global-commerce-backup.timer"; do [[ ! -e $p && ! -L $p ]] || fail EXISTING_INSTALL_PRESERVED; done
[[ -z $(ss -H -ltn 'sport = :18766') ]] || fail CATALOG_PORT_IN_USE
nginx -t
HTTPS=(curl -fsS --noproxy '*' --max-time 25 --resolve "$DOMAIN:443:127.0.0.1")
WORK=$(mktemp -d /opt/.global-commerce-install.XXXXXXXX)
BACKUP=$(mktemp -d /root/global-commerce-install.XXXXXXXX)
DONE=0; CHANGED=0; DEST_ADDED=0; CONF_ADDED=0; LAB_ADDED=0; UNITS_ADDED=0
cleanup(){
 rc=$?; trap - EXIT; set +e
 if [[ $DONE == 0 ]]; then
  if [[ $CHANGED == 1 ]]; then install -m 644 "$BACKUP/nginx.conf" "$SITE"; nginx -t && systemctl reload nginx; fi
  if [[ $UNITS_ADDED == 1 ]]; then systemctl disable --now global-commerce-backup.timer global-commerce-catalog.service; systemctl stop global-commerce-backup.service; rm -f "$UNITS/global-commerce-catalog.service" "$UNITS/global-commerce-backup.service" "$UNITS/global-commerce-backup.timer"; systemctl daemon-reload; fi
  if [[ $LAB_ADDED == 1 ]]; then rm -rf --one-file-system -- "$LAB"; fi
  if [[ $CONF_ADDED == 1 ]]; then mv -T "$CONF" "$WORK/failed-config"; fi
  if [[ $DEST_ADDED == 1 ]]; then mv -T "$DEST" "$WORK/failed-runtime"; fi
  echo GLOBAL_COMMERCE_INSTALL_ROLLBACK >&2; echo "DIAGNOSTICS=$WORK" >&2
 else rm -rf --one-file-system -- "$WORK"; fi
 exit "$rc"
}
trap cleanup EXIT
cp -p "$SITE" "$BACKUP/nginx.conf"
health(){
 "${HTTPS[@]}" "https://$DOMAIN/api/health" -o "$WORK/health.json" &&
 python3 -c 'import json,sys; v=json.load(open(sys.argv[1])); assert v["status"]=="ok" and v["chainId"]==97 and v["financialWrites"] is False and sorted(c["version"] for c in v["contracts"])==[7,10]' "$WORK/health.json"
}
health || fail EXISTING_API_NOT_HEALTHY
"${HTTPS[@]}" "https://$DOMAIN/" -o "$WORK/old.html"
cmp -s "$WORK/old.html" "$WEB/index.html" || fail ORIGIN_MISMATCH
install -m 600 "$PKG" "$WORK/release.tar.gz"
printf '%s  %s\n' "$HASH" "$WORK/release.tar.gz" | sha256sum -c -
python3 - "$WORK/release.tar.gz" <<'PY'
import pathlib,sys,tarfile
with tarfile.open(sys.argv[1]) as t:
    entries=t.getmembers()
    assert len(entries)<20000
    assert sum(m.size for m in entries if m.isfile())<160*1024*1024
    for m in entries:
        p=pathlib.PurePosixPath(m.name)
        assert not p.is_absolute() and '..' not in p.parts
        assert m.isfile() or m.isdir()
PY
mkdir "$WORK/runtime"
tar --no-same-owner --no-same-permissions -xzf "$WORK/release.tar.gz" -C "$WORK/runtime"
for p in server/commerce-catalog-only.mjs server/marketplace.mjs server/commerce-ai-review.mjs server/commerce-ebay.mjs scripts/commerce-ops.mjs scripts/global-commerce-backup.sh website/public/commerce-lab/index.html website/public/commerce-lab/lab.mjs website/public/commerce-lab/lab.css website/public/commerce-lab/commerce-core.mjs; do test -f "$WORK/runtime/$p"; done
chown -R root:root "$WORK/runtime"
chmod -R u=rwX,go=rX "$WORK/runtime"
chmod 755 "$WORK/runtime/scripts/global-commerce-backup.sh"
mv -T "$WORK/runtime" "$DEST"
DEST_ADDED=1
install -d -m 700 -o root -g root "$CONF"
CONF_ADDED=1
cat > "$CONF/catalog.env" <<'ENV'
GLOBAL_PUBLIC_CATALOG=0
MARKETPLACE_DAILY_LIMIT=100
# Authorized retailer credentials only; never paste credentials into chat.
# AMAZON_CLIENT_ID=
# AMAZON_CLIENT_SECRET=
# AMAZON_PARTNER_TAG=
# EBAY_CLIENT_ID=
# EBAY_CLIENT_SECRET=
ENV
cat > "$CONF/operator.env" <<'ENV'
# Private operator environment; never served over HTTP.
# OPENAI_API_KEY=
# GLOBAL_COMMERCE_AI_MODEL=
# EBAY_SELLER_CLIENT_ID=
# EBAY_SELLER_CLIENT_SECRET=
# EBAY_SELLER_REFRESH_TOKEN=
# EBAY_SELLER_RECONCILIATION_FILE=
# GLOBAL_OPS_TELEGRAM_TOKEN=
# GLOBAL_OPS_TELEGRAM_CHAT_ID=
ENV
chmod 600 "$CONF/catalog.env" "$CONF/operator.env"
mkdir "$WORK/lab"
cp -a "$DEST/website/public/commerce-lab/." "$WORK/lab/"
chmod -R u=rwX,go=rX "$WORK/lab"
mv -T "$WORK/lab" "$LAB"
LAB_ADDED=1
cat > "$WORK/catalog.service" <<'UNIT'
[Unit]
Description=Global Commerce read-only catalog
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
DynamicUser=yes
WorkingDirectory=/opt/global-commerce-tools
ExecStart=/opt/globaldroptrade-node/node-v22.23.3-linux-x64/bin/node /opt/global-commerce-tools/server/commerce-catalog-only.mjs
Environment=PORT=18766
Environment=TZ=UTC
EnvironmentFile=/etc/global-commerce/catalog.env
Restart=on-failure
RestartSec=5
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
CapabilityBoundingSet=
AmbientCapabilities=
UMask=0077
MemoryMax=256M
TasksMax=32
[Install]
WantedBy=multi-user.target
UNIT
cat > "$WORK/backup.service" <<'UNIT'
[Unit]
Description=Global local recovery snapshot (no credential stores)
[Service]
Type=oneshot
ExecStart=/bin/bash /opt/global-commerce-tools/scripts/global-commerce-backup.sh
NoNewPrivileges=yes
PrivateTmp=yes
PrivateNetwork=yes
ProtectHome=yes
ProtectSystem=strict
ReadWritePaths=/var/backups/global-commerce /run/lock
UMask=0077
UNIT
cat > "$WORK/backup.timer" <<'UNIT'
[Unit]
Description=Daily Global recovery snapshot
[Timer]
OnCalendar=*-*-* 03:15:00 UTC
Persistent=true
RandomizedDelaySec=300
[Install]
WantedBy=timers.target
UNIT
install -d -m 700 -o root -g root /var/backups/global-commerce
UNITS_ADDED=1
install -m 644 "$WORK/catalog.service" "$UNITS/global-commerce-catalog.service"
install -m 644 "$WORK/backup.service" "$UNITS/global-commerce-backup.service"
install -m 644 "$WORK/backup.timer" "$UNITS/global-commerce-backup.timer"
systemctl daemon-reload
systemctl enable --now global-commerce-catalog.service
READY=0
for n in 1 2 3 4 5; do
 if curl -fsS --noproxy '*' --max-time 6 http://127.0.0.1:18766/api/catalog-health -o "$WORK/catalog.json" && python3 -c 'import json,sys; v=json.load(open(sys.argv[1])); assert v["mode"]=="read-only-catalog" and v["amazon"]==v["ebay"]=="not_configured" and v["ordersEnabled"] is False' "$WORK/catalog.json"; then READY=1; break; fi
 sleep 1
done
[[ $READY == 1 ]] || fail LOCAL_CATALOG_NOT_READY
python3 - "$SITE" "$WORK/nginx.conf" <<'PY'
from pathlib import Path
import sys
src,dst=map(Path,sys.argv[1:]);s=src.read_text()
needle='    location ^~ /api/ {'
assert s.count(needle)==1 and 'proxy_pass http://127.0.0.1:18765;' in s
assert 'location = /api/marketplace' not in s and 'location = /api/catalog-health' not in s
block=''
for endpoint in ('marketplace','catalog-health'):
    block+='    location = /api/'+endpoint+' {\n        proxy_pass http://127.0.0.1:18766;\n        proxy_http_version 1.1;\n        proxy_set_header Host $host;\n        proxy_set_header Connection "";\n        proxy_connect_timeout 3s;\n        proxy_read_timeout 15s;\n        client_max_body_size 1k;\n    }\n\n'
dst.write_text(s.replace(needle,block+needle,1))
PY
cmp -s "$SITE" "$BACKUP/nginx.conf" || fail NGINX_CHANGED
install -m 644 "$WORK/nginx.conf" "$SITE"
CHANGED=1
nginx -t
systemctl reload nginx
READY=0
for n in $(seq 1 12); do
 if "${HTTPS[@]}" "https://$DOMAIN/api/catalog-health" -o "$WORK/public-catalog.json" && python3 -c 'import json,sys; v=json.load(open(sys.argv[1])); assert v["mode"]=="read-only-catalog" and v["ordersEnabled"] is False' "$WORK/public-catalog.json"; then READY=1; break; fi
 sleep 2
done
[[ $READY == 1 ]] || fail PUBLIC_CATALOG_NOT_READY
"${HTTPS[@]}" "https://$DOMAIN/api/marketplace?q=sample&provider=all" -o "$WORK/market.json"
python3 -c 'import json,sys; v=json.load(open(sys.argv[1])); assert len(v["providers"])==2 and all(p["status"]=="not_configured" and p["items"]==[] for p in v["providers"]) and v["ordersAvailable"] is False' "$WORK/market.json"
"${HTTPS[@]}" "https://$DOMAIN/commerce-lab/" -o "$WORK/lab.html"
cmp -s "$WORK/lab.html" "$LAB/index.html"
"${HTTPS[@]}" "https://$DOMAIN/" -o "$WORK/new.html"
cmp -s "$WORK/new.html" "$WORK/old.html"
health
systemctl enable --now global-commerce-backup.timer
# Release the publication lock before the initial backup (which shares it).
flock -u 9
systemctl start global-commerce-backup.service
systemctl is-active --quiet global-commerce-backup.timer
DONE=1
echo GLOBAL_COMMERCE_TOOLS_DEPLOYED
echo "https://$DOMAIN/commerce-lab/"
echo "NGINX_BACKUP=$BACKUP/nginx.conf"
