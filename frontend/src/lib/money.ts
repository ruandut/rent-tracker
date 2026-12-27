import { formatMoney } from "@/lib/format";

/**
 * Sums are done in whole cents, so they never drift the way adding rand and cents as decimals
 * does. The server owns every saved amount; these are for totals shown while typing.
 */
export const toCents = (value: number | string) => Math.round(Number(value) * 100);

export const sumCents = <T>(rows: T[], cents: (row: T) => number) =>
  rows.reduce((sum, row) => sum + cents(row), 0);

export const formatCents = (cents: number) => formatMoney(cents / 100);
