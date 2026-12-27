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
