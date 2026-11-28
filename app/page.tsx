"use client";

import { useState } from "react";

export default function Home() {
  const [status, setStatus] = useState("Scaffold ready");

  return (
    <main>
      <h1>ClearGuard</h1>
      <p>Google login (Pollar) → gas-sponsored wallet → Policy Vault.</p>

      <section className="card">
        <h2>Vault</h2>
        <p>{status}</p>
        <p>TODO Phase 1/4: Pollar login, vault form, deposit, status card.</p>
      </section>

      <section className="card">
        <button
          onClick={() =>
            setStatus("Vault status: balance / caps / frozen / pending countdown")
          }
        >
          Refresh vault status
        </button>
      </section>

      <p>
        <a href="/sandbox">Sandbox</a> · <a href="/agent">Agent</a>
      </p>
    </main>
  );
}
