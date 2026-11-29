"use client";

import { useState } from "react";
import { RiskModal } from "@/app/components/risk-modal";
import type { CheckResponse } from "@/app/lib/types";
import type { TransactionFixture } from "@/app/lib/fixtures";

export default function Sandbox() {
  const [report, setReport] = useState<CheckResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  async function run(scenario: "legit" | "drainer") {
    setBusy(true);
    setError("");
    setReport(null);
    setModalOpen(false);
    try {
      const fixtureResponse = await fetch("/api/sandbox/transaction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario }),
      });
      const fixtureBody = await fixtureResponse.json();
      if (!fixtureResponse.ok) throw new Error(fixtureBody.error ?? "Could not build transaction");
      const fixture = fixtureBody as TransactionFixture;

      const checkResponse = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fixture),
      });
      const checkBody = await checkResponse.json();
      if (!checkResponse.ok) throw new Error(checkBody.error ?? "Transaction check failed");
      const result = checkBody as CheckResponse;
      setReport(result);
      if (result.decision !== "allow") setModalOpen(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Transaction check failed");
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
        <span className="eyebrow"><span className="eyebrow-line" /> INTERACTIVE TRANSACTION DEMO</span>
        <h1>Same browser.<br /><em>Different outcome.</em></h1>
        <p className="hero-description">
          Each button builds a real, decodable Solana transaction and sends it to
          the transaction inspector before any signing. Nothing is broadcast.
        </p>
        <div className="sandbox-card">
          <div className="scenario-row">
            <div className="scenario-number">01</div>
            <div>
              <strong>Allowlisted transfer</strong>
              <p>$1.50 USDC · approved merchant · within cap</p>
            </div>
            <button className="button button-primary" disabled={busy} onClick={() => void run("legit")}>
              Inspect transaction →
            </button>
          </div>
          <div className="scenario-row">
            <div className="scenario-number danger">02</div>
            <div>
              <strong>Fake airdrop claim</strong>
              <p>Delegation, authority change, owner reassign, cap bypass</p>
            </div>
            <button className="button button-danger" disabled={busy} onClick={() => void run("drainer")}>
              Run threat check →
            </button>
          </div>
        </div>

        {busy && <p className="checkout-hint" role="status">Building and inspecting transaction…</p>}
        {error && <p className="error-message" role="alert">{error}</p>}
        {report && (
          <div className={`preflight-result sandbox-report ${report.decision}`}>
            <span className="result-icon">{report.decision === "allow" ? "✓" : "!"}</span>
            <div>
              <strong>
                {report.decision === "allow"
                  ? `Transaction passes inspection (${report.risk} risk)`
                  : `Transaction ${report.decision}ed (${report.risk} risk)`}
              </strong>
              {report.findings.length === 0 ? (
                <p>Only known programs are called; recipient and amount match the vault policy.</p>
              ) : (
                report.findings.map((finding) => (
                  <p key={`${finding.code}-${finding.message}`}>
                    <span className={`finding-code ${finding.severity}`}>{finding.code}</span>
                    {finding.message}
                  </p>
                ))
              )}
              <p className="spoken-line">{report.spokenSummary}</p>
            </div>
          </div>
        )}
        <p className="sandbox-footnote">
          This inspector runs server-side with documented Solana SDK decoders.
          The same evaluator protects the agent and the opt-in vault checkout.
        </p>
      </section>

      {modalOpen && report && (
        <RiskModal
          decision={report.decision}
          findings={report.findings}
          spokenSummary={report.spokenSummary}
          onDismiss={() => setModalOpen(false)}
        />
      )}
    </main>
  );
}
