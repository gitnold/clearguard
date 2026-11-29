# ClearGuard

**ClearGuard is a Solana checkout with a policy preflight.** It inspects the
payment intent and, when configured, the requesting site before Pollar submits
a payment. Pollar provides sign-in, a Solana wallet, payment submission, and
optional sponsored fees.

The direct Pollar checkout is the default. A devnet Anchor policy vault is
available as an explicit opt-in path with on-chain caps, an allowlist, freeze
controls, and timelocked policy updates. Never use mainnet funds with this
prototype.

## What works in this repo

- Pollar sign-in and Solana `sendPayment`.
- Server-side payment preflight for recipient, mint, amount cap, and optional
  site URL.
- Transaction inspection for durable nonces, delegation, authority changes,
  owner reassignment, unexpected closes, unknown programs, over-cap transfers,
  and recipients outside the allowlist. The same evaluator protects the agent
  and the opt-in vault path.
- Best-effort site checks with lookalike detection and a short-lived cache;
  unavailable site checks produce a warning, never a silent block.
- Server-side confirmation of the returned signature against Solana before a
  receipt is shown.
- Optional activity history for checks and agent runs.
- Spoken warn/block summaries when text-to-speech is configured.
- `/sandbox` builds real, decodable transactions for inspection without
  broadcasting them.
- `/agent` runs a scripted prompt-injection drill with preflight and on-chain
  rejection layers.
- A devnet vault UI for creation, deposits, withdrawals, caps, allowlist,
  freeze/unfreeze, pending changes, and operator rotation.

## Run locally

Requires Node.js 20+. Rust is only needed for the program unit tests.

```bash
npm ci
cp .env.local.example .env.local
# Fill in values for your own devnet setup.
npm test
npm run typecheck
npm run build
npm run dev
```

Configuration is intentionally devnet-only. The template shows which values
are browser-safe and which stay on the server; never commit real values.

## Deploying

This is a standard Next.js App Router project; Vercel auto-detects it. Put the
values from `.env.local.example` into your host's environment. Browser-visible
values are read at build time, so redeploy after changing them; server secrets
are read at runtime and never sent to the browser.

The browser only calls same-origin `/api/*` routes, so no localhost API URL or
separate backend is needed. Register every deployed origin with Pollar; each
preview URL needs its own entry. Optional services degrade gracefully when
unset. Vault and agent routes require server-held devnet keys and remain
disabled otherwise.

### Demo keys for the vault and `/agent`

The vault and prompt-injection drill need a server-held devnet keypair. Create
one locally and fund it on the test network:

```bash
solana-keygen new --no-bip39-passphrase --outfile clearguard-demo.keypair.json
solana address -k clearguard-demo.keypair.json
solana airdrop 2 "$(solana address -k clearguard-demo.keypair.json)" --url devnet
```

`*.keypair.json` is gitignored. Fund devnet USDC as well if you want deposits
and vault checkout.

- **Local:** set `OPERATOR_KEYPAIR_PATH=./clearguard-demo.keypair.json`. The
  same key is used as the owner unless `VAULT_OWNER_KEYPAIR_PATH` is also set.
- **Vercel:** do not use a file path. Add `OPERATOR_SECRET_KEY` in
  **Settings → Environment Variables** and paste the full JSON number array
  from the keypair file. Optionally add `VAULT_OWNER_SECRET_KEY` with the same
  value. Apply it to Production and Preview, then redeploy.

The configured keypair must own and operate an initialized, funded vault. A
brand-new key needs a vault created from the page before the drill can submit
its rejected devnet transaction. Never commit the keypair or paste it into
chat, issues, or logs.

## Demo flow

1. Open `/` and sign in with Pollar.
2. Enter an amount and, optionally, the URL of the site requesting payment.
   Choose **Review payment**.
3. If allowed, choose **Confirm**, approve in Pollar, and wait for the app to
   confirm the signature on Solana.
4. Warn and block results show a risk report and, when configured, a spoken
   warning. Blocks cannot be overridden.
5. If server-side vault keys are configured, create/fund a vault, then opt into
   **Use ClearGuard vault** before checkout. The on-chain policy enforces caps,
   allowlist, and freeze state.
6. Open `/sandbox` to compare a valid transaction with a drainer, or `/agent`
   for the prompt-injection drill. The sandbox does not broadcast; the agent
   demo may submit a deliberately rejected devnet transfer.

## Boundaries

- The direct checkout preflight is server-side application logic, not an
  on-chain guard. Only the opt-in vault path has on-chain enforcement.
- The vault demo uses server-held keys. It is not a production custody model.
- The program targets classic SPL Token accounts, not Token-2022. Amounts are
  integer base units; policy changes are timelocked.
- Site checks and speech are best-effort. Missing configuration leaves a
  readable warning rather than breaking checkout.
- Sponsored fees depend on the Pollar account; this repository cannot enable
  them by itself.

## Integration references

- [Pollar Quickstart](https://docs.pollar.xyz/docs/getting-started/quickstart)
- [Pollar payment UI and Solana `sendPayment`](https://docs.pollar.xyz/docs/guides/payments-ui)
- [Next.js App Router](https://nextjs.org/docs/app)
