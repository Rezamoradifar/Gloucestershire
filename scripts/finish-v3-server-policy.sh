#!/usr/bin/env bash
# Publish a temporary manager-wallet setup page, then finish the existing V10 install.
set -Eeuo pipefail
umask 077

[[ $# == 1 && $1 =~ ^[0-9a-f]{40}$ && $(id -u) == 0 && $(hostname -s) == vps-luna-2585 ]] || {
  echo V10_KEEPER_SETUP_WRONG_HOST_OR_RELEASE >&2
  exit 1
}
helper_rev=$1
release=ddafd69157d3ec9286b93318c73c0dba1b817837
github=https://raw.githubusercontent.com/Rezamoradifar/Gloucestershire
worker=/opt/global-v3-server-policy-worker/$release
state=/var/lib/globaldroptrade/v3-server-policy-testnet
case $(uname -m) in
  x86_64) arch=x64 ;;
  aarch64|arm64) arch=arm64 ;;
  *) echo V10_KEEPER_SETUP_UNSUPPORTED_ARCH >&2; exit 1 ;;
esac
node=/opt/globaldroptrade-node/node-v22.23.3-linux-$arch/bin/node
[[ -x $node && -d $worker && ! -L $worker && -d $state && ! -L $state &&
   $(realpath -- "$worker") == "$worker" && $(stat -c %u -- "$worker") == 0 &&
   $((8#$(stat -c %a -- "$worker") & 0022)) == 0 && ! -L $worker/.release &&
   $(realpath -- "$state") == "$state" && ! -L $state/keeper-setup.flock &&
   $(stat -c %u:%a -- "$state") == 0:700 && $(cat "$worker/.release") == "$release" ]]
exec 9>"$state/keeper-setup.flock"
flock -n 9 || { echo V10_KEEPER_SETUP_ALREADY_RUNNING >&2; exit 1; }

work=$(mktemp -d /tmp/global-v10-keeper.XXXXXXXX)
stage='' public_page=''
cleanup() {
  if [[ -n $public_page && -n $stage && -e $stage && $public_page -ef $stage ]]; then rm -f -- "$public_page"; fi
  if [[ -n $stage ]]; then rm -f -- "$stage"; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

download() {
  local rev=$1 name=$2 digest=$3 target=$4
  curl -fsSL --retry 2 --connect-timeout 8 --max-time 40 "$github/$rev/scripts/$name" -o "$target"
  printf '%s  %s\n' "$digest" "$target" | sha256sum -c -
}
download "$release" start-v3-unified-release.sh 2f91eb8aaacf226e4641f408a1f8265f67099f4771b2397c3a0b995b76d8db27 "$work/install.sh"
download "$helper_rev" v10-keeper-setup.html d67b9d1390be0590fb921aeef60015cf9ce644933765d61ddd2e9a381363480c "$work/setup.html"

cd "$worker"
# Workers are installed with npm --omit=dev. Import only the read-only verifier.
"$node" --input-type=module - "$state" "$release" <<'JS'
import {closeSync, constants, fstatSync, openSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {verifyUnifiedRelease} from './scripts/verify-v3-unified-release.mjs';
import {SERVER_POLICY_PROFILE, UNIFIED_DEPLOYER} from './scripts/v3-unified-release-pins.mjs';
import {withUnifiedReadRpc} from './scripts/v3-unified-verification-rpc.mjs';

const [state, revision] = process.argv.slice(2);
function readPrivate(name) {
  const fd = openSync(join(state, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.uid !== process.geteuid() || (info.mode & 0o077) !== 0 || info.size < 1 || info.size > 65536) {
      throw Error('V10_KEEPER_SETUP_PRIVATE_STATE_INVALID');
    }
    return readFileSync(fd);
  } finally { closeSync(fd); }
}

try {
  const raw = readPrivate('deployment-proof.json');
  const proof = JSON.parse(raw);
  const ready = JSON.parse(readPrivate('worker-ready.json'));
  const digest = createHash('sha256').update(raw).digest('hex');
  const vault = '0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7';
  if (proof.chainId !== 97 || ready.chainId !== 97 || proof.vault !== vault || ready.vault !== vault ||
      proof.manager !== '0x5bC282A45A8a1d7D9b915f04fC1D4031156d7632' ||
      ready.operator !== '0x56c539aC8b96904723187F71D4c6C5003722eba9' ||
      ready.proofSha256 !== digest || ready.sourceSha !== revision) {
    throw Error('V10_KEEPER_SETUP_TARGET_MISMATCH');
  }
  await withUnifiedReadRpc('https://bsc-testnet-rpc.publicnode.com', 'existing-proof', provider =>
    verifyUnifiedRelease(provider, proof, UNIFIED_DEPLOYER, SERVER_POLICY_PROFILE));
  console.log('V10_KEEPER_SETUP_PROOF_VERIFIED');
} catch (error) {
  const code = error?.message;
  console.error(/^(?:V10_KEEPER_SETUP_|UNIFIED_)[A-Z0-9_]{1,100}$/.test(code)
    ? code : 'V10_KEEPER_SETUP_PROOF_CHECK_FAILED');
  process.exitCode = 1;
}
JS

check_keeper() {
  timeout 45 "$node" --input-type=module <<'JS'
import {Interface, id, toQuantity} from 'ethers';
import {withUnifiedReadRpc} from './scripts/v3-unified-verification-rpc.mjs';

const vault = '0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7';
const keeper = '0x56c539aC8b96904723187F71D4c6C5003722eba9';
const role = new Interface(['function hasRole(bytes32,address) view returns (bool)']);
const data = role.encodeFunctionData('hasRole', [id('EARNINGS_KEEPER_ROLE'), keeper]);
try {
  const ready = await withUnifiedReadRpc('https://bsc-testnet-rpc.publicnode.com', 'existing-proof', async provider => {
    const [chain, head] = await Promise.all([provider.send('eth_chainId', []), provider.send('eth_blockNumber', [])]);
    if (BigInt(chain) !== 97n || BigInt(head) < 146004596n) throw Error('V10_KEEPER_SETUP_INVALID_CHAIN');
    const block = toQuantity(BigInt(head) - 2n);
    const [allowed, balance] = await Promise.all([
      provider.send('eth_call', [{to:vault, data}, block]),
      provider.send('eth_getBalance', [keeper, block])
    ]);
    return role.decodeFunctionResult('hasRole', allowed)[0] && BigInt(balance) >= 1_000_000_000_000_000n;
  });
  if (!ready) process.exitCode = 42;
} catch {
  console.error('V10_KEEPER_SETUP_CHAIN_READ_PENDING');
  process.exitCode = 75;
}
JS
}

if ! check_keeper; then
  origin=https://globaldroptrade.com
  https=(curl -fsS --noproxy '*' --max-time 15 --resolve globaldroptrade.com:443:127.0.0.1)
  "${https[@]}" "$origin/" -o "$work/root.html"
  "${https[@]}" "$origin/server-policy-test/" -o "$work/v10.html"
  nginx -T > "$work/nginx.conf" 2>/dev/null
  site_root=$(python3 scripts/verify-nginx-served-root.py --nginx-config "$work/nginx.conf" --served "$work/root.html")
  [[ -d $site_root && $(realpath -- "$site_root") == "$site_root" && $(stat -c %u -- "$site_root") == 0 &&
     ! -L $site_root/server-policy-test && -f $site_root/server-policy-test/index.html ]]
  cmp -s -- "$site_root/server-policy-test/index.html" "$work/v10.html"

  stage=$(mktemp -- "$site_root/.v10-keeper-setup.XXXXXXXX")
  install -m 0644 "$work/setup.html" "$stage"
  page="v10-keeper-setup-${stage##*.}.html"
  public_page="$site_root/$page"
  ln -- "$stage" "$public_page"
  "${https[@]}" "$origin/$page" -o "$work/served.html"
  cmp -s -- "$work/setup.html" "$work/served.html"
  echo "V10_KEEPER_SETUP_URL=$origin/$page"
  echo 'Open this link inside the manager wallet on your phone. Keep this session open.'
  deadline=$((SECONDS+900))
  while ! check_keeper; do
    if (( SECONDS >= deadline )); then echo V10_KEEPER_SETUP_WAIT_EXPIRED >&2; exit 42; fi
    sleep 15
  done
fi

echo V10_KEEPER_CONFIRMED_FINISHING_INSTALL
bash "$work/install.sh" "$release" --server-policy
