import { NextResponse } from "next/server";
import { listAgentRuns, listChecks } from "@/app/lib/supabase";

export const runtime = "nodejs";

/** Read-only Supabase view for the demo dashboard. */
export async function GET() {
  const [checks, runs] = await Promise.all([listChecks(10), listAgentRuns(10)]);
  return NextResponse.json({ checks, runs });
}
