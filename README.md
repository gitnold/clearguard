# ClearGuard

**ClearGuard is a Solana checkout with a policy preflight.** It checks the
recipient, token mint, and payment amount before asking Pollar to send a
payment. Pollar provides Google sign-in, a Solana wallet, payment submission,
and optional sponsored transfer fees.

The direct Pollar checkout remains the default application-level flow. The
Anchor Policy Vault is implemented, tested, and deployed on devnet at
`9p76d8FbQMSfsRid1NUokJEbTAwWfon55SbsA8QZhGGK`; checkout can now opt into a
separate vault path that enforces caps and the allowlist on-chain. Never use
mainnet funds with this prototype.

## What works in this repo

- Pollar React integration: Google sign-in and Solana `sendPayment`.
- A server-side payment preflight that blocks an unapproved recipient, token
  mint, or malformed amount, and flags amounts above the configured USDC limit.
- Transaction inspection (`POST /api/check`) using documented `web3.js` and
  SPL decoders: durable nonces, delegation, authority changes, owner
  reassignment, foreign account closes, unknown programs, over-cap transfers,
  and recipients outside the allowlist. The same evaluator protects the agent
  and the opt-in vault checkout.
- Best-effort site verification with Firecrawl: the optional site URL is
  scraped server-side for GitHub links, screened for lookalike domains, and
  cached in process and Supabase. jup.ag is accepted after a successful scrape;
  other unknown or unreachable sites produce a medium finding, never a block on
  their own.
- Server-side confirmation of the returned signature against Solana: the payer
  must sign, and a matching USDC transfer must appear in top-level or inner
  instructions, before checkout shows a verified receipt.
- Supabase persistence for checks, agent runs, vault registrations, and the
  site-verification cache; `/api/activity` is a read-only demo view.
- Spoken warnings: warn/block modals call `/api/speak` (ElevenLabs Flash v2.5)
  and auto-play an MP3, with replay and an explicit warn override. Blocks
  cannot be overridden. Amounts are spelled out in words for natural TTS.
- An interactive threat demo at `/sandbox` that builds real, decodable
  transactions for inspection without broadcasting them.
- A scripted prompt-injection drill at `/agent`: two layers (preflight and
  on-chain rejection) contain an agent that holds a server-side operator key;
  runs are logged to Supabase. Use `npm run agent:demo` against a running app.
- A devnet vault frontend for creation, deposits, withdrawals, caps, allowlist,
  freeze/unfreeze, pending-change countdown, propose/apply/cancel, and operator
  rotation. Checkout has an explicit opt-in vault toggle.
- A deployed Anchor vault with owner deposits/withdrawals, operator-only
  allowlisted transfers, per-transfer and rolling daily caps, owner freeze
  controls, timelocked cap/allowlist updates, operator rotation, and pending
  change cancellation.

## Run locally

Requires Node.js 20+ and Rust.

```bash
npm ci
cp .env.local.example .env.local
# Set the Pollar, Solana, Firecrawl, Supabase, ElevenLabs and vault values below.
npm test
npm run typecheck
npm run build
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

### Supabase persistence

Apply `supabase/schema.sql` in the Supabase SQL editor (or `supabase db push`),
then set:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
```

The publishable key (formerly `anon`) is browser-safe; the secret key (formerly
`service_role`) is read only by server routes. The current app reads only the
secret key; the publishable key is listed for future browser/Auth use. Legacy
`SUPABASE_SERVICE_ROLE_KEY` is still accepted as a server-side fallback.
Persistence is additive: if these variables are missing, checks and the demo
keep working without saved history. `NEXT_PUBLIC_SUPABASE_ANON_KEY` is no longer
used by the app.

### Spoken warnings

Set `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID`; `/api/speak` returns MP3
from `eleven_flash_v2_5`. With no keys, the modal still shows the text and a
"Spoken warning unavailable" state instead of breaking checkout.

### Devnet vault keys and agent

The vault frontend and scripted agent use server-held devnet keypairs for this
demo custody model. Create two separate devnet keypairs with
`solana-keygen new -o <path>` (never commit them), fund them from a devnet
faucet, and point to the files:

```dotenv
VAULT_OWNER_KEYPAIR_PATH=/absolute/path/to/owner.json
OPERATOR_KEYPAIR_PATH=/absolute/path/to/operator.json
```

`~` is expanded. Locally, prefer file paths; Vercel Functions cannot read local
files, so use inline JSON secret variables there. Without configured keys,
`/api/vault`, `/api/vault-checkout`, and `/api/agent-run` return 503; the rest
of the app still works. The UI shows
the real program ID from `NEXT_PUBLIC_CLEAR_GUARD_PROGRAM_ID` or `PROGRAM_ID`
(defaulting to the deployed devnet address).

## Deploy to Vercel

Vercel auto-detects this Next.js App Router project. Use Node.js 20+; the build
command is `npm run build`. Rust and Anchor are not needed for the web deploy —
the Policy Vault program is already on devnet. Never point any value in this
section at mainnet or use mainnet funds.

### Environment variables

Set these under **Project Settings → Environment Variables**, separately for
Production and Preview. `NEXT_PUBLIC_*` values are inlined into the browser
bundle during `next build`: set them before you build and redeploy after any
change. Every other variable is read at runtime by Route Handlers and is never
sent to the browser.

| Variable | Used by | Set it? | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` | Browser (`PollarProvider`) | Required | Pollar publishable key only. Never put a secret key in a `NEXT_PUBLIC_*` variable. |
| `NEXT_PUBLIC_CLEAR_GUARD_MERCHANT_ADDRESS` | Browser + server preflight/confirmation | Required | Devnet merchant recipient; must match the Pollar dashboard. |
| `NEXT_PUBLIC_SOLANA_USDC_MINT` | Browser + server | Required | Devnet USDC mint on the same network as the merchant and Pollar app. |
| `NEXT_PUBLIC_SOLANA_CLUSTER` | Browser + server | Set to `devnet` | Controls explorer links and the server RPC fallback. |
| `NEXT_PUBLIC_CLEAR_GUARD_PROGRAM_ID` | Browser + server | Optional | Defaults to the deployed devnet address. `PROGRAM_ID` is a server-only fallback. This address is public. |
| `NEXT_PUBLIC_SUPABASE_URL` | Server persistence (the prefix is historical) | Required for history | Apply `supabase/schema.sql` first. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser-safe Supabase key | Optional today | Not read by the current app; set it if you add Supabase Auth or browser access later. |
| `SUPABASE_SECRET_KEY` | Server persistence | Required for history | Legacy `SUPABASE_SERVICE_ROLE_KEY` is a fallback; use one of them. |
| `CLEAR_GUARD_MAX_USDC` | Server preflight | Optional, default `10` | Whole-token USDC cap. |
| `SOLANA_RPC_URL` | Server confirmation/vault/agent | Recommended | Use a devnet RPC; the public fallback is heavily rate-limited. |
| `FIRECRAWL_API_KEY` | Server site check | Optional | Without it, checks emit `SITE_UNVERIFIED` (medium), never a block. |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Server `/api/speak` | Optional | Without them, the modal shows the warning text and an unavailable state. |
| `VAULT_OWNER_SECRET_KEY`, `OPERATOR_SECRET_KEY` | Server vault/agent | Optional, devnet only | Inline JSON keypair arrays as encrypted Vercel secrets. Leave unset for a public Production deployment; see below. |
| `AGENT_ATTACKER_ADDRESS`, `AGENT_AMOUNT_USDC` | Server agent drill | Optional | Demo-only attacker address and USDC amount. |
| `AGENT_API_BASE_URL` | Local `npm run agent:demo` script | Not a Vercel app variable | Set it in your shell when running the demo against a deployed URL. |

Do not set `VAULT_OWNER_KEYPAIR_PATH` or `OPERATOR_KEYPAIR_PATH` on Vercel:
Functions do not ship your local keypair files, and the vault/agent endpoints
are unauthenticated demo routes. If you enable them, use dedicated devnet-only
keys and treat that deployment as private. Direct Pollar checkout and
transaction inspection do not need either key.

### How the deployed frontend links to everything

- **APIs:** every browser call is a same-origin relative path (`/api/...`), so
  it resolves to `https://<your-deployment>/api/...` automatically. There is no
  `NEXT_PUBLIC_API_URL`, no localhost API base URL, and no separate backend to
  deploy. The only localhost default left is in `scripts/agent-demo.ts`.
- **Pollar:** `PollarProvider` uses the build-time publishable key. Add the real
  Production domain and each Preview URL under **Pollar Dashboard → Developers
  → Websites → Allowed origins** (for example `https://clearguard.vercel.app`,
  `https://clearguard-git-main-<team>.vercel.app`, and any custom domain).
  Wildcard subdomains are not accepted; add each host explicitly. Keep
  `http://localhost:3000` only for local development. If you add an OAuth
  callback later, also add it under **Allowed redirect URIs**; the current app
  has no separate callback route. Dashboard allowlist changes take effect
  immediately, but changing the publishable key requires a redeploy.
- **Solana:** the browser talks only to Pollar's hosted wallet UI. Signature
  checks, vault reads, and agent transactions come from server Route Handlers
  using `SOLANA_RPC_URL` and `NEXT_PUBLIC_SOLANA_CLUSTER`. Explorer links are
  built from the signature plus that cluster, so they keep working off localhost.
- **Supabase / Firecrawl / ElevenLabs / vault:** server-only; the browser never
  sees their keys. Vercel Functions cannot read local keypair files, so use the
  inline JSON secret variables above if you want the opt-in vault and agent on a
  private devnet deployment. Without them those endpoints return 503 and the
  rest of the app keeps working.
- **Agent demo script:** run
  `AGENT_API_BASE_URL=https://<deployment-host> npm run agent:demo` from your
  machine. The built-in `http://localhost:3000` default applies only to that
  script, not to the deployed web app.

### Deploy checklist

1. Import the repo; framework Next.js, Node.js 20+, build command
   `npm run build`.
2. Add the variables above for Production and Preview. Preview deployments need
   their own Pollar allowed origin.
3. Deploy and smoke-test `/`, `/sandbox`, `/agent`, and `/api/activity`. The
   setup notice on `/` means a `NEXT_PUBLIC_*` value was missing at build time.
4. Redeploy after changing any `NEXT_PUBLIC_*` value. Changing only a server
   secret also needs a new deployment to refresh the runtime environment.

## Policy Vault: test and deploy to devnet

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
- Do not commit keypairs or private keys. Prefer private keypair file paths in
  `.env.local` over inline JSON; neither belongs in version control.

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
5. To use the vault path, set the keypair paths above, create/fund a vault in
   the **Policy vault** section, then tick **Use ClearGuard vault** before
   checkout. The app inspects the intended transfer, then submits an
   operator-signed `execute_transfer`; the deployed program enforces caps,
   allowlist, and freeze state. This is opt-in and does not alter the direct
   Pollar payment.
6. Open `/sandbox` to compare a valid transaction with a drainer transaction,
   or `/agent` to run the prompt-injection drill. The first does not broadcast;
   the agent may submit a deliberately rejected devnet transfer when you choose
   the on-chain rejection demo.

## Current boundaries and next build steps

- The direct Pollar preflight is server-side application logic. It is not a
  Solana program guard; a client that bypasses this web app can submit other
  transactions. Only the opt-in vault path has on-chain enforcement.
- The vault demo uses server-held owner/operator keypairs. A real product needs
  user-held wallets and a signing handshake; never use this custody model or
  these env values with real funds. The program upgrade authority must stay
  separate from the app owner keypair.
- The Anchor program targets classic SPL Token accounts, not Token-2022. Caps
  are integer token base units (for USDC, six decimals). Cap and allowlist
  changes are timelocked; operator rotation is immediate for recovery.
- Site verification is best-effort: Firecrawl outages fall back to cached links
  or a medium finding. Its findings inform the decision but do not replace
  checking the URL yourself. Payment confirmation accepts matching top-level
  or inner SPL/spl-token-2022 transfers; other shapes are not shown as paid.
- Speech requires ElevenLabs credentials; without them the warning text is
  still shown. Agent runs that bypass preflight submit real devnet transactions
  so the program can reject them; the bypass exists only for the demo.
- Pollar's sponsored-fee behavior depends on your Pollar dashboard and funded
  fee wallet. This repository cannot enable sponsorship by itself.

A vault deposit puts tokens under the program's PDA authority until the owner
withdraws them or the authorized operator releases them. The operator can only
release allowlisted transfers within the on-chain caps, and the owner can freeze
transfers or queue a timelocked policy update. Never use mainnet funds with
this prototype.

Future work: user-held vault keys in the browser, receipt persistence beyond
the demo dashboard, a browser-extension guard for arbitrary sites, and
Token-2022 support in the program.

## Integration references

- [Pollar Quickstart](https://docs.pollar.xyz/docs/getting-started/quickstart)
- [Pollar payment UI and Solana `sendPayment`](https://docs.pollar.xyz/docs/guides/payments-ui)
- [Pollar sponsored fees](https://docs.pollar.xyz/docs/operator-guide/wallets/sponsorship)
- [Pollar allowed origins and redirect URIs](https://docs.pollar.xyz/docs/operator-guide/developers/domains)
- [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables)
- [Vercel environment variables](https://vercel.com/docs/environment-variables)
