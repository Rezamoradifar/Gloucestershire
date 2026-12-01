# V10 server activity policy

The isolated BNB Testnet dashboard is `/server-policy-test/`. A user selects
**Activate for 24 hours · Free** and signs a wallet message. The server verifies
the signature and saves the activity window for that wallet. The dashboard
shows the server's timer, and the keeper checks the same activity status before
signing, sending, or retrying an hourly accrual. A new message can renew the
window after expiry. Each challenge expires after five minutes and is single-use.
This activation uses a message signature with no network transaction or gas.

The vault retains its registration, principal, suspension and VIP checks.
Only the designated earnings keeper can call the hourly accrual methods.
Recorded claims, withdrawals, and individual network milestone claims follow
the portfolio accounting rules independently of the server earnings window.

## Install the isolated test profile

The pinned release uses `--server-policy --deploy-testnet`. After deployment
the testnet administrator grants the displayed `UNIFIED_KEEPER_ADDRESS` the
vault's `EARNINGS_KEEPER_ROLE`. Fund the keeper with at least 0.001 tBNB and
rerun installation to enable the test dashboard's wallet actions.

The separate keeper timer is `global-v3-server-policy-keeper-testnet.timer`.
The keeper pays gas when it records an actual hourly claim. The contract
activation role and timer from the V9 design are unnecessary for this profile.

## Manage a wallet from the server

From the installed worker release, use its configured Node runtime as root.
Replace `$wallet` with the test account's public wallet address.

```sh
node scripts/v3-server-activity-policy.mjs enable "$wallet"
node scripts/v3-server-activity-policy.mjs status "$wallet"
node scripts/v3-server-activity-policy.mjs disable "$wallet"
```

`enable` starts a fresh 24-hour window. `disable` invalidates the current
window for future accruals. The user can sign again to start a new window.
The root-owned policy file is bound to the V10 vault in its deployment proof.
The activation API applies the operator's policy when it returns a wallet's
status.

An unobserved, previously signed accrual stays in the keeper journal during
revocation. The keeper can reconcile a confirmed receipt and only retries the
saved transaction after the server approves that wallet again.
