"""Exercise the release sequencing without any wallet, provider, system service or live website."""
from hashlib import sha256
from pathlib import Path
from contextlib import redirect_stderr, redirect_stdout
from importlib import util
from io import StringIO
import os
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4
from types import SimpleNamespace

SOURCE = Path(__file__).resolve().parents[1] / "scripts/apply-v3-unified-testnet.sh"
REVISION = "a" * 40
PROOF = b'{"vault":"isolated"}\n'
DIGEST = sha256(PROOF).hexdigest()
SIGN_RPC = "https://bsc-testnet-dataseed.bnbchain.org"
READ_RPC = "https://bsc-testnet-rpc.publicnode.com"

# Record only arguments to the external deployment/publishing programs. Use the
# actual orchestration, SHA-256 check, existing-proof test and exit handling.
HARNESS = r"""
source "$SOURCE"
if [[ ${SINGLE_CAPITAL:-0} == 1 ]]; then
  profile=(--single-capital)
  route_name=single-capital-test
elif [[ ${REFERRAL_PROFIT:-0} == 1 ]]; then
  profile=(--referral-profit)
  route_name=referral-profit-test
elif [[ ${MANUAL_REINVEST:-0} == 1 ]]; then
  profile=(--manual-reinvest)
  route_name=manual-reinvest-test
elif [[ ${ACCOUNT_REINVEST:-0} == 1 ]]; then
  profile=(--account-reinvest)
  route_name=account-reinvest-test
elif [[ ${UPLINE_RATES:-0} == 1 ]]; then
  profile=(--upline-rates)
  route_name=upline-rates-test
elif [[ -n ${PORTFOLIO_KIND:-} ]]; then
  profile=("--$PORTFOLIO_KIND")
  route_name="$PORTFOLIO_KIND-test"
fi
node() {
  if [[ $1 == --input-type=module && $2 == - ]]; then
    [[ $GLOBAL_V3_SERVER_POLICY_RESUME_SITE == 1 ]] || return 98
    echo "verify-installed-worker ${*:3}" >> "$TRACE"
    return "${RESUME_WORKER_RESULT:-1}"
  fi
  printf '%s\n' "${*:2}" >> "$TRACE"
  case "$2" in
    --install)
      if [[ ${GLOBAL_V3_PRIMARY_SITE_ONLY:-} == 1 ]]; then echo site-only >> "$TRACE"; fi
      return "$PRIMARY_RESULT"
      ;;
    --check) return "$CHECK_RESULT" ;;
    --deploy-testnet) printf '{"vault":"isolated"}\n' > "$TEST_PROOF"; return "$DEPLOY_RESULT" ;;
    --recover-existing)
      if [[ $RECOVER_RESULT == 0 ]]; then printf '{"vault":"isolated"}\n' > "$TEST_PROOF"; fi
      return "$RECOVER_RESULT" ;;
    --verify-existing) printf 'UNIFIED_DEPLOYMENT_PROOF_SHA256=%s\n' "$DIGEST"; return "$VERIFY_RESULT" ;;
    *) return 99 ;;
  esac
}
bash() {
  case "$1" in
    scripts/install-v3-unified-worker.sh) echo "worker ${*:2}" >> "$TRACE"; return "$WORKER_RESULT" ;;
    scripts/install-v3-unified-test-site.sh) printf '%s\n' "$*" >> "$TRACE"; return "$SITE_RESULT" ;;
    scripts/install-commerce-api-only.sh) echo "commerce $GLOBAL_COMMERCE_EXPECTED_SHA ${*:2}" >> "$TRACE"; return "$COMMERCE_RESULT" ;;
    *) return 99 ;;
  esac
}
curl() {
  local url=${!#}
  echo "https $url" >> "$TRACE"
  if [[ -n $ACTIVITY_BODY ]]; then printf '%s\n' "$ACTIVITY_BODY"
  else printf '{"source":"%s","status":"not_configured","rows":[]}\n' "${url##*=}"; fi
}
python3(){
 if [[ $1 == scripts/v3-history-install.py && $2 == probe ]]; then
   echo "history ${*:4}" >> "$TRACE"; return "${HISTORY_RESULT:-0}"
 fi
 command python3 "$@"
}
verify_existing_server_policy_api() {
  echo resume-api >> "$TRACE"
  return "${RESUME_API_RESULT:-0}"
}
sleep() { :; }
apply_release "$REVISION" "$TEST_PROOF" "${DEPLOY_OPTION:-}"
"""


class ApplyTestnet(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.proof = Path(self.temp.name) / "proof"
        self.trace = Path(self.temp.name) / "trace"

    def apply(self, **settings):
        env = dict(os.environ, SOURCE=str(SOURCE), REVISION=REVISION, TEST_PROOF=str(self.proof),
                   TRACE=str(self.trace), DIGEST=DIGEST, WORKER_RESULT="0", VERIFY_RESULT="0",
                   CHECK_RESULT="0", SITE_RESULT="0", DEPLOY_RESULT="0", RECOVER_RESULT="0", PRIMARY_RESULT="0",
                   COMMERCE_RESULT="0", ACTIVITY_BODY='')
        env.update(settings)
        self.trace.write_text("")
        proc = subprocess.run(["bash", "-c", HARNESS], env=env, capture_output=True, text=True)
        return proc, self.trace.read_text().splitlines()

    def test_release_then_repeat(self):
        first, calls = self.apply()
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(calls[:3], [f"--check {READ_RPC}", f"--deploy-testnet {SIGN_RPC}", f"--verify-existing {READ_RPC}"])
        self.assertEqual(calls[3], f"worker {REVISION}")
        publish = f"scripts/install-v3-unified-test-site.sh --install-prepared {REVISION} {self.proof} {DIGEST} {SIGN_RPC} --enable-testnet-wallets"
        self.assertEqual(calls[4], publish)
        repeat, calls = self.apply()
        self.assertEqual(repeat.returncode, 0, repeat.stderr)
        self.assertEqual(calls, [f"--verify-existing {READ_RPC}", f"worker {REVISION}", publish])

    def test_resumes_only_v10_frontend_after_verified_activated_api_and_existing_proof(self):
        self.proof.write_bytes(PROOF)
        for wallet_ready in (False, True):
            with self.subTest(wallet_ready=wallet_ready):
                result, calls = self.apply(PORTFOLIO_KIND='server-policy', DEPLOY_OPTION='--resume-site',
                                           RESUME_WORKER_RESULT='0' if wallet_ready else '1')
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("UNIFIED_TESTNET_ACTIVATION_DASHBOARD_AVAILABLE", result.stdout)
                publish = f"scripts/install-v3-unified-test-site.sh --server-policy --install-prepared {REVISION} {self.proof} {DIGEST} {SIGN_RPC}"
                if wallet_ready:
                    publish += " --enable-testnet-wallets"
                self.assertEqual(calls, [f"--verify-existing {READ_RPC} --server-policy", "resume-api",
                                        f"verify-installed-worker {REVISION} {self.proof} {DIGEST}", publish])
        failed, calls = self.apply(PORTFOLIO_KIND='server-policy', DEPLOY_OPTION='--resume-site',
                                   RESUME_API_RESULT='12')
        self.assertEqual(failed.returncode, 12, failed.stderr)
        self.assertEqual(calls, [f"--verify-existing {READ_RPC} --server-policy", "resume-api"])

    def test_preview_then_retry_after_funding(self):
        first, calls = self.apply(WORKER_RESULT="42")
        self.assertEqual(first.returncode, 42, first.stderr)
        self.assertIn("UNIFIED_TESTNET_READ_ONLY_AVAILABLE", first.stdout)
        self.assertNotIn("--enable-testnet-wallets", calls[-1])
        repeat, calls = self.apply()
        self.assertEqual(repeat.returncode, 0, repeat.stderr)
        self.assertFalse(any("--deploy-testnet" in call for call in calls))
        self.assertTrue(calls[-1].endswith("--enable-testnet-wallets"))

    def test_fails_closed_on_rpc_or_receipt_ambiguity(self):
        first, calls = self.apply(CHECK_RESULT="1")
        self.assertEqual(first.returncode, 1)
        self.assertEqual(calls, [f"--check {READ_RPC}"])
        ambiguous, calls = self.apply(DEPLOY_RESULT="1")
        self.assertEqual(ambiguous.returncode, 1)
        self.assertEqual(calls, [f"--check {READ_RPC}", f"--deploy-testnet {SIGN_RPC}"])
        unavailable, calls = self.apply(VERIFY_RESULT="1")
        self.assertNotEqual(unavailable.returncode, 0)
        self.assertEqual(calls, [f"--verify-existing {READ_RPC}"] * 4)

    def test_recovers_journal_without_another_signature(self):
        (self.proof.parent / "pending.json").write_text("{}")
        pending, calls = self.apply(RECOVER_RESULT="1")
        self.assertNotEqual(pending.returncode, 0)
        self.assertEqual(calls, [f"--recover-existing {READ_RPC}"])
        confirmed, calls = self.apply()
        self.assertEqual(confirmed.returncode, 0, confirmed.stderr)
        self.assertEqual(calls[:2], [f"--recover-existing {READ_RPC}", f"--verify-existing {READ_RPC}"])
        self.assertFalse(any("--deploy-testnet" in call for call in calls))

    def test_mismatched_proof_and_failed_worker_do_not_publish(self):
        self.proof.write_bytes(PROOF)
        mismatch, calls = self.apply(DIGEST="0" * 64)
        self.assertNotEqual(mismatch.returncode, 0)
        self.assertEqual(calls, [f"--verify-existing {READ_RPC}"])
        broken, calls = self.apply(WORKER_RESULT="12")
        self.assertEqual(broken.returncode, 12)
        self.assertEqual(calls, [f"--verify-existing {READ_RPC}", f"worker {REVISION}"])

    def test_site_error_is_visible_to_operator(self):
        failed, calls = self.apply(SITE_RESULT="17")
        self.assertEqual(failed.returncode, 17)
        self.assertIn("--enable-testnet-wallets", calls[-1])
        self.assertNotIn("UNIFIED_TESTNET_WALLET_DASHBOARD_AVAILABLE", failed.stdout)

    def test_single_capital_only_releases_an_existing_separate_deployment(self):
        missing, calls = self.apply(SINGLE_CAPITAL="1")
        self.assertEqual(missing.returncode, 1)
        self.assertIn("SINGLE_CAPITAL_VERIFIED_DEPLOYMENT_REQUIRED", missing.stderr)
        self.assertEqual(calls, [])
        self.proof.write_bytes(PROOF)
        installed, calls = self.apply(SINGLE_CAPITAL="1")
        self.assertEqual(installed.returncode, 0, installed.stderr)
        self.assertEqual(calls[:2], [f"--verify-existing {READ_RPC} --single-capital",
                                     f"worker {REVISION} --single-capital"])
        self.assertIn("scripts/install-v3-unified-test-site.sh --single-capital --install-prepared", calls[2])
        self.assertIn("UNIFIED_TESTNET_WALLET_DASHBOARD_AVAILABLE=https://globaldroptrade.com/single-capital-test/",
                      installed.stdout)

    def test_explicit_single_capital_install_deploys_only_once_and_resumes_after_funding(self):
        options = dict(SINGLE_CAPITAL="1", DEPLOY_OPTION="--deploy-testnet")
        first, calls = self.apply(**options, WORKER_RESULT="42")
        self.assertEqual(first.returncode, 42, first.stderr)
        self.assertEqual(calls[:3], [f"--check {READ_RPC} --single-capital",
                                     f"--deploy-testnet {SIGN_RPC} --single-capital",
                                     f"--verify-existing {READ_RPC} --single-capital"])
        self.assertIn("UNIFIED_TESTNET_READ_ONLY_AVAILABLE=https://globaldroptrade.com/single-capital-test/", first.stdout)
        retry, calls = self.apply(**options)
        self.assertEqual(retry.returncode, 0, retry.stderr)
        self.assertFalse(any("--deploy-testnet" in call for call in calls))
        self.assertTrue(calls[-1].endswith("--enable-testnet-wallets"))

    def test_single_capital_pending_receipt_never_rebroadcasts(self):
        (self.proof.parent / "pending.json").write_text("{}")
        options = dict(SINGLE_CAPITAL="1", DEPLOY_OPTION="--deploy-testnet")
        pending, calls = self.apply(**options, RECOVER_RESULT="1")
        self.assertNotEqual(pending.returncode, 0)
        self.assertEqual(calls, [f"--recover-existing {READ_RPC} --single-capital"])
        recovered, calls = self.apply(**options)
        self.assertEqual(recovered.returncode, 0, recovered.stderr)
        self.assertEqual(calls[:2], [f"--recover-existing {READ_RPC} --single-capital",
                                     f"--verify-existing {READ_RPC} --single-capital"])

    def test_primary_reuses_the_existing_proof_and_reports_only_verified_publication(self):
        self.proof.write_bytes(PROOF)
        options = dict(SINGLE_CAPITAL="1", DEPLOY_OPTION="--primary")
        result, calls = self.apply(**options)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls, [f"--verify-existing {READ_RPC} --single-capital",
                                f"worker {REVISION} --single-capital",
                                f"--install {REVISION} {DIGEST} {SIGN_RPC} --single-capital"])
        self.assertIn("GLOBAL_SINGLE_CAPITAL_PRIMARY_AVAILABLE", result.stdout)
        failure, calls = self.apply(**options, PRIMARY_RESULT="7")
        self.assertEqual(failure.returncode, 7)
        self.assertNotIn("GLOBAL_SINGLE_CAPITAL_PRIMARY_AVAILABLE", failure.stdout)

    def test_referral_profit_requires_its_own_deployment_before_primary(self):
        result, calls = self.apply(REFERRAL_PROFIT="1", DEPLOY_OPTION="--primary")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(calls, [])
        self.proof.write_bytes(PROOF)
        result, calls = self.apply(REFERRAL_PROFIT="1", DEPLOY_OPTION="--primary")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls, [f"--verify-existing {READ_RPC} --referral-profit",
                                 f"worker {REVISION} --referral-profit",
                                 f"--install {REVISION} {DIGEST} {SIGN_RPC} --referral-profit"])


    def test_upline_rates_deploys_once_and_reuses_its_own_proof_for_primary(self):
        first, calls = self.apply(UPLINE_RATES="1", DEPLOY_OPTION="--deploy-testnet")
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertIn(f"--deploy-testnet {SIGN_RPC} --upline-rates", calls)
        second, calls = self.apply(UPLINE_RATES="1", DEPLOY_OPTION="--primary")
        self.assertEqual(second.returncode, 0, second.stderr)
        self.assertEqual(calls, [f"--verify-existing {READ_RPC} --upline-rates",
                                 f"worker {REVISION} --upline-rates",
                                 f"--install {REVISION} {DIGEST} {SIGN_RPC} --upline-rates"])

    def test_account_reinvest_deploys_once_and_reuses_its_own_proof_for_primary(self):
        first, calls = self.apply(ACCOUNT_REINVEST="1", DEPLOY_OPTION="--deploy-testnet")
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertIn(f"--deploy-testnet {SIGN_RPC} --account-reinvest", calls)
        second, calls = self.apply(ACCOUNT_REINVEST="1", DEPLOY_OPTION="--primary")
        self.assertEqual(second.returncode, 0, second.stderr)
        self.assertEqual(calls, [f"--verify-existing {READ_RPC} --account-reinvest",
                                 f"worker {REVISION} --account-reinvest",
                                 f"--install {REVISION} {DIGEST} {SIGN_RPC} --account-reinvest"])

    def test_primary_with_commerce_publishes_then_checks_the_served_activity_route(self):
        options = dict(ACCOUNT_REINVEST="1", DEPLOY_OPTION="--primary-with-commerce")
        missing, calls = self.apply(**options)
        self.assertNotEqual(missing.returncode, 0)
        self.assertEqual(calls, [])
        self.proof.write_bytes(PROOF)
        good, calls = self.apply(**options)
        self.assertEqual(good.returncode, 0, good.stderr)
        self.assertEqual(calls[-5:], [f"--install {REVISION} {DIGEST} {SIGN_RPC} --account-reinvest",
                                      f"commerce {REVISION} --install",
                                      "https https://globaldroptrade.com/api/commerce/activity?source=kraken",
                                      "https https://globaldroptrade.com/api/commerce/activity?source=amazon",
                                      "https https://globaldroptrade.com/api/commerce/activity?source=ebay"])
        self.assertIn("GLOBAL_GLASS_PANEL_INSTALLED", good.stdout)
        bad_site, calls = self.apply(**options, PRIMARY_RESULT="7")
        self.assertEqual(bad_site.returncode, 7)
        self.assertFalse(any(call.startswith("commerce") for call in calls))
        for settings in [dict(COMMERCE_RESULT="23"), dict(ACTIVITY_BODY='{"error":"Not found"}'),
                         dict(ACTIVITY_BODY='{"source":"kraken","status":"not_configured","rows":[]}')]:
            partial, calls = self.apply(**options, **settings)
            self.assertNotEqual(partial.returncode, 0)
            self.assertIn("GLOBAL_SINGLE_CAPITAL_PRIMARY_AVAILABLE", partial.stdout)
            self.assertIn("GLOBAL_PANEL_SITE_READY_COMMERCE_PENDING", partial.stderr)
            self.assertNotIn("GLOBAL_GLASS_PANEL_INSTALLED", partial.stdout)

    def test_portfolio_publication_requires_working_history_for_this_profile(self):
        self.proof.write_bytes(PROOF)
        for kind, option in [('portfolio', '--primary-with-commerce'), ('portfolio','--primary'),
                             ('portfolio',''), ('plan-portfolio',''), ('server-activation',''), ('server-policy','')]:
            with self.subTest(kind=kind, option=option):
                settings = dict(PORTFOLIO_KIND=kind, DEPLOY_OPTION=option)
                ready, calls = self.apply(**settings)
                self.assertEqual(ready.returncode, 0, ready.stderr)
                self.assertEqual(calls[2:4], [f"commerce {REVISION} --install", f"history domain {kind}"])
                self.assertIn("--install", calls[4])
                self.assertEqual(sum(c.startswith("commerce ") for c in calls), 1)
                for failure in [dict(COMMERCE_RESULT="19"), dict(HISTORY_RESULT="19")]:
                    stopped, calls = self.apply(**settings, **failure)
                    self.assertEqual(stopped.returncode, 19)
                    self.assertIn("GLOBAL_PANEL_HISTORY_API_NOT_READY", stopped.stderr)
                    self.assertFalse(any(c.startswith(("--install", "scripts/install-v3-unified-test-site")) for c in calls))

    def test_server_activation_with_no_keeper_gas_publishes_only_read_only_route(self):
        self.proof.write_bytes(PROOF)
        result, calls = self.apply(PORTFOLIO_KIND='server-activation', WORKER_RESULT='42')
        self.assertEqual(result.returncode, 42, result.stderr)
        self.assertIn("UNIFIED_TESTNET_READ_ONLY_AVAILABLE=https://globaldroptrade.com/server-activation-test/", result.stdout)
        self.assertNotIn("--enable-testnet-wallets", calls[-1])

    def test_server_policy_waits_for_keeper_role_or_gas_on_its_own_route(self):
        self.proof.write_bytes(PROOF)
        result, calls = self.apply(PORTFOLIO_KIND='server-policy', WORKER_RESULT='42')
        self.assertEqual(result.returncode, 42, result.stderr)
        self.assertIn("UNIFIED_WORKER_NEEDS_TEST_GAS_OR_EARNINGS_ROLE", result.stderr)
        self.assertIn("UNIFIED_TESTNET_READ_ONLY_AVAILABLE=https://globaldroptrade.com/server-policy-test/", result.stdout)
        self.assertNotIn("--enable-testnet-wallets", calls[-1])

    def test_site_only_uses_the_portfolio_proof_and_api_without_reinstalling_services(self):
        settings = {'PORTFOLIO_KIND': 'portfolio', 'DEPLOY_OPTION': '--primary-site-only'}
        blocked, calls = self.apply(**settings)
        self.assertNotEqual(blocked.returncode, 0)
        self.assertEqual(calls, [])

        self.proof.write_bytes(PROOF)
        blocked, calls = self.apply(HISTORY_RESULT='21', **settings)
        self.assertEqual(blocked.returncode, 21)
        self.assertEqual(calls, [f'--verify-existing {READ_RPC} --portfolio', 'history domain portfolio'])

        published, calls = self.apply(**settings)
        self.assertEqual(published.returncode, 0, published.stderr)
        self.assertEqual(calls, [f'--verify-existing {READ_RPC} --portfolio', 'history domain portfolio',
                                 f'--install {REVISION} {DIGEST} {SIGN_RPC} --portfolio', 'site-only'])
        self.assertIn('GLOBAL_LIVE_DEPOSITS_SITE_INSTALLED', published.stdout)

    def test_manual_reinvest_reuses_its_own_proof_and_worker_for_primary(self):
        result, calls = self.apply(MANUAL_REINVEST="1", DEPLOY_OPTION="--primary")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(calls, [])
        self.proof.write_bytes(PROOF)
        result, calls = self.apply(MANUAL_REINVEST="1", DEPLOY_OPTION="--primary")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls, [f"--verify-existing {READ_RPC} --manual-reinvest",
                                 f"worker {REVISION} --manual-reinvest",
                                 f"--install {REVISION} {DIGEST} {SIGN_RPC} --manual-reinvest"])


class InodeWorkspace(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.parent = Path(temp.name)
        self.work = self.parent / "global-v3-unified-run.ABCDef12"
        self.checkout = self.work / "release"
        scripts = self.checkout / "scripts"
        scripts.mkdir(parents=True)
        self.trace = self.parent / "trace"
        self.env = dict(os.environ, SOURCE=str(SOURCE), WORK=str(self.work), TRACE=str(self.trace),
                        TEST_INODES="92667", TEST_KIB="10037276", REVISION=REVISION, INSTALL_STATUS="0")
        # In a real private mount, exercise the production capacity check and verify
        # that only the build moved. Stop before calling npm or any service.
        (scripts / SOURCE.name).write_text(SOURCE.read_text() + r"""
install_and_apply() {
  check_capacity "$1" "$build_inodes" 2097152
  mountpoint -q "$1"
  [[ $(stat -f -c %T "$1") == ext2/ext3 && $(stat -c %a "$1") == 700 ]]
  [[ $(stat -c %d "$1") != $(stat -c %d "$WORK") && $PWD == "$1/release" ]]
  [[ -f scripts/apply-v3-unified-testnet.sh ]]
  printf '%s\n' "$@" > "$TRACE"
  exit "$INSTALL_STATUS"
}
""")

    def invoke(self, **changes):
        harness = r"""
source "$SOURCE"
df() {
  if [[ ${!#} != "$WORK" ]]; then command df "$@"; return; fi
  local value=$TEST_INODES
  if [[ $1 == -Pk ]]; then value=$TEST_KIB; fi
  printf 'Filesystem total used available\nfixture 0 0 %s\n' "$value"
}
install_and_apply() { printf '%s\n' "$@" > "$TRACE"; }
if [[ ${MOCK_MOUNT:-0} == 1 ]]; then
  fallocate() { :; }
  mkfs.ext4() { :; }
  unshare() { printf '%s\n' "${@:12:1}" "${@:14}" > "$TRACE"; }
fi
install_with_available_storage "$WORK" "$REVISION" "${TEST_ROUTE:-single-capital-test}" /var/lib/example/proof.json "${TEST_OPTION:---primary}"
"""
        env = dict(self.env, **changes)
        return subprocess.run(["bash", "-c", harness], cwd=self.checkout, env=env,
                              capture_output=True, text=True)

    def assert_clean(self):
        self.assertEqual(list(self.work.iterdir()), [self.checkout])
        self.assertEqual(set(self.parent.iterdir()) - {self.trace}, {self.work})

    def test_normal_storage_without_image_and_persistent_space_floor(self):
        result = self.invoke(TEST_INODES="95000")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.trace.read_text().splitlines(), [
            str(self.work), REVISION, "single-capital-test", "/var/lib/example/proof.json", "--primary"])
        self.trace.unlink()
        for changes in [{"TEST_KIB": "4194303"}, {"TEST_INODES": "9999"}, {"TEST_INODES": "-"}]:
            with self.subTest(changes=changes):
                result = self.invoke(**changes)
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse(self.trace.exists())
                self.assert_clean()

    @unittest.skipUnless(os.geteuid() == 0, "the private ext4 mount needs root")
    def test_reported_shortfall_uses_private_ext4_and_cleans_up_after_success_and_failure(self):
        for route, option, inodes, kib in [
                ('single-capital-test', '--primary', '92667', '10037276'),
                ('portfolio-test', '--primary-with-commerce', '7519', '5908864'),
                ('portfolio-test', '--primary-site-only', '2906', '5836464')]:
            for status in (0, 37):
                with self.subTest(route=route, status=status):
                    result = self.invoke(TEST_ROUTE=route, TEST_OPTION=option, TEST_INODES=inodes,
                                         TEST_KIB=kib, INSTALL_STATUS=str(status))
                    self.assertEqual(result.returncode, status, result.stdout + result.stderr)
                    self.assertIn("UNIFIED_USING_PRIVATE_INODE_WORKSPACE", result.stdout)
                    stage, *args = self.trace.read_text().splitlines()
                    self.assertNotEqual(stage, str(self.work))
                    self.assertEqual(args, [REVISION, route, "/var/lib/example/proof.json", option])
                    self.assert_clean()
                    self.trace.unlink()

    def test_portfolio_keeps_host_inode_and_byte_reserves_before_allocating_image(self):
        for inodes, kib in [('2001', '5908864'), ('7519', '4194303')]:
            with self.subTest(inodes=inodes, kib=kib):
                result = self.invoke(TEST_ROUTE='portfolio-test', TEST_OPTION='--primary-with-commerce',
                                     TEST_INODES=inodes, TEST_KIB=kib)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn('UNIFIED_INSUFFICIENT_CAPACITY', result.stderr)
                self.assertFalse(self.trace.exists())
                self.assert_clean()

    def test_site_only_meets_capacity_checks_at_reported_inode_count(self):
        result = self.invoke(TEST_ROUTE='portfolio-test', TEST_OPTION='--primary-site-only',
                             TEST_INODES='2906', TEST_KIB='5836464', MOCK_MOUNT='1')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('UNIFIED_USING_PRIVATE_INODE_WORKSPACE', result.stdout)
        stage, *args = self.trace.read_text().splitlines()
        self.assertNotEqual(stage, str(self.work))
        self.assertEqual(args, [REVISION, 'portfolio-test', '/var/lib/example/proof.json', '--primary-site-only'])
        self.assert_clean()

    def test_server_policy_accepts_reported_capacity_and_checks_each_copy_later(self):
        result = self.invoke(TEST_ROUTE='server-policy-test', TEST_OPTION='', TEST_INODES='1920',
                             TEST_KIB='5750304', MOCK_MOUNT='1')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("UNIFIED_USING_PRIVATE_INODE_WORKSPACE", result.stdout)
        self.assert_clean()

    def test_server_policy_resume_inherits_the_dashboard_only_host_budget(self):
        result = self.invoke(TEST_ROUTE='server-policy-test', TEST_OPTION='--resume-site',
                             TEST_INODES='1494', TEST_KIB='5736244', MOCK_MOUNT='1')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("UNIFIED_USING_PRIVATE_INODE_WORKSPACE", result.stdout)
        self.assertEqual(self.trace.read_text().splitlines()[-1], '--resume-site')
        self.assert_clean()


class PersistentCopyCapacity(unittest.TestCase):
    def test_shared_filesystem_counts_route_site_and_backup_and_leaves_existing_files(self):
        spec = util.spec_from_file_location('install_capacity', SOURCE.with_name('check-v3-install-inodes.py'))
        capacity = util.module_from_spec(spec)
        spec.loader.exec_module(capacity)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / 'build'
            (source/'assets').mkdir(parents=True)
            (source/'assets'/'a').write_text('kept')
            os.link(source/'assets'/'a', source/'assets'/'b')
            (source/'link').symlink_to(root, target_is_directory=True)
            self.assertEqual(capacity.tree_entries(source), 5)
            pairs = [(root, source), (root, source), (root/'pending'/'backup', source)]
            for slots in [1515, 1514]:
                with patch.object(capacity.os, 'statvfs', return_value=SimpleNamespace(f_favail=slots)):
                    if slots == 1515:
                        capacity.check_copies(pairs)
                    else:
                        with self.assertRaisesRegex(ValueError, 'copy_entries=15 required_inodes=1515'):
                            capacity.check_copies(pairs)
            self.assertFalse((root/'pending').exists())
            self.assertEqual((source/'assets'/'a').read_text(), 'kept')

    def test_exact_immutable_dependencies_reuse_inodes_before_copying(self):
        spec = util.spec_from_file_location('install_capacity', SOURCE.with_name('check-v3-install-inodes.py'))
        capacity = util.module_from_spec(spec)
        spec.loader.exec_module(capacity)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / 'build'
            deps = source / 'node_modules' / 'package'
            deps.mkdir(parents=True)
            source.chmod(0o755)
            installed = root / 'installed' / 'node_modules'
            (installed / 'package').mkdir(parents=True)
            for name in ['same.js', 'different.js', 'writable.js']:
                (deps / name).write_text('input')
                (installed / 'package' / name).write_text('input')
            (installed / 'package' / 'different.js').write_text('other')
            (installed / 'package' / 'writable.js').chmod(0o666)
            (deps / 'symlink').symlink_to('same.js')
            (source / '.release').write_text('pinned')
            destination = root / 'staged'
            required = capacity.RESERVE + capacity.tree_entries(source) - 1
            with patch.object(capacity.os, 'statvfs', return_value=SimpleNamespace(f_favail=required-1)):
                with self.assertRaisesRegex(ValueError, 'UNIFIED_INSUFFICIENT_CAPACITY'):
                    capacity.copy_with_shared_dependencies(destination, source, [installed])
            self.assertFalse(destination.exists())
            with patch.object(capacity.os, 'statvfs', return_value=SimpleNamespace(f_favail=required)):
                capacity.copy_with_shared_dependencies(destination, source, [installed])
            staged = destination / 'node_modules' / 'package'
            self.assertTrue((staged/'same.js').samefile(installed/'package'/'same.js'))
            for name in ['different.js', 'writable.js']:
                self.assertFalse((staged/name).samefile(installed/'package'/name))
                self.assertEqual((staged/name).read_text(), 'input')
            self.assertTrue((staged/'symlink').is_symlink())
            self.assertEqual((destination/'.release').read_text(), 'pinned')
            self.assertEqual(destination.stat().st_mode & 0o777, 0o755)

    def test_release_copy_reuses_exact_immutable_files_and_keeps_changed_assets_independent(self):
        spec = util.spec_from_file_location('install_capacity', SOURCE.with_name('check-v3-install-inodes.py'))
        capacity = util.module_from_spec(spec)
        spec.loader.exec_module(capacity)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source, previous, stage = (root / name for name in ('build', 'previous', 'stage'))
            for tree in (source, previous):
                (tree / 'assets').mkdir(parents=True)
                (tree / 'assets' / 'font.woff2').write_bytes(b'shared')
                (tree / 'index.html').write_text(tree.name)
            stage.mkdir(mode=0o700)
            # One directory and one changed file need new inodes. The stage
            # itself already exists and the font matches the current release.
            with patch.object(capacity.os, 'statvfs', return_value=SimpleNamespace(f_favail=1501)):
                with self.assertRaisesRegex(ValueError, 'copy_entries=2 required_inodes=1502'):
                    capacity.copy_release(stage, source, [previous])
            self.assertEqual(list(stage.iterdir()), [])
            with patch.object(capacity.os, 'statvfs', return_value=SimpleNamespace(f_favail=1502)):
                capacity.copy_release(stage, source, [previous])
            self.assertTrue((stage/'assets/font.woff2').samefile(previous/'assets/font.woff2'))
            self.assertFalse((stage/'index.html').samefile(previous/'index.html'))
            self.assertEqual((stage/'index.html').read_text(), 'build')
            self.assertEqual((previous/'index.html').read_text(), 'previous')

    def test_resumed_dashboard_counts_new_files_and_reserves_a_manifest_inode(self):
        spec = util.spec_from_file_location('install_capacity', SOURCE.with_name('check-v3-install-inodes.py'))
        capacity = util.module_from_spec(spec)
        spec.loader.exec_module(capacity)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source, previous, stage = (root / name for name in ('build', 'previous', 'stage'))
            for tree in (source, previous, stage):
                tree.mkdir()
            (source/'index.html').write_text('new content')
            (previous/'index.html').write_text('old content')
            with patch.object(capacity.os, 'statvfs', return_value=SimpleNamespace(f_favail=1025)):
                with self.assertRaisesRegex(ValueError, 'required_inodes=1026'):
                    capacity.copy_release(stage, source, [previous], reserve=capacity.RESUMED_SITE_RESERVE)
            self.assertEqual(list(stage.iterdir()), [])
            with patch.object(capacity.os, 'statvfs', return_value=SimpleNamespace(f_favail=1491)):
                capacity.copy_release(stage, source, [previous], reserve=capacity.RESUMED_SITE_RESERVE)
            self.assertEqual((stage/'index.html').read_text(), 'new content')
            self.assertEqual((previous/'index.html').read_text(), 'old content')


class WorkerGasInstallation(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.tools = self.root / "bin"
        self.tools.mkdir()
        self.units = self.root / "system"
        self.units.mkdir()
        config = self.root / "config"
        config.mkdir()
        source = SOURCE.with_name("install-v3-unified-worker.sh").read_text()
        source = source.replace("/etc/globaldroptrade", str(config))
        source = source.replace("/etc/systemd/system", str(self.units))
        source = source.replace("/opt/globaldroptrade-node/node-v22.23.3-linux-$arch/bin", str(self.tools))
        for label in ["unified", "single-capital", "daily-capital", "portfolio", "server-policy"]:
            release_root = self.root / (label + "-worker")
            release = release_root / REVISION
            release.mkdir(parents=True)
            (release / ".release").write_text(REVISION + "\n")
            proof = self.root / (label + "-state")
            proof.mkdir()
            (proof / "deployment-proof.json").write_bytes(PROOF)
            source = source.replace("/opt/global-v3-" + label + "-worker", str(release_root))
            source = source.replace("/var/lib/globaldroptrade/v3-" + label + "-testnet", str(proof))
        source = source.replace("/opt/global-v3-$name-worker", str(self.root / "$name-worker"))
        source = source.replace("/var/lib/globaldroptrade/v3-$name-testnet", str(self.root / "$name-state"))
        source = source.replace('public_dir="/var/lib/$unit-public"', f'public_dir="{self.root}/$unit-public"')
        self.script = self.root / "worker.sh"
        self.script.write_text(source)
        self.env = dict(os.environ, PATH=str(self.tools) + os.pathsep + os.environ["PATH"],
                        REVISION=REVISION, TRACE=str(self.root / "calls"), GAS_STATUS="0")
        self.mock("hostname", "echo vps-luna-2585")
        self.mock("git", 'if [[ $1 == rev-parse ]]; then echo "$REVISION"; fi')
        self.mock("id", """case "$1:$#" in
  -u:1) echo 0 ;;
  -u:2) echo 1001 ;;
  -Gn:2) echo "$2" ;;
  *) exit 99 ;;
esac""")
        self.mock("stat", 'if [[ $2 == %u ]]; then echo 0; else exec /usr/bin/stat "$@"; fi')
        self.mock("npm", "exit 99")
        self.mock("node", """echo "$*" >> "$TRACE"
if [[ $2 == --check ]]; then exit "$GAS_STATUS"; fi""")
        self.mock("getent", 'echo "$2:x:1001:1001::/nonexistent:/usr/sbin/nologin"')
        self.mock("systemd-analyze", 'echo "verify $*" >> "$TRACE"')
        self.mock("systemctl", 'echo "systemctl $*" >> "$TRACE"')

    def mock(self, name, code):
        script = self.tools / name
        script.write_text("#!/bin/bash\nset -eu\n" + code + "\n")
        script.chmod(0o755)

    def invoke(self, status, *profile, cwd=None):
        self.env["GAS_STATUS"] = str(status)
        return subprocess.run(["bash", str(self.script), REVISION, *profile],
                              cwd=cwd or SOURCE.parent.parent, env=self.env, capture_output=True, text=True)

    def test_portfolio_worker_copies_from_private_build_only_after_capacity_check(self):
        private = self.root / "global-v3-unified-run.ABCDef12"
        checkout = private / "release"
        scripts = checkout / "scripts"
        scripts.mkdir(parents=True)
        helper = "check-v3-install-inodes.py"
        (scripts / helper).write_bytes(SOURCE.with_name(helper).read_bytes())
        for name in ["package.json", "package-lock.json"]:
            (checkout / name).write_text("{}")
        self.script.write_text(self.script.read_text().replace("^/opt/global-v3-unified-run",
                                                               "^" + str(self.root / "global-v3-unified-run")))
        release = self.root / "portfolio-worker" / REVISION
        (release / ".release").unlink()
        release.rmdir()
        self.env["PRIVATE_CHECKOUT"] = str(checkout)
        self.mock("git", 'case $1 in rev-parse) echo "$REVISION";; archive) tar cf - scripts package*.json;; esac')
        self.mock("stat", 'if [[ $2 == %u ]]; then echo 0; elif [[ $2 == %d && $3 == "$PRIVATE_CHECKOUT" ]]; then echo 789; else exec /usr/bin/stat "$@"; fi')
        self.mock("npm", '''[[ $PWD == "${PRIVATE_CHECKOUT%/*}"/worker-code.* ]]
mkdir -p node_modules/pkg
printf complete > node_modules/pkg/index.js''')
        self.mock("python3", '''if [[ $1 == scripts/check-v3-install-inodes.py && -e "$TRACE.full" ]]; then
  echo UNIFIED_INSUFFICIENT_CAPACITY >&2; exit 1
fi
exec /usr/bin/python3 "$@"''')
        full = self.root / "calls.full"
        full.touch()
        denied = self.invoke(1, "--portfolio", cwd=checkout)
        self.assertIn("UNIFIED_INSUFFICIENT_CAPACITY", denied.stderr)
        self.assertFalse(release.exists())
        self.assertFalse((self.root / "calls").exists())
        self.assertEqual(list(private.iterdir()), [checkout])
        self.assertFalse(any(path.is_dir() for path in release.parent.glob(".install.*")))
        full.unlink()
        # Stop at the next (worker preflight) step and inspect the deployed payload.
        promoted = self.invoke(1, "--portfolio", cwd=checkout)
        self.assertEqual(promoted.returncode, 1, promoted.stderr)
        self.assertIn("--check", (self.root / "calls").read_text())
        self.assertEqual((release / ".release").read_text().strip(), REVISION)
        self.assertEqual((release / "node_modules/pkg/index.js").read_text(), "complete")
        self.assertEqual(list(private.iterdir()), [checkout])
        self.assertFalse(any(path.is_dir() for path in release.parent.glob(".install.*")))

    def test_new_portfolio_worker_finishes_its_initial_start_before_enabling_the_timer(self):
        self.mock("install", 'if [[ "$*" == *" -o global-v3-portfolio "* ]]; then exec /usr/bin/install -d -m 0755 "${@: -1}"; fi\nexec /usr/bin/install "$@"')
        self.mock("systemctl", 'echo "systemctl $*" >> "$TRACE"\nif [[ $1 == is-active && ! -f "$TRACE.enabled" ]]; then exit 3; fi\nif [[ $1 == enable ]]; then touch "$TRACE.enabled"; fi')
        result = self.invoke(0, "--portfolio")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        calls = (self.root / "calls").read_text().splitlines()
        self.assertLess(calls.index("systemctl start global-v3-portfolio-keeper-testnet.service"),
                        calls.index("systemctl enable --now global-v3-portfolio-keeper-testnet.timer"))

    def test_single_capital_installs_timer_for_zero_gas_and_checks_again_after_funding(self):
        waiting = self.invoke(42, "--single-capital")
        self.assertEqual(waiting.returncode, 0, waiting.stderr)
        self.assertIn("UNIFIED_TESTNET_WORKER_WAITING_FOR_TEST_GAS", waiting.stdout)
        unit = "global-v3-single-capital-keeper-testnet"
        self.assertIn("SuccessExitStatus=42", (self.units / (unit + ".service")).read_text())
        calls = (self.root / "calls").read_text()
        self.assertIn("systemctl start " + unit + ".service", calls)
        self.assertIn("systemctl enable --now " + unit + ".timer", calls)
        funded = self.invoke(0, "--single-capital")
        self.assertEqual(funded.returncode, 0, funded.stderr)
        self.assertIn("UNIFIED_TESTNET_WORKER_ACTIVE", funded.stdout)

    def test_daily_worker_uses_its_own_deployment_and_timer(self):
        result = self.invoke(0, "--daily-capital")
        self.assertEqual(result.returncode, 0, result.stderr)
        unit = self.units / "global-v3-daily-capital-keeper-testnet.service"
        self.assertIn(str(self.root / "daily-capital-state" / "deployment-proof.json"), unit.read_text())
        self.assertIn("--tick --daily-capital", unit.read_text())
        self.assertFalse((self.units / "global-v3-single-capital-keeper-testnet.timer").exists())

    def test_other_errors_and_the_legacy_gas_gate_still_stop_before_installation(self):
        for status, profile in [(1, ("--single-capital",)), (42, ())]:
            result = self.invoke(status, *profile)
            self.assertEqual(result.returncode, status, result.stderr)
            self.assertEqual(list(self.units.iterdir()), [])

    def test_server_policy_storage_is_ready_before_installing_the_worker(self):
        result = self.invoke(1, "--server-policy")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        calls = (self.root / "calls").read_text().splitlines()
        self.assertEqual([call.split(" ")[1] for call in calls], ["--prepare-storage", "--init-key", "--check"])
        self.assertEqual(list(self.units.iterdir()), [])


class PortfolioWorkerStart(unittest.TestCase):
    helper_path = SOURCE.with_name("start-v3-unified-portfolio-worker.py")
    unit = "global-v3-portfolio-keeper-testnet"

    @classmethod
    def setUpClass(cls):
        spec = util.spec_from_file_location("portfolio_start", cls.helper_path)
        cls.worker = util.module_from_spec(spec)
        spec.loader.exec_module(cls.worker)

    def state(self, start, end, *, code=0, result="success", active="inactive"):
        return {"ExecMainStartTimestampMonotonic": str(start), "ExecMainExitTimestampMonotonic": str(end),
                "Result": result, "ExecMainStatus": str(code), "ExecMainCode": "1", "ActiveState": active,
                "InvocationID": "2" * 32}

    def run_case(self, states, *, active=True, starts=(), journal="", gas=0):
        states, starts = iter(states), iter(starts)
        calls = []
        def systemctl(*args):
            calls.append(args[0])
            if args[0] == "show":
                output = "\n".join(f"{k}={v}" for k, v in next(states).items())
                return subprocess.CompletedProcess(args, 0, output)
            code = (0 if active else 3) if args[0] == "is-active" else next(starts)
            return subprocess.CompletedProcess(args, code)
        out = StringIO()
        with patch.object(self.worker, "systemctl", systemctl), patch.object(self.worker.time, "sleep"), \
             patch.object(self.worker.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, journal)), \
             redirect_stdout(out), redirect_stderr(out):
            status = self.worker.start(self.unit, gas)
        return status, calls.count("start"), out.getvalue()

    def test_observes_only_a_new_completed_invocation_on_an_existing_timer(self):
        old = self.state(10, 20)
        status, starts, _ = self.run_case([old, old, self.state(30, 20, active="activating"), self.state(30, 40)])
        self.assertEqual((status, starts), (0, 0))

    def test_temporary_preflight_can_recover_once_without_an_extra_scheduled_start(self):
        temporary = self.state(20, 25, code=75, result="exit-code", active="failed")
        status, starts, log = self.run_case([self.state(1, 2), temporary, temporary, self.state(30, 40)])
        self.assertEqual((status, starts), (0, 0))
        self.assertEqual(log.count("RETRYING_READ_ONLY_PREFLIGHT"), 1)
        status, starts, log = self.run_case([temporary, temporary], active=False, starts=[1, 1])
        self.assertEqual((status, starts), (1, 2))

    def test_journal_or_integrity_failure_stops_and_prints_only_the_worker_code(self):
        failed = self.state(30, 40, code=1, result="exit-code", active="failed")
        for message, expected in [("UNIFIED_RECOVERY_NONCE_MISMATCH", "UNIFIED_RECOVERY_NONCE_MISMATCH"),
                                  ("rpc https://example.invalid/?api_key=sample", "NO_WORKER_CODE")]:
            status, starts, log = self.run_case([self.state(1, 2), failed], journal=message)
            self.assertEqual((status, starts), (1, 0))
            self.assertIn("reason=" + expected, log)
            self.assertNotIn("api_key", log)
            self.assertNotIn("RETRYING", log)

    def test_runtime_throttle_observes_normal_recovery_without_launching_another_job(self):
        limited = self.state(20, 25, code=76, result="exit-code", active="failed")
        status, starts, log = self.run_case([self.state(1, 2), limited, limited, self.state(30, 40)],
                                            journal="UNIFIED_WORKER_HTTP_429")
        self.assertEqual((status, starts), (0, 0))
        self.assertIn("WAITING_FOR_SCHEDULED_RPC_RECOVERY", log)
        again = self.state(30, 40, code=76, result="exit-code", active="failed")
        status, starts, _ = self.run_case([self.state(1, 2), limited, again])
        self.assertEqual((status, starts), (1, 0))
        status, starts, _ = self.run_case([limited], active=False, starts=[1])
        self.assertEqual((status, starts), (1, 1))

    def test_low_gas_requires_the_matching_installation_precheck(self):
        waiting = self.state(30, 40, code=42)
        for gas, expected in [(0, 1), (42, 0)]:
            status, _, _ = self.run_case([self.state(1, 2), waiting], gas=gas)
            self.assertEqual(status, expected)

    @unittest.skipUnless(os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted" and
                         Path("/run/systemd/system").is_dir(), "requires a disposable systemd runner")
    def test_real_oneshot_timer_recovers_from_a_throttle_before_reporting_a_fresh_success(self):
        unit = "global-qa-" + uuid4().hex
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        recovered = Path(temp.name) / "recovered"
        worker = Path(temp.name) / "worker.sh"
        worker.write_text('if test -f "$1"; then exit 0; fi\necho UNIFIED_WORKER_HTTP_429\nexit 76\n')
        subprocess.run(["sudo", "-n", "systemd-run", "--quiet", "--unit=" + unit,
                        "--on-active=2s", "--on-unit-inactive=4s", "--timer-property=AccuracySec=100ms",
                        "--property=Type=oneshot", "/bin/sh", str(worker), str(recovered)], check=True)
        try:
            with subprocess.Popen(["timeout", "30s", sys.executable, "-c",
                    'import runpy, sys; sys.exit(runpy.run_path(sys.argv[1])["start"](sys.argv[2], 0))',
                    str(self.helper_path), unit], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) as proc:
                output = []
                for line in proc.stdout:
                    output.append(line)
                    if "UNIFIED_WORKER_WAITING_FOR_SCHEDULED_RPC_RECOVERY" in line:
                        recovered.touch()
                self.assertEqual(proc.wait(), 0, "".join(output))
                self.assertTrue(recovered.is_file(), "".join(output))
        finally:
            subprocess.run(["sudo", "-n", "systemctl", "stop", unit + ".timer", unit + ".service"], check=False)


if __name__ == "__main__":
    unittest.main()
