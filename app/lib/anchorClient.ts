import "server-only";

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { AnchorProvider, BN, Program, type Idl } from "@coral-xyz/anchor";
import { getAccount, getAssociatedTokenAddress } from "@solana/spl-token";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  type Transaction,
  type VersionedTransaction,
} from "@solana/web3.js";
import idlJson from "./idl/clearguard.json";
import type { Clearguard } from "./idl/clearguard";
import { CLEAR_GUARD_PROGRAM_ID } from "./constants";
import type { VaultStatus } from "./types";

const idl = idlJson as unknown as Clearguard & Idl;

export function getConnection(): Connection {
  const cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet";
  const fallback =
    cluster === "mainnet-beta"
      ? "https://api.mainnet-beta.solana.com"
      : "https://api.devnet.solana.com";
  return new Connection(process.env.SOLANA_RPC_URL ?? fallback, "confirmed");
}

/**
 * Keypairs are read only on the server and never logged or returned. Locally,
 * prefer a path to a gitignored devnet keypair file. On serverless hosts, paste
 * the JSON array from that file into *_SECRET_KEY instead. Never commit it.
 */
function readKeypair(raw: string): Keypair {
  const trimmed = raw.trim();
  const inlineJson = trimmed.startsWith("{") || trimmed.startsWith("[");
  let contents = trimmed;
  if (!inlineJson) {
    const path = trimmed.startsWith("~/")
      ? `${homedir()}/${trimmed.slice(2)}`
      : trimmed;
    contents = readFileSync(path, "utf8");
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(contents) as number[]));
}

function keypairFromEnv(...names: string[]): Keypair | null {
  for (const name of names) {
    const raw = process.env[name];
    if (!raw) continue;
    try {
      return readKeypair(raw);
    } catch {
      throw new Error(`${names.join(" or ")} is not a valid Solana keypair`);
    }
  }
  return null;
}

export function getOwnerKeypair(): Keypair {
  const keypair = keypairFromEnv(
    "VAULT_OWNER_KEYPAIR_PATH",
    "VAULT_OWNER_SECRET_KEY",
    "OPERATOR_KEYPAIR_PATH",
    "OPERATOR_SECRET_KEY",
  );
  if (!keypair) {
    throw new Error(
      "VAULT_OWNER_KEYPAIR_PATH or VAULT_OWNER_SECRET_KEY is not configured",
    );
  }
  return keypair;
}

export function getOperatorKeypair(): Keypair {
  const keypair = keypairFromEnv(
    "OPERATOR_KEYPAIR_PATH",
    "OPERATOR_SECRET_KEY",
    "VAULT_OWNER_KEYPAIR_PATH",
    "VAULT_OWNER_SECRET_KEY",
  );
  if (!keypair) {
    throw new Error(
      "OPERATOR_KEYPAIR_PATH or OPERATOR_SECRET_KEY is not configured",
    );
  }
  return keypair;
}

/** Minimal structural Anchor wallet; avoids the CJS-only `Wallet` export. */
function walletFor(keypair: Keypair) {
  return {
    publicKey: keypair.publicKey,
    signTransaction: async <T extends Transaction | VersionedTransaction>(transaction: T) => {
      if ("sign" in transaction) (transaction as Transaction).sign(keypair);
      return transaction;
    },
    signAllTransactions: async <T extends Transaction | VersionedTransaction>(
      transactions: T[],
    ) => {
      for (const transaction of transactions) {
        if ("sign" in transaction) (transaction as Transaction).sign(keypair);
      }
      return transactions;
    },
  } as unknown as ConstructorParameters<typeof AnchorProvider>[1];
}

export function getProgram(keypair?: Keypair): Program<Clearguard> {
  const connection = getConnection();
  const wallet = walletFor(keypair ?? Keypair.generate());
  const provider = new AnchorProvider(connection, wallet, {
    commitment: "confirmed",
    skipPreflight: false,
  });
  return new Program<Clearguard>(idl, provider);
}

export function vaultPdaFor(owner: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), owner.toBuffer()],
    new PublicKey(CLEAR_GUARD_PROGRAM_ID),
  )[0];
}

export function paddedAllowlist(addresses: string[]): PublicKey[] {
  const unique: string[] = [];
  for (const address of addresses) {
    const key = new PublicKey(address).toBase58();
    if (!unique.includes(key)) unique.push(key);
  }
  if (unique.length > 8) throw new Error("The allowlist supports at most 8 addresses");
  return Array.from({ length: 8 }, (_, index) =>
    unique[index] ? new PublicKey(unique[index]) : PublicKey.default,
  );
}

export function explorerUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=${encodeURIComponent(
    process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet",
  )}`;
}

/** Shared submission helper; skipPreflight is only used for the rejection demo. */
export async function submitTransaction(
  connection: Connection,
  transaction: Transaction,
  signers: Keypair[] = [],
  skipPreflight = false,
): Promise<string> {
  // Anchor's MethodsBuilder.transaction() returns an unsigned transaction
  // without a blockhash. Fetch one before signing, otherwise Transaction.sign()
  // fails with "Transaction recentBlockhash required".
  if (!transaction.recentBlockhash || transaction.lastValidBlockHeight === undefined) {
    if (transaction.signatures.some(({ signature }) => signature !== null)) {
      throw new Error("Cannot add a recent blockhash to a partially signed transaction");
    }
    const latest = await connection.getLatestBlockhash("confirmed");
    transaction.recentBlockhash = latest.blockhash;
    transaction.lastValidBlockHeight = latest.lastValidBlockHeight;
  }
  if (signers.length > 0) transaction.sign(...signers);
  const signature = await connection.sendRawTransaction(transaction.serialize(), {
    skipPreflight,
    preflightCommitment: "confirmed",
  });
  const confirmation = await connection.confirmTransaction(
    {
      signature,
      blockhash: transaction.recentBlockhash,
      lastValidBlockHeight: transaction.lastValidBlockHeight,
    },
    "confirmed",
  );
  if (confirmation.value.err) {
    const details = JSON.stringify(confirmation.value.err);
    throw Object.assign(new Error(`Transaction failed on-chain: ${details}`), {
      signature,
      logs: [details],
    });
  }
  return signature;
}

/** Converts Anchor/RPC failures into a stable, non-secret result string. */
export function describeProgramError(error: unknown): string {
  const candidate = error as {
    message?: string;
    logs?: string[];
    signature?: string;
  };
  const logs = candidate.logs?.join("\n") ?? "";
  const message = `${logs}\n${candidate.message ?? ""}`;
  const codeMatch =
    message.match(/0x([0-9a-f]+)/i) ?? message.match(/Custom:\s*(\d+)/);
  if (codeMatch) {
    const code = codeMatch[1].toLowerCase().startsWith("0x")
      ? Number.parseInt(codeMatch[1].slice(2), 16)
      : Number.parseInt(codeMatch[1], 10);
    const named = idl.errors?.find((item) => item.code === code);
    if (named) return named.name;
  }
  const named = idl.errors?.find((item) =>
    candidate.message?.includes(item.name),
  );
  return named?.name ?? "TransactionFailed";
}

export async function fetchVaultStatus(vaultPda: PublicKey): Promise<VaultStatus> {
  const connection = getConnection();
  const program = getProgram();
  const vault = await program.account.policyVault.fetch(vaultPda);
  const vaultTokenAccount = await getAssociatedTokenAddress(
    vault.mint,
    vaultPda,
    true,
  );
  const tokenAccount = await getAccount(connection, vaultTokenAccount, "confirmed");
  const now = Math.floor(Date.now() / 1000);

  return {
    owner: vault.owner.toBase58(),
    vaultPda: vaultPda.toBase58(),
    mint: vault.mint.toBase58(),
    operator: vault.operator.toBase58(),
    balance: tokenAccount.amount.toString(),
    perTxCap: vault.perTxCap.toString(),
    dailyCap: vault.dailyCap.toString(),
    spentToday: vault.spentToday.toString(),
    frozen: vault.frozen,
    timelockSecs: Number(vault.timelockSecs.toString()),
    allowlist: vault.allowlist
      .slice(0, vault.allowlistLen)
      .map((address) => address.toBase58()),
    pending: {
      active: vault.pending.active,
      eta: Number(vault.pending.eta.toString()),
      secondsRemaining: Math.max(0, Number(vault.pending.eta.toString()) - now),
      newPerTxCap: vault.pending.newPerTxCap.toString(),
      newDailyCap: vault.pending.newDailyCap.toString(),
      newAllowlist: vault.pending.newAllowlist
        .filter((address: PublicKey) => !address.equals(PublicKey.default))
        .map((address: PublicKey) => address.toBase58()),
    },
  };
}

export function toBN(value: string): BN {
  if (!/^\d+$/.test(value)) throw new Error("Amounts must be non-negative integers");
  return new BN(value);
}

export const SYSTEM_PROGRAM_ID = SystemProgram.programId.toBase58();
