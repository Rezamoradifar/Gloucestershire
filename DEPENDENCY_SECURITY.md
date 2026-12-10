# Dependency security update — 10 December 2026

This draft updates the WebSocket dependency in response to
[GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)
(CVE-2026-140009, high severity). The CI audit of commit
`8fa5783359d9f1ad734b599cfe49e1d857b726bb` flagged the root ws 8.21.0
and its dependent ethers package. This is one underlying advisory, not
evidence of two independent bugs in application or contract code.

- Root ws: 8.23.0. Preserve ethers 6.17.0 and the existing Ganache alias.
- Website ws 8.x: 8.23.0 for ethers, viem and Solana subscriptions.
- Website ws 7.x: 7.5.14 for WalletConnect's JSON-RPC connection; retain its major version.
- Package integrity fields were cross-checked against published lockfiles at
  [NestJS v12.6.0](https://github.com/nestjs/nest/blob/v12.6.0/package-lock.json)
  and [ProjectForge 9.2.18](https://github.com/micromata/projectforge/blob/9.2.18-RELEASE/projectforge-app/package-lock.json).
- CI must independently install the locked packages from npm and audit both production dependency trees. No audit suppression or forced ethers downgrade is permitted.

This change is source-only and not yet a verified production installation.
It does not modify contract bytecode, economic rules, deployment proof,
balances, keys, or the real-money release gates. The current V10 contract is
testnet-only. Historical audit results below do not describe the current tree.

---

# Dependency security review — 13 October 2026

The frontend uses ethers 6.17.0, ws 8.21.0, Vite 6.4.4 and Vitest 5.0.4. The complete frontend npm audit reports zero known advisories. Frontend tooling requires Node 22.12+, 24, or 26+; the bundled server runtime is Node 22.23.3.

The local EVM retains the `ganache` import through an npm alias to the official unbundled `@ganache/core` 0.10.2 package. This allows npm overrides to update its dependencies rather than retaining vulnerable copies inside the bundled Ganache distribution. ws, lodash, secp256k1 and elliptic/bn.js are pinned to the reviewed versions in package.json.

Root production dependencies report zero advisories. The full root development tree has no moderate, high or critical advisories. It still reports 35 low-severity package findings propagated from the single unpatched elliptic advisory GHSA-848j-6mx2-7j84. Elliptic 6.6.1 is the latest published release at review time and remains affected. These findings are not suppressed. The local EVM uses disposable test keys; real signing keys must never be used in that environment.

This dependency update does not modify Solidity source, economics, or deployment configuration. Existing public contracts are unchanged. npm audit is a dependency check, not a smart-contract security audit. The live server must install this release before these updates affect it; the previously observed API 502 requires separate server repair.
