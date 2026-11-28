import type { Decision, Finding, RiskLevel } from "./types";

export const severityRank: Record<RiskLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

export function highestRisk(findings: Finding[]): RiskLevel {
  return findings.reduce<RiskLevel>(
    (worst, finding) =>
      severityRank[finding.severity] > severityRank[worst]
        ? finding.severity
        : worst,
    "low",
  );
}

/** Plan rule: critical -> block, two highs -> block, one high -> warn, else allow. */
export function decide(findings: Finding[]): Decision {
  if (findings.some((finding) => finding.severity === "critical")) return "block";
  const highs = findings.filter(
    (finding) => finding.severity === "high" || finding.severity === "critical",
  ).length;
  if (highs >= 2) return "block";
  if (highs === 1) return "warn";
  return "allow";
}

/** Under 300 characters, names the top finding. TODO: spell out numbers in words. */
export function summarize(findings: Finding[]): string {
  const top = [...findings].sort(
    (a, b) => severityRank[b.severity] - severityRank[a.severity],
  )[0];
  if (!top) return "No risks detected in this transfer.";
  return `Warning: ${top.message}`.slice(0, 300);
}
