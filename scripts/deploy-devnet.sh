#!/usr/bin/env bash
# Build, verify, and deploy/upgrade the ClearGuard Policy Vault on devnet.
#
# Prerequisites:
#   - Anchor 1.2.2 / Solana 4.1.2 (pinned in Anchor.toml)
#   - A deployer wallet at ~/.config/solana/id.json (override with ANCHOR_WALLET)
#   - Devnet SOL from https://faucet.solana.com (the public RPC airdrop is closed)
#   - target/deploy/clearguard-keypair.json (created by `anchor build` if absent)
#
# Usage:
#   bash scripts/deploy-devnet.sh
#   MIN_BALANCE_SOL=3 bash scripts/deploy-devnet.sh
#
# Private keys are never printed. Back up the deployer and program keypairs.

set -euo pipefail

PROGRAM_NAME="clearguard"
PROGRAM_ID="9p76d8FbQMSfsRid1NUokJEbTAwWfon55SbsA8QZhGGK"
RPC_URL="${SOLANA_RPC_URL:-https://api.devnet.solana.com}"
WALLET="${ANCHOR_WALLET:-$HOME/.config/solana/id.json}"
PROGRAM_KEYPAIR="target/deploy/${PROGRAM_NAME}-keypair.json"
MIN_BALANCE_SOL="${MIN_BALANCE_SOL:-2}"

fail() {
  echo "error: $*" >&2
  exit 1
}

command -v anchor >/dev/null 2>&1 || fail "anchor CLI not found"
command -v solana >/dev/null 2>&1 || fail "solana CLI not found"
[[ -f "$WALLET" ]] || fail "deployer wallet not found at $WALLET; create one with: solana-keygen new --no-bip39-passphrase -o \"$WALLET\""

# anchor build generates the program keypair on a fresh checkout.
echo "==> Building program and IDL"
anchor build
[[ -f "$PROGRAM_KEYPAIR" ]] || fail "expected program keypair at $PROGRAM_KEYPAIR"

ACTUAL_ID="$(solana-keygen pubkey "$PROGRAM_KEYPAIR")"
[[ "$ACTUAL_ID" == "$PROGRAM_ID" ]] || fail "program keypair pubkey $ACTUAL_ID does not match committed ID $PROGRAM_ID. Generate a new keypair and run 'anchor keys sync --provider.cluster devnet' and 'anchor keys sync --provider.cluster localnet', commit the updated IDs, then re-run."

# Anchor 1.2 manages declare_id! and both cluster ID entries in Anchor.toml.
echo "==> Syncing declared program IDs"
anchor keys sync --provider.cluster devnet --provider.wallet "$WALLET"
anchor keys sync --provider.cluster localnet --provider.wallet "$WALLET"

# Rebuild after sync so the deployed .so includes the final declare_id!.
anchor build

echo "==> Checking deployer balance"
DEPLOYER="$(solana address --keypair "$WALLET")"
BALANCE="$(solana balance --url "$RPC_URL" --keypair "$WALLET" | awk '{print $1}')"
echo "deployer: $DEPLOYER"
echo "balance:  $BALANCE SOL"
awk -v balance="$BALANCE" -v minimum="$MIN_BALANCE_SOL" 'BEGIN { exit !(balance >= minimum) }' \
  || fail "need at least ${MIN_BALANCE_SOL} devnet SOL (program rent plus a temporary upgrade buffer); fund $DEPLOYER at https://faucet.solana.com and re-run"

if [[ -f "target/deploy/${PROGRAM_NAME}-upgrade-buffer.json" ]]; then
  echo "note: an interrupted deploy buffer is present; anchor will resume it automatically."
  echo "      If it is no longer needed: solana program close <BUFFER_ADDRESS> --url devnet --keypair \"$WALLET\""
fi

echo "==> Deploying $PROGRAM_NAME ($PROGRAM_ID) to devnet"
anchor program deploy \
  -p "$PROGRAM_NAME" \
  --provider.cluster devnet \
  --provider.wallet "$WALLET" \
  --program-keypair "$PROGRAM_KEYPAIR"

echo "==> Verifying program account"
solana program show "$PROGRAM_ID" --url "$RPC_URL"

echo "Deployment complete. Keep $PROGRAM_KEYPAIR and $WALLET private and backed up."
