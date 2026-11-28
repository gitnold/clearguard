import { NextResponse } from "next/server";

/**
 * Phase 5: the scripted agent holds the operator key and every transfer
 * request goes through POST /api/check first. With the demo toggle disabled it
 * submits anyway so the on-chain program rejects it (RecipientNotAllowed /
 * OverPerTxCap) and the signature is logged to Supabase agent_runs.
 */
export async function POST() {
  return NextResponse.json(
    {
      error: "Not implemented yet (Phase 5)",
      todo: [
        "read injected page text",
        "call /api/check",
        "attempt transfer with operator key",
        "record onchain_result and signature in agent_runs",
      ],
    },
    { status: 501 },
  );
}
