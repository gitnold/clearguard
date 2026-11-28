"use client";

import { useState } from "react";
import type { PaymentCheckResponse } from "@/app/lib/types";

const merchantAddress =
  process.env.NEXT_PUBLIC_CLEAR_GUARD_MERCHANT_ADDRESS ?? "";
const mint = process.env.NEXT_PUBLIC_SOLANA_USDC_MINT ?? "";

export default function Sandbox() {
  const [report, setReport] = useState<PaymentCheckResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function check(destination: string, label: string) {
    setBusy(true);
    setError("");
    setReport(null);
    try {
      const response = await fetch("/api/payment-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ destination, amount: "2.50", mint }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Payment check failed");
      setReport(body as PaymentCheckResponse);
      console.info(`preflight scenario: ${label}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Payment check failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="site-shell sandbox-shell">
      <header className="topbar">
        <a className="brand" href="/">
          <span className="brand-mark">C</span>
          <span>clear<span className="brand-light">guard</span></span>
        </a>
        <a className="quiet-link" href="/">← Back to checkout</a>
      </header>

      <section className="sandbox-content">
        <span className="eyebrow"><span className="eyebrow-line" /> INTERACTIVE POLICY DEMO</span>
        <h1>Same amount.<br /><em>Different outcome.</em></h1>
        <p className="hero-description">
          The preflight compares a proposed Solana payment against the configured
          merchant, USDC mint, and single-payment limit. These examples do not
          submit transactions.
        </p>
        <div className="sandbox-card">
          <div className="scenario-row">
            <div className="scenario-number">01</div>
            <div>
              <strong>Approved merchant</strong>
              <p>$2.50 USDC · configured recipient</p>
            </div>
            <button
              className="button button-primary"
              disabled={busy || !merchantAddress || !mint}
              onClick={() => void check(merchantAddress, "approved merchant")}
            >
              Check payment →
            </button>
          </div>
          <div className="scenario-row">
            <div className="scenario-number danger">02</div>
            <div>
              <strong>Untrusted recipient</strong>
              <p>$2.50 USDC · attacker-controlled address</p>
            </div>
            <button
              className="button button-danger"
              disabled={busy || !mint}
              onClick={() =>
                void check("11111111111111111111111111111112", "untrusted recipient")
              }
            >
              Run threat check →
            </button>
          </div>
          {(!merchantAddress || !mint) && (
            <p className="error-message">
              Configure the merchant address and USDC mint in <code>.env.local</code>
              to run both scenarios.
            </p>
          )}
        </div>

        {busy && <p className="checkout-hint" role="status">Evaluating payment policy…</p>}
        {error && <p className="error-message" role="alert">{error}</p>}
        {report && (
          <div className={`preflight-result sandbox-report ${report.decision}`}>
            <span className="result-icon">{report.decision === "allow" ? "✓" : "!"}</span>
            <div>
              <strong>
                {report.decision === "allow"
                  ? "Payment passes policy checks"
                  : report.decision === "warn"
                    ? "Review this payment before paying"
                    : "Payment blocked"}
              </strong>
              {report.findings.length === 0 ? (
                <p>Recipient and token are approved; amount is within {report.policy.maxAmount} USDC.</p>
              ) : (
                report.findings.map((finding) => <p key={finding.code}>{finding.message}</p>)
              )}
            </div>
          </div>
        )}
        <p className="sandbox-footnote">
          Demo boundary: this is an application-level preflight. The Anchor
          Policy Vault instructions are not implemented or deployed yet.
        </p>
      </section>
    </main>
  );
}
