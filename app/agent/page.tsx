"use client";

import { useState } from "react";

export default function AgentPage() {
  const [log, setLog] = useState<string[]>([]);

  async function run() {
    setLog((entries) => [...entries, "Starting scripted agent run..."]);
    const response = await fetch("/api/agent-run", { method: "POST" });
    const body = await response.json();
    setLog((entries) => [...entries, JSON.stringify(body)]);
  }

  return (
    <main>
      <h1>Agent run</h1>
      <div className="card">
        <button onClick={run}>Run prompt-injection demo</button>
        <button onClick={() => setLog((entries) => [...entries, "FREEZE requested (Phase 2)"])}>
          Freeze vault
        </button>
      </div>
      <pre>{log.join("\n")}</pre>
      <p><a href="/">Back</a></p>
    </main>
  );
}
