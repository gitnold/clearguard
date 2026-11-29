import "server-only";

import Firecrawl from "@mendable/firecrawl-js";
import { SITE_EDIT_DISTANCE_LIMIT } from "./constants";
import { loadCachedLinks, saveCachedLinks } from "./supabase";
import type { Finding } from "./types";

/** Known merchants and the GitHub org their sites should link to. */
export const KNOWN_GOOD: Record<string, string> = {
  "jup.ag": "github.com/jup-ag",
  "solana.com": "github.com/solana-labs",
  "supabase.com": "github.com/supabase",
  "firecrawl.dev": "github.com/mendableai",
};

/**
 * Some known sites do not link to GitHub from their homepage (notably jup.ag).
 * A successful scrape is enough to verify them; this avoids a false medium
 * finding for a host that is already in the explicit known-good map.
 */
export const KNOWN_GOOD_WITHOUT_GITHUB_LINK = new Set(["jup.ag"]);

const SCRAPE_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 5 * 60_000;

type CachedScrape = { expiresAt: number; links: string[] | null };
const scrapeCache = new Map<string, CachedScrape>();

/** Drops cached scrapes; useful in tests and after changing KNOWN_GOOD. */
export function clearSiteVerificationCache(): void {
  scrapeCache.clear();
}

/** Accepts either a full URL or a bare host, and normalizes comparison hosts. */
function siteHost(value: string): string | null {
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
    return host || null;
  } catch {
    return null;
  }
}

/** Levenshtein distance, used only for the small known-good host list. */
function editDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + cost,
      );
    }
    previous = current;
  }
  return previous[right.length];
}

function hasExpectedGithubLink(links: string[], expected: string): boolean {
  const [expectedHost, expectedOrg] = expected.toLowerCase().split("/");
  if (!expectedOrg) return false;
  return links.some((link) => {
    try {
      const url = new URL(link);
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      const org = url.pathname.split("/").filter(Boolean)[0]?.toLowerCase();
      return host === expectedHost && org === expectedOrg;
    } catch {
      return false;
    }
  });
}

function unverified(message: string): Finding[] {
  return [{ code: "SITE_UNVERIFIED", severity: "medium", message }];
}

function scrapeFallback(host: string): Finding[] {
  return unverified(
    `ClearGuard could not inspect ${host} right now. Verify the site yourself before paying.`,
  );
}

async function scrapeLinks(url: string): Promise<string[] | null> {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) return null;

  try {
    const firecrawl = new Firecrawl({ apiKey });
    const document = await firecrawl.scrape(url, {
      formats: ["markdown", "links"],
      timeout: SCRAPE_TIMEOUT_MS,
    });
    const markdownLinks = document.markdown?.match(/https?:\/\/[^\s)>\]]+/g) ?? [];
    const links = [...(document.links ?? []), ...markdownLinks];
    if (links.length > 0) {
      const host = siteHost(url);
      if (host) void saveCachedLinks(host, links);
    }
    return links.length > 0 ? links : null;
  } catch {
    // Never surface SDK errors (which can contain request details) to the client.
    console.warn("Firecrawl site verification unavailable; using cached results if possible.");
    return null;
  }
}

/**
 * Scrapes originUrl with Firecrawl and compares its outbound links and host
 * against KNOWN_GOOD. Emits SITE_UNVERIFIED (medium) or SITE_LOOKALIKE (high).
 *
 * Firecrawl is best-effort: outages and missing configuration fall back to a
 * Supabase-cached scrape, then to a medium finding. A short-lived in-process
 * cache keeps repeated preflights cheap; Supabase covers cold starts.
 */
export async function verifySite(originUrl?: string): Promise<Finding[]> {
  if (!originUrl?.trim()) return [];

  const host = siteHost(originUrl.trim());
  if (!host) return [];

  const lookalike = Object.keys(KNOWN_GOOD).find(
    (known) => {
      const distance = editDistance(host, known);
      return distance > 0 && distance <= SITE_EDIT_DISTANCE_LIMIT;
    },
  );
  if (lookalike) {
    return [{
      code: "SITE_LOOKALIKE",
      severity: "high",
      message: `${host} closely resembles the known site ${lookalike}. Confirm the URL before paying.`,
    }];
  }

  const cached = scrapeCache.get(host);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.links === null
      ? scrapeFallback(host)
      : assessLinks(host, cached.links);
  }

  const normalizedUrl = new URL(originUrl.trim()).toString();
  let links = await scrapeLinks(normalizedUrl);
  if (links === null) links = await loadCachedLinks(host);
  scrapeCache.set(host, { expiresAt: Date.now() + CACHE_TTL_MS, links });
  return links === null ? scrapeFallback(host) : assessLinks(host, links);
}

function assessLinks(host: string, links: string[]): Finding[] {
  const expected = KNOWN_GOOD[host];
  if (!expected) {
    return unverified(
      `${host} is not in ClearGuard's known-merchant list. Verify the site independently before paying.`,
    );
  }
  if (hasExpectedGithubLink(links, expected)) return [];
  if (KNOWN_GOOD_WITHOUT_GITHUB_LINK.has(host)) return [];
  return unverified(
    `${host} does not link to the expected ${expected}. Verify the site independently before paying.`,
  );
}
