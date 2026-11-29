import "server-only";

import { inspectTransaction } from "./inspect";
import { decide, highestRisk, summarize } from "./risk";
import { recordCheck } from "./supabase";
import type { CheckRequest, CheckResponse } from "./types";
import { verifySite } from "./verifySite";

/** Shared by POST /api/check and the scripted agent's preflight. */
export async function evaluateCheck(request: CheckRequest): Promise<CheckResponse> {
  const txFindings = inspectTransaction(
    request.txBase64,
    request.vaultOwner,
    request.policy,
  );
  // Do not spend a Firecrawl credit when the transaction is already blocked.
  const siteFindings = decide(txFindings) === "block"
    ? []
    : await verifySite(request.originUrl);
  const findings = [...txFindings, ...siteFindings];
  const risk = highestRisk(findings);
  const decision = decide(findings);
  const spokenSummary = summarize(findings);

  const checkId = await recordCheck({
    vaultOwner: request.vaultOwner,
    originUrl: request.originUrl,
    risk,
    decision,
    findings,
    txBase64: request.txBase64,
  });

  return { checkId, risk, decision, findings, spokenSummary };
}
