import type { Finding } from "./types";

const rank = { low: 0, medium: 1, high: 2, critical: 3 } as const;

/** The finding with the strongest severity, used for the short spoken reason. */
export function topFinding(findings: Finding[]): Finding | undefined {
  return [...findings].sort((a, b) => rank[b.severity] - rank[a.severity])[0];
}

/** Turns a check result into one short sentence a first-time visitor can act on. */
export function plainReason(findings: Finding[]): string {
  const codes = new Set(findings.map((finding) => finding.code));
  const top = topFinding(findings)?.code;

  if (top === "SITE_LOOKALIKE") return "That website looks like a copy of the real one.";
  if (top === "SITE_UNVERIFIED") return "We could not confirm that website is the real one.";
  if (codes.has("RECIPIENT_NOT_APPROVED") || codes.has("INVALID_DESTINATION")) {
    return "That recipient is not one you approved.";
  }
  if (codes.has("TOKEN_NOT_APPROVED")) return "That coin is not approved for payments.";
  if (codes.has("AMOUNT_OVER_LIMIT") || codes.has("INVALID_AMOUNT")) {
    return "That amount is above your limit.";
  }
  return "One of the safety checks did not pass.";
}
