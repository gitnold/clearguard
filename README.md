# ClearGuard

**ClearGuard is a Solana checkout with a policy preflight.** It checks the
recipient, token mint, and payment amount before asking Pollar to send a
payment. Pollar provides Google sign-in, a Solana wallet, payment submission,
and optional sponsored transfer fees.

The working Pollar checkout is an application-level policy flow, not an
on-chain vault. The Anchor Policy Vault is implemented, tested, and deployed on
devnet at `9p76d8FbQMSfsRid1NUokJEbTAwWfon55SbsA8QZhGGK`; the vault is not yet
connected to the Pollar checkout.

## What works in this repo

- Pollar React integration: Google sign-in and Solana `sendPayment`.
- A server-side payment preflight that blocks an unapproved recipient, token
  mint, or malformed amount, and flags amounts above the configured USDC limit.
- Best-effort site verification with Firecrawl: the optional site URL supplied
  at checkout is scraped server-side for GitHub links, checked against a small
  known-good map, and screened for lookalike domains. Unknown or unreachable
  sites produce a warning finding, never a block on their own.
- Server-side confirmation of the returned signature against Solana: the payer
  must sign one exact SPL-token transfer to the configured merchant, for the
  configured mint and amount, before the checkout shows it as confirmed.
- An interactive threat demo at `/sandbox`, comparing an approved recipient
  with an untrusted one. It does not submit transactions.
- A prompt-injection payment-request simulation at `/agent`. It is not a live
  autonomous agent and does not submit transactions.
- A polished checkout flow that requires a separate user action to approve a
  payment through Pollar.
- A separate Anchor vault with owner deposits/withdrawals, operator-only
  allowlisted transfers, per-transfer and rolling daily caps, owner freeze
  controls, timelocked cap/allowlist updates, operator rotation, and pending
  change cancellation. It is deployed on devnet but is not part of the
  checkout flow.

## Run locally

Requires Node.js 20+ and Rust.

```bash
npm ci
cp .env.local.example .env.local
# Set the Pollar, Firecrawl and Solana values listed below.
npm test
npm run typecheck
cargo test -p clearguard
npm run dev
```

### Pollar and Solana configuration

In the Pollar dashboard:

1. Use **Test mode** while developing; enable **Solana** and Google sign-in.
2. Configure a Solana merchant destination and the USDC mint for that network.
3. Under **Wallets → Sponsored fees**, enable sponsored Solana token transfers
   and confirm the Pollar app's Solana fee wallet is funded. Sponsorship is
   controlled by the dashboard policy, not by this repo.
4. Copy the publishable key into `.env.local`.

Set these local values:

```dotenv
NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY=
NEXT_PUBLIC_CLEAR_GUARD_MERCHANT_ADDRESS=
NEXT_PUBLIC_SOLANA_USDC_MINT=
NEXT_PUBLIC_SOLANA_CLUSTER=devnet
CLEAR_GUARD_MAX_USDC=10
SOLANA_RPC_URL=https://api.devnet.solana.com
FIRECRAWL_API_KEY=
```

Use the merchant address and USDC mint for the same network enabled in Pollar.
The checkout sends integer base units (USDC has six decimals) via
`sendPayment({ chain: "SOLANA", ... })`. Set `NEXT_PUBLIC_SOLANA_CLUSTER` to
match the transaction network so explorer links are accurate.
`SOLANA_RPC_URL` is used by the server to check transaction status and payment
details; use an RPC endpoint for the same cluster.

`FIRECRAWL_API_KEY` is also server-only: it is read in `app/lib/verifySite.ts`
and never sent to the browser. Site scrapes use an 8-second timeout and a
five-minute in-process cache. If Firecrawl is slow or unavailable, the preflight
reports `SITE_UNVERIFIED` (medium) rather than failing or blocking the payment.
Add trusted merchant domains to `KNOWN_GOOD` in that file.

Do not put Pollar secret/API keys in `NEXT_PUBLIC_*` variables. The checkout
uses only the publishable key in the browser. Do not commit `.env.local`.

### Policy Vault: test and deploy to devnet

Requires the Rust toolchain, Anchor 1.2.2, and Solana CLI 4.1.2 (versions are
pinned in `Anchor.toml`).

```bash
cargo test -p clearguard                 # 4 unit tests
npm run typecheck
anchor build                             # also generates target/idl/clearguard.json
anchor test --skip-build --provider.cluster localnet --validator legacy   # 14 integration tests
bash scripts/deploy-devnet.sh
```

Always pass `--provider.cluster localnet --validator legacy` to `anchor test`:
the default cluster is devnet, and Anchor 1.2's default Surfpool validator is
not installed here. The script checks the deployer balance, syncs both cluster
IDs in `Anchor.toml`, rebuilds, deploys with the IDL, and runs
`solana program show`.

Deployment details:

- Program ID: `9p76d8FbQMSfsRid1NUokJEbTAwWfon55SbsA8QZhGGK` (matching
  `declare_id!` and both `[programs.*]` entries).
- The deployer wallet defaults to `~/.config/solana/id.json` (override with
  `ANCHOR_WALLET`). It needs roughly 2 SOL; check with
  `solana balance --url devnet`. The public RPC `solana airdrop` endpoint is
  closed, so fund the wallet with a web faucet such as
  <https://faucet.solana.com>. Devnet only; never use mainnet funds.
- The program keypair is `target/deploy/clearguard-keypair.json`, which is
  gitignored. Back it up privately: it fixes the program address, and the
  deployer wallet is the upgrade authority. A fresh clone needs its own
  keypair; run `anchor build`, then `anchor keys sync --provider.cluster devnet`
  and `anchor keys sync --provider.cluster localnet`, commit the updated IDs,
  and rebuild before deploying.
- An interrupted deploy can leave `target/deploy/clearguard-upgrade-buffer.json`
  and a partial on-chain buffer. `anchor program deploy` resumes it once the
  deployer is funded. To abandon it instead, use
  `solana program close <BUFFER_ADDRESS> --url devnet --keypair "$WALLET"`;
  reclaiming also needs SOL.
- Do not commit keypairs or private keys, and do not put key material in
  `.env.local` values.

Current devnet deployment (deployed 2026-11-29):

- Program: `9p76d8FbQMSfsRid1NUokJEbTAwWfon55SbsA8QZhGGK` —
  [Solana Explorer](https://explorer.solana.com/address/9p76d8FbQMSfsRid1NUokJEbTAwWfon55SbsA8QZhGGK?cluster=devnet)
- ProgramData: `4g8gtj3eEZTpK2gWZ3DbFdXq9oEcZPk2Vq4qH2JTkopH`; upgrade
  authority: `DeFHjJwLWp5sakG9PUtftBrZHw4xHwXyEd66g4NvEJtQ`
- IDL uploaded on-chain with the program (metadata account
  `2qTnX3LX7czMaHmoTogSd3BVQErknzcxQxPHqEN33nNM`).
- Live smoke test passed: `initialize_vault`
  (`4nMztLTEHScSBxQ9TG6js2WhZ92rbzo9WBvCUFVs3wTt7Wx1vCmR35KQEcDVQY2puPwS6aEp74XkhgiiEq4bEifa`),
  deposit, allowlisted `execute_transfer`
  (`2qfK8wj6ss8CQPcPXWRu5HgXZFzyrd3Ek8CyfS4B99Aa9v29zPJS95gXMY5JfYiHzSKr2pFXTv99x4EurbEtAURH`),
  freeze rejection, unfreeze, and owner withdrawal. Remaining deployer balance
  is about 0.86 SOL, enough for further upgrades but should be topped up before
  heavy use.

## Demo flow

1. Start the app and open `/`.
2. Connect with Google through Pollar.
3. Enter a payment amount and, optionally, the URL of the site requesting it.
   Choose **Review payment**. The preflight compares the configured merchant
   address, USDC mint, amount cap, and (when supplied) the site's Firecrawl
   findings.
4. If allowed, choose **Confirm** to start a Pollar payment. Review and approve
   it in Pollar. The app checks the returned signature against confirmed Solana
   transaction data before showing a verified receipt. If confirmation is
   delayed, choose **Check confirmation** to retry; the explorer link is
   provided for reference but is not itself treated as verification.
5. Open `/sandbox` to compare approved and untrusted recipients, or `/agent` to
   simulate a prompt-injected payment request. These are policy simulations,
   not on-chain transactions.

## Current boundaries and next build steps

- The payment preflight is server-side application logic. It is not a Solana
  program guard; a client that bypasses this web app can submit other
  transactions.
- The Anchor program is deployed on devnet and has local-validator coverage;
  upgrades require SOL in the deployer wallet and the private program keypair.
  Do not reuse the app owner's wallet as the program upgrade authority. The
  current Pollar checkout sends directly to the merchant and does not use this
  vault.
  The vault is a separate custodial flow: users deposit tokens into a
  PDA-controlled account, and the configured operator releases only
  policy-approved transfers. The vault owner can withdraw their own tokens.
- The vault source currently targets classic SPL Token accounts, not
  Token-2022. Its caps are integer token base units (for USDC, six decimals).
  Policy cap and allowlist changes are timelocked; the owner can replace the
  operator immediately for recovery.
- General transaction decoding, agent execution, Supabase persistence, and
  spoken warnings remain incomplete. Site verification is best-effort: its
  findings inform the decision but do not replace checking the URL yourself.
  Payment verification currently supports one top-level SPL-token transfer;
  other transaction shapes are rejected rather than shown as paid.
- Pollar's sponsored-fee behavior depends on your Pollar dashboard and funded
  fee wallet. This repository cannot enable sponsorship by itself.

Before claiming on-chain enforcement for checkout, the app still needs an
explicitly separate checkout path that routes transfers through the vault. A
vault deposit puts
tokens under the program's PDA authority until the owner withdraws them or the
authorized operator releases them. Never use mainnet funds with this prototype.

The intended vault instruction flow is: the owner initializes the vault with a
mint, limits, allowlist, and operator; the owner deposits tokens; the operator
executes only an allowlisted transfer within the on-chain caps; or the owner
withdraws tokens back to an owner-controlled token account. The owner can also
freeze transfers and queue a timelocked policy update.

## Integration references

- [Pollar Quickstart](https://docs.pollar.xyz/docs/getting-started/quickstart)
- [Pollar payment UI and Solana `sendPayment`](https://docs.pollar.xyz/docs/guides/payments-ui)
- [Pollar sponsored fees](https://docs.pollar.xyz/docs/operator-guide/wallets/sponsorship)
