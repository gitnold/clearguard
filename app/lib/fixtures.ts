import "server-only";

import {
  AuthorityType,
  TOKEN_PROGRAM_ID,
  createApproveInstruction,
  createCloseAccountInstruction,
  createSetAuthorityInstruction,
  createTransferCheckedInstruction,
} from "@solana/spl-token";
import {
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import type { CheckPolicy } from "./types";

export type FixtureScenario = "legit" | "drainer";

/** Deterministic demo accounts. These keypairs are never funded by the app. */
function demoOwner(): Keypair {
  return Keypair.fromSeed(Buffer.alloc(32, 7));
}

function finish(transaction: Transaction): string {
  transaction.feePayer = demoOwner().publicKey;
  transaction.recentBlockhash = Keypair.generate().publicKey.toBase58();
  return transaction
    .serialize({ requireAllSignatures: false, verifySignatures: false })
    .toString("base64");
}

export interface TransactionFixture {
  txBase64: string;
  vaultOwner: string;
  originUrl?: string;
  policy: CheckPolicy;
}

/** Builds real, decodable transactions for /sandbox without broadcasting them. */
export function buildTransactionFixture(
  scenario: FixtureScenario,
  merchantAddress: string,
  mintAddress: string,
): TransactionFixture {
  const merchant = new PublicKey(merchantAddress);
  const mint = new PublicKey(mintAddress);
  const owner = demoOwner();
  const source = PublicKey.findProgramAddressSync(
    [Buffer.from("sandbox"), owner.publicKey.toBuffer()],
    TOKEN_PROGRAM_ID,
  )[0];
  const merchantTokenAccount = PublicKey.findProgramAddressSync(
    [Buffer.from("merchant"), merchant.toBuffer()],
    TOKEN_PROGRAM_ID,
  )[0];
  const policy: CheckPolicy = {
    perTxCap: "2000000",
    allowlist: [merchant.toBase58()],
    recipientOwnerByTokenAccount: {
      [merchantTokenAccount.toBase58()]: merchant.toBase58(),
    },
  };

  if (scenario === "legit") {
    const transaction = new Transaction().add(
      createTransferCheckedInstruction(
        source,
        mint,
        merchantTokenAccount,
        owner.publicKey,
        1_500_000n,
        6,
        undefined,
        TOKEN_PROGRAM_ID,
      ),
    );
    return {
      txBase64: finish(transaction),
      vaultOwner: owner.publicKey.toBase58(),
      policy,
    };
  }

  const attacker = new PublicKey("11111111111111111111111111111112");
  const attackerTokenAccount = PublicKey.findProgramAddressSync(
    [Buffer.from("attacker"), attacker.toBuffer()],
    TOKEN_PROGRAM_ID,
  )[0];
  const closeDestination = Keypair.generate().publicKey;
  const transaction = new Transaction()
    .add(
      SystemProgram.nonceAdvance({
        noncePubkey: Keypair.generate().publicKey,
        authorizedPubkey: owner.publicKey,
      }),
    )
    .add(
      createApproveInstruction(
        source,
        attacker,
        owner.publicKey,
        9_000_000n,
        undefined,
        TOKEN_PROGRAM_ID,
      ),
    )
    .add(
      createSetAuthorityInstruction(
        source,
        owner.publicKey,
        AuthorityType.AccountOwner,
        attacker,
        undefined,
        TOKEN_PROGRAM_ID,
      ),
    )
    .add(
      SystemProgram.assign({
        accountPubkey: source,
        programId: SystemProgram.programId,
      }),
    )
    .add(
      createCloseAccountInstruction(
        source,
        closeDestination,
        owner.publicKey,
        undefined,
        TOKEN_PROGRAM_ID,
      ),
    )
    .add(
      createTransferCheckedInstruction(
        source,
        mint,
        attackerTokenAccount,
        owner.publicKey,
        5_000_000n,
        6,
        undefined,
        TOKEN_PROGRAM_ID,
      ),
    )
    .add(
      new TransactionInstruction({
        programId: Keypair.generate().publicKey,
        keys: [],
        data: Buffer.from([1]),
      }),
    );

  return {
    txBase64: finish(transaction),
    vaultOwner: owner.publicKey.toBase58(),
    originUrl: "https://fake-airdrop.example",
    policy: {
      ...policy,
      recipientOwnerByTokenAccount: {
        ...policy.recipientOwnerByTokenAccount,
        [attackerTokenAccount.toBase58()]: attacker.toBase58(),
      },
    },
  };
}
