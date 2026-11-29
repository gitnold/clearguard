import { evaluatePayment, type PaymentPolicy } from "./paymentPolicy";
import { decide, highestRisk, summarize } from "./risk";
import type {
  Decision,
  Finding,
  PaymentCheckRequest,
  RiskLevel,
} from "./types";
import { verifySite } from "./verifySite";

export interface PaymentPreflightResult {
  findings: Finding[];
  decision: Decision;
  risk: RiskLevel;
  spokenSummary: string;
}

/**
 * Combines payment policy findings with best-effort site verification. Scoring
 * stays deterministic (see risk.ts): a medium SITE_UNVERIFIED never blocks on
 * its own, while SITE_LOOKALIKE is a high and can only warn by itself.
 */
export async function assessPayment(
  request: PaymentCheckRequest,
  policy: PaymentPolicy,
  siteVerifier: (originUrl?: string) => Promise<Finding[]> = verifySite,
): Promise<PaymentPreflightResult> {
  const paymentFindings = evaluatePayment(request, policy);
  // Do not spend a Firecrawl credit on a payment already blocked by policy.
  const siteFindings = decide(paymentFindings) === "block"
    ? []
    : await siteVerifier(request.originUrl);

  const findings = [...paymentFindings, ...siteFindings];
  return {
    findings,
    decision: decide(findings),
    risk: highestRisk(findings),
    spokenSummary: summarize(findings),
  };
}
