import { formatMoney } from "@/lib/format";

/**
 * Sums are done in whole cents, so they never drift the way adding rand and cents as decimals
 * does. The server owns every saved amount; these are for totals shown while typing.
 */
export const toCents = (value: number | string) => Math.round(Number(value) * 100);

/** What `amount` comes to over every row, in cents. */
export const sumCents = <T>(rows: T[] | undefined, amount: (row: T) => number | string) =>
  rows?.reduce((sum, row) => sum + toCents(amount(row)), 0) ?? 0;

export const formatCents = (cents: number) => formatMoney(cents / 100);

/** A typed decimal as a whole number of its last place: ("1.255", 3) → 1255n. */
function scaled(value: string, places: number): bigint {
  // A number box also takes "1e2", which the server reads as 100.
  const plain = /e/i.test(value) ? String(Number(value)) : value.trim();
  const parts = /^(-?)(\d*)\.?(\d*)$/.exec(plain);
  if (!parts) return 0n;
  const [, sign, whole, fraction] = parts;
  const digits = BigInt(whole + fraction.padEnd(places, "0").slice(0, places) || "0");
  return sign ? -digits : digits;
}

/** Divides, rounding halves away from zero as the server does (ROUND_HALF_UP). */
function divide(value: bigint, by: bigint): bigint {
  const half = value < 0n ? -by / 2n : by / 2n;
  return (value + half) / by;
}

/** An invoice line in cents, as the server works it out: quantity × price, rounded, plus VAT. */
export function lineCents(quantity: string, unitPrice: string, vatRate: string): number {
  const excl = divide(scaled(quantity, 3) * scaled(unitPrice, 2), 1000n);
  const vat = divide(excl * BigInt(vatRate), 100n);
  return Number(excl + vat);
}
