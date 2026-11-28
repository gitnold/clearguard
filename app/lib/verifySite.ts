import type { Finding } from "./types";

/** Small known-good map from the plan; extend during Phase 3. */
export const KNOWN_GOOD: Record<string, string> = {
  "jup.ag": "github.com/jup-ag",
};

/**
 * Firecrawl scrape of originUrl: extract outbound links (especially GitHub and
 * docs), compare against KNOWN_GOOD, and emit:
 *   SITE_UNVERIFIED (medium) / SITE_LOOKALIKE (high, edit distance 1-2)
 *
 * TODO: add scraping plus a Supabase cache fallback for slow scrapes.
 */
export async function verifySite(_originUrl?: string): Promise<Finding[]> {
  return [];
}
