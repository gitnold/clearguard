const MICRO_USDC = 1_000_000n;

export function parseUsdc(value: string): bigint | null {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * MICRO_USDC + BigInt(fraction.padEnd(6, "0"));
}

export function toUsdcBaseUnits(amount: string): string {
  const parsed = parseUsdc(amount);
  if (parsed === null || parsed <= 0n) {
    throw new Error("Amount must be positive USDC with at most six decimals");
  }
  return parsed.toString();
}
