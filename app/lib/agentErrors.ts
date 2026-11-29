/** Turns agent-run failures into safe, actionable messages for the UI. */

export interface PublicAgentError {
  message: string;
  status: number;
}

export function describeAgentFailure(error: unknown): PublicAgentError {
  const message = error instanceof Error ? error.message : "Agent run failed";
  // Some SDK errors (for example TokenAccountNotFoundError) have an empty
  // message, so classify by error name as well as message.
  const name = error instanceof Error ? error.name : "";
  const lower = `${name}\n${message}`.toLowerCase();

  if (lower.includes("not configured")) {
    return { message, status: 503 };
  }
  if (lower.includes("not a valid solana keypair")) {
    return {
      message: "The demo keypair is not valid. Check OPERATOR_SECRET_KEY in Vercel.",
      status: 503,
    };
  }
  if (
    lower.includes("tokenaccountnotfound") ||
    lower.includes("accountnotfound") ||
    lower.includes("accountdoesnotexist")
  ) {
    return {
      message: "The demo vault has no funded token account. Create and fund a vault first.",
      status: 503,
    };
  }
  if (
    lower.includes("account does not exist") ||
    lower.includes("could not find account") ||
    lower.includes("not found")
  ) {
    return {
      message: "No vault exists for this demo key. Create and fund a vault first.",
      status: 503,
    };
  }
  if (
    lower.includes("insufficient lamports") ||
    lower.includes("insufficient funds")
  ) {
    return {
      message: "The demo key needs more devnet SOL. Airdrop on devnet and try again.",
      status: 503,
    };
  }
  if (
    lower.includes("fetch failed") ||
    lower.includes("networkerror") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("econn")
  ) {
    return {
      message: "We couldn't reach Solana. Try again in a moment.",
      status: 503,
    };
  }
  if (lower.includes("blockhash")) {
    return {
      message: "The demo transaction could not be prepared. Try again in a moment.",
      status: 503,
    };
  }
  if (lower.includes("invalid public key")) {
    return {
      message: "Check the deployed program and token settings for this demo.",
      status: 503,
    };
  }

  return { message: "Agent run could not be completed.", status: 500 };
}
