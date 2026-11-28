#!/usr/bin/env bash
# Remove the toolchain installed by scripts/install-toolchain.sh.
#
# Only components recorded in the installer manifest are removed by default,
# so pre-existing Rust/Node installations are left alone. Rust, nvm and Solana
# config/keys require explicit flags because other projects may use them.
#
# Usage:
#   bash scripts/uninstall-toolchain.sh --dry-run    # show what would be removed
#   bash scripts/uninstall-toolchain.sh              # ask for confirmation
#   bash scripts/uninstall-toolchain.sh --yes        # no confirmation
#   bash scripts/uninstall-toolchain.sh --yes --purge-rust --purge-node
#   bash scripts/uninstall-toolchain.sh --yes --purge-keys --project
set -euo pipefail

STATE_DIR="${CLEARGUARD_TOOLCHAIN_STATE:-$HOME/.clearguard-toolchain}"
MANIFEST="$STATE_DIR/installed"
AVM_HOME="${AVM_HOME:-$HOME/.avm}"
CARGO_BIN="${CARGO_HOME:-$HOME/.cargo}/bin"
SOLANA_INSTALL_DIR="${SOLANA_INSTALL_DIR:-$HOME/.local/share/solana/install}"
SOLANA_CONFIG_DIR="${SOLANA_CONFIG_DIR:-$HOME/.config/solana}"

YES=0
DRY=0
PURGE_RUST=0
PURGE_NODE=0
PURGE_KEYS=0
PROJECT=0

usage() {
  cat <<'USAGE'
Usage: bash scripts/uninstall-toolchain.sh [options]

Options:
  --dry-run        Print actions without changing anything
  --yes            Skip the confirmation prompt
  --purge-rust     Also run `rustup self uninstall -y` (only if the installer added Rust)
  --purge-node     Also remove nvm and the Node version installed through it
  --purge-keys     Also remove ~/.config/solana (keypairs and CLI config)
  --project        Also remove node_modules/, .next/ and target/ in this repo
  -h, --help       Show this help

Default removals: AVM + Anchor versions, Solana CLI install directory,
AVM symlinks in ~/.cargo/bin, Surfpool binary, PATH edits, and the manifest.
Shell rc files are backed up to *.clearguard-backup before editing.
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --yes) YES=1 ;;
    --purge-rust) PURGE_RUST=1 ;;
    --purge-node) PURGE_NODE=1 ;;
    --purge-keys) PURGE_KEYS=1 ;;
    --project) PROJECT=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

[[ -n "${HOME:-}" ]] || { echo "HOME is not set" >&2; exit 1; }

ITEMS=()
if [[ -f "$MANIFEST" ]]; then
  while IFS= read -r item; do
    [[ -n "$item" ]] && ITEMS+=("$item")
  done < "$MANIFEST"
else
  echo "Warning: no installer manifest at $MANIFEST."
  echo "         Falling back to known default locations; use flags for Rust/Node."
fi

recorded() {
  local item
  for item in "${ITEMS[@]}"; do
    [[ "$item" == "$1" ]] && return 0
  done
  return 1
}

recorded_prefix() {
  local item
  for item in "${ITEMS[@]}"; do
    [[ "$item" == "$1"* ]] && return 0
  done
  return 1
}

run() {
  if [[ "$DRY" -eq 1 ]]; then
    printf '    would:'
    printf ' %q' "$@"
    printf '\n'
  else
    "$@"
  fi
}

safe_rm() {
  local path="$1"
  case "$path" in
    "$HOME"/*) ;;
    *) echo "    refusing to remove path outside HOME: $path" >&2; return 1 ;;
  esac
  if [[ -e "$path" || -L "$path" ]]; then
    run rm -rf -- "$path"
  else
    printf '    absent: %s\n' "$path"
  fi
}

printf 'ClearGuard toolchain uninstaller\n'
printf '  Manifest: %s\n' "$MANIFEST"
printf '  Mode:     %s\n' "$([[ "$DRY" -eq 1 ]] && echo 'dry run' || echo 'real removal')"
if [[ "$DRY" -eq 0 && "$YES" -eq 0 ]]; then
  read -r -p 'Remove the installed toolchain? [y/N] ' answer
  [[ "$answer" == y* || "$answer" == Y* ]] || { echo "Aborted."; exit 0; }
fi

# ---------------------------------------------------------------------------
# 1. Anchor versions and AVM home
# ---------------------------------------------------------------------------
anchor_versions=()
for item in "${ITEMS[@]}"; do
  [[ "$item" == anchor:* ]] && anchor_versions+=("${item#anchor:}")
done

if ((${#anchor_versions[@]} > 0)) || recorded avm || [[ -d "$AVM_HOME" ]]; then
  if command -v avm >/dev/null 2>&1; then
    run avm nightly --disable || true
    for version in "${anchor_versions[@]}"; do
      printf '\n==> avm uninstall %s\n' "$version"
      run avm uninstall "$version" || true
    done
  else
    echo "    avm not on PATH; removing $AVM_HOME directly"
  fi
  printf '\n==> remove AVM home: %s\n' "$AVM_HOME"
  safe_rm "$AVM_HOME"

  # The AVM installer symlinks these into Cargo's bin directory. Only remove
  # symlinks that actually point into AVM_HOME.
  for name in avm anchor; do
    link="$CARGO_BIN/$name"
    if [[ -L "$link" ]] && readlink "$link" | grep -qF "$AVM_HOME"; then
      printf '\n==> remove AVM symlink: %s\n' "$link"
      run rm -f -- "$link"
    fi
  done
fi

# ---------------------------------------------------------------------------
# 2. Solana CLI
# ---------------------------------------------------------------------------
if recorded_prefix 'solana:' || recorded system-deps || [[ -d "$SOLANA_INSTALL_DIR" ]]; then
  printf '\n==> remove Solana CLI install: %s\n' "$SOLANA_INSTALL_DIR"
  safe_rm "$SOLANA_INSTALL_DIR"
  printf '\n==> remove Solana installer config: %s/install\n' "$SOLANA_CONFIG_DIR"
  safe_rm "$SOLANA_CONFIG_DIR/install"
  if [[ "$PURGE_KEYS" -eq 1 ]]; then
    printf '\n==> remove Solana keys and CLI config: %s\n' "$SOLANA_CONFIG_DIR"
    safe_rm "$SOLANA_CONFIG_DIR"
  else
    echo '    kept keypairs/config in ~/.config/solana (use --purge-keys to remove)'
  fi
fi

# ---------------------------------------------------------------------------
# 3. Optional Node/nvm cleanup
# ---------------------------------------------------------------------------
if recorded nvm || [[ "$PURGE_NODE" -eq 1 ]]; then
  if [[ "$PURGE_NODE" -eq 1 ]]; then
    NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    if [[ -s "$NVM_DIR/nvm.sh" ]]; then
      printf '\n==> nvm uninstall --lts\n'
      if [[ "$DRY" -eq 1 ]]; then
        printf '    would: nvm uninstall --lts\n'
      else
        # shellcheck source=/dev/null
        . "$NVM_DIR/nvm.sh"
        run nvm uninstall --lts || true
      fi
    fi
    printf '\n==> remove nvm directory: %s\n' "$NVM_DIR"
    safe_rm "$NVM_DIR"
  else
    echo '    kept nvm/Node (use --purge-node to remove)'
  fi
fi

# ---------------------------------------------------------------------------
# 4. Optional Rust cleanup
# ---------------------------------------------------------------------------
if recorded rust || [[ "$PURGE_RUST" -eq 1 ]]; then
  if [[ "$PURGE_RUST" -eq 1 ]] && command -v rustup >/dev/null 2>&1; then
    printf '\n==> rustup self uninstall -y\n'
    run rustup self uninstall -y
  else
    echo '    kept Rust (use --purge-rust to remove)'
  fi
fi

# ---------------------------------------------------------------------------
# 5. Surfpool binary
# ---------------------------------------------------------------------------
if recorded surfpool; then
  for candidate in "$HOME/.local/bin/surfpool" "$HOME/bin/surfpool"; do
    if [[ -e "$candidate" || -L "$candidate" ]]; then
      printf '\n==> remove Surfpool binary: %s\n' "$candidate"
      run rm -f -- "$candidate"
    fi
  done
fi

# ---------------------------------------------------------------------------
# 6. Shell rc cleanup
# ---------------------------------------------------------------------------
clean_rc() {
  local file="$1"
  [[ -f "$file" ]] || return 0
  local tmp backup
  tmp="$(mktemp)"
  awk '
    /# >>> ClearGuard toolchain >>>/ { in_block = 1; next }
    /# <<< ClearGuard toolchain <<</ { in_block = 0; next }
    in_block { next }
    /\.local\/share\/solana\/install\/active_release\/bin/ { next }
    /Added by AVM installer/ { next }
    /\.avm\/bin/ && /PATH/ { next }
    /NVM_DIR/ || /nvm\.sh/ { if (purge_node == 1) next }
    { print }
  ' purge_node="$PURGE_NODE" "$file" > "$tmp"

  if cmp -s "$file" "$tmp"; then
    printf '    unchanged: %s\n' "$file"
    rm -f "$tmp"
    return
  fi
  if [[ "$DRY" -eq 1 ]]; then
    printf '    would clean: %s\n' "$file"
    rm -f "$tmp"
    return
  fi
  backup="$file.clearguard-backup"
  [[ -e "$backup" ]] || cp -p "$file" "$backup"
  mv "$tmp" "$file"
  printf '    cleaned %s (backup: %s)\n' "$file" "$backup"
}

rc_files=()
for item in "${ITEMS[@]}"; do
  [[ "$item" == rc:* ]] && rc_files+=("${item#rc:}")
done
rc_files+=("$HOME/.zshrc" "$HOME/.bashrc" "$HOME/.bash_profile" "$HOME/.profile")

printf '\n==> clean PATH edits from shell configuration\n'
seen=()
for rc in "${rc_files[@]}"; do
  duplicate=0
  for s in "${seen[@]}"; do [[ "$s" == "$rc" ]] && duplicate=1; done
  [[ "$duplicate" -eq 1 ]] && continue
  seen+=("$rc")
  clean_rc "$rc"
done

# ---------------------------------------------------------------------------
# 7. Optional project build artifacts and manifest
# ---------------------------------------------------------------------------
if [[ "$PROJECT" -eq 1 ]]; then
  repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  for artifact in node_modules .next target; do
    printf '\n==> remove project artifact: %s/%s\n' "$repo_root" "$artifact"
    safe_rm "$repo_root/$artifact"
  done
fi

printf '\n==> remove installer manifest: %s\n' "$STATE_DIR"
safe_rm "$STATE_DIR"

printf '\nDone. Restart your shell so the removed PATH entries disappear.\n'
