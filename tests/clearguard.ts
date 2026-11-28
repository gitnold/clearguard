import * as anchor from "@coral-xyz/anchor";

describe("clearguard", () => {
  anchor.setProvider(anchor.AnchorProvider.env());
  const program = anchor.workspace.Clearguard;

  // Phase 2: replace these skipped placeholders with real Anchor tests.
  it.skip("transfer under cap to allowlisted recipient succeeds", async () => {});
  it.skip("over per-tx cap fails with OverPerTxCap", async () => {});
  it.skip("non-allowlisted recipient fails", async () => {});
  it.skip("daily cap accumulates across two calls and fails on the third", async () => {});
  it.skip("frozen vault rejects everything, unfreeze restores", async () => {});
  it.skip("policy change cannot apply before the timelock (5 second test timelock)", async () => {});
  it.skip("non-owner cannot change policy", async () => {});

  it("has a program attached to the provider", () => {
    if (!program) throw new Error("Anchor program was not loaded");
  });
});
