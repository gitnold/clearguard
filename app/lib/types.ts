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

export interface PaymentCheckRequest {
  destination: string;
  amount: string;
  mint: string;
  originUrl?: string;
}

export interface PaymentCheckResponse {
  decision: Decision;
  findings: Finding[];
  policy: {
    maxAmount: string;
    merchantAddress: string;
  };
}

export interface PaymentConfirmationRequest {
  signature: string;
  payer: string;
  amount: string;
}

export interface PaymentConfirmationResponse {
  status: "pending" | "confirmed" | "failed";
  signature: string;
  slot?: number;
  error?: string;
}
