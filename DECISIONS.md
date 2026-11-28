# Decisions

The plan says: read the SDK docs first; if a doc contradicts the plan, the doc
wins and the change is recorded here.

| Date | Topic | Decision | Reason / doc link |
| --- | --- | --- | --- |
| scaffold | SDK versions | `latest` in `package.json`; pin after first successful build | Avoid guessing versions before docs are checked |
| scaffold | Pollar packages | `@pollar/core`, `@pollar/react` from the plan | Verify against `https://docs.pollar.xyz/llms-full.txt` during Phase 1 Spike A |
| scaffold | Token accounts in Anchor stubs | `UncheckedAccount` with `/// CHECK:` | Keep the scaffold buildable; replace with SPL `TokenAccount` in Phase 2 |
| scaffold | `set_operator` timelock | Instant owner-only update | The owner already authorizes every operator change; keeping the change immediate provides operator-key recovery. Cap and recipient allowlist changes remain timelocked. |
| toolchain | Anchor install method | AVM, version 1.2.2 by default | Docs suggest 1.1.2, but AVM 1.2.x resolves the project toolchain; using 1.2.2 with matching crates avoids legacy Solana downloads and hidden prompts |
| toolchain | Toolchain pinning | `[toolchain]` in `Anchor.toml`: anchor 1.2.2, solana 4.1.2, npm | Prevents AVM from resolving versions via old Cargo deps and prompting during `anchor --version` |
| toolchain | Solana CLI install | `https://release.anza.xyz/v4.1.2/install` (overridable via `SOLANA_CHANNEL`) | Aligns with Anchor 1.2.2's recommended Solana version; no official uninstall command exists, so cleanup removes its documented install directory |
| toolchain | Uninstall scope | Manifest-driven; Rust/Node/keys are opt-in flags | Avoid deleting pre-existing Rust, nvm or devnet keypairs used elsewhere |
| 2026-11-28 | Hackathon MVP focus | Ship the Pollar Solana checkout and policy preflight before attempting the unfinished vault | The repo's Anchor instructions are no-ops; official Pollar 0.12 docs support `PollarProvider`, Google login and `sendPayment({ chain: 'SOLANA', ... })`; sponsored transfer fees are dashboard-configured. Do not claim on-chain enforcement until the vault is implemented and deployed. |
| 2026-11-28 | Payment preflight | Compare recipient and mint to configured values and enforce a maximum USDC amount using integer base units | Fail closed when configuration is absent or payment parameters do not match. This is an application-level check, not an on-chain guarantee. |
| 2026-11-28 | Policy Vault path | Keep the verified Pollar direct checkout unchanged; develop the Anchor vault as a separate opt-in Devnet flow | A vault requires users to deposit into a PDA-controlled token account before an operator can release funds. This changes custody and payment UX, so it must not be silently substituted for Pollar's direct merchant payment. The owner can withdraw their own funds; operator releases enforce the on-chain policy. |
| 2026-11-29 | Firecrawl SDK v4 | Use the default `Firecrawl` export and `scrape(url, { formats: ['markdown', 'links'], timeout })`, not the legacy `FirecrawlAppV1.scrapeUrl` | Installed typings (`@mendable/firecrawl-js` 4.57.0) export v2 as default; its `scrape` method is documented at `https://docs.firecrawl.dev/llms.txt`. The API key stays server-side in `app/lib/verifySite.ts`. |
| 2026-11-29 | Site check failure mode | Scrape errors, timeouts, and missing keys produce `SITE_UNVERIFIED` (medium) findings; results are cached in-process for five minutes | A third-party outage must not block a checkout or throw from the preflight. The plan mentions Supabase caching, but no cache table exists in `supabase/schema.sql`, so the in-memory cache avoids a new migration. |
