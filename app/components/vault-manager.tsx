"use client";

import { useCallback, useEffect, useState } from "react";
import type { VaultAction, VaultActionResponse, VaultStatus } from "@/app/lib/types";
import { toUsdcBaseUnits } from "@/app/lib/usdc";

function usdc(baseUnits: string): string {
  return (Number(baseUnits) / 1_000_000).toFixed(2);
}

function countdown(seconds: number): string {
  if (seconds <= 0) return "Ready now";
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
          <span className="card-kicker">EXTRA PROTECTION</span>
          <h3>Solana vault</h3>
          <p className="vault-job">Holds your money and enforces limits even if you are tricked.</p>
        </div>
        <span className="network-tag">Test network</span>
      </div>

      {vault ? (
        <div className="vault-status">
          <div className="vault-stat">
            <small>Money in vault</small>
            <strong>{usdc(vault.balance)} USDC</strong>
          </div>
          <div className="vault-stat">
            <small>Most at once</small>
            <strong>{usdc(vault.perTxCap)} USDC</strong>
          </div>
          <div className="vault-stat">
            <small>Most per day</small>
            <strong>
              {usdc(vault.spentToday)} / {usdc(vault.dailyCap)} USDC
            </strong>
          </div>
          <div className="vault-stat">
            <small>Status</small>
            <strong className={vault.frozen ? "frozen" : "active"}>
              {vault.frozen ? "Frozen" : "Active"}
            </strong>
          </div>
          <div className="vault-stat vault-wide">
            <small>Approved recipients</small>
            <strong>
              {vault.allowlist.length > 0
                ? vault.allowlist.map((item) => `${item.slice(0, 6)}…${item.slice(-4)}`).join(" · ")
                : "None yet"}
            </strong>
          </div>
          {vault.pending.active && (
            <div className="vault-stat vault-wide pending">
              <small>Rule change waiting</small>
              <strong>
                {countdown(vault.pending.secondsRemaining)} · ready when the timer ends
              </strong>
            </div>
          )}
        </div>
      ) : (
        <p className="checkout-hint">You don&apos;t have a vault yet. Create one to get started.</p>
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
          Add money
        </button>
        <button
          className="button button-secondary"
          disabled={busy || !vault}
          onClick={() => void act("withdraw", { amount: toUsdcBaseUnits(withdrawAmount) })}
        >
          Take money out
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
          Most you can send at once (USDC)
          <input value={perTxCap} onChange={(event) => setPerTxCap(event.target.value)} />
        </label>
        <label>
          Most you can send per day (USDC)
          <input value={dailyCap} onChange={(event) => setDailyCap(event.target.value)} />
        </label>
        <label>
          Waiting period before rule changes (seconds)
          <input
            type="number"
            min="0"
            max="2592000"
            value={timelockSecs}
            onChange={(event) => setTimelockSecs(event.target.value)}
          />
        </label>
        <label>
          Approved recipients (wallet addresses, separated by commas)
          <input
            placeholder="wallet address, another wallet address"
            value={allowlist}
            onChange={(event) => setAllowlist(event.target.value)}
          />
        </label>
        <label>
          Add money (USDC)
          <input value={depositAmount} onChange={(event) => setDepositAmount(event.target.value)} />
        </label>
        <label>
          Take money out (USDC)
          <input value={withdrawAmount} onChange={(event) => setWithdrawAmount(event.target.value)} />
        </label>
        <label>
          Helper wallet, optional (for example an AI agent allowed to send payments)
          <input
            placeholder="optional wallet address"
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
            Propose rule change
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
            Set helper wallet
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
        Test network: play money only. Do not use real funds.
      </p>
    </div>
  );
}
