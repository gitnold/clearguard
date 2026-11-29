import { NextResponse } from "next/server";
import { assessPayment } from "@/app/lib/paymentPreflight";
import { recordCheck } from "@/app/lib/supabase";
import type {
  PaymentCheckRequest,
  PaymentCheckResponse,
} from "@/app/lib/types";

function isPaymentCheckRequest(value: unknown): value is PaymentCheckRequest {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (
    typeof record.destination !== "string" ||
    typeof record.amount !== "string" ||
    typeof record.mint !== "string"
  ) {
    return false;
  }
  if (!("originUrl" in record)) return true;
  if (typeof record.originUrl !== "string" || record.originUrl.trim() === "") {
    return typeof record.originUrl === "string";
  }
  try {
    const url = new URL(record.originUrl);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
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
      { error: "destination, amount, mint, and originUrl (if set) must be valid strings" },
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

  const originUrl = body.originUrl?.trim() || undefined;
  let assessment;
  try {
    assessment = await assessPayment(
      { destination: body.destination, amount: body.amount, mint: body.mint, originUrl },
      {
        merchantAddress,
        usdcMint,
        maxUsdc: process.env.CLEAR_GUARD_MAX_USDC ?? "10",
      },
    );
  } catch {
    return NextResponse.json(
      { error: "Payment check could not be completed" },
      { status: 500 },
    );
  }

  const checkId = await recordCheck({
    vaultOwner: merchantAddress,
    originUrl,
    risk: assessment.risk,
    decision: assessment.decision,
    findings: assessment.findings,
    txBase64: Buffer.from(
      JSON.stringify({ kind: "payment-preflight", ...body, originUrl }),
    ).toString("base64"),
  });

  const result: PaymentCheckResponse = {
    decision: assessment.decision,
    findings: assessment.findings,
    risk: assessment.risk,
    spokenSummary: assessment.spokenSummary,
    checkId,
    policy: {
      maxAmount: process.env.CLEAR_GUARD_MAX_USDC ?? "10",
      merchantAddress,
    },
  };

  return NextResponse.json(result);
}
