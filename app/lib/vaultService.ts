import "server-only";

import { BN } from "@coral-xyz/anchor";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccount,
  getAccount,
  getAssociatedTokenAddress,
} from "@solana/spl-token";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import {
  describeProgramError,
  explorerUrl,
  fetchVaultStatus,
  getConnection,
  getOperatorKeypair,
  getOwnerKeypair,
  getProgram,
  paddedAllowlist,
  submitTransaction,
  toBN,
  vaultPdaFor,
} from "./anchorClient";
import { evaluateCheck } from "./checkService";
import { saveVault } from "./supabase";
import type {
  VaultActionRequest,
  VaultActionResponse,
  VaultCheckoutRequest,
  VaultCheckoutResponse,
} from "./types";

export const MAX_ALLOWLIST = 8;

function usdcMint(): PublicKey {
  const value = process.env.NEXT_PUBLIC_SOLANA_USDC_MINT;
  if (!value) throw new Error("NEXT_PUBLIC_SOLANA_USDC_MINT is not configured");
  return new PublicKey(value);
}

function validatedAmount(value: string | undefined): string {
  if (!value || !/^\d+$/.test(value) || BigInt(value) <= 0n) {
    throw new Error("A positive base-unit amount is required");
  }
  return value;
}

/** Executes an owner-signed vault instruction for the devnet demo. */
export async function performVaultAction(
  request: VaultActionRequest,
): Promise<VaultActionResponse> {
  const connection = getConnection();
  const owner = getOwnerKeypair();
  const program = getProgram(owner);
  const vault = vaultPdaFor(owner.publicKey);
  const mint = usdcMint();
  const vaultTokenAccount = await getAssociatedTokenAddress(mint, vault, true);
  const ownerTokenAccount = await getAssociatedTokenAddress(
    mint,
    owner.publicKey,
  );

  let builder;
  switch (request.action) {
    case "create": {
      const perTxCap = validatedAmount(request.perTxCap);
      const dailyCap = validatedAmount(request.dailyCap);
      if (BigInt(perTxCap) > BigInt(dailyCap)) {
        throw new Error("The per-transaction cap cannot exceed the daily cap");
      }
      const timelockSecs = request.timelockSecs ?? 0;
      if (!Number.isInteger(timelockSecs) || timelockSecs < 0 || timelockSecs > 30 * 86_400) {
        throw new Error("Timelock must be between 0 and 30 days");
      }
      const operator = request.operator
        ? new PublicKey(request.operator)
        : getOperatorKeypair().publicKey;
      builder = program.methods.initializeVault(
        toBN(perTxCap),
        toBN(dailyCap),
        paddedAllowlist(request.allowlist ?? []),
        new BN(timelockSecs),
        operator,
      ).accountsStrict({
        owner: owner.publicKey,
        vault,
        mint,
        vaultTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      });
      break;
    }
    case "deposit":
      builder = program.methods
        .depositTokens(toBN(validatedAmount(request.amount)))
        .accountsStrict({
          owner: owner.publicKey,
          vault,
          mint,
          ownerTokenAccount,
          vaultTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        });
      break;
    case "withdraw":
      builder = program.methods
        .withdrawToOwner(toBN(validatedAmount(request.amount)))
        .accountsStrict({
          owner: owner.publicKey,
          vault,
          mint,
          vaultTokenAccount,
          ownerTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        });
      break;
    case "freeze":
      builder = program.methods
        .freeze()
        .accountsStrict({ owner: owner.publicKey, vault });
      break;
    case "unfreeze":
      builder = program.methods
        .unfreeze()
        .accountsStrict({ owner: owner.publicKey, vault });
      break;
    case "propose": {
      const perTxCap = validatedAmount(request.perTxCap);
      const dailyCap = validatedAmount(request.dailyCap);
      builder = program.methods
        .proposePolicyChange(
          [toBN(perTxCap), toBN(dailyCap)],
          paddedAllowlist(request.allowlist ?? []),
        )
        .accountsStrict({ owner: owner.publicKey, vault });
      break;
    }
    case "apply":
      builder = program.methods
        .applyPolicyChange()
        .accountsStrict({ owner: owner.publicKey, vault });
      break;
    case "cancel":
      builder = program.methods
        .cancelPolicyChange()
        .accountsStrict({ owner: owner.publicKey, vault });
      break;
    case "set-operator":
      builder = program.methods
        .setOperator(new PublicKey(request.operator ?? ""))
        .accountsStrict({ owner: owner.publicKey, vault });
      break;
    default:
      throw new Error("Unsupported vault action");
  }

  const transaction = await builder.transaction();
  const signature = await submitTransaction(connection, transaction, [owner]);
  if (request.action === "create") {
    await saveVault(owner.publicKey.toBase58(), vault.toBase58(), mint.toBase58());
  }
  return {
    signature,
    explorerUrl: explorerUrl(signature),
    status: "confirmed",
    vault: await fetchVaultStatus(vault),
  };
}

/** Builds (but does not submit) an operator-signed vault transfer. */
export async function buildVaultTransfer(
  recipientOwner: PublicKey,
  amount: string,
): Promise<{
  transactionBase64: string;
  vault: PublicKey;
  mint: PublicKey;
  vaultTokenAccount: PublicKey;
  recipientTokenAccount: PublicKey;
  operatorPublicKey: PublicKey;
}> {
  const connection = getConnection();
  const operator = getOperatorKeypair();
  const program = getProgram(operator);
  const vault = vaultPdaFor(getOwnerKeypair().publicKey);
  const mint = usdcMint();
  const vaultTokenAccount = await getAssociatedTokenAddress(mint, vault, true);
  const recipientTokenAccount = await getAssociatedTokenAddress(
    mint,
    recipientOwner,
  );

  // The SPL program needs an initialized destination account. Account creation
  // is best effort: a missing/funded account produces a normal on-chain error.
  try {
    await getAccount(connection, recipientTokenAccount, "confirmed");
  } catch {
    try {
      await createAssociatedTokenAccount(
        connection,
        operator,
        mint,
        recipientOwner,
      );
    } catch {
      // Continue so the transaction itself can be inspected/rejected on-chain.
    }
  }

  const transaction = await program.methods
    .executeTransfer(toBN(validatedAmount(amount)))
    .accountsStrict({
      operator: operator.publicKey,
      vault,
      mint,
      vaultTokenAccount,
      recipientTokenAccount,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .transaction();

  return {
    transactionBase64: transaction
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString("base64"),
    vault,
    mint,
    vaultTokenAccount,
    recipientTokenAccount,
    operatorPublicKey: operator.publicKey,
  };
}

/** Opt-in vault checkout: inspect first, then enforce again on-chain. */
export async function checkoutViaVault(
  request: VaultCheckoutRequest,
): Promise<VaultCheckoutResponse> {
  const destination = new PublicKey(request.destination);
  const amount = validatedAmount(request.amount);
  const transfer = await buildVaultTransfer(destination, amount);
  const status = await fetchVaultStatus(transfer.vault);

  const precheck = await evaluateCheck({
    txBase64: transfer.transactionBase64,
    vaultOwner: status.owner,
    originUrl: request.siteUrl,
    policy: {
      vaultPda: status.vaultPda,
      mint: status.mint,
      perTxCap: status.perTxCap,
      allowlist: status.allowlist,
      recipientOwnerByTokenAccount: {
        [transfer.recipientTokenAccount.toBase58()]: destination.toBase58(),
      },
      expectedRecipient: destination.toBase58(),
      intent: { recipientOwner: destination.toBase58(), amount, mint: status.mint },
    },
  });

  const base = {
    decision: precheck.decision,
    findings: precheck.findings,
    spokenSummary: precheck.spokenSummary,
  };
  if (precheck.decision === "block") {
    return { ...base, status: "blocked", error: "The vault checkout was blocked before signing." };
  }
  if (precheck.decision === "warn" && !request.override) {
    return { ...base, status: "blocked", error: "Confirm the warning to continue." };
  }

  const connection = getConnection();
  const operator = getOperatorKeypair();
  try {
    // Rebuild so the submitted transaction gets a fresh blockhash.
    const fresh = await buildVaultTransfer(destination, amount);
    const transaction = Buffer.from(fresh.transactionBase64, "base64");
    const { Transaction } = await import("@solana/web3.js");
    const signed = Transaction.from(transaction);
    const signature = await submitTransaction(
      connection,
      signed,
      [operator],
      false,
    );
    return { ...base, status: "confirmed", signature, explorerUrl: explorerUrl(signature) };
  } catch (error) {
    return {
      ...base,
      status: "failed",
      error: describeProgramError(error),
    };
  }
}

export { describeProgramError };
