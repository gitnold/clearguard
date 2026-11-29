import { NextResponse } from "next/server";
import { checkoutViaVault } from "@/app/lib/vaultService";
import type { VaultCheckoutRequest } from "@/app/lib/types";

export const runtime = "nodejs";

function isCheckoutRequest(value: unknown): value is VaultCheckoutRequest {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (typeof record.destination !== "string" || typeof record.amount !== "string") {
    return false;
  }
  if ("siteUrl" in record && typeof record.siteUrl !== "string") return false;
  if ("override" in record && typeof record.override !== "boolean") return false;
  return true;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  if (!isCheckoutRequest(body)) {
    return NextResponse.json(
      { error: "A destination and base-unit amount are required" },
      { status: 400 },
    );
  }

  try {
    const result = await checkoutViaVault(body);
    const status =
      result.status === "blocked" ? 422 : result.status === "failed" ? 500 : 200;
    return NextResponse.json(result, { status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Vault checkout failed";
    const status = message.includes("not configured") ? 503 : 500;
    return NextResponse.json(
      { error: status === 503 ? message : "Vault checkout could not be completed" },
      { status },
    );
  }
}
