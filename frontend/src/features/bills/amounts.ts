import { toCents } from "@/lib/money";

/**
 * An amount as a bill prints it → a plain number string, "" if it isn't one.
 * "(R 1,638.50)" → "-1638.50": brackets mean a credit.
 */
export function parseBillAmount(text: string): string {
  const trimmed = text.trim();
  const negative = trimmed.startsWith("(") || trimmed.startsWith("-") || trimmed.startsWith("−");
  const digits = trimmed.replace(/[^\d.]/g, "");
  if (!digits || Number.isNaN(Number(digits))) return "";
  return negative ? `-${digits}` : digits;
}

/** What's typed in an amount, in cents. Nothing counts as 0. */
export const billCents = (text: string | undefined) => toCents(parseBillAmount(text ?? "") || 0);
