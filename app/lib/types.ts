export type RiskLevel = "low" | "medium" | "high" | "critical";
export type Decision = "allow" | "warn" | "block";
export type Severity = RiskLevel;

export interface Finding {
  code: string;
  severity: Severity;
  message: string;
}

export interface CheckRequest {
  txBase64: string;
  originUrl?: string;
  vaultOwner: string;
}

export interface CheckResponse {
  risk: RiskLevel;
  decision: Decision;
  findings: Finding[];
  spokenSummary: string;
}
