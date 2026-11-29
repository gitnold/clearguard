"use client";

import { useCallback, useEffect, useState } from "react";
import type { VaultAction, VaultActionResponse, VaultStatus } from "@/app/lib/types";
import { toUsdcBaseUnits } from "@/app/lib/usdc";

function usdc(baseUnits: string): string {
  return (Number(baseUnits) / 1_000_000).toFixed(2);
}

function countdown(seconds: number): string {
  if (seconds <= 0) return "Ready to apply";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return `${hours}h ${minutes}m ${rest}s`;
}

export function VaultManager() {
  const [vault, setVault] = useState<VaultStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [signature, setSignature] = useState("");
  const [explorer, setExplorer] = useState("");
  const [perTxCap, setPerTxCap] = useState("2");
  const [dailyCap, setDailyCap] = useState("5");
  const [allowlist, setAllowlist] = useState("");
  const [timelockSecs, setTimelockSecs] = useState("3600");
  const [depositAmount, setDepositAmount] = useState("5");
  const [withdrawAmount, setWithdrawAmount] = useState("1");
  const [operator, setOperator] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/vault", { cache: "no-store" });
      const body = await response.json();
      if (response.ok) {
        setVault(body as VaultStatus);
        setError("");
      } else if (response.status !== 503) {
        setVault(null);
      }
    } catch {
      // Status polling is best effort; keep the last known vault visible.
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function act(action: VaultAction, extra: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    setSignature("");
    try {
      const response = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const body = (await response.json()) as VaultActionResponse & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Vault action failed");
      setSignature(body.signature);
      setExplorer(body.explorerUrl);
      if (body.vault) setVault(body.vault);
      else await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Vault action failed");
    } finally {
      setBusy(false);
    }
  }

  const parsedAllowlist = allowlist
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  return (
    <div className="vault-manager">
      <div className="vault-head">
        <div>
          <span className="card-kicker">DEVNET POLICY VAULT</span>
          <h3>Protect funds on-chain</h3>
        </div>
        <span className="network-tag">DEVNET</span>
      </div>

      {vault ? (
        <div className="vault-status">
          <div className="vault-stat">
            <small>Balance</small>
            <strong>{usdc(vault.balance)} USDC</strong>
          </div>
          <div className="vault-stat">
            <small>Per-tx cap</small>
            <strong>{usdc(vault.perTxCap)} USDC</strong>
          </div>
          <div className="vault-stat">
            <small>Daily cap</small>
            <strong>
              {usdc(vault.spentToday)} / {usdc(vault.dailyCap)} USDC
            </strong>
          </div>
          <div className="vault-stat">
            <small>State</small>
            <strong className={vault.frozen ? "frozen" : "active"}>
              {vault.frozen ? "Frozen" : "Active"}
            </strong>
          </div>
          <div className="vault-stat vault-wide">
            <small>Allowlist</small>
            <strong>
              {vault.allowlist.length > 0
                ? vault.allowlist.map((item) => `${item.slice(0, 6)}…${item.slice(-4)}`).join(" · ")
                : "Empty"}
            </strong>
          </div>
          {vault.pending.active && (
            <div className="vault-stat vault-wide pending">
              <small>Pending policy change</small>
              <strong>
                {countdown(vault.pending.secondsRemaining)} · apply after timelock
              </strong>
            </div>
          )}
        </div>
      ) : (
        <p className="checkout-hint">No vault yet. Create one with the form below.</p>
      )}

      <div className="vault-actions">
        <button
          className="button button-primary"
          disabled={busy || !!vault}
          onClick={() =>
            void act("create", {
              perTxCap: toUsdcBaseUnits(perTxCap),
              dailyCap: toUsdcBaseUnits(dailyCap),
              allowlist: parsedAllowlist,
              timelockSecs: Number(timelockSecs),
              ...(operator ? { operator } : {}),
            })
          }
        >
          Create vault
        </button>
        <button
          className="button button-secondary"
          disabled={busy || !vault}
          onClick={() => void act("deposit", { amount: toUsdcBaseUnits(depositAmount) })}
        >
          Deposit
        </button>
        <button
          className="button button-secondary"
          disabled={busy || !vault}
          onClick={() => void act("withdraw", { amount: toUsdcBaseUnits(withdrawAmount) })}
        >
          Withdraw
        </button>
        <button
          className="button button-danger"
          disabled={busy || !vault || vault.frozen}
          onClick={() => void act("freeze")}
        >
          Freeze
        </button>
        <button
          className="button button-secondary"
          disabled={busy || !vault || !vault.frozen}
          onClick={() => void act("unfreeze")}
        >
          Unfreeze
        </button>
      </div>

      <div className="vault-fields">
        <label>
          Per-tx cap (USDC)
          <input value={perTxCap} onChange={(event) => setPerTxCap(event.target.value)} />
        </label>
        <label>
          Daily cap (USDC)
          <input value={dailyCap} onChange={(event) => setDailyCap(event.target.value)} />
        </label>
        <label>
          Timelock (seconds)
          <input
            type="number"
            min="0"
            max="2592000"
            value={timelockSecs}
            onChange={(event) => setTimelockSecs(event.target.value)}
          />
        </label>
        <label>
          Allowlist (comma-separated owner addresses)
          <input
            placeholder="merchant address, agent address"
            value={allowlist}
            onChange={(event) => setAllowlist(event.target.value)}
          />
        </label>
        <label>
          Deposit (USDC)
          <input value={depositAmount} onChange={(event) => setDepositAmount(event.target.value)} />
        </label>
        <label>
          Withdraw (USDC)
          <input value={withdrawAmount} onChange={(event) => setWithdrawAmount(event.target.value)} />
        </label>
        <label>
          Operator address (optional)
          <input
            placeholder="defaults to OPERATOR_SECRET_KEY"
            value={operator}
            onChange={(event) => setOperator(event.target.value)}
          />
        </label>
      </div>

      {vault && (
        <div className="vault-actions">
          <button
            className="button button-secondary"
            disabled={busy}
            onClick={() =>
              void act("propose", {
                perTxCap: toUsdcBaseUnits(perTxCap),
                dailyCap: toUsdcBaseUnits(dailyCap),
                allowlist: parsedAllowlist,
              })
            }
          >
            Propose policy change
          </button>
          <button className="button button-secondary" disabled={busy} onClick={() => void act("apply")}>
            Apply change
          </button>
          <button className="button button-secondary" disabled={busy} onClick={() => void act("cancel")}>
            Cancel change
          </button>
          <button
            className="button button-secondary"
            disabled={busy || !operator}
            onClick={() => void act("set-operator", { operator })}
          >
            Set operator
          </button>
        </div>
      )}

      {signature && (
        <p className="success-message">
          <a href={explorer} target="_blank" rel="noreferrer">
            View vault transaction {signature.slice(0, 12)}… ↗
          </a>
        </p>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      <p className="checkout-hint">
        Devnet demo: owner and operator keypairs live on the server. Do not use
        this custody model for real funds.
      </p>
    </div>
  );
}
