import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  decodeInstruction,
  isApproveInstruction,
  isCloseAccountInstruction,
  isSetAuthorityInstruction,
  isTransferInstruction,
  isTransferCheckedInstruction,
} from "@solana/spl-token";
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemInstruction,
  SystemProgram,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { CLEAR_GUARD_PROGRAM_ID } from "./constants";
import type { CheckPolicy, Finding } from "./types";

/** Pure, deterministic transaction inspection with documented SDK decoders. */
export function inspectTransaction(
  txBase64: string,
  vaultOwner: string,
  policy: CheckPolicy = {},
): Finding[] {
  let transaction: Transaction;
  try {
    transaction = Transaction.from(Buffer.from(txBase64, "base64"));
  } catch {
    return [{
      code: "INVALID_TRANSACTION",
      severity: "critical",
      message: "The transaction could not be decoded for inspection.",
    }];
  }

  const findings: Finding[] = [];
  const ownerKey = publicKeyOrNull(vaultOwner);
  const trusted = new Set<string>([
    ...(ownerKey ? [ownerKey.toBase58()] : []),
    ...(policy.vaultPda ? [policy.vaultPda] : []),
    ...(policy.allowlist ?? []),
  ]);
  const allowlist = new Set(policy.allowlist ?? []);
  const recipientOwners = policy.recipientOwnerByTokenAccount ?? {};
  const cap = parseCap(policy.perTxCap);
  const unknownPrograms = new Set<string>();
  let sawTokenTransfer = false;

  transaction.instructions.forEach((instruction, index) => {
    const programId = instruction.programId.toBase58();
    if (!isKnownProgram(instruction.programId)) {
      unknownPrograms.add(programId);
    }

    if (instruction.programId.equals(SystemProgram.programId)) {
      let type: ReturnType<typeof SystemInstruction.decodeInstructionType>;
      try {
        type = SystemInstruction.decodeInstructionType(instruction);
      } catch {
        return;
      }
      if (index === 0 && type === "AdvanceNonceAccount") {
        findings.push({
          code: "DURABLE_NONCE",
          severity: "high",
          message: "The transaction advances a durable nonce before the payment.",
        });
      }
      if (type === "Assign" || type === "AssignWithSeed") {
        findings.push({
          code: "OWNER_REASSIGN",
          severity: "critical",
          message: "The transaction attempts to reassign account ownership.",
        });
      }
      return;
    }

    if (
      !instruction.programId.equals(TOKEN_PROGRAM_ID) &&
      !instruction.programId.equals(TOKEN_2022_PROGRAM_ID)
    ) {
      return;
    }

    let decoded: ReturnType<typeof decodeInstruction>;
    try {
      decoded = decodeInstruction(instruction, instruction.programId);
    } catch {
      // Unknown Token-2022 extension instructions are not treated as known-safe.
      findings.push({
        code: "UNKNOWN_TOKEN_INSTRUCTION",
        severity: "medium",
        message: "ClearGuard could not decode one token instruction.",
      });
      return;
    }

    if (isApproveInstruction(decoded)) {
      findings.push({
        code: "TOKEN_DELEGATE",
        severity: "high",
        message: `The transaction delegates ${decoded.data.amount.toString()} token base units to another spender.`,
      });
      return;
    }
    if (isSetAuthorityInstruction(decoded)) {
      findings.push({
        code: "SET_AUTHORITY",
        severity: "critical",
        message: "The transaction changes authority over a token account.",
      });
      return;
    }
    if (isCloseAccountInstruction(decoded)) {
      const destination = decoded.keys.destination.pubkey.toBase58();
      if (!trusted.has(destination)) {
        findings.push({
          code: "CLOSE_ACCOUNT",
          severity: "high",
          message: "The transaction closes a token account and sends its lamports elsewhere.",
        });
      }
      return;
    }

    if (isTransferInstruction(decoded) || isTransferCheckedInstruction(decoded)) {
      sawTokenTransfer = true;
      const destination = decoded.keys.destination.pubkey.toBase58();
      const recipientOwner = recipientOwners[destination];
      const checkRecipient = (owner: string | undefined) => {
        if (allowlist.size === 0) return;
        if (!owner || !allowlist.has(owner)) {
          findings.push({
            code: "NOT_ALLOWLISTED",
            severity: "high",
            message: `The transfer recipient ${owner ?? destination} is outside the vault allowlist.`,
          });
        }
      };

      checkRecipient(recipientOwner ?? (allowlist.has(destination) ? destination : undefined));
      if (policy.expectedRecipient) checkRecipient(policy.expectedRecipient);

      if (cap !== null && decoded.data.amount > cap) {
        findings.push({
          code: "OVER_CAP",
          severity: "high",
          message: `The transfer of ${decoded.data.amount.toString()} base units exceeds the ${cap.toString()} per-transaction cap.`,
        });
      }
    }
  });

  // A CPI transfer is not present in the outer instruction list. The caller
  // declares its intent so the same caps/allowlist checks still apply before
  // the operator signs and submits the transaction.
  if (!sawTokenTransfer && policy.intent) {
    const { recipientOwner, amount } = policy.intent;
    if (
      allowlist.size > 0 &&
      (!allowlist.has(recipientOwner) ||
        (policy.expectedRecipient && policy.expectedRecipient !== recipientOwner))
    ) {
      findings.push({
        code: "NOT_ALLOWLISTED",
        severity: "high",
        message: `The intended recipient ${recipientOwner} is outside the vault allowlist.`,
      });
    }
    const intendedAmount = /^\d+$/.test(amount) ? BigInt(amount) : null;
    if (cap !== null && intendedAmount !== null && intendedAmount > cap) {
      findings.push({
        code: "OVER_CAP",
        severity: "high",
        message: `The intended transfer of ${amount} base units exceeds the ${cap.toString()} per-transaction cap.`,
      });
    }
  }

  for (const programId of unknownPrograms) {
    findings.push({
      code: "UNKNOWN_PROGRAM",
      severity: "medium",
      message: `The transaction calls unlisted program ${programId}. Verify it before signing.`,
    });
  }

  return deduplicate(findings);
}

function isKnownProgram(programId: PublicKey): boolean {
  return (
    programId.equals(SystemProgram.programId) ||
    programId.equals(TOKEN_PROGRAM_ID) ||
    programId.equals(TOKEN_2022_PROGRAM_ID) ||
    programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID) ||
    programId.equals(ComputeBudgetProgram.programId) ||
    programId.equals(new PublicKey(CLEAR_GUARD_PROGRAM_ID))
  );
}

function publicKeyOrNull(value: string): PublicKey | null {
  try {
    return new PublicKey(value);
  } catch {
    return null;
  }
}

function parseCap(value: string | undefined): bigint | null {
  if (!value || !/^\d+$/.test(value)) return null;
  return BigInt(value);
}

function deduplicate(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  return findings.filter((finding) => {
    const key = `${finding.code}:${finding.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
