"use client";

import { PollarProvider, usePollar } from "@pollar/react";
import { useState } from "react";
import { RiskModal } from "@/app/components/risk-modal";
import { plainReason } from "@/app/lib/findingCopy";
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
const networkErrorMessage =
  "We couldn't reach the safety check. Nothing was paid. Try again.";

function resultRows(preflight: PaymentCheckResponse, siteUrl: string) {
  const codes = new Set(preflight.findings.map((finding) => finding.code));
  const recipientOk =
    !codes.has("RECIPIENT_NOT_APPROVED") && !codes.has("INVALID_DESTINATION");
  const amountOk = !codes.has("AMOUNT_OVER_LIMIT") && !codes.has("INVALID_AMOUNT");
  const websiteGiven = Boolean(siteUrl.trim());
  const websiteOk =
    websiteGiven && ![...codes].some((code) => code.startsWith("SITE_"));

  return [
    {
      label: "Recipient",
      ok: recipientOk,
      detail: recipientOk ? "approved" : "not approved",
    },
    {
      label: "Amount",
      ok: amountOk,
      detail: amountOk
        ? `within your limit of ${preflight.policy.maxAmount} USDC`
        : "above your limit",
    },
    {
      label: "Website",
      ok: websiteOk,
      detail: websiteGiven
        ? websiteOk
          ? "matches the official one (checked by Firecrawl)"
          : "did not match the official one (checked by Firecrawl)"
        : "not given (checked by Firecrawl when added)",
    },
  ];
}

export function PollarCheckout() {
  if (!apiKey) {
    return (
      <div className="setup-notice">
        <span className="status-dot" />
        <div>
          <strong>Pollar needs setup</strong>
          <p>
            Pollar handles sign-in with Google, your wallet, and the payment
            itself. Add its publishable key, the merchant address, and the USDC
            mint to <code>.env.local</code> to enable payments.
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
          action: useVault ? "vault" : "direct",
        });
      }
    } catch {
      setPreflight(null);
      setMessage(networkErrorMessage);
    } finally {
      setBusy(false);
    }
  }

  async function verifyPayment(
    txSignature: string,
    paymentAmount: string,
    payer: string,
  ) {
    setMessage("Checking the blockchain for your payment…");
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
          setMessage(result.error ?? "The payment did not match what you reviewed.");
          return;
        }
        if (!response.ok) {
          throw new Error(body.error ?? "Could not verify this payment");
        }

        const result = body as PaymentConfirmationResponse;
        setConfirmation(result);
        if (result.status === "confirmed") {
          setMessage("Payment confirmed on the blockchain.");
          return;
        }
        if (result.status === "failed") {
          setMessage(result.error ?? "The payment did not go through.");
          return;
        }
      } catch {
        setConfirmation(null);
        setMessage("We couldn't check this payment. Try again in a moment.");
        return;
      }

      if (attempt < 7) {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    }

    setMessage("Payment sent. The blockchain has not confirmed it yet; check again shortly.");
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
      setMessage("Connect your wallet in Pollar to make this payment.");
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
      setMessage("The payment details changed. Review it again.");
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
        setMessage("Payment is waiting for your wallet approval.");
      } else {
        setMessage(response.message ?? response.details ?? "Pollar could not send this payment.");
      }
    } catch {
      setMessage(networkErrorMessage);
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
        setMessage("Payment confirmed from your vault.");
      } else if (!body.findings?.length) {
        setMessage(body.error ?? "The vault could not send this payment.");
      }
    } catch {
      setMessage(networkErrorMessage);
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
            <p>Sign-in with Google, your wallet, and the payment itself.</p>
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
                : "Wallet not ready yet"}
            </span>
            <button className="text-button" onClick={logout}>Disconnect</button>
          </div>

          <label className="field-label" htmlFor="payment-amount">How much to pay</label>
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
            Website asking for payment <span>(optional)</span>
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
              <small>Paying</small>
              <strong className="merchant-address">
                {merchantAddress
                  ? `${merchantAddress.slice(0, 8)}…${merchantAddress.slice(-6)}`
                  : "Recipient not configured"}
              </strong>
            </span>
            <span className="network-tag">Test network</span>
          </div>

          {preflight ? (
            <div className={`preflight-result ${preflight.decision}`}>
              {preflight.decision === "block" && (
                <div className="blocked-summary">
                  <span className="result-icon">✗</span>
                  <div>
                    <strong>We stopped this payment.</strong>
                    <p>{plainReason(preflight.findings)}</p>
                    <button
                      type="button"
                      className="hear-why"
                      onClick={() =>
                        setRiskModal({
                          decision: preflight.decision,
                          findings: preflight.findings,
                          spokenSummary: preflight.spokenSummary,
                          action: useVault ? "vault" : "direct",
                        })
                      }
                    >
                      Hear why
                    </button>
                    <small>
                      Your browser speaks the warning right away. ElevenLabs is
                      an optional upgrade.
                    </small>
                  </div>
                </div>
              )}
              {preflight.decision === "warn" && (
                <strong className="result-heading">Check this before you pay.</strong>
              )}
              <div className="result-rows">
                {resultRows(preflight, siteUrl).map((row) => (
                  <p className={`check-row ${row.ok ? "ok" : "fail"}`} key={row.label}>
                    <span className="check-mark" aria-hidden="true">{row.ok ? "✓" : "✗"}</span>
                    <strong>{row.label}</strong> {row.detail}
                  </p>
                ))}
              </div>
            </div>
          ) : (
            <p className="checkout-hint">
              Review the recipient and amount. Then Pollar asks you to approve.
            </p>
          )}

          <button
            className="button button-primary button-wide"
            disabled={busy || !merchantAddress || !usdcMint || !solanaWallet?.address}
            onClick={() => void checkPayment()}
          >
            {busy ? "Checking safety…" : "Review payment"}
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
              <strong>Hold funds in my ClearGuard vault</strong>
              <small>Limits are enforced by the blockchain itself.</small>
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
              <button
                className="button button-confirm button-wide"
                disabled={busy}
                onClick={() => void (useVault ? payViaVault() : pay())}
              >
                {busy ? "Waiting for confirmation…" : "Confirm payment"}
              </button>
            </div>
          )}

          {vaultResult?.signature && (
            <p className="success-message">
              Sent through your vault:{" "}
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
              {busy ? "Checking the blockchain…" : "Check again"}
            </button>
          )}

          {message && (
            <p
              className={
                confirmation?.status === "confirmed" || message.startsWith("Payment confirmed")
                  ? "success-message"
                  : "error-message"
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
                    View payment ↗
                  </a>
                </>
              )}
            </p>
          )}

          {confirmation?.status === "confirmed" && (
            <p className="success-message">
              Payment confirmed on the blockchain.
            </p>
          )}

          {(!merchantAddress || !usdcMint || !solanaWallet?.address) && (
            <p className="checkout-hint">
              {!solanaWallet?.address
                ? "Turn on wallet creation for this app in Pollar to continue."
                : "Payments are not turned on yet. Add the merchant address and USDC mint for the test network."}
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
