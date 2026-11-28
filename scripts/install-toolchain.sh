#!/usr/bin/env bash
# Install the Solana CLI and Anchor CLI (via AVM, the recommended method).
#
# Steps follow the official Solana docs:
#   https://solana.com/developers/docs/intro/installation/dependencies
#
# Nothing runs until you execute this script. It is idempotent: existing tools
# are skipped unless --force is passed. Each completed step is recorded in a
# manifest so scripts/uninstall-toolchain.sh can undo only what was installed.
#
# Usage:
#   bash scripts/install-toolchain.sh                       # Solana 4.1.2 + AVM/Anchor 1.2.2
#   bash scripts/install-toolchain.sh --no-system-deps       # skip apt packages
#   bash scripts/install-toolchain.sh --with-node            # Node via nvm (TS tests)
#   bash scripts/install-toolchain.sh --with-surfpool        # optional local validator
#   ANCHOR_VERSION=latest bash scripts/install-toolchain.sh
#   SOLANA_CHANNEL=beta bash scripts/install-toolchain.sh
set -euo pipefail

ANCHOR_VERSION="${ANCHOR_VERSION:-1.2.2}"
SOLANA_CHANNEL="${SOLANA_CHANNEL:-v4.1.2}"
SOLANA_VERSION="${SOLANA_VERSION:-4.1.2}"
NVM_VERSION="${NVM_VERSION:-v0.40.3}"
STATE_DIR="${CLEARGUARD_TOOLCHAIN_STATE:-$HOME/.clearguard-toolchain}"
MANIFEST="$STATE_DIR/installed"

SYSTEM_DEPS=1
WITH_NODE=0
WITH_SURFPOOL=0
FORCE=0

usage() {
  cat <<'USAGE'
Usage: bash scripts/install-toolchain.sh [options]

Options:
  --no-system-deps     Skip Linux apt dev packages (build-essential, protobuf, ...)
  --with-node          Install Node LTS with nvm (needed for Anchor TypeScript tests)
  --with-surfpool      Install the Surfpool CLI (solana-test-validator replacement)
  --force              Reinstall/reactivate tools that already exist
  --anchor-version V   Anchor CLI version for AVM (default: 1.2.2, or $ANCHOR_VERSION)
  --solana-channel C   Agave release channel/tag (default: v4.1.2, or $SOLANA_CHANNEL)
  -h, --help           Show this help

Environment:
  ANCHOR_VERSION, SOLANA_CHANNEL, SOLANA_VERSION, NVM_VERSION,
  CLEARGUARD_TOOLCHAIN_STATE (manifest directory; defaults to ~/.clearguard-toolchain)
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-system-deps) SYSTEM_DEPS=0 ;;
    --with-node) WITH_NODE=1 ;;
    --with-surfpool) WITH_SURFPOOL=1 ;;
    --force) FORCE=1 ;;
    --anchor-version)
      [[ $# -ge 2 ]] || { echo "--anchor-version needs a value" >&2; exit 2; }
      ANCHOR_VERSION="$2"; shift ;;
    --solana-channel)
      [[ $# -ge 2 ]] || { echo "--solana-channel needs a value" >&2; exit 2; }
      SOLANA_CHANNEL="$2"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

command -v curl >/dev/null 2>&1 || { echo "curl is required" >&2; exit 1; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# AVM resolves the toolchain from [toolchain] in Anchor.toml when `anchor` is
# invoked. Pin it before any anchor call, otherwise AVM probes Cargo.toml and
# may stop at an interactive prompt that is invisible when output is piped.
pin_toolchain() {
  local file="$ROOT/Anchor.toml" tmp
  [[ -f "$file" ]] || return 0
  tmp="$(mktemp)"
  awk -v av="$ANCHOR_VERSION" -v sv="$SOLANA_VERSION" '
    /^\[toolchain\]/ {
      in_tc = 1
      print "[toolchain]"
      print "anchor_version = \"" av "\""
      print "solana_version = \"" sv "\""
      print "package_manager = \"npm\""
      next
    }
    in_tc && /^\[/ { in_tc = 0 }
    in_tc { next }
    { print }
  ' "$file" > "$tmp"
  if grep -q '^\[toolchain\]' "$file"; then
    mv "$tmp" "$file"
  else
    {
      cat "$tmp"
      printf '\n[toolchain]\nanchor_version = "%s"\nsolana_version = "%s"\npackage_manager = "npm"\n' \
        "$ANCHOR_VERSION" "$SOLANA_VERSION"
    } > "$file.new"
    mv "$file.new" "$file"
    rm -f "$tmp"
  fi
  printf '    pinned Anchor.toml to anchor %s / solana %s\n' "$ANCHOR_VERSION" "$SOLANA_VERSION"
}

record() {
  mkdir -p "$STATE_DIR"
  touch "$MANIFEST"
  grep -qxF "$1" "$MANIFEST" || printf '%s\n' "$1" >> "$MANIFEST"
}

have() {
  grep -qxF "$1" "$MANIFEST" 2>/dev/null
}

step() { printf '\n==> %s\n' "$*"; }
skip() { printf '    skip: %s\n' "$*"; }

detect_rc() {
  case "$(basename "${SHELL:-/bin/bash}")" in
    zsh)  printf '%s\n' "${ZDOTDIR:-$HOME}/.zshrc" ;;
    bash) printf '%s\n' "$HOME/.bashrc" ;;
    fish) printf '%s\n' "$HOME/.config/fish/config.fish" ;;
    *)    printf '%s\n' "$HOME/.profile" ;;
  esac
}

# All PATH edits this script makes live inside a clearly marked block so the
# uninstall script can remove them precisely.
add_path_block() {
  local rc begin end
  rc="$(detect_rc)"
  begin="# >>> ClearGuard toolchain >>>"
  end="# <<< ClearGuard toolchain <<<"
  if grep -Fq "$begin" "$rc" 2>/dev/null; then
    skip "PATH block already present in $rc"
    return
  fi
  mkdir -p "$(dirname "$rc")"
  touch "$rc"
  {
    printf '\n%s\n' "$begin"
    printf '%s\n' "$@"
    printf '%s\n' "$end"
  } >> "$rc"
  printf '    added PATH block to %s\n' "$rc"
  record "rc:$rc"
}

printf 'ClearGuard toolchain installer\n'
printf '  Anchor version: %s (via AVM)\n' "$ANCHOR_VERSION"
printf '  Solana channel: %s\n' "$SOLANA_CHANNEL"
printf '  Manifest:       %s\n' "$MANIFEST"

# ---------------------------------------------------------------------------
# 1. OS prerequisites (docs: Linux tab)
# ---------------------------------------------------------------------------
if [[ "$SYSTEM_DEPS" -eq 1 ]]; then
  case "$(uname -s)" in
    Linux)
      if [[ -r /etc/os-release ]] && grep -qiE 'debian|ubuntu|mint' /etc/os-release; then
        SUDO=()
        if [[ "$(id -u)" -eq 0 ]]; then
          :
        elif command -v sudo >/dev/null 2>&1; then
          SUDO=(sudo)
        else
          skip "apt packages (no sudo and not root)"
        fi
        if [[ "$(id -u)" -eq 0 || "${#SUDO[@]}" -gt 0 ]]; then
          step "Installing Linux development dependencies"
          "${SUDO[@]}" apt-get update
          "${SUDO[@]}" apt-get install -y \
            build-essential pkg-config libudev-dev llvm libclang-dev \
            protobuf-compiler libssl-dev
          record system-deps
        fi
      else
        skip "apt packages (non-Debian Linux); see the docs .rpm tab"
      fi
      ;;
    Darwin)
      step "macOS: run 'xcode-select --install' if the command-line tools are missing"
      ;;
    *) skip "OS-specific prerequisites (unsupported platform)" ;;
  esac
else
  skip "system dependencies (--no-system-deps)"
fi

# ---------------------------------------------------------------------------
# 2. Rust / rustup (needed by cargo install for AVM)
# ---------------------------------------------------------------------------
if ! command -v cargo >/dev/null 2>&1 || [[ "$FORCE" -eq 1 ]]; then
  step "Installing Rust with rustup"
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
  record rust
else
  skip "Rust ($(rustc --version 2>/dev/null || echo 'cargo found'))"
fi
if [[ -f "$HOME/.cargo/env" ]]; then
  # shellcheck source=/dev/null
  . "$HOME/.cargo/env"
fi

# ---------------------------------------------------------------------------
# 3. Solana CLI (Agave installer, docs: Install Solana CLI)
# ---------------------------------------------------------------------------
if command -v solana >/dev/null 2>&1; then
  if [[ "$FORCE" -eq 1 ]]; then
    step "Updating Solana CLI through agave-install"
    if command -v agave-install >/dev/null 2>&1; then
      agave-install update
    else
      sh -c "$(curl -sSfL "https://release.anza.xyz/${SOLANA_CHANNEL}/install")"
    fi
  else
    skip "Solana CLI ($(solana --version 2>/dev/null))"
  fi
else
  step "Installing Solana CLI (channel: $SOLANA_CHANNEL)"
  sh -c "$(curl -sSfL "https://release.anza.xyz/${SOLANA_CHANNEL}/install")"
  record "solana:$SOLANA_CHANNEL"
fi
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
solana --version || { echo "Solana CLI verification failed" >&2; exit 1; }

# ---------------------------------------------------------------------------
# 4. AVM (docs: Install Anchor CLI > AVM)
# ---------------------------------------------------------------------------
if ! command -v avm >/dev/null 2>&1 || [[ "$FORCE" -eq 1 ]]; then
  step "Installing Anchor Version Manager"
  cargo install --git https://github.com/otter-sec/anchor avm --force
  record avm
else
  skip "AVM ($(avm --version 2>/dev/null))"
fi
export PATH="${AVM_HOME:-$HOME/.avm}/bin:$HOME/.cargo/bin:$PATH"
avm --version || { echo "AVM verification failed" >&2; exit 1; }

# ---------------------------------------------------------------------------
# 5. Anchor CLI version through AVM
# ---------------------------------------------------------------------------
step "Pinning the project toolchain"
pin_toolchain

# The documented workaround: the nightly AVM installer can leave the nightly
# channel on, which breaks `avm use`. Disable it before selecting a version.
avm nightly --disable >/dev/null 2>&1 || true

step "Installing Anchor CLI $ANCHOR_VERSION with AVM"
avm install "$ANCHOR_VERSION" || true # already installed is fine
step "Activating Anchor CLI $ANCHOR_VERSION"
avm use "$ANCHOR_VERSION"
record "anchor:$ANCHOR_VERSION"

# Never call `anchor --version` with stdout piped or stderr suppressed: the
# AVM stub resolves the project toolchain and may prompt, and a hidden prompt
# hangs forever. Give it a closed stdin and a timeout instead, then show output.
if command -v timeout >/dev/null 2>&1; then
  step "Verifying anchor --version (timeout 90s, non-interactive)"
  anchor_output="$(timeout 90 anchor --version </dev/null 2>&1 || true)"
  printf '%s\n' "$anchor_output"
  grep -qF "$ANCHOR_VERSION" <<< "$anchor_output" ||
    echo "    warning: version check did not report $ANCHOR_VERSION"
else
  echo "    skip version check (timeout unavailable); run 'anchor --version' yourself"
fi

# AVM 1.2.x only prints the `cargo build-sbf --install-only` command when
# platform-tools are missing; it does not install them automatically.

# ---------------------------------------------------------------------------
# 6. Node via nvm (optional; Anchor TypeScript tests need Node)
# ---------------------------------------------------------------------------
if [[ "$WITH_NODE" -eq 1 ]]; then
  if [[ ! -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
    step "Installing nvm $NVM_VERSION"
    curl -o- "https://raw.githubusercontent.com/nvm-sh/nvm/${NVM_VERSION}/install.sh" | bash
    record nvm
  else
    skip "nvm (${NVM_DIR:-$HOME/.nvm})"
  fi
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck source=/dev/null
  . "$NVM_DIR/nvm.sh"
  step "Installing Node LTS"
  nvm install --lts
  nvm use --lts
  node --version
else
  skip "nvm/Node setup (--with-node)"
fi

# ---------------------------------------------------------------------------
# 7. Surfpool CLI (optional)
# ---------------------------------------------------------------------------
if [[ "$WITH_SURFPOOL" -eq 1 ]]; then
  if ! command -v surfpool >/dev/null 2>&1; then
    step "Installing Surfpool CLI"
    curl --proto '=https' --tlsv1.2 -sSfL https://run.surfpool.run/ | bash
    record surfpool
  else
    skip "Surfpool CLI ($(surfpool --version 2>/dev/null))"
  fi
  export PATH="$HOME/.local/bin:$PATH"
  surfpool --version
else
  skip "Surfpool CLI (--with-surfpool)"
fi

# ---------------------------------------------------------------------------
# 8. Persist PATH entries and report
# ---------------------------------------------------------------------------
path_lines=(
  'export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"'
  "export PATH=\"${AVM_HOME:-$HOME/.avm}/bin:\$PATH\""
)
if [[ "$WITH_SURFPOOL" -eq 1 ]]; then
  path_lines+=('export PATH="$HOME/.local/bin:$PATH"')
fi
add_path_block "${path_lines[@]}"

printf '\nDone.\n'
printf '  solana: %s\n' "$(solana --version 2>/dev/null || echo unavailable)"
printf '  anchor: %s (via AVM)\n' "$ANCHOR_VERSION"
printf '  Restart your shell (or source "%s") to pick up PATH changes.\n' "$(detect_rc)"
printf '  To remove everything later: bash scripts/uninstall-toolchain.sh\n'
