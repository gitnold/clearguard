import { describe, expect, it } from "vitest";
import {
  AuthorityType,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createApproveInstruction,
  createCloseAccountInstruction,
  createSetAuthorityInstruction,
  createTransferCheckedInstruction,
} from "@solana/spl-token";
import {
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { inspectTransaction } from "../inspect";
import type { CheckPolicy, Finding } from "../types";

const owner = Keypair.fromSeed(Buffer.alloc(32, 11));
const mint = Keypair.generate().publicKey;
const source = Keypair.generate().publicKey;
const destination = Keypair.generate().publicKey;
const recipient = Keypair.generate().publicKey;

function encode(instructions: TransactionInstruction[]): string {
  const transaction = new Transaction({
    feePayer: owner.publicKey,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
  });
  transaction.add(...instructions);
  return transaction
    .serialize({ requireAllSignatures: false, verifySignatures: false })
    .toString("base64");
}

function transfer(amount = 1_500_000n, programId = TOKEN_PROGRAM_ID) {
  return createTransferCheckedInstruction(
    source,
    mint,
    destination,
    owner.publicKey,
    amount,
    6,
    undefined,
    programId,
  );
}

const safePolicy: CheckPolicy = {
  perTxCap: "2000000",
  allowlist: [recipient.toBase58()],
  recipientOwnerByTokenAccount: { [destination.toBase58()]: recipient.toBase58() },
};

function codes(findings: Finding[]): string[] {
  return findings.map((finding) => finding.code);
}

describe("transaction inspector", () => {
  it("allows a plain allowlisted transfer", () => {
    expect(inspectTransaction(encode([transfer()]), owner.publicKey.toBase58(), safePolicy)).toEqual([]);
  });

  it("does not flag Token-2022 as an unknown program", () => {
    expect(
      inspectTransaction(
        encode([transfer(1_000_000n, TOKEN_2022_PROGRAM_ID)]),
        owner.publicKey.toBase58(),
        safePolicy,
      ),
    ).toEqual([]);
  });

  it("flags a durable nonce advance in the first instruction", () => {
    const tx = encode([
      SystemProgram.nonceAdvance({
        noncePubkey: Keypair.generate().publicKey,
        authorizedPubkey: owner.publicKey,
      }),
      transfer(),
    ]);
    expect(codes(inspectTransaction(tx, owner.publicKey.toBase58(), safePolicy))).toContain(
      "DURABLE_NONCE",
    );
  });

  it("flags token delegation", () => {
    const tx = encode([
      createApproveInstruction(
        source,
        Keypair.generate().publicKey,
        owner.publicKey,
        1_000_000n,
        undefined,
        TOKEN_PROGRAM_ID,
      ),
    ]);
    expect(codes(inspectTransaction(tx, owner.publicKey.toBase58(), safePolicy))).toContain(
      "TOKEN_DELEGATE",
    );
  });

  it("flags a token authority change as critical", () => {
    const tx = encode([
      createSetAuthorityInstruction(
        source,
        owner.publicKey,
        AuthorityType.AccountOwner,
        recipient,
        undefined,
        TOKEN_PROGRAM_ID,
      ),
    ]);
    const findings = inspectTransaction(tx, owner.publicKey.toBase58(), safePolicy);
    expect(findings).toEqual([
      expect.objectContaining({ code: "SET_AUTHORITY", severity: "critical" }),
    ]);
  });

  it("flags an owner reassignment", () => {
    const tx = encode([
      SystemProgram.assign({ accountPubkey: source, programId: SystemProgram.programId }),
    ]);
    const findings = inspectTransaction(tx, owner.publicKey.toBase58(), safePolicy);
    expect(findings).toEqual([
      expect.objectContaining({ code: "OWNER_REASSIGN", severity: "critical" }),
    ]);
  });

  it("flags closing an account to a foreign address", () => {
    const tx = encode([
      createCloseAccountInstruction(
        source,
        Keypair.generate().publicKey,
        owner.publicKey,
        undefined,
        TOKEN_PROGRAM_ID,
      ),
    ]);
    expect(codes(inspectTransaction(tx, owner.publicKey.toBase58(), safePolicy))).toContain(
      "CLOSE_ACCOUNT",
    );
  });

  it("allows closing to the vault owner", () => {
    const tx = encode([
      createCloseAccountInstruction(
        source,
        owner.publicKey,
        owner.publicKey,
        undefined,
        TOKEN_PROGRAM_ID,
      ),
    ]);
    expect(inspectTransaction(tx, owner.publicKey.toBase58(), safePolicy)).toEqual([]);
  });

  it("flags unknown programs", () => {
    const tx = encode([
      new TransactionInstruction({
        programId: Keypair.generate().publicKey,
        keys: [],
        data: Buffer.from([1]),
      }),
    ]);
    expect(codes(inspectTransaction(tx, owner.publicKey.toBase58(), safePolicy))).toContain(
      "UNKNOWN_PROGRAM",
    );
  });

  it("flags transfers above the cap and outside the allowlist", () => {
    const tx = encode([transfer(5_000_000n)]);
    const findings = inspectTransaction(tx, owner.publicKey.toBase58(), {
      ...safePolicy,
      expectedRecipient: PublicKey.default.toBase58(),
    });
    expect(codes(findings)).toEqual(expect.arrayContaining(["OVER_CAP", "NOT_ALLOWLISTED"]));
  });

  it("checks a declared CPI transfer intent when no SPL transfer is visible", () => {
    const tx = encode([
      ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
    ]);
    const findings = inspectTransaction(tx, owner.publicKey.toBase58(), {
      perTxCap: "2000000",
      allowlist: [recipient.toBase58()],
      intent: {
        recipientOwner: PublicKey.default.toBase58(),
        amount: "5000000",
      },
    });
    expect(codes(findings)).toEqual(expect.arrayContaining(["OVER_CAP", "NOT_ALLOWLISTED"]));
  });

  it("returns an invalid-transaction finding rather than throwing", () => {
    const findings = inspectTransaction("not base64!!", owner.publicKey.toBase58());
    expect(findings).toEqual([
      expect.objectContaining({ code: "INVALID_TRANSACTION", severity: "critical" }),
    ]);
  });

  it("honors the expected recipient when no owner map is provided", () => {
    const tx = encode([transfer()]);
    const findings = inspectTransaction(tx, owner.publicKey.toBase58(), {
      perTxCap: "2000000",
      allowlist: [recipient.toBase58()],
      expectedRecipient: PublicKey.default.toBase58(),
    });
    expect(codes(findings)).toContain("NOT_ALLOWLISTED");
  });
});
