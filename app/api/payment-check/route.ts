import { NextResponse } from "next/server";
import { evaluatePayment } from "@/app/lib/paymentPolicy";
import type {
  PaymentCheckRequest,
  PaymentCheckResponse,
} from "@/app/lib/types";

function isPaymentCheckRequest(value: unknown): value is PaymentCheckRequest {
  if (typeof value !== "object" || value === null) return false;
  return (
    "destination" in value &&
    typeof value.destination === "string" &&
    "amount" in value &&
    typeof value.amount === "string" &&
    "mint" in value &&
    typeof value.mint === "string"
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  if (!isPaymentCheckRequest(body)) {
    return NextResponse.json(
      { error: "destination, amount, and mint must be strings" },
      { status: 400 },
    );
  }

  const merchantAddress = process.env.NEXT_PUBLIC_CLEAR_GUARD_MERCHANT_ADDRESS;
  const usdcMint = process.env.NEXT_PUBLIC_SOLANA_USDC_MINT;
  if (!merchantAddress || !usdcMint) {
    return NextResponse.json(
      { error: "Payment recipient and USDC mint are not configured" },
      { status: 503 },
    );
  }

  const findings = evaluatePayment(body, {
    merchantAddress,
    usdcMint,
    maxUsdc: process.env.CLEAR_GUARD_MAX_USDC ?? "10",
  });
  const result: PaymentCheckResponse = {
    decision: findings.length === 0 ? "allow" : "block",
    findings,
    policy: {
      maxAmount: process.env.CLEAR_GUARD_MAX_USDC ?? "10",
      merchantAddress,
    },
  };

  return NextResponse.json(result);
}
