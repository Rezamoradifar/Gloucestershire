#!/usr/bin/env bash
# Download one pinned release into a fresh checkout on the testnet host.
set -Eeuo pipefail
umask 077

apply_checkout() {
  local stage=$1 sha=$2 checkout fetched
  shift 2
  checkout="$stage/release"
  export GIT_TERMINAL_PROMPT=0
  git -c core.hooksPath=/dev/null init --quiet -- "$checkout"
  git -C "$checkout" -c core.hooksPath=/dev/null fetch --quiet --no-tags --depth=1 \
    https://github.com/Rezamoradifar/Gloucestershire.git "$sha"
  fetched=$(git -C "$checkout" rev-parse --verify 'FETCH_HEAD^{commit}')
  if [[ $fetched != "$sha" ]]; then
    echo UNIFIED_START_FETCHED_SHA_MISMATCH >&2
    exit 1
  fi
  git -C "$checkout" -c core.hooksPath=/dev/null checkout --quiet --detach "$sha"
  cd -- "$checkout"
  bash scripts/apply-v3-unified-testnet.sh "$sha" "$@"
}

install_from_github() (
  local parent=$1 sha=$2 stage='' image='' inodes kib bootstrap tool private=0 host_inodes=1502
  shift 2
  trap '[[ -z $image ]] || rm -f -- "$image"; [[ -z $stage ]] || rm -rf --one-file-system -- "$stage"' EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  if [[ ${1:-} == --server-policy ]]; then
    inodes=$(df -Pi -- "$parent" | awk 'NR==2 {print $4}')
    [[ $inodes =~ ^[0-9]+$ ]] || { echo UNIFIED_FILESYSTEM_USAGE_UNAVAILABLE >&2; exit 1; }
    if (( inodes < 95000 )); then
      kib=$(df -Pk -- "$parent" | awk 'NR==2 {print $4}')
      [[ $kib =~ ^[0-9]+$ ]] || { echo UNIFIED_FILESYSTEM_USAGE_UNAVAILABLE >&2; exit 1; }
      # The private build consumes two host entries. A dashboard-only resume
      # stages one static copy and does not allocate worker, API or state files.
      if [[ ${2:-} == --resume-site ]]; then host_inodes=1026; fi
      if (( inodes < host_inodes || kib < 4194304 )); then
        printf 'UNIFIED_INSUFFICIENT_CAPACITY path=%s free_inodes=%s required_inodes=%s free_KiB=%s required_KiB=4194304\n' \
          "$parent" "$inodes" "$host_inodes" "$kib" >&2
        exit 1
      fi
      for tool in fallocate mkfs.ext4 unshare mount; do
        command -v "$tool" >/dev/null || { echo "UNIFIED_REQUIRED_COMMAND_MISSING_$tool" >&2; exit 1; }
      done
      bootstrap=$(realpath -e -- "${BASH_SOURCE[0]}")
      private=1
    fi
  fi

  stage=$(mktemp -d -- "$parent/global-v3-unified-run.XXXXXXXX")
  if (( private )); then
    # Leave only the mountpoint and image on the host. Fetch into the private filesystem.
    image=$(mktemp -- "$parent/global-v3-unified-image.XXXXXXXX")
    fallocate -l 3G -- "$image"
    mkfs.ext4 -q -F -m 0 -N 131072 -E nodiscard "$image"
    echo UNIFIED_USING_PRIVATE_INODE_WORKSPACE_BEFORE_CHECKOUT
    unshare --mount --propagation private --fork --kill-child -- bash -ceu '
      stage=$1 image=$2 bootstrap=$3; shift 3
      mount -t ext4 -o loop,nodev,nosuid "$image" "$stage"
      chmod 0700 -- "$stage"
      source "$bootstrap"
      apply_checkout "$stage" "$@"
    ' bash "$stage" "$image" "$bootstrap" "$sha" "$@"
  else
    apply_checkout "$stage" "$sha" "$@"
  fi
)

main() {
  if [[ ! ${1:-} =~ ^[0-9a-f]{40}$ ]]; then
    echo UNIFIED_START_EXPECTED_PINNED_SHA >&2
    return 1
  fi
  case "$#:${2:-}:${3:-}" in
    2:--plan-portfolio:|3:--plan-portfolio:--deploy-testnet|2:--server-activation:|3:--server-activation:--deploy-testnet|2:--server-policy:|3:--server-policy:--deploy-testnet|3:--server-policy:--resume-site) ;;
    3:--account-reinvest:--primary-with-commerce|3:--portfolio:--primary-with-commerce|3:--portfolio:--primary-site-only) ;;
    1::|2:--single-capital:|3:--single-capital:--deploy-testnet|3:--single-capital:--primary|2:--daily-capital:|3:--daily-capital:--deploy-testnet|2:--referral-profit:|3:--referral-profit:--deploy-testnet|3:--referral-profit:--primary|2:--manual-reinvest:|3:--manual-reinvest:--deploy-testnet|3:--manual-reinvest:--primary|2:--upline-rates:|3:--upline-rates:--deploy-testnet|3:--upline-rates:--primary|2:--account-reinvest:|3:--account-reinvest:--deploy-testnet|3:--account-reinvest:--primary|2:--portfolio:|3:--portfolio:--deploy-testnet|3:--portfolio:--primary) ;;
    *) echo UNIFIED_START_INVALID_PROFILE >&2; return 1 ;;
  esac
  if [[ $(id -u) != 0 || $(hostname -s) != vps-luna-2585 ]]; then
    echo UNIFIED_START_WRONG_SERVER >&2
    return 1
  fi
  install_from_github /opt "$@"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then main "$@"; fi
