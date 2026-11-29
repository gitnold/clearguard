import { NextResponse } from "next/server";
import { fetchVaultStatus, getOwnerKeypair, vaultPdaFor } from "@/app/lib/anchorClient";
import { performVaultAction } from "@/app/lib/vaultService";
import type { VaultAction, VaultActionRequest } from "@/app/lib/types";

export const runtime = "nodejs";

const ACTIONS: VaultAction[] = [
  "create", "deposit", "withdraw", "freeze", "unfreeze",
  "propose", "apply", "cancel", "set-operator",
];

function parseAction(value: unknown): value is VaultActionRequest {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (!ACTIONS.includes(record.action as VaultAction)) return false;
  for (const key of ["amount", "perTxCap", "dailyCap", "operator"]) {
    if (key in record && typeof record[key] !== "string") return false;
  }
  if ("allowlist" in record) {
    if (
      !Array.isArray(record.allowlist) ||
      !record.allowlist.every((item) => typeof item === "string")
    ) return false;
  }
  if ("timelockSecs" in record && !Number.isInteger(record.timelockSecs)) return false;
  return true;
}

function notConfigured(message: string): boolean {
  return message.includes("not configured") || message.includes("invalid Solana keypair");
}

export async function GET() {
  try {
    const owner = getOwnerKeypair();
    return NextResponse.json(await fetchVaultStatus(vaultPdaFor(owner.publicKey)));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Vault lookup failed";
    return NextResponse.json(
      { error: "Vault status is unavailable" },
      { status: notConfigured(message) ? 503 : 404 },
    );
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  if (!parseAction(body)) {
    return NextResponse.json({ error: "Invalid vault action" }, { status: 400 });
  }

  try {
    return NextResponse.json(await performVaultAction(body));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Vault action failed";
    const status = notConfigured(message) ? 503 : 400;
    // Configuration and validation messages contain no secrets; runtime errors
    // are reported generically.
    return NextResponse.json(
      { error: status === 503 || !message.includes("0x") ? message : "Vault action failed" },
      { status },
    );
  }
}
