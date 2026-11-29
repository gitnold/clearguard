import {
  Connection,
  Keypair,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import { describe, expect, it, vi } from "vitest";
import { submitTransaction } from "../anchorClient";

function mockConnection(blockhash: string, lastValidBlockHeight: number) {
  const connection = {
    getLatestBlockhash: vi
      .fn()
      .mockResolvedValue({ blockhash, lastValidBlockHeight }),
    sendRawTransaction: vi.fn().mockResolvedValue("test-signature"),
    confirmTransaction: vi.fn().mockResolvedValue({ value: { err: null } }),
  };
  return connection as unknown as Connection & typeof connection;
}

function transferTransaction(signer: Keypair): Transaction {
  return new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: signer.publicKey,
      toPubkey: Keypair.generate().publicKey,
      lamports: 1,
    }),
  );
}

describe("submitTransaction", () => {
  it("fetches a blockhash before signing an Anchor-built transaction", async () => {
    const blockhash = Keypair.generate().publicKey.toBase58();
    const connection = mockConnection(blockhash, 987654);
    const signer = Keypair.generate();
    const transaction = transferTransaction(signer);

    const signature = await submitTransaction(connection, transaction, [signer]);

    expect(signature).toBe("test-signature");
    expect(connection.getLatestBlockhash).toHaveBeenCalledWith("confirmed");
    expect(transaction.recentBlockhash).toBe(blockhash);
    expect(transaction.lastValidBlockHeight).toBe(987654);
    expect(transaction.signatures[0]?.signature).not.toBeNull();
    expect(() => transaction.serialize()).not.toThrow();
    expect(connection.sendRawTransaction).toHaveBeenCalledWith(
      expect.any(Buffer),
      { skipPreflight: false, preflightCommitment: "confirmed" },
    );
    expect(connection.confirmTransaction).toHaveBeenCalledWith(
      {
        signature: "test-signature",
        blockhash,
        lastValidBlockHeight: 987654,
      },
      "confirmed",
    );
  });

  it("keeps an existing blockhash instead of fetching another", async () => {
    const connection = mockConnection(Keypair.generate().publicKey.toBase58(), 1);
    const signer = Keypair.generate();
    const transaction = transferTransaction(signer);
    transaction.recentBlockhash = Keypair.generate().publicKey.toBase58();
    transaction.lastValidBlockHeight = 42;

    await submitTransaction(connection, transaction, [signer]);

    expect(connection.getLatestBlockhash).not.toHaveBeenCalled();
    expect(transaction.lastValidBlockHeight).toBe(42);
  });
});
