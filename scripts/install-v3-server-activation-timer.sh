#!/usr/bin/env bash
# Install only the scheduler for the isolated V9 activation operator.
set -Eeuo pipefail
umask 077
sha=${1:-}
digest=${2:-}
[[ $# == 2 && $sha =~ ^[0-9a-f]{40}$ && $digest =~ ^[0-9a-f]{64}$ ]]
[[ $(id -u) == 0 && $(hostname -s) == vps-luna-2585 ]]
case $(uname -m) in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) exit 1 ;; esac
node=/opt/globaldroptrade-node/node-v22.23.3-linux-$arch/bin/node
release=/opt/global-v3-server-activation-worker/$sha
state=/var/lib/globaldroptrade/v3-server-activation-testnet
unit=global-v3-server-activator-testnet
rpc=https://bsc-testnet-dataseed.bnbchain.org
[[ -x $node && -d $state && $(realpath -- "$state") == "$state" && $(stat -c '%u:%a' "$state") == 0:700 ]]
[[ -d $release && $(realpath -- "$release") == "$release" && $(stat -c %u "$release") == 0 &&
   $((8#$(stat -c %a "$release") & 0022)) == 0 && $(cat "$release/.release") == "$sha" ]]
exec 9>"$state/activation-install.lock"
flock -n 9
cd "$release"
# Checks deployment identity, role and the private approval file without signing.
"$node" scripts/run-v3-server-activation.mjs --check "$rpc" "$digest"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cat > "$work/$unit.service" <<UNIT
[Unit]
Description=Global V9 isolated BNB Testnet account activation
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
WorkingDirectory=$release
ExecStart=$node $release/scripts/run-v3-server-activation.mjs --apply $rpc $digest
TimeoutStartSec=90s
UMask=0077
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$state
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
CapabilityBoundingSet=
UNIT
cat > "$work/$unit.timer" <<UNIT
[Unit]
Description=Schedule Global V9 BNB Testnet server approvals

[Timer]
OnBootSec=20s
OnUnitInactiveSec=20s
AccuracySec=1s
Unit=$unit.service

[Install]
WantedBy=timers.target
UNIT
systemd-analyze verify "$work/$unit.service" "$work/$unit.timer"
for ext in service timer; do
  target="/etc/systemd/system/$unit.$ext"
  [[ ! -L $target && ( ! -e $target || -f $target ) ]]
  temp=$(mktemp "/etc/systemd/system/.$unit.XXXXXXXX")
  install -m 0644 "$work/$unit.$ext" "$temp"
  mv -T -- "$temp" "$target"
done
systemctl daemon-reload
systemctl start "$unit.service"
systemctl enable --now "$unit.timer"
systemctl is-active --quiet "$unit.timer"
echo UNIFIED_SERVER_ACTIVITY_TIMER_ACTIVE
