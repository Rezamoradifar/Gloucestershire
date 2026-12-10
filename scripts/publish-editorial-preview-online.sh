#!/usr/bin/env bash
# Publish only the already-installed, explicitly labelled Global testnet preview.
# Read-only verified V7 and V10 views. Never install deployment proofs, enable wallet writes,
# change API/Nginx/SSL, access signing keys or modify a ledger.
set -Eeuo pipefail
umask 077
export TZ=UTC

fail() { echo "$1" >&2; exit 1; }
[[ $(id -u) == 0 && $# == 1 && $1 =~ ^[0-9a-f]{40}$ ]] || fail EDITORIAL_ROOT_AND_REVISION_REQUIRED
REV=$1
SOURCE=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
DOMAIN=globaldroptrade.online
ROOT=/var/www/globaldroptrade-status
[[ $(git -C "$SOURCE" rev-parse HEAD) == "$REV" ]] || fail EDITORIAL_SOURCE_MISMATCH
git -C "$SOURCE" diff --quiet HEAD -- || fail EDITORIAL_SOURCE_MODIFIED
[[ -d $ROOT && ! -L $ROOT && $(realpath -- "$ROOT") == "$ROOT" && $(stat -c %u -- "$ROOT") == 0 ]] || fail EDITORIAL_SITE_ROOT_INVALID
[[ -z $(find "$ROOT" -type l -print -quit) ]] || fail EDITORIAL_EXISTING_SYMLINKS
preview_marker() {
  grep -Eq 'Application restoration in progress\.|Testnet preview - Contract and member data not restored\. No deposits\.|Editorial preview \| BNB Testnet \| Financial services not restored\. No deposits\.' "$1"
}
preview_marker "$ROOT/index.html" || fail EDITORIAL_EXISTING_SITE_PRESERVED_NOT_A_PREVIEW
if [[ -e "$ROOT/server-policy-test/index.html" ]]; then
  preview_marker "$ROOT/server-policy-test/index.html" || fail EDITORIAL_EXISTING_V10_PRESERVED
fi
exec 9>/run/lock/global-editorial-preview-online.lock
flock -n 9 || fail EDITORIAL_ANOTHER_INSTALL_ACTIVE
nginx -t
HTTPS=(curl -fsS --noproxy '*' --max-time 25 --resolve "$DOMAIN:443:127.0.0.1")
WORK=$(mktemp -d /opt/global-editorial-compact.XXXXXXXX)
STAGE=''
cleanup() {
  if [[ -n $STAGE && -d $STAGE ]]; then rm -rf --one-file-system -- "$STAGE"; fi
  rm -rf --one-file-system -- "$WORK"
}
trap cleanup EXIT
"${HTTPS[@]}" "https://$DOMAIN/" -o "$WORK/old.html"
cmp -s "$WORK/old.html" "$ROOT/index.html" || fail EDITORIAL_NGINX_ROOT_MISMATCH

case $(uname -m) in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) fail EDITORIAL_ARCH_UNSUPPORTED ;; esac
RUNTIME="/opt/globaldroptrade-node/node-v22.23.3-linux-$arch/bin"
[[ -x $RUNTIME/node && -x $RUNTIME/npm ]] || fail EDITORIAL_NODE_RUNTIME_MISSING
export PATH="$RUNTIME:/usr/sbin:/usr/bin:/sbin:/bin"
git -c core.hooksPath=/dev/null clone --quiet --no-hardlinks --no-checkout -- "$SOURCE" "$WORK/source"
git -C "$WORK/source" -c core.hooksPath=/dev/null checkout --quiet --detach "$REV"
[[ $(git -C "$WORK/source" rev-parse HEAD) == "$REV" ]] || fail EDITORIAL_BUILD_SOURCE_MISMATCH
mkdir "$WORK/home"
chown -R nobody:nogroup "$WORK"
run() { runuser -u nobody -- env -i HOME="$WORK/home" PATH="$PATH" TZ=UTC "$@"; }
cd "$WORK/source"
echo EDITORIAL_INSTALL_LOCKED_DEPENDENCIES
run npm ci --include=dev --ignore-scripts --no-audit --no-fund
run npm ci --prefix website --include=dev --ignore-scripts --no-audit --no-fund
echo EDITORIAL_SECURITY_AUDITS
run npm audit --omit=dev
run npm audit --prefix website --omit=dev
echo EDITORIAL_FRONTEND_TESTS
run npm test --prefix website -- --maxWorkers=2

# The public identities were independently recovered; recheck both deployments
# at a common confirmed block on two RPCs before embedding read-only parameters.
verify_profile() {
  local name=$1 vault=$2 tx=$3 version=$4
  run node scripts/audit-v10-recovery-readonly.mjs "$vault" --tx "$tx" --limit 1 > "$WORK/$name.json"
  python3 - "$WORK/$name.json" "$vault" "$tx" "$version" > "$WORK/$name.env" <<'PY'
import json,re,sys
r=json.load(open(sys.argv[1]))
p=r.get('proofCandidate') or {}
assert r['status']=='PUBLIC_TESTNET_RELEASE_VERIFIED_READ_ONLY'
assert r['chainId']==97 and r['inventory']['version']==int(sys.argv[4])
assert p['vault'].lower()==sys.argv[2].lower() and p['deploymentTx'].lower()==sys.argv[3].lower()
assert r['transactionSent'] is False and r['proofInstalled'] is False
for var,key,width in (
 ('VITE_V3_CONTRACT_ADDRESS','vault',40),('VITE_V3_RUNTIME_HASH','vaultRuntimeHash',64),
 ('VITE_V3_DEPLOYMENT_TX','deploymentTx',64),('VITE_V3_UNIFIED_BOOK','book',40),
 ('VITE_V3_UNIFIED_BOOK_HASH','bookRuntimeHash',64),('VITE_V3_UNIFIED_NETWORK','network',40),
 ('VITE_V3_UNIFIED_NETWORK_HASH','networkRuntimeHash',64)):
    val=p[key]
    assert re.fullmatch('0x[0-9a-fA-F]{'+str(width)+'}',val)
    print(var+'='+val)
PY
  echo "EDITORIAL_VERIFIED_PROFILE=$name"
}
verify_profile portfolio 0x156a308187b1Aa5897b82d617E583AD4687c8c09 0x6f7f5b5525e065c51a02e3e06bce7eecfdd3a1ab417c63384ff09b342bc7e997 7
verify_profile server-policy 0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7 0x79d83b28fc505c65c4a38b891b7ecb70f289f8113fe95a64684700ecdb10216d 10

build() {
  local landing=$1 profile=$2 primary=$3
  local -a proof_env
  mapfile -t proof_env < "$WORK/$profile.env"
  [[ ${#proof_env[@]} == 7 ]] || fail EDITORIAL_PUBLIC_IDENTITY_INVALID
  run env "${proof_env[@]}" VITE_CHAIN_ID=97 VITE_V3_PRIMARY_DASHBOARD=verified-testnet \
    VITE_V3_HOURLY_TEST=isolated-1h VITE_V3_LANDING_AT_ROOT="$landing" \
    VITE_V3_UNIFIED_MODE="$profile-testnet" VITE_V3_UNIFIED_PRIMARY="$primary" \
    VITE_V3_UNIFIED_WALLET_ACTIONS=disabled VITE_WALLETCONNECT_PROJECT_ID= \
    VITE_V3_SOURCE_SHA="$REV" npm run build --prefix website
  [[ -s website/dist/index.html && -z $(find website/dist -type l -print -quit) ]] || fail EDITORIAL_BUILD_INVALID
  grep -Fq 'black-editorial-compact' website/dist/index.html || fail EDITORIAL_BUILD_EDITION_MISSING
  grep -Fq "$REV" website/dist/index.html || fail EDITORIAL_BUILD_REVISION_MISSING
}
# Preserve previously served static files, including content-addressed assets.
# Normalize permissions only for newly generated public build files.
STAGE=$(mktemp -d /var/www/.global-editorial-compact.XXXXXXXX)
cp -a "$ROOT/." "$STAGE/"
copy_build() {
  local dest=$1
  mkdir -p "$dest"
  chown -R root:root website/dist
  chmod -R u=rwX,go=rX website/dist
  cp -a website/dist/. "$dest/"
  # Permit the unprivileged builder to replace its own previous output.
  chown -R nobody:nogroup website/dist
}
echo EDITORIAL_BUILD_LANDING
build true portfolio portfolio-testnet
copy_build "$STAGE"
echo EDITORIAL_BUILD_V10
build false server-policy ''
copy_build "$STAGE/server-policy-test"
python3 - "$STAGE" "$REV" <<'PY'
from pathlib import Path
from html.parser import HTMLParser
import sys
root, rev = Path(sys.argv[1]), sys.argv[2]
class Meta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.values = {}
    def handle_starttag(self, tag, attrs):
        if tag == 'meta':
            item = dict(attrs)
            if 'name' in item:
                self.values[item['name']] = item.get('content')
banner = '<div role="status" style="background:#080808;color:#83aaff;padding:10px;text-align:center;font:13px Arial;border-bottom:1px solid #1754e8">Editorial preview | BNB Testnet | Financial services not restored. No deposits. Read-only contract views. QR temporarily unavailable. <a style="color:#c3d7ff" href="/#dashboard">V7 accounts</a> | <a style="color:#c3d7ff" href="/server-policy-test/">V10 preview</a> | <a style="color:#c3d7ff" href="/">Home</a></div>'
for p in (root/'index.html', root/'server-policy-test/index.html'):
    html = p.read_text()
    m = Meta()
    m.feed(html)
    if m.values.get('global-ui-edition') != 'black-editorial-compact' or m.values.get('global-source-revision') != rev or '<body>' not in html:
        sys.exit('EDITORIAL_HTML_IDENTITY_INVALID')
    p.write_text(html.replace('<body>', '<body>'+banner, 1))
PY
chmod 755 "$STAGE"

verify() {
  local route=$1 target=$2 received="$WORK/check.html"
  "${HTTPS[@]}" "https://$DOMAIN$route" -o "$received" &&
  cmp -s "$received" "$target" &&
  grep -Fq "$REV" "$received" &&
  grep -Fq 'black-editorial-compact' "$received"
}

# Recheck the existing preview before replacing the directory.
"${HTTPS[@]}" "https://$DOMAIN/" -o "$WORK/current.html"
cmp -s "$WORK/current.html" "$ROOT/index.html" || fail EDITORIAL_ORIGIN_CHANGED
cmp -s "$WORK/old.html" "$ROOT/index.html" || fail EDITORIAL_SITE_CHANGED_DURING_BUILD
preview_marker "$ROOT/index.html" || fail EDITORIAL_EXISTING_SITE_PRESERVED
BACKUP=$(mktemp -d /var/www/.global-preview-backup.XXXXXXXX)
rmdir "$BACKUP"
mv -T "$ROOT" "$BACKUP"
if ! mv -T "$STAGE" "$ROOT"; then
  mv -T "$BACKUP" "$ROOT"
  fail EDITORIAL_PUBLISH_FAILED
fi
if ! verify / "$ROOT/index.html" || ! verify /server-policy-test/ "$ROOT/server-policy-test/index.html"; then
  mv -T "$ROOT" "$STAGE"
  mv -T "$BACKUP" "$ROOT"
  fail EDITORIAL_ROLLBACK
fi
chmod 700 "$BACKUP"
echo GLOBAL_EDITORIAL_COMPACT_PUBLISHED
echo "REVISION=$REV"
echo "BACKUP=$BACKUP"
echo "https://$DOMAIN/"
echo "https://$DOMAIN/server-policy-test/"
