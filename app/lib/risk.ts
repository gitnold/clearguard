import type { Decision, Finding, RiskLevel } from "./types";

export const severityRank: Record<RiskLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

export function highestRisk(findings: Finding[]): RiskLevel {
  return findings.reduce<RiskLevel>(
    (worst, finding) =>
      severityRank[finding.severity] > severityRank[worst]
        ? finding.severity
        : worst,
    "low",
  );
}

/** Plan rule: critical -> block, two highs -> block, one high -> warn, else allow. */
export function decide(findings: Finding[]): Decision {
  if (findings.some((finding) => finding.severity === "critical")) return "block";
  const highs = findings.filter(
    (finding) => finding.severity === "high" || finding.severity === "critical",
  ).length;
  if (highs >= 2) return "block";
  if (highs === 1) return "warn";
  return "allow";
}

const SMALL_NUMBERS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight",
  "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
  "sixteen", "seventeen", "eighteen", "nineteen",
] as const;
const TENS = [
  "", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy",
  "eighty", "ninety",
] as const;
const GROUPS = ["", "thousand", "million", "billion", "trillion", "quadrillion"] as const;

function belowThousand(value: number): string {
  if (value < 20) return SMALL_NUMBERS[value];
  const parts: string[] = [];
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  if (hundreds > 0) parts.push(`${SMALL_NUMBERS[hundreds]} hundred`);
  if (rest > 0) {
    if (rest < 20) {
      parts.push(SMALL_NUMBERS[rest]);
    } else {
      const tens = Math.floor(rest / 10);
      const ones = rest % 10;
      parts.push(ones === 0 ? TENS[tens] : `${TENS[tens]}-${SMALL_NUMBERS[ones]}`);
    }
  }
  return parts.join(" ");
}

/** Converts ordinary decimal numerals into spoken English for TTS summaries. */
export function numberToWords(value: string): string {
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) return value;
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [wholeText, fraction = ""] = unsigned.split(".");
  const whole = BigInt(wholeText);

  let wholeWords: string;
  if (whole === 0n) {
    wholeWords = "zero";
  } else {
    const parts: string[] = [];
    let remaining = whole;
    let groupIndex = 0;
    while (remaining > 0n) {
      const chunk = Number(remaining % 1000n);
      if (chunk > 0) {
        const groupName = GROUPS[groupIndex] ?? "quintillion";
        parts.unshift(`${belowThousand(chunk)}${groupName ? ` ${groupName}` : ""}`);
      }
      remaining /= 1000n;
      groupIndex += 1;
    }
    wholeWords = parts.join(" ");
  }

  const fractionWords = Array.from(fraction, (digit) => SMALL_NUMBERS[Number(digit)]).join(" ");
  const spoken = fraction ? `${wholeWords} point ${fractionWords}` : wholeWords;
  return negative ? `minus ${spoken}` : spoken;
}

/** Spells out numerals so spoken warnings read amounts naturally. */
export function spellOutNumbers(message: string): string {
  return message.replace(/\d+(?:\.\d+)?/g, (match) => numberToWords(match));
}

/** Under 300 characters, names the top finding with spoken numbers. */
export function summarize(findings: Finding[]): string {
  const top = [...findings].sort(
    (a, b) => severityRank[b.severity] - severityRank[a.severity],
  )[0];
  if (!top) return "No risks detected in this transfer.";
  return `Warning: ${spellOutNumbers(top.message)}`.slice(0, 300);
}
