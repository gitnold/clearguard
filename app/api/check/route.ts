import { NextResponse } from "next/server";
import { inspectTransaction } from "@/app/lib/inspect";
import { verifySite } from "@/app/lib/verifySite";
import { decide, highestRisk, summarize } from "@/app/lib/risk";
import { supabaseAdmin } from "@/app/lib/supabase";
import type { CheckRequest, CheckResponse, Finding } from "@/app/lib/types";

export async function POST(request: Request) {
  const body = (await request.json()) as CheckRequest;

  const findings: Finding[] = [
    ...inspectTransaction(body.txBase64, body.vaultOwner),
    ...(await verifySite(body.originUrl)),
  ];

  const result: CheckResponse = {
    risk: highestRisk(findings),
    decision: decide(findings),
    findings,
    spokenSummary: summarize(findings),
  };

  try {
    await supabaseAdmin().from("checks").insert({
      vault_owner: body.vaultOwner,
      origin_url: body.originUrl ?? null,
      risk: result.risk,
      decision: result.decision,
      findings,
      tx_base64: body.txBase64,
    });
  } catch (error) {
    // The check result must still be returned if logging is unavailable.
    console.error("Failed to store check:", error);
  }

  return NextResponse.json(result);
}
