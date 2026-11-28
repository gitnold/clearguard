import { describe, expect, it } from "vitest";
import { evaluatePayment } from "../paymentPolicy";
import { toUsdcBaseUnits } from "../usdc";

const policy = {
  merchantAddress: "11111111111111111111111111111111",
  usdcMint: "SysvarRent111111111111111111111111111111111",
  maxUsdc: "10",
};

describe("payment preflight policy", () => {
  it("allows an approved merchant payment under the cap", () => {
    expect(
      evaluatePayment(
        {
          destination: policy.merchantAddress,
          amount: "2.50",
          mint: policy.usdcMint,
        },
        policy,
      ),
    ).toEqual([]);
  });

  it("blocks an unapproved recipient", () => {
    expect(
      evaluatePayment(
        {
          destination: "11111111111111111111111111111112",
          amount: "2.50",
          mint: policy.usdcMint,
        },
        policy,
      ).map(({ code }) => code),
    ).toContain("RECIPIENT_NOT_APPROVED");
  });

  it("blocks payments above the configured cap", () => {
    expect(
      evaluatePayment(
        {
          destination: policy.merchantAddress,
          amount: "10.000001",
          mint: policy.usdcMint,
        },
        policy,
      ).map(({ code }) => code),
    ).toContain("AMOUNT_OVER_LIMIT");
  });

  it("blocks unapproved mints and malformed amounts", () => {
    const findings = evaluatePayment(
      {
        destination: policy.merchantAddress,
        amount: "1e2",
        mint: policy.merchantAddress,
      },
      policy,
    );
    expect(findings.map(({ code }) => code)).toEqual([
      "TOKEN_NOT_APPROVED",
      "INVALID_AMOUNT",
    ]);
  });

  it("uses integer USDC base units without floating-point rounding", () => {
    expect(toUsdcBaseUnits("12.000001")).toBe("12000001");
  });
});
