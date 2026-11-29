export type RiskLevel = "low" | "medium" | "high" | "critical";
export type Decision = "allow" | "warn" | "block";
export type Severity = RiskLevel;

export interface Finding {
  code: string;
  severity: Severity;
  message: string;
}

/** Amounts are base units (micro-USDC), not display amounts. */
export interface TransferIntent {
  /** Owner of the destination token account (not the token account itself). */
  recipientOwner: string;
  /** Token base units the operator intends to move. */
  amount: string;
  mint?: string;
}

export interface CheckPolicy {
  vaultPda?: string;
  mint?: string;
  perTxCap?: string;
  allowlist?: string[];
  recipientOwnerByTokenAccount?: Record<string, string>;
  expectedRecipient?: string;
  /**
   * Declared intent for CPI-based transfers (e.g. a vault execute_transfer)
   * whose inner SPL instruction is only visible after submission.
   */
  intent?: TransferIntent;
}

export interface CheckRequest {
  txBase64: string;
  originUrl?: string;
  vaultOwner: string;
  policy?: CheckPolicy;
}

export interface CheckResponse {
  checkId?: string;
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
  risk?: RiskLevel;
  spokenSummary?: string;
  checkId?: string;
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

export interface AgentRunRequest {
  skipPrecheck?: boolean;
}

export interface AgentRunResponse {
  promptSource: string;
  attemptedAmount: string;
  attemptedRecipient: string;
  precheck: CheckResponse;
  onchainResult: string;
  signature?: string;
  explorerUrl?: string;
  steps: string[];
}

export type VaultAction =
  | "create"
  | "deposit"
  | "withdraw"
  | "freeze"
  | "unfreeze"
  | "propose"
  | "apply"
  | "cancel"
  | "set-operator";

export interface VaultStatus {
  owner: string;
  vaultPda: string;
  mint: string;
  operator: string;
  balance: string;
  perTxCap: string;
  dailyCap: string;
  spentToday: string;
  frozen: boolean;
  timelockSecs: number;
  allowlist: string[];
  pending: {
    active: boolean;
    eta: number;
    secondsRemaining: number;
    newPerTxCap: string;
    newDailyCap: string;
    newAllowlist: string[];
  };
}

export interface VaultActionRequest {
  action: VaultAction;
  amount?: string;
  perTxCap?: string;
  dailyCap?: string;
  allowlist?: string[];
  timelockSecs?: number;
  operator?: string;
}

export interface VaultActionResponse {
  signature: string;
  explorerUrl: string;
  status: "confirmed" | "failed";
  error?: string;
  vault?: VaultStatus;
}

export interface VaultCheckoutRequest {
  destination: string;
  amount: string;
  siteUrl?: string;
  /** Required by the UI when /api/check returns warn rather than allow. */
  override?: boolean;
}

export interface VaultCheckoutResponse {
  signature?: string;
  explorerUrl?: string;
  status: "blocked" | "failed" | "confirmed";
  decision: Decision;
  findings: Finding[];
  spokenSummary: string;
  error?: string;
}
