import { PublicKey } from "@solana/web3.js";
import { NextResponse } from "next/server";
import { evaluateCheck } from "@/app/lib/checkService";
import type { CheckRequest, CheckPolicy } from "@/app/lib/types";

export const runtime = "nodejs";

function isCheckRequest(value: unknown): value is CheckRequest {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (
    typeof record.txBase64 !== "string" ||
    record.txBase64.length === 0 ||
    typeof record.vaultOwner !== "string"
  ) return false;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(record.txBase64)) return false;
  try {
    new PublicKey(record.vaultOwner);
  } catch {
    return false;
  }
  if (!("originUrl" in record)) return true;
  if (typeof record.originUrl !== "string") return false;
  if (record.originUrl.trim() === "") return true;
  try {
    const url = new URL(record.originUrl);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isCheckPolicy(value: unknown): value is CheckPolicy {
  if (typeof value !== "object" || value === null) return true;
  const record = value as Record<string, unknown>;
  const keys = [
    "vaultPda", "mint", "perTxCap", "expectedRecipient",
  ] as const;
  for (const key of keys) {
    if (key in record && typeof record[key] !== "string") return false;
  }
  if ("allowlist" in record) {
    if (!Array.isArray(record.allowlist) || !record.allowlist.every((item) => typeof item === "string")) return false;
  }
  if ("recipientOwnerByTokenAccount" in record) {
    const map = record.recipientOwnerByTokenAccount;
    if (typeof map !== "object" || map === null || Array.isArray(map)) return false;
    if (!Object.values(map).every((item) => typeof item === "string")) return false;
  }
  if ("intent" in record) {
    const intent = record.intent;
    if (typeof intent !== "object" || intent === null || Array.isArray(intent)) return false;
    const values = intent as Record<string, unknown>;
    if (
      typeof values.recipientOwner !== "string" ||
      typeof values.amount !== "string" ||
      ("mint" in values && typeof values.mint !== "string")
    ) return false;
  }
  return true;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  if (!isCheckRequest(body)) {
    return NextResponse.json(
      { error: "txBase64 and a valid vaultOwner address are required" },
      { status: 400 },
    );
  }
  if ("policy" in body && !isCheckPolicy(body.policy)) {
    return NextResponse.json({ error: "Invalid vault policy" }, { status: 400 });
  }

  try {
    const result = await evaluateCheck(body);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Transaction check could not be completed" },
      { status: 500 },
    );
  }
}
