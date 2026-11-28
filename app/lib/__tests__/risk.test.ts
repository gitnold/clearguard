import { describe, expect, it } from "vitest";
import { decide, highestRisk, summarize } from "../risk";
import type { Finding } from "../types";

const finding = (code: string, severity: Finding["severity"]): Finding => ({
  code,
  severity,
  message: `${code} detected`,
});

describe("risk scoring", () => {
  it("allows an empty finding set", () => {
    expect(decide([])).toBe("allow");
    expect(highestRisk([])).toBe("low");
  });

  it("warns on a single high", () => {
    expect(decide([finding("OVER_CAP", "high")])).toBe("warn");
  });

  it("blocks on two highs", () => {
    expect(
      decide([finding("OVER_CAP", "high"), finding("NOT_ALLOWLISTED", "high")]),
    ).toBe("block");
  });

  it("blocks on any critical", () => {
    expect(decide([finding("SET_AUTHORITY", "critical")])).toBe("block");
  });

  it("keeps spoken summaries short", () => {
    const summary = summarize([finding("SET_AUTHORITY", "critical")]);
    expect(summary.length).toBeLessThanOrEqual(300);
    expect(summary).toContain("SET_AUTHORITY");
  });
});
