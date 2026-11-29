import { NextResponse } from "next/server";
import { buildTransactionFixture, type FixtureScenario } from "@/app/lib/fixtures";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  const scenario = (body as { scenario?: unknown } | null)?.scenario;
  if (scenario !== "legit" && scenario !== "drainer") {
    return NextResponse.json(
      { error: "scenario must be 'legit' or 'drainer'" },
      { status: 400 },
    );
  }

  const merchant = process.env.NEXT_PUBLIC_CLEAR_GUARD_MERCHANT_ADDRESS;
  const mint = process.env.NEXT_PUBLIC_SOLANA_USDC_MINT;
  if (!merchant || !mint) {
    return NextResponse.json(
      { error: "Merchant address and USDC mint must be configured" },
      { status: 503 },
    );
  }

  try {
    return NextResponse.json(
      buildTransactionFixture(scenario as FixtureScenario, merchant, mint),
    );
  } catch {
    return NextResponse.json({ error: "Fixture transaction could not be built" }, { status: 500 });
  }
}
