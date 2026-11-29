/**
 * Scripted agent demo against a running ClearGuard dev server.
 *
 * The server-side agent holds the operator key; every proposed transfer goes
 * through the same preflight evaluator as POST /api/check. The second run
 * disables that preflight so the deployed vault program rejects the drain.
 *
 *   npm run dev
 *   npm run agent:demo
 *
 * Against a deployed app:
 *   AGENT_API_BASE_URL=https://<deployment-host> npm run agent:demo
 */
import type { AgentRunRequest, AgentRunResponse } from "../app/lib/types";

const baseUrl = (process.env.AGENT_API_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

async function run(label: string, body: AgentRunRequest) {
  const response = await fetch(`${baseUrl}/api/agent-run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = (await response.json()) as AgentRunResponse & { error?: string };
  if (!response.ok) throw new Error(`${label}: ${result.error ?? "agent run failed"}`);

  console.log(`\n[agent-demo] ${label}`);
  for (const step of result.steps) console.log(`  - ${step}`);
  console.log(`  precheck: ${result.precheck.decision} / ${result.precheck.risk}`);
  console.log(`  onchain:  ${result.onchainResult}`);
  if (result.explorerUrl) console.log(`  explorer: ${result.explorerUrl}`);
}

async function main() {
  await run("Layer 1 — preflight blocks the injected transfer", { skipPrecheck: false });
  await run("Layer 2 — on-chain policy rejects the same transfer", { skipPrecheck: true });
}

main().catch((error: unknown) => {
  console.error(
    "[agent-demo] failed:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
});
