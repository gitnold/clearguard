import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assessPayment } from "../paymentPreflight";
import type { Finding } from "../types";
import {
  clearSiteVerificationCache,
  KNOWN_GOOD,
  verifySite,
} from "../verifySite";

const { scrape } = vi.hoisted(() => ({ scrape: vi.fn() }));
const { loadCachedLinks, saveCachedLinks } = vi.hoisted(() => ({
  loadCachedLinks: vi.fn(),
  saveCachedLinks: vi.fn(),
}));

vi.mock("@mendable/firecrawl-js", () => ({
  default: class {
    scrape = scrape;
  },
}));

vi.mock("../supabase", () => ({ loadCachedLinks, saveCachedLinks }));

const policy = {
  merchantAddress: "11111111111111111111111111111111",
  usdcMint: "SysvarRent111111111111111111111111111111111",
  maxUsdc: "10",
};

const approvedPayment = {
  destination: policy.merchantAddress,
  amount: "2.50",
  mint: policy.usdcMint,
  originUrl: "https://jup.ag",
};

const finding = (code: string, severity: Finding["severity"]): Finding => ({
  code,
  severity,
  message: `${code} detected`,
});

describe("Firecrawl site verification", () => {
  beforeEach(() => {
    clearSiteVerificationCache();
    scrape.mockReset();
    loadCachedLinks.mockReset();
    loadCachedLinks.mockResolvedValue(null);
    saveCachedLinks.mockReset();
    process.env.FIRECRAWL_API_KEY = "test-key";
  });

  afterEach(() => {
    clearSiteVerificationCache();
    vi.restoreAllMocks();
  });

  it("accepts a known site that links to its expected GitHub org", async () => {
    scrape.mockResolvedValue({
      links: ["https://github.com/jup-ag/jup.ag", "https://docs.jup.ag"],
      markdown: "",
    });

    expect(await verifySite("https://jup.ag/")).toEqual([]);
    expect(scrape).toHaveBeenCalledWith("https://jup.ag/", {
      formats: ["markdown", "links"],
      timeout: expect.any(Number),
    });
    expect(Object.keys(KNOWN_GOOD)).toContain("jup.ag");
  });

  it("emits a medium finding when a known site has no matching GitHub link", async () => {
    scrape.mockResolvedValue({ links: ["https://example.com"], markdown: "" });

    const findings = await verifySite("https://supabase.com");
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      code: "SITE_UNVERIFIED",
      severity: "medium",
    });
  });

  it("accepts jup.ag after a successful scrape even without a GitHub link", async () => {
    scrape.mockResolvedValue({ links: ["https://docs.jup.ag"], markdown: "" });

    expect(await verifySite("https://jup.ag")).toEqual([]);
  });

  it("falls back to a Supabase-cached scrape when Firecrawl fails", async () => {
    const secret = "fc-secret-that-must-not-leak";
    scrape.mockRejectedValue(new Error(secret));
    loadCachedLinks.mockResolvedValue(["https://github.com/jup-ag/jup.ag"]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(await verifySite("https://jup.ag")).toEqual([]);
    expect(loadCachedLinks).toHaveBeenCalledWith("jup.ag");
    expect(JSON.stringify(warn.mock.calls)).not.toContain(secret);
  });

  it("finds GitHub links in markdown when the links format misses them", async () => {
    scrape.mockResolvedValue({
      links: [],
      markdown: "Read more at https://github.com/jup-ag/jup-ag",
    });

    expect(await verifySite("https://jup.ag")).toEqual([]);
  });

  it("flags lookalike domains as high without spending a scrape", async () => {
    const findings = await verifySite("https://jup.og");

    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      code: "SITE_LOOKALIKE",
      severity: "high",
    });
    expect(findings[0].message).toContain("jup.ag");
    expect(scrape).not.toHaveBeenCalled();
  });

  it("flags unknown domains as medium", async () => {
    scrape.mockResolvedValue({ links: [], markdown: "" });

    const findings = await verifySite("https://example.com");
    expect(findings[0]).toMatchObject({
      code: "SITE_UNVERIFIED",
      severity: "medium",
    });
  });

  it("falls back to a medium finding when Firecrawl fails without leaking errors", async () => {
    const secret = "fc-secret-that-must-not-leak";
    scrape.mockRejectedValue(new Error(secret));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const findings = await verifySite("https://jup.ag");
    expect(findings[0]).toMatchObject({
      code: "SITE_UNVERIFIED",
      severity: "medium",
    });
    expect(JSON.stringify(findings)).not.toContain(secret);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(secret);
  });

  it("does not scrape when the API key is missing", async () => {
    delete process.env.FIRECRAWL_API_KEY;

    const findings = await verifySite("https://jup.ag");
    expect(findings[0].code).toBe("SITE_UNVERIFIED");
    expect(scrape).not.toHaveBeenCalled();
  });

  it("caches results briefly and can be reset", async () => {
    scrape.mockResolvedValue({ links: [], markdown: "" });

    await verifySite("https://jup.ag");
    await verifySite("https://jup.ag");
    expect(scrape).toHaveBeenCalledTimes(1);

    clearSiteVerificationCache();
    await verifySite("https://jup.ag");
    expect(scrape).toHaveBeenCalledTimes(2);
  });

  it("ignores empty or non-http origins", async () => {
    expect(await verifySite("")).toEqual([]);
    expect(await verifySite("ftp://jup.ag")).toEqual([]);
    expect(scrape).not.toHaveBeenCalled();
  });
});

describe("payment preflight with site findings", () => {
  beforeEach(() => {
    scrape.mockReset();
    process.env.FIRECRAWL_API_KEY = "test-key";
  });

  it("does not block on a medium site finding", async () => {
    const result = await assessPayment(approvedPayment, policy, async () => [
      finding("SITE_UNVERIFIED", "medium"),
    ]);

    expect(result.decision).toBe("allow");
    expect(result.findings.map((item) => item.code)).toContain("SITE_UNVERIFIED");
  });

  it("warns on a single high lookalike finding", async () => {
    const result = await assessPayment(approvedPayment, policy, async () => [
      finding("SITE_LOOKALIKE", "high"),
    ]);

    expect(result.decision).toBe("warn");
  });

  it("blocks two highs without blocking on a medium site finding alone", async () => {
    const overLimit = { ...approvedPayment, amount: "10.000001" };
    const result = await assessPayment(overLimit, policy, async () => [
      finding("SITE_LOOKALIKE", "high"),
    ]);

    expect(result.decision).toBe("block");
    expect(result.findings.map((item) => item.code)).toEqual(
      expect.arrayContaining(["AMOUNT_OVER_LIMIT", "SITE_LOOKALIKE"]),
    );
  });

  it("skips site scraping when payment policy already blocks", async () => {
    const verify = vi.fn(async () => [finding("SITE_UNVERIFIED", "medium")]);
    const result = await assessPayment(
      { ...approvedPayment, destination: "11111111111111111111111111111112" },
      policy,
      verify,
    );

    expect(result.decision).toBe("block");
    expect(verify).not.toHaveBeenCalled();
  });
});
