import {
  Connection,
  ParsedAccountData,
  PublicKey,
  type ParsedInstruction,
} from "@solana/web3.js";
import { NextResponse } from "next/server";
import { evaluatePayment } from "@/app/lib/paymentPolicy";
import { matchesPaymentTransfer } from "@/app/lib/paymentVerification";
import { toUsdcBaseUnits } from "@/app/lib/usdc";
import type {
  PaymentConfirmationRequest,
  PaymentConfirmationResponse,
} from "@/app/lib/types";

export const runtime = "nodejs";

interface ParsedTokenTransfer {
  authority: string;
  source: string;
  destination: string;
  amount: string;
  mint?: string;
}

function isConfirmationRequest(value: unknown): value is PaymentConfirmationRequest {
  if (typeof value !== "object" || value === null) return false;
  return (
    "signature" in value &&
    typeof value.signature === "string" &&
    "payer" in value &&
    typeof value.payer === "string" &&
    "amount" in value &&
    typeof value.amount === "string"
  );
}

function readTokenAccountDetails(
  data: Buffer | ParsedAccountData,
): { owner: string; mint: string } | null {
  if (Buffer.isBuffer(data) || !("parsed" in data)) return null;
  const parsed = data.parsed as { info?: { owner?: unknown; mint?: unknown } };
  if (
    typeof parsed.info?.owner !== "string" ||
    typeof parsed.info.mint !== "string"
  ) {
    return null;
  }
  return { owner: parsed.info.owner, mint: parsed.info.mint };
}

function readTokenTransfer(instruction: ParsedInstruction): ParsedTokenTransfer | null {
  if (
    instruction.program !== "spl-token" &&
    instruction.program !== "spl-token-2022"
  ) return null;
  const parsed = instruction.parsed as {
    type?: unknown;
    info?: {
      authority?: unknown;
      source?: unknown;
      destination?: unknown;
      amount?: unknown;
      mint?: unknown;
      tokenAmount?: { amount?: unknown };
    };
  };
  const info = parsed.info;
  if (
    !info ||
    (parsed.type !== "transfer" && parsed.type !== "transferChecked") ||
    typeof info.authority !== "string" ||
    typeof info.source !== "string" ||
    typeof info.destination !== "string"
  ) {
    return null;
  }

  const amount = parsed.type === "transferChecked"
    ? info.tokenAmount?.amount
    : info.amount;
  if (typeof amount !== "string") return null;

  return {
    authority: info.authority,
    source: info.source,
    destination: info.destination,
    amount,
    ...(typeof info.mint === "string" ? { mint: info.mint } : {}),
  };
}

function isBase58Signature(value: string): boolean {
  return value.length >= 80 &&
    value.length <= 90 &&
    /^[1-9A-HJ-NP-Za-km-z]+$/.test(value);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  if (!isConfirmationRequest(body) || !isBase58Signature(body.signature)) {
    return NextResponse.json(
      { error: "A valid signature, payer address, and amount are required" },
      { status: 400 },
    );
  }

  const merchant = process.env.NEXT_PUBLIC_CLEAR_GUARD_MERCHANT_ADDRESS;
  const mint = process.env.NEXT_PUBLIC_SOLANA_USDC_MINT;
  const cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet";
  const rpcUrl =
    process.env.SOLANA_RPC_URL ??
    (cluster === "mainnet-beta"
      ? "https://api.mainnet-beta.solana.com"
      : "https://api.devnet.solana.com");

  if (!merchant || !mint) {
    return NextResponse.json(
      { error: "Payment recipient and USDC mint are not configured" },
      { status: 503 },
    );
  }

  let payerKey: PublicKey;
  let merchantKey: PublicKey;
  let mintKey: PublicKey;
  try {
    payerKey = new PublicKey(body.payer);
    merchantKey = new PublicKey(merchant);
    mintKey = new PublicKey(mint);
  } catch {
    return NextResponse.json(
      { error: "Configured merchant, mint, or payer is not a valid Solana address" },
      { status: 503 },
    );
  }

  const paymentFindings = evaluatePayment(
    { destination: merchant, amount: body.amount, mint },
    {
      merchantAddress: merchant,
      usdcMint: mint,
      maxUsdc: process.env.CLEAR_GUARD_MAX_USDC ?? "10",
    },
  );
  if (paymentFindings.length > 0) {
    return NextResponse.json(
      { error: "Payment does not match the configured checkout policy" },
      { status: 400 },
    );
  }

  let expectedAmount: string;
  try {
    expectedAmount = toUsdcBaseUnits(body.amount);
  } catch {
    return NextResponse.json({ error: "Invalid USDC amount" }, { status: 400 });
  }

  try {
    const connection = new Connection(rpcUrl, "confirmed");
    const statusResult = await connection.getSignatureStatuses(
      [body.signature],
      { searchTransactionHistory: true },
    );
    const status = statusResult.value[0];
    if (status?.err) {
      const result: PaymentConfirmationResponse = {
        status: "failed",
        signature: body.signature,
        error: "Solana reported that this transaction failed.",
      };
      return NextResponse.json(result);
    }

    if (
      !status ||
      (status.confirmationStatus !== "confirmed" &&
        status.confirmationStatus !== "finalized")
    ) {
      const result: PaymentConfirmationResponse = {
        status: "pending",
        signature: body.signature,
      };
      return NextResponse.json(result);
    }

    const transaction = await connection.getParsedTransaction(body.signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 1,
    });
    if (!transaction) {
      const result: PaymentConfirmationResponse = {
        status: "pending",
        signature: body.signature,
      };
      return NextResponse.json(result);
    }

    if (!transaction.meta) {
      return NextResponse.json(
        { error: "Transaction metadata is not available yet. Try again shortly." },
        { status: 503 },
      );
    }

    if (transaction.meta.err) {
      const result: PaymentConfirmationResponse = {
        status: "failed",
        signature: body.signature,
        error: "Solana reported that this transaction failed.",
      };
      return NextResponse.json(result);
    }

    const payerSigned = transaction.transaction.message.accountKeys.some(
      (account) => account.pubkey.equals(payerKey) && account.signer,
    );
    // A payment can be wrapped in a CPI (Pollar/Anchor) or accompanied by
    // unrelated instructions. Inspect top-level and inner instructions.
    const instructionSets = [
      transaction.transaction.message.instructions,
      ...(transaction.meta.innerInstructions ?? []).map((entry) => entry.instructions),
    ];
    const tokenTransfers = instructionSets
      .flat()
      .filter((instruction): instruction is ParsedInstruction => "parsed" in instruction)
      .map(readTokenTransfer)
      .filter((transfer): transfer is ParsedTokenTransfer => transfer !== null);

    if (!payerSigned || tokenTransfers.length === 0) {
      const result: PaymentConfirmationResponse = {
        status: "failed",
        signature: body.signature,
        error: "Confirmed transaction does not match the expected payment.",
      };
      return NextResponse.json(result, { status: 422 });
    }

    const expected = {
      payer: payerKey.toBase58(),
      merchant: merchantKey.toBase58(),
      mint: mintKey.toBase58(),
      amount: expectedAmount,
    };
    let matched = false;
    for (const transfer of tokenTransfers.slice(0, 20)) {
      const [sourceInfo, destinationInfo] = await Promise.all([
        connection.getParsedAccountInfo(new PublicKey(transfer.source), "confirmed"),
        connection.getParsedAccountInfo(new PublicKey(transfer.destination), "confirmed"),
      ]);
      const sourceAccount = sourceInfo.value
        ? readTokenAccountDetails(sourceInfo.value.data)
        : null;
      const destinationAccount = destinationInfo.value
        ? readTokenAccountDetails(destinationInfo.value.data)
        : null;
      if (matchesPaymentTransfer(transfer, sourceAccount, destinationAccount, expected)) {
        matched = true;
        break;
      }
    }

    if (!matched) {
      const result: PaymentConfirmationResponse = {
        status: "failed",
        signature: body.signature,
        error: "Confirmed transaction does not match the expected USDC payment.",
      };
      return NextResponse.json(result, { status: 422 });
    }

    const result: PaymentConfirmationResponse = {
      status: "confirmed",
      signature: body.signature,
      slot: transaction.slot,
    };
    return NextResponse.json(result);
  } catch (error) {
    console.error("Payment confirmation lookup failed:", error);
    return NextResponse.json(
      { error: "Could not verify the transaction with the Solana RPC. Try again shortly." },
      { status: 503 },
    );
  }
}
