"use client";

import { PollarProvider, usePollar } from "@pollar/react";
import { useState } from "react";
import { RiskModal } from "@/app/components/risk-modal";
import type {
  Decision,
  Finding,
  PaymentCheckRequest,
  PaymentCheckResponse,
  PaymentConfirmationResponse,
  VaultCheckoutResponse,
} from "@/app/lib/types";
import { toUsdcBaseUnits } from "@/app/lib/usdc";

const apiKey = process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY;
const merchantAddress = process.env.NEXT_PUBLIC_CLEAR_GUARD_MERCHANT_ADDRESS ?? "";
const usdcMint = process.env.NEXT_PUBLIC_SOLANA_USDC_MINT ?? "";
const cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet";

export function PollarCheckout() {
  if (!apiKey) {
    return (
      <div className="setup-notice">
        <span className="status-dot" />
        <div>
          <strong>Pollar setup needed</strong>
          <p>
            Add the Pollar publishable key, merchant Solana address, and USDC
            mint to <code>.env.local</code> to enable live checkout.
          </p>
        </div>
      </div>
    );
  }

  return (
    <PollarProvider client={{ apiKey }}>
      <Checkout />
    </PollarProvider>
  );
}

function Checkout() {
  const { isAuthenticated, wallets, login, logout, sendPayment } =
    usePollar();
  const [amount, setAmount] = useState("2.50");
  const [siteUrl, setSiteUrl] = useState("");
  const [preflight, setPreflight] = useState<PaymentCheckResponse | null>(null);
  const [checkedPayment, setCheckedPayment] = useState<{
    destination: string;
    amount: string;
    mint: string;
    originUrl?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [signature, setSignature] = useState("");
  const [confirmation, setConfirmation] =
    useState<PaymentConfirmationResponse | null>(null);
  const [useVault, setUseVault] = useState(false);
  const [vaultResult, setVaultResult] = useState<VaultCheckoutResponse | null>(null);
  const [overrideAccepted, setOverrideAccepted] = useState(false);
  const [riskModal, setRiskModal] = useState<{
    decision: Decision;
    findings: Finding[];
    spokenSummary?: string;
    action: "direct" | "vault";
  } | null>(null);
  const solanaWallet = wallets.find((item) => item.chain === "SOLANA");

  async function checkPayment(
    destination = merchantAddress,
    paymentAmount = amount,
    site = siteUrl.trim(),
  ) {
    const payment: PaymentCheckRequest = {
      destination,
      amount: paymentAmount,
      mint: usdcMint,
      ...(site ? { originUrl: site } : {}),
    };
    setBusy(true);
    setMessage("");
    setSignature("");
    setConfirmation(null);
    setPreflight(null);
    setCheckedPayment(null);
    setVaultResult(null);
    setOverrideAccepted(false);
    setRiskModal(null);
    try {
      const response = await fetch("/api/payment-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payment),
      });
      const body = (await response.json()) as PaymentCheckResponse & { error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? "Could not check this payment");
      }
      setPreflight(body);
      setCheckedPayment(payment);
      if (body.decision !== "allow") {
        setRiskModal({
          decision: body.decision,
          findings: body.findings,
          spokenSummary: body.spokenSummary,
          action: "direct",
        });
      }
    } catch (error) {
      setPreflight(null);
      setMessage(error instanceof Error ? error.message : "Payment check failed");
    } finally {
      setBusy(false);
    }
  }

  async function verifyPayment(
    txSignature: string,
    paymentAmount: string,
    payer: string,
  ) {
    setMessage("Checking Solana for payment confirmation…");
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try {
        const response = await fetch("/api/payment-confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            signature: txSignature,
            payer,
            amount: paymentAmount,
          }),
        });
        const body = await response.json();
        if (
          response.status === 422 &&
          typeof body === "object" &&
          body !== null &&
          "status" in body &&
          body.status === "failed"
        ) {
          const result = body as PaymentConfirmationResponse;
          setConfirmation(result);
          setMessage(result.error ?? "The Solana transaction did not match this payment.");
          return;
        }
        if (!response.ok) {
          throw new Error(body.error ?? "Could not verify this payment");
        }

        const result = body as PaymentConfirmationResponse;
        setConfirmation(result);
        if (result.status === "confirmed") {
          setMessage("Payment confirmed on Solana.");
          return;
        }
        if (result.status === "failed") {
          setMessage(result.error ?? "The Solana transaction failed.");
          return;
        }
      } catch (error) {
        setConfirmation(null);
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not verify the payment with Solana",
        );
        return;
      }

      if (attempt < 7) {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    }

    setMessage("Payment submitted; Solana has not confirmed it yet. Check again shortly.");
  }

  async function pay() {
    if (!preflight) return;
    if (preflight.decision === "block") return;
    if (preflight.decision === "warn" && !overrideAccepted) {
      setRiskModal({
        decision: "warn",
        findings: preflight.findings,
        spokenSummary: preflight.spokenSummary,
        action: "direct",
      });
      return;
    }
    if (!solanaWallet?.address) {
      setMessage("A connected Solana wallet is required to make this payment.");
      return;
    }
    if (
      !checkedPayment ||
      checkedPayment.destination !== merchantAddress ||
      checkedPayment.amount !== amount ||
      checkedPayment.mint !== usdcMint ||
      (checkedPayment.originUrl ?? "") !== siteUrl.trim()
    ) {
      setPreflight(null);
      setCheckedPayment(null);
      setMessage("Payment details changed. Review the payment again.");
      return;
    }
    setBusy(true);
    setMessage("");
    setConfirmation(null);
    try {
      const response = await sendPayment({
        chain: "SOLANA",
        destination: merchantAddress,
        amount: toUsdcBaseUnits(amount),
        mint: usdcMint,
      });
      if (response.status === "success" || response.status === "pending") {
        setSignature(response.hash);
        await verifyPayment(response.hash, amount, solanaWallet.address);
      } else if (response.status === "cosign_pending") {
        setMessage("Payment is waiting for the required wallet approval.");
      } else {
        setMessage(response.message ?? response.details ?? "Pollar could not submit this payment.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Payment could not be sent");
    } finally {
      setBusy(false);
    }
  }

  async function payViaVault(override = overrideAccepted) {
    setBusy(true);
    setMessage("");
    setVaultResult(null);
    try {
      const response = await fetch("/api/vault-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: merchantAddress,
          amount: toUsdcBaseUnits(amount),
          ...(siteUrl.trim() ? { siteUrl: siteUrl.trim() } : {}),
          override,
        }),
      });
      const body = (await response.json()) as VaultCheckoutResponse & { error?: string };
      setVaultResult(body);
      if (body.decision === "warn" || body.decision === "block") {
        setRiskModal({
          decision: body.decision,
          findings: body.findings,
          spokenSummary: body.spokenSummary,
          action: "vault",
        });
      }
      if (body.status === "confirmed") {
        setSignature(body.signature ?? "");
        setMessage("Vault checkout confirmed on devnet.");
      } else if (!body.findings?.length) {
        setMessage(body.error ?? "Vault checkout could not be completed");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Vault checkout failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="checkout">
      {!isAuthenticated ? (
        <div className="wallet-prompt">
          <div className="wallet-avatar">P</div>
          <div>
            <strong>Continue with Pollar</strong>
            <p>Sign in to get your Solana wallet.</p>
          </div>
          <button className="button button-primary" onClick={() => login({ provider: "google" })}>
            Connect wallet <span aria-hidden="true">↗</span>
          </button>
        </div>
      ) : (
        <>
          <div className="wallet-connected">
            <span className="status-dot" />
            <span>
              {solanaWallet?.address
                ? `${solanaWallet.address.slice(0, 5)}…${solanaWallet.address.slice(-5)}`
                : "Solana wallet not enabled in Pollar"}
            </span>
            <button className="text-button" onClick={logout}>Disconnect</button>
          </div>

          <label className="field-label" htmlFor="payment-amount">Payment amount</label>
          <div className="amount-field">
            <span>$</span>
            <input
              id="payment-amount"
              type="number"
              min="0.000001"
              step="0.01"
              max="1000000"
              value={amount}
              disabled={busy}
              onChange={(event) => {
                setAmount(event.target.value);
                setPreflight(null);
                setCheckedPayment(null);
                setSignature("");
                setConfirmation(null);
                setOverrideAccepted(false);
                setRiskModal(null);
                setVaultResult(null);
              }}
            />
            <span className="currency-tag">USDC</span>
          </div>

          <label className="field-label site-label" htmlFor="site-url">
            Site requesting payment <span>(optional)</span>
          </label>
          <input
            id="site-url"
            className="site-field"
            type="url"
            inputMode="url"
            placeholder="https://example.com"
            value={siteUrl}
            disabled={busy}
            onChange={(event) => {
              setSiteUrl(event.target.value);
              setPreflight(null);
              setCheckedPayment(null);
              setSignature("");
              setConfirmation(null);
              setOverrideAccepted(false);
              setRiskModal(null);
              setVaultResult(null);
            }}
          />

          <div className="merchant-row">
            <span className="merchant-mark">CG</span>
            <span>
              <small>Paying ClearGuard merchant</small>
              <strong className="merchant-address">
                {merchantAddress
                  ? `${merchantAddress.slice(0, 8)}…${merchantAddress.slice(-6)}`
                  : "Recipient not configured"}
              </strong>
            </span>
            <span className="network-tag">{cluster.toUpperCase()}</span>
          </div>

          {preflight ? (
            <div className={`preflight-result ${preflight.decision}`}>
              <span className="result-icon">{preflight.decision === "allow" ? "✓" : "!"}</span>
              <div>
                <strong>
                  {preflight.decision === "allow"
                    ? "Payment passes policy checks"
                    : preflight.decision === "warn"
                      ? "Review this payment before paying"
                      : "Payment blocked by policy"}
                </strong>
                {preflight.findings.map((finding) => (
                  <p key={finding.code}>
                    <span className={`finding-code ${finding.severity}`}>
                      {finding.code}
                    </span>
                    {finding.message}
                  </p>
                ))}
                {preflight.decision === "allow" && (
                  <p>
                    Recipient verified · within {preflight.policy.maxAmount} USDC limit
                    {siteUrl.trim() &&
                    !preflight.findings.some((finding) => finding.code.startsWith("SITE_"))
                      ? " · site verified"
                      : ""}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="checkout-hint">
              You&apos;ll review the recipient and amount before Pollar asks you to
              approve the payment.
            </p>
          )}

          <button
            className="button button-primary button-wide"
            disabled={busy || !merchantAddress || !usdcMint || !solanaWallet?.address}
            onClick={() => void checkPayment()}
          >
            {busy ? "Checking policy…" : "Review payment"}
            {!busy && <span aria-hidden="true">→</span>}
          </button>

          <label className="vault-toggle">
            <input
              type="checkbox"
              checked={useVault}
              disabled={busy}
              onChange={(event) => setUseVault(event.target.checked)}
            />
            <span>
              <strong>Use ClearGuard vault</strong>
              <small>On-chain caps and allowlist enforced by the devnet program</small>
            </span>
          </label>

          {!signature &&
            (preflight?.decision === "allow" ||
              (preflight?.decision === "warn" && overrideAccepted)) &&
            checkedPayment?.destination === merchantAddress &&
            checkedPayment.amount === amount &&
            checkedPayment.mint === usdcMint &&
            (checkedPayment.originUrl ?? "") === siteUrl.trim() && (
            <div className="confirm-actions">
              <button className="button button-confirm button-wide" disabled={busy} onClick={() => void pay()}>
                {busy ? "Waiting for Pollar…" : `Confirm $${amount} USDC payment`}
              </button>
              {useVault && (
                <button
                  className="button button-secondary button-wide"
                  disabled={busy}
                  onClick={() => void payViaVault()}
                >
                  {busy ? "Submitting to vault…" : `Pay $${amount} through vault`}
                </button>
              )}
            </div>
          )}

          {vaultResult?.signature && (
            <p className="success-message">
              Vault signature:{" "}
              <a
                href={vaultResult.explorerUrl}
                target="_blank"
                rel="noreferrer"
              >
                {vaultResult.signature.slice(0, 12)}… ↗
              </a>
            </p>
          )}

          {signature &&
            confirmation?.status !== "confirmed" &&
            confirmation?.status !== "failed" && (
            <button
              className="button button-confirm button-wide"
              disabled={busy}
              onClick={() => {
                if (solanaWallet?.address) {
                  setBusy(true);
                  void verifyPayment(signature, amount, solanaWallet.address).finally(
                    () => setBusy(false),
                  );
                }
              }}
            >
              {busy ? "Checking Solana…" : "Check confirmation"}
            </button>
          )}

          {message && (
            <p
              className={
                confirmation?.status === "confirmed" ? "success-message" : "error-message"
              }
              role="status"
            >
              {message}
              {signature && (
                <>
                  {" "}
                  <a
                    href={`https://explorer.solana.com/tx/${signature}?cluster=${encodeURIComponent(cluster)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View transaction ↗
                  </a>
                </>
              )}
            </p>
          )}

          {confirmation?.status === "confirmed" && (
            <p className="success-message">
              Verified USDC transfer · slot {confirmation.slot}
            </p>
          )}

          {(!merchantAddress || !usdcMint || !solanaWallet?.address) && (
            <p className="error-message">
              {!solanaWallet?.address
                ? "Enable Solana wallet creation for this app in the Pollar dashboard."
                : "Set the merchant address and the USDC mint for your Pollar-configured Solana network to enable payments."}
            </p>
          )}

          {riskModal && (
            <RiskModal
              decision={riskModal.decision}
              findings={riskModal.findings}
              spokenSummary={riskModal.spokenSummary}
              onDismiss={() => setRiskModal(null)}
              onOverride={() => {
                setOverrideAccepted(true);
                const action = riskModal.action;
                setRiskModal(null);
                if (action === "vault") void payViaVault(true);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
