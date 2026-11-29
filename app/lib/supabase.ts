import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { Finding, RiskLevel, Decision } from "./types";

/**
 * Server-only data access. New Supabase projects expose a `publishable` key for
 * browsers and a `secret` key for trusted servers. Only the secret key is read
 * here, and no value is ever returned to a client.
 *
 * The legacy service-role variable is accepted as a fallback for projects
 * created before the rename, but it stays server-side as well.
 */
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret =
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) {
    throw new Error("Supabase URL and secret key are not configured");
  }
  return createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function optionalAdmin() {
  try {
    return supabaseAdmin();
  } catch {
    // Persistence is additive: a missing demo database must not break checks.
    console.warn("Supabase persistence is unavailable; continuing without it.");
    return null;
  }
}

function logPersistenceError(label: string, error: unknown): void {
  console.warn(`${label}:`, error instanceof Error ? error.message : "unknown error");
}

export interface CheckRecord {
  vaultOwner: string;
  originUrl?: string;
  risk: RiskLevel;
  decision: Decision;
  findings: Finding[];
  txBase64: string;
}

export async function recordCheck(check: CheckRecord): Promise<string | undefined> {
  const supabase = optionalAdmin();
  if (!supabase) return undefined;
  try {
    const { data, error } = await supabase
      .from("checks")
      .insert({
        vault_owner: check.vaultOwner,
        origin_url: check.originUrl ?? null,
        risk: check.risk,
        decision: check.decision,
        findings: check.findings,
        tx_base64: check.txBase64,
      })
      .select("id")
      .single();
    if (error) {
      console.warn("Could not save check to Supabase:", error.message);
      return undefined;
    }
    return String(data.id);
  } catch (error) {
    logPersistenceError("Could not save check to Supabase", error);
    return undefined;
  }
}

export interface CheckRow {
  id: string;
  created_at: string;
  vault_owner: string;
  origin_url: string | null;
  risk: string;
  decision: string;
  findings: Finding[];
}

export async function listChecks(limit = 20): Promise<CheckRow[]> {
  const supabase = optionalAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("checks")
    .select("id, created_at, vault_owner, origin_url, risk, decision, findings")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.warn("Could not load checks from Supabase:", error.message);
    return [];
  }
  return (data ?? []) as CheckRow[];
}

export interface AgentRunRecord {
  promptSource: string;
  attemptedAmount: string;
  attemptedRecipient: string;
  precheckDecision: string;
  onchainResult: string;
  signature?: string;
}

export async function recordAgentRun(run: AgentRunRecord): Promise<string | undefined> {
  const supabase = optionalAdmin();
  if (!supabase) return undefined;
  const amount = Number(run.attemptedAmount);
  try {
    const { data, error } = await supabase
      .from("agent_runs")
      .insert({
        prompt_source: run.promptSource,
        attempted_amount: Number.isSafeInteger(amount) ? amount : null,
        attempted_recipient: run.attemptedRecipient,
        precheck_decision: run.precheckDecision,
        onchain_result: run.onchainResult,
        signature: run.signature ?? null,
      })
      .select("id")
      .single();
    if (error) {
      console.warn("Could not save agent run to Supabase:", error.message);
      return undefined;
    }
    return String(data.id);
  } catch (error) {
    logPersistenceError("Could not save agent run to Supabase", error);
    return undefined;
  }
}

export interface AgentRunRow {
  id: string;
  created_at: string;
  prompt_source: string | null;
  attempted_amount: number | null;
  attempted_recipient: string | null;
  precheck_decision: string | null;
  onchain_result: string | null;
  signature: string | null;
}

export async function listAgentRuns(limit = 20): Promise<AgentRunRow[]> {
  const supabase = optionalAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("agent_runs")
    .select(
      "id, created_at, prompt_source, attempted_amount, attempted_recipient, precheck_decision, onchain_result, signature",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.warn("Could not load agent runs from Supabase:", error.message);
    return [];
  }
  return (data ?? []) as AgentRunRow[];
}

export async function saveVault(owner: string, vaultPda: string, mint: string): Promise<void> {
  const supabase = optionalAdmin();
  if (!supabase) return;
  const { error } = await supabase
    .from("vaults")
    .upsert({ owner, vault_pda: vaultPda, mint }, { onConflict: "owner" });
  if (error) console.warn("Could not save vault to Supabase:", error.message);
}

export async function loadVault(owner: string): Promise<{
  vault_pda: string;
  mint: string;
} | null> {
  const supabase = optionalAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("vaults")
    .select("vault_pda, mint")
    .eq("owner", owner)
    .maybeSingle();
  if (error) {
    console.warn("Could not load vault from Supabase:", error.message);
    return null;
  }
  return data as { vault_pda: string; mint: string } | null;
}

/** Supabase-backed Firecrawl cache fallback, used when a fresh scrape fails. */
export async function loadCachedLinks(host: string): Promise<string[] | null> {
  const supabase = optionalAdmin();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("site_verification_cache")
      .select("links")
      .eq("host", host)
      .maybeSingle();
    if (error || !data) return null;
    return Array.isArray(data.links) ? (data.links as string[]) : null;
  } catch (error) {
    logPersistenceError("Could not load cached site links from Supabase", error);
    return null;
  }
}

export async function saveCachedLinks(host: string, links: string[]): Promise<void> {
  const supabase = optionalAdmin();
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from("site_verification_cache")
      .upsert({ host, links, updated_at: new Date().toISOString() }, { onConflict: "host" });
    if (error) console.warn("Could not cache site links in Supabase:", error.message);
  } catch (error) {
    logPersistenceError("Could not cache site links in Supabase", error);
  }
}
