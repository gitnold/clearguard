import { describe, expect, it } from "vitest";
import { describeAgentFailure } from "../agentErrors";

describe("describeAgentFailure", () => {
  it("keeps explicit missing-key guidance", () => {
    expect(
      describeAgentFailure(new Error("OPERATOR_SECRET_KEY is not configured")),
    ).toEqual({
      message: "OPERATOR_SECRET_KEY is not configured",
      status: 503,
    });
  });

  it("explains an invalid inline keypair", () => {
    expect(describeAgentFailure(new Error("OPERATOR_SECRET_KEY is not a valid Solana keypair"))).toEqual({
      message: "The demo keypair is not valid. Check OPERATOR_SECRET_KEY in Vercel.",
      status: 503,
    });
  });

  it("explains a missing vault", () => {
    expect(describeAgentFailure(new Error("Account does not exist"))).toEqual({
      message: "No vault exists for this demo key. Create and fund a vault first.",
      status: 503,
    });
  });

  it("explains a missing vault token account even when the message is empty", () => {
    const error = Object.assign(new Error(""), {
      name: "TokenAccountNotFoundError",
    });
    expect(describeAgentFailure(error)).toEqual({
      message: "The demo vault has no funded token account. Create and fund a vault first.",
      status: 503,
    });
  });

  it("explains insufficient devnet SOL", () => {
    expect(describeAgentFailure(new Error("insufficient lamports for fee"))).toEqual({
      message: "The demo key needs more devnet SOL. Airdrop on devnet and try again.",
      status: 503,
    });
  });

  it("explains an unprepared transaction without blaming network load", () => {
    expect(describeAgentFailure(new Error("Transaction recentBlockhash required"))).toEqual({
      message: "The demo transaction could not be prepared. Try again in a moment.",
      status: 503,
    });
  });

  it("hides unknown internal failures", () => {
    expect(describeAgentFailure(new Error("db password leaked"))).toEqual({
      message: "Agent run could not be completed.",
      status: 500,
    });
  });
});
