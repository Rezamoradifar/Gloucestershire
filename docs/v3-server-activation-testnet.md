# V9 server-managed activation on BNB Testnet

The separate dashboard route is `/server-activation-test/`. The vault uses
the V7 portfolio accounting rules with a restricted server role for activation.
Each confirmed activation remains valid for 24 hours. The server starts renewing
approved accounts after 23 hours and pays the testnet transaction fee.

The worker requires an explicit approval for each wallet. The contract still
requires registration, at least 10 test USDT of principal, an unsuspended account,
and VIP verification above 50,000 test USDT. The existing accrual keeper records
eligible hourly claims separately from activation.

## Prepare and test

```sh
node scripts/compile-global-v3-unified-testnet.mjs --server-activation
node --test test/v3-server-activation.test.mjs
```

An approved live testnet installation uses the pinned
`scripts/start-v3-unified-release.sh` with the release commit and
`--server-activation --deploy-testnet`. To republish against an existing verified
V9 deployment, use `--server-activation` alone. The isolated route stays read-only
until its accrual keeper has test gas and the wallet build is installed.

## Configure the server decision

1. In the installed worker checkout under
   `/opt/global-v3-server-activation-worker/<release-sha>`, run
   `node scripts/run-v3-server-activation.mjs --init-key` as root. The command
   outputs the activator address and saves the separate private key on the server.
2. The testnet vault administrator grants that address
   `SERVER_ACTIVATOR_ROLE` on the verified V9 vault and funds it with tBNB.
   The activation worker rejects a signer that also holds an administrator,
   manager, funder, or guardian role.
3. Create root-owned mode-0600
   `/var/lib/globaldroptrade/v3-server-activation-testnet/approved-wallets.json`
   with an array of up to 50 entries. Start with `[]`. An entry has a public
   `wallet` address and a JSON boolean `enabled`. Write replacements atomically.
   Use `false` to revoke an existing window. Removing the entry stops future
   renewals and allows any previously confirmed window to expire.
4. From the pinned project checkout, set `release_sha` to the installed commit
   and `proof_digest` to the independently verified V9 proof SHA-256. Run
   `bash scripts/install-v3-server-activation-timer.sh "$release_sha" "$proof_digest"`.
5. Confirm `ACTIVE_CONFIRMED` in the
   `global-v3-server-activator-testnet.service` journal. The test dashboard
   shows the window after the confirmed block refresh. The next eligible
   hourly accrual should independently appear in the account's history.

The activation service persists the signed transaction before broadcast and
verifies three confirmations and the matching event before reporting success.
If a prepared transaction's approval changed during an interruption, inspect
the original transaction hash and nonce in the private activation journal.
