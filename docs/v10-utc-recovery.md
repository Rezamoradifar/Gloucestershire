# UTC and read-only recovery for Global V10

This update does not modify the contracts, financial rules, keys, API routes or deployment safeguards. All financial activity remains BNB Testnet (chain 97) only.

## Time

The contract uses Unix-second block timestamps. The existing V10 worker and signed server activity windows use elapsed seconds. The dashboard identifies its last verified block in UTC; commercial feeds retain their own source timestamps in UTC. No browser time can credit earnings. The new market example is an explicitly selected simulation, never a provider feed or member ledger.

Use UTC and synchronized NTP on the new server. Setting the time zone does **not** make every capital addition accrue at the same instant: existing V10 lots become eligible after their individual one-hour test intervals. The existing keeper timer is a polling timer, not a financial settlement clock. An immutable contract cannot be changed by installing this website. A shared settlement boundary, different interest period, or new economic model requires separate review and explicit migration; do not backdate or fabricate claims.

## Recovery

Do not deploy a new empty vault in place of a previous vault. The recovery inventory performs two independent chain-97 reads at one confirmed block, including public members and outstanding liabilities. It does not import data or make a transaction.

From the exact source checkout after installing its root locked dependencies:

```bash
umask 077
node scripts/audit-v10-recovery-readonly.mjs PUBLIC_VAULT --limit 10 > /root/global-recovery.json
```

Pass a known public creation hash using `--tx 0x...` to verify the pinned creation code, receipt, runtime, token and roles using the original release verifier on both providers. Without the creation hash, output is explicitly candidate-only. A verified proof candidate is output for review, not installed. Use `--start`, `--limit` and the same `--block` for later pages; compare the returned block hash. Amounts are raw 18-decimal test-token units. A read failure exports no inventory.

Off-chain tickets, nicknames, notification state, API credentials, activation history and pending worker journals require a separately preserved backup. They cannot be manufactured from chain state. Recover these securely and review pending requests and keeper roles before starting any signing worker. Never import guessed proof files, overwrite member history, disclose credentials or represent test-token balances as real funds.

The original deployment scripts pin the old domain and host; adapt and review the deployment environment for the new domain without bypassing those checks. Test the exact pinned contract and restored API before enabling wallet writes.
