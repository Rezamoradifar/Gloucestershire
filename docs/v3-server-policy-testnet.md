# V10 server activity policy

The isolated BNB Testnet dashboard is `/server-policy-test/`. The server
stores a wallet's 24-hour earnings activity window and checks it before
signing, sending, or retrying an hourly accrual. The dashboard reads that same
server decision. Activation, expiry, renewal, and revocation require no chain
transaction or wallet signature.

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

`enable` starts a fresh 24-hour window. `disable` revokes the permission for
future accruals as soon as the server reads the change. The atomic root-owned
file is bound to the V10 vault in its deployment proof. The public status
endpoint returns an individual wallet's activity, while the filesystem policy
remains controlled by the server operator.

An unobserved, previously signed accrual stays in the keeper journal during
revocation. The keeper can reconcile a confirmed receipt and only retries the
saved transaction after the server approves that wallet again.
