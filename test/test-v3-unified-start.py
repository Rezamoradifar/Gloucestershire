import os
from pathlib import Path
import shlex
import subprocess
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "scripts/start-v3-unified-release.sh"
PIN = "abcdef1234" * 4


class PinnedBootstrap(unittest.TestCase):
    def setUp(self):
        self.work = tempfile.TemporaryDirectory()
        self.addCleanup(self.work.cleanup)
        self.root = Path(self.work.name)
        self.tools = self.root / "bin"
        self.tools.mkdir()
        self.stages = self.root / "stages"
        self.stages.mkdir()
        self.log = self.root / "apply.log"
        self.env = dict(os.environ, PATH=f"{self.tools}{os.pathsep}{os.environ['PATH']}",
                        RECEIVED_SHA=PIN, APPLY_LOG=str(self.log), APPLY_STATUS="0",
                        INODES="95000", KIB="5770732", BOOT_LOG=str(self.root / "boot.log"))
        self.mock("id", 'echo 0')
        self.mock("hostname", 'echo vps-luna-2585')
        # Redirect only the temp allocation requested by the production entry point.
        self.mock("mktemp", f'''case "${{!#}}" in
  /opt/global-v3-unified-run.XXXXXXXX) exec /usr/bin/mktemp -d -- {shlex.quote(str(self.stages))}/global-v3-unified-run.XXXXXXXX ;;
  /opt/global-v3-unified-image.XXXXXXXX) exec /usr/bin/mktemp -- {shlex.quote(str(self.stages))}/global-v3-unified-image.XXXXXXXX ;;
  *) exit 92 ;;
esac''')
        self.mock("df", '''value=$INODES
if [[ $1 == -Pk ]]; then value=$KIB; fi
printf 'Filesystem total used available\\nfixture 0 0 %s\\n' "$value"''')
        self.mock("fallocate", 'printf "%s\\n" image >> "$BOOT_LOG"')
        self.mock("mkfs.ext4", 'printf "%s\\n" ext4 >> "$BOOT_LOG"')
        self.mock("unshare", '[[ $1 == --mount && $5 == --kill-child && $6 == -- ]]; shift 6; exec "$@"')
        self.mock("mount", '[[ -f $5 && -d $6 ]]; printf "%s\\n" mount >> "$BOOT_LOG"')
        self.mock("git", '''case " $* " in
  *" init "*) printf "%s\\n" checkout >> "$BOOT_LOG"; mkdir -p -- "${!#}/.git" ;;
  *" fetch "*) [[ " $* " == *" https://github.com/Rezamoradifar/Gloucestershire.git "* &&
                  " $* " == *" --depth=1 "* ]] ;;
  *" rev-parse "*) echo "$RECEIVED_SHA" ;;
  *" checkout "*) mkdir -p "$2/scripts"
cat > "$2/scripts/apply-v3-unified-testnet.sh" <<'SH'
printf '%s %s%s\\n' "$1" "$PWD" "${2:+ $2}${3:+ $3}" > "$APPLY_LOG"
exit "$APPLY_STATUS"
SH
    ;;
  *) exit 91 ;;
esac''')

    def mock(self, name, body):
        target = self.tools / name
        target.write_text("#!/bin/bash\nset -eu\n" + body + "\n")
        target.chmod(0o755)

    def invoke(self, *args):
        return subprocess.run(["bash", str(SCRIPT), *args], env=self.env, capture_output=True, text=True)

    def test_exact_pin_and_exit_status_reach_apply_and_checkout_is_released(self):
        self.env["APPLY_STATUS"] = "42"
        result = self.invoke(PIN)
        self.assertEqual(result.returncode, 42, result.stderr)
        reported, stage = self.log.read_text().split()
        self.assertEqual(reported, PIN)
        self.assertEqual(Path(stage).parent.parent, self.stages)
        self.assertEqual(list(self.stages.iterdir()), [])

    def test_plan_portfolio_forwards_isolated_actions_and_preserves_primary(self):
        for flags in [(), ("--deploy-testnet",)]:
            with self.subTest(flags=flags):
                result = self.invoke(PIN, "--plan-portfolio", *flags)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(self.log.read_text().split()[2:], ["--plan-portfolio", *flags])
                self.log.unlink()
        for primary in ["--primary", "--primary-with-commerce"]:
            self.assertIn("UNIFIED_START_INVALID_PROFILE", self.invoke(PIN, "--plan-portfolio", primary).stderr)
            self.assertFalse(self.log.exists())

    def test_mismatch_and_wrong_host_never_start_apply(self):
        self.env["RECEIVED_SHA"] = "0" * 40
        self.assertIn("UNIFIED_START_FETCHED_SHA_MISMATCH", self.invoke(PIN).stderr)
        self.assertEqual(list(self.stages.iterdir()), [])
        self.mock("hostname", "echo other-host")
        self.assertIn("UNIFIED_START_WRONG_SERVER", self.invoke(PIN).stderr)
        self.assertIn("UNIFIED_START_EXPECTED_PINNED_SHA", self.invoke("main").stderr)
        self.assertFalse(self.log.exists())

    def test_explicit_single_capital_deployment_flag_is_forwarded_only_with_its_profile(self):
        result = self.invoke(PIN, "--single-capital", "--deploy-testnet")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.log.read_text().split()[2:], ["--single-capital", "--deploy-testnet"])
        self.log.unlink()
        for flags in [("--deploy-testnet",), ("--single-capital", "--other")]:
            self.assertNotEqual(self.invoke(PIN, *flags).returncode, 0)
            self.assertFalse(self.log.exists())

    def test_primary_publication_is_forwarded_for_the_single_capital_profile(self):
        result = self.invoke(PIN, "--single-capital", "--primary")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.log.read_text().split()[2:], ["--single-capital", "--primary"])
        self.log.unlink()
        self.assertNotEqual(self.invoke(PIN, "--primary").returncode, 0)
        self.assertFalse(self.log.exists())

    def test_referral_profiles_keep_deployment_and_promotion_explicit(self):
        for profile in ["--referral-profit", "--manual-reinvest", "--upline-rates", "--account-reinvest"]:
            for options in [(), ("--deploy-testnet",), ("--primary",)]:
                result = self.invoke(PIN, profile, *options)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(self.log.read_text().split()[2:], [profile, *options])

    def test_primary_with_commerce_only_accepts_the_existing_account_profile(self):
        result = self.invoke(PIN, "--account-reinvest", "--primary-with-commerce")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.log.read_text().split()[2:], ["--account-reinvest", "--primary-with-commerce"])
        self.log.unlink()
        self.assertNotEqual(self.invoke(PIN, "--single-capital", "--primary-with-commerce").returncode, 0)
        self.assertFalse(self.log.exists())

    def test_server_policy_fits_reported_host_by_mounting_before_checkout(self):
        self.env.update(INODES="1920", APPLY_STATUS="42")
        result = self.invoke(PIN, "--server-policy")
        self.assertEqual(result.returncode, 42, result.stderr)
        self.assertIn("UNIFIED_USING_PRIVATE_INODE_WORKSPACE_BEFORE_CHECKOUT", result.stdout)
        self.assertEqual(Path(self.env["BOOT_LOG"]).read_text().splitlines(),
                         ["image", "ext4", "mount", "checkout"])
        self.assertEqual(self.log.read_text().split()[2:], ["--server-policy"])
        self.assertEqual(list(self.stages.iterdir()), [])

    def test_only_server_policy_accepts_dashboard_resume(self):
        self.env.update(INODES="1494", KIB="5736244")
        result = self.invoke(PIN, "--server-policy", "--resume-site")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("UNIFIED_USING_PRIVATE_INODE_WORKSPACE_BEFORE_CHECKOUT", result.stdout)
        self.assertEqual(self.log.read_text().split()[2:], ["--server-policy", "--resume-site"])
        self.log.unlink()
        self.assertIn("required_inodes=1502", self.invoke(PIN, "--server-policy").stderr)
        self.assertFalse(self.log.exists())
        self.assertNotEqual(self.invoke(PIN, "--portfolio", "--resume-site").returncode, 0)
        self.assertFalse(self.log.exists())

    def test_server_policy_rejects_an_actual_shortfall_before_allocating_resources(self):
        for limits in [dict(INODES="1501"), dict(INODES="1920", KIB="4194303")]:
            with self.subTest(limits=limits):
                self.env.update(INODES="95000", KIB="5770732")
                self.env.update(limits)
                result = self.invoke(PIN, "--server-policy", "--deploy-testnet")
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("UNIFIED_INSUFFICIENT_CAPACITY path=/opt", result.stderr)
                self.assertFalse(Path(self.env["BOOT_LOG"]).exists())
                self.assertFalse(self.log.exists())
                self.assertEqual(list(self.stages.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
