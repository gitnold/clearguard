import { PublicKey } from "@solana/web3.js";
import type { Finding, PaymentCheckRequest } from "./types";
import { parseUsdc } from "./usdc";

export interface PaymentPolicy {
  merchantAddress: string;
  usdcMint: string;
  maxUsdc: string;
}

function isPublicKey(value: string): boolean {
  try {
    new PublicKey(value);
    return true;
  } catch {
    return false;
  }
}

export function evaluatePayment(
  request: PaymentCheckRequest,
  policy: PaymentPolicy,
): Finding[] {
  const findings: Finding[] = [];

  if (!isPublicKey(request.destination)) {
    findings.push({
      code: "INVALID_DESTINATION",
      severity: "critical",
      message: "The recipient is not a valid Solana address.",
    });
  } else if (request.destination !== policy.merchantAddress) {
    findings.push({
      code: "RECIPIENT_NOT_APPROVED",
      severity: "critical",
      message: "This recipient is not the merchant address approved for checkout.",
    });
  }

  if (!isPublicKey(request.mint) || request.mint !== policy.usdcMint) {
    findings.push({
      code: "TOKEN_NOT_APPROVED",
      severity: "critical",
      message: "This token is not the USDC mint configured for checkout.",
    });
  }

  const amount = parseUsdc(request.amount);
  const maximum = parseUsdc(policy.maxUsdc);
  if (amount === null || amount <= 0n) {
    findings.push({
      code: "INVALID_AMOUNT",
      severity: "critical",
      message: "Enter a positive USDC amount with up to six decimal places.",
    });
  } else if (maximum === null || maximum <= 0n) {
    throw new Error("CLEAR_GUARD_MAX_USDC must be a positive USDC amount");
  } else if (amount > maximum) {
    findings.push({
      code: "AMOUNT_OVER_LIMIT",
      severity: "high",
      message: `This payment exceeds the ${policy.maxUsdc} USDC checkout limit.`,
    });
  }

  return findings;
}
