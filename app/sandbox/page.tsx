"use client";

import { useState } from "react";
import type { CheckResponse } from "@/app/lib/types";

/** Phase 4: each button builds a real transaction, calls /api/check, then signs. */
export default function Sandbox() {
  const [report, setReport] = useState<CheckResponse | null>(null);
  const [busy, setBusy] = useState(false);

  async function check(originUrl: string, label: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          txBase64: "", // TODO Phase 4: serialize the real transaction.
          originUrl,
          vaultOwner: "", // TODO Phase 4: connected Pollar wallet address.
        }),
      });
      setReport((await response.json()) as CheckResponse);
      console.info(`check requested for ${label}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Sandbox</h1>
      <p>Fake browser page used for the two-minute demo.</p>

      <div className="card">
        <button disabled={busy} onClick={() => check("https://fake-airdrop.example", "airdrop")}>
          Claim airdrop (malicious)
        </button>
        <button disabled={busy} onClick={() => check("https://payments.example", "payment")}>
          Pay allowlisted recipient
        </button>
      </div>

      {report && (
        <div className="card">
          <h2>{report.decision.toUpperCase()} — risk: {report.risk}</h2>
          <p>{report.spokenSummary}</p>
          <pre>{JSON.stringify(report.findings, null, 2)}</pre>
        </div>
      )}

      <p><a href="/">Back</a></p>
    </main>
  );
}
