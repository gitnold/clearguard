export interface TokenAccountDetails {
  owner: string;
  mint: string;
}

export interface TokenTransferDetails {
  authority: string;
  source: string;
  destination: string;
  amount: string;
  mint?: string;
}

export interface ExpectedPayment {
  payer: string;
  merchant: string;
  mint: string;
  amount: string;
}

export function matchesPaymentTransfer(
  transfer: TokenTransferDetails,
  sourceAccount: TokenAccountDetails | null,
  destinationAccount: TokenAccountDetails | null,
  expected: ExpectedPayment,
): boolean {
  return (
    transfer.authority === expected.payer &&
    transfer.amount === expected.amount &&
    (transfer.mint === undefined || transfer.mint === expected.mint) &&
    sourceAccount?.owner === expected.payer &&
    sourceAccount.mint === expected.mint &&
    destinationAccount?.owner === expected.merchant &&
    destinationAccount.mint === expected.mint
  );
}
