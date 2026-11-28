import { describe, expect, it } from "vitest";
import {
  matchesPaymentTransfer,
  type ExpectedPayment,
  type TokenAccountDetails,
  type TokenTransferDetails,
} from "../paymentVerification";

const expected: ExpectedPayment = {
  payer: "payer",
  merchant: "merchant",
  mint: "usdc-mint",
  amount: "2500000",
};

const transfer: TokenTransferDetails = {
  authority: expected.payer,
  source: "payer-token-account",
  destination: "merchant-token-account",
  mint: expected.mint,
  amount: expected.amount,
};

const source: TokenAccountDetails = { owner: expected.payer, mint: expected.mint };
const destination: TokenAccountDetails = {
  owner: expected.merchant,
  mint: expected.mint,
};

describe("confirmed payment transfer matching", () => {
  it("accepts the exact payer, merchant, mint, and base-unit amount", () => {
    expect(
      matchesPaymentTransfer(transfer, source, destination, expected),
    ).toBe(true);
  });

  it("rejects a transfer with a mismatched payer, recipient, mint, or amount", () => {
    expect(
      matchesPaymentTransfer(
        { ...transfer, authority: "another-payer" },
        source,
        destination,
        expected,
      ),
    ).toBe(false);
    expect(
      matchesPaymentTransfer(
        transfer,
        source,
        { ...destination, owner: "another-merchant" },
        expected,
      ),
    ).toBe(false);
    expect(
      matchesPaymentTransfer(
        { ...transfer, mint: "another-mint" },
        source,
        destination,
        expected,
      ),
    ).toBe(false);
    expect(
      matchesPaymentTransfer(
        { ...transfer, amount: "2500001" },
        source,
        destination,
        expected,
      ),
    ).toBe(false);
  });

  it("rejects missing token-account details and mismatched account mints", () => {
    expect(
      matchesPaymentTransfer(transfer, null, destination, expected),
    ).toBe(false);
    expect(
      matchesPaymentTransfer(
        transfer,
        source,
        { ...destination, mint: "another-mint" },
        expected,
      ),
    ).toBe(false);
  });

  it("accepts transfer instructions without an explicit mint only when accounts prove it", () => {
    const { mint: _mint, ...uncheckedTransfer } = transfer;
    expect(
      matchesPaymentTransfer(uncheckedTransfer, source, destination, expected),
    ).toBe(true);
  });
});
