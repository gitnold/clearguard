import { NextResponse } from "next/server";
import { runAgent } from "@/app/lib/agentService";
import type { AgentRunRequest } from "@/app/lib/types";

export const runtime = "nodejs";

/**
 * Scripted agent: it holds the operator key, runs every proposed transfer
 * through the same evaluator as POST /api/check, and optionally bypasses the
 * preflight so the on-chain program rejects the drain.
 */
export async function POST(request: Request) {
  let body: AgentRunRequest = {};
  try {
    const parsed = (await request.json()) as unknown;
    if (typeof parsed === "object" && parsed !== null) {
      const record = parsed as Record<string, unknown>;
      if ("skipPrecheck" in record && typeof record.skipPrecheck !== "boolean") {
        return NextResponse.json(
          { error: "skipPrecheck must be a boolean" },
          { status: 400 },
        );
      }
      body = { skipPrecheck: record.skipPrecheck === true };
    }
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  try {
    const result = await runAgent(body);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agent run failed";
    const missingKey = message.includes("not configured");
    return NextResponse.json(
      { error: missingKey ? message : "Agent run could not be completed" },
      { status: missingKey ? 503 : 500 },
    );
  }
}
