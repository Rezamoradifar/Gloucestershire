# Isolated read-only recovery preview — 10 December 2026

This is a temporary branch to publish the Black Editorial frontend without the
currently vulnerable upstream WalletConnect/AppKit QR dependency tree.
The original QR implementation and its integration tests remain on
codex/global-v10-black-editorial-20261210. This branch is not a production wallet
release. Injected browser wallet selection remains available for read-only views.

Two independently checked BNB Testnet contracts:

- V7 historical accounts: 0x156a308187b1Aa5897b82d617E583AD4687c8c09.
- V10 isolated preview: 0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7.

At the observed chain-97 blocks on 10 December, V7 had 14 members and two
withdrawal requests; V10 had no members. The installer re-verifies the public
creation transactions and runtime on two RPCs before embedding the identities.
It builds separate static read-only pages. It never writes a proof into the
production state directory, restores private server state, sends transactions,
enables keeper services or changes the financial terms.

The replacement domain uses /#dashboard for historical V7 accounts and
/server-policy-test/ for V10. The missing API, history relay, support tickets,
external commerce credentials and keeper journals are not restored by static
publication. Do not send funds or regard test-token claims as real money.

The publishing script is root-operated and gated on production dependency audits,
all frontend tests, exact source revision, existing preview markers and local
HTTPS checks. It retains a root-owned backup and rolls back on failed publication.
The agent does not acquire unrestricted root privileges.
