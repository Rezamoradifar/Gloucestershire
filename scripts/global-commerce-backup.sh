#!/usr/bin/env bash
# Local recovery snapshots; do not include key or credential stores.
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $(id -u) == 0 ]] || { echo ROOT_REQUIRED; exit 1; }
DEST=/var/backups/global-commerce
install -d -m 700 -o root -g root "$DEST"
[[ ! -L $DEST && $(stat -c %u "$DEST") == 0 ]] || exit 1
exec 8>/run/lock/global-editorial-preview-online.lock
flock -s -w 30 8 || exit 1
exec 9>/run/lock/global-commerce-backup.lock
flock -n 9 || exit 1
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
[[ ! -e $DEST/global-$STAMP.tar.gz && ! -e $DEST/global-$STAMP.sha256 ]] || { echo BACKUP_TIMESTAMP_EXISTS >&2; exit 1; }
TMP=$(mktemp -d "$DEST/.snapshot.XXXXXXXX")
trap 'rm -rf -- "$TMP"' EXIT
paths=(var/www/globaldroptrade-status opt/globaldroptrade-recovery-api opt/global-commerce-tools etc/nginx/sites-available/globaldroptrade.online etc/systemd/system/global-recovery-api.service etc/systemd/system/global-commerce-catalog.service etc/systemd/system/global-commerce-backup.service etc/systemd/system/global-commerce-backup.timer)
for path in "${paths[@]}"; do [[ -e /$path && ! -L /$path ]] || { echo "Missing required path $path" >&2; exit 1; }; done
tar -C / -czf "$TMP/global-$STAMP.tar.gz" "${paths[@]}"
tar -tzf "$TMP/global-$STAMP.tar.gz" >/dev/null
(cd "$TMP"; sha256sum "global-$STAMP.tar.gz" > "global-$STAMP.sha256"; sha256sum -c "global-$STAMP.sha256")
mv -n "$TMP/global-$STAMP.tar.gz" "$DEST/"
mv -n "$TMP/global-$STAMP.sha256" "$DEST/"
echo "GLOBAL_BACKUP_VERIFIED $STAMP"
# Retention touches only this script's own strictly named archives.
find "$DEST" -maxdepth 1 -type f -user root -name 'global-????????T??????Z.tar.gz' -mtime +14 -delete
find "$DEST" -maxdepth 1 -type f -user root -name 'global-????????T??????Z.sha256' -mtime +14 -delete
