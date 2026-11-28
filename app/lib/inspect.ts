import type { Finding } from "./types";

/**
 * Decode a base64-encoded Solana transaction and return deterministic findings.
 *
 * Detection table from the plan (implement in Phase 3):
 *   DURABLE_NONCE     first instruction is System AdvanceNonceAccount  (high)
 *   TOKEN_DELEGATE    SPL Approve / ApproveChecked                     (high)
 *   SET_AUTHORITY     SPL SetAuthority                                 (critical)
 *   OWNER_REASSIGN    System Assign / AssignWithSeed                  (critical)
 *   CLOSE_ACCOUNT     SPL CloseAccount to a foreign address           (high)
 *   UNKNOWN_PROGRAM   program ID not on the known-programs list        (medium)
 *   OVER_CAP          amount exceeds vault per_tx_cap                 (high)
 *   NOT_ALLOWLISTED   recipient not in vault allowlist                (high)
 *
 * Read @solana/web3.js and SPL docs before implementing decoders; do not guess
 * instruction layouts. Keep this function pure so it is easy to unit test.
 */
export function inspectTransaction(
  _txBase64: string,
  _vaultOwner: string,
): Finding[] {
  return [];
}
