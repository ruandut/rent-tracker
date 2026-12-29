import type { Transaction, TransactionBody, TransactionForm } from "@/features/transactions/types";
import { formatCount } from "@/lib/format";
import { toCents } from "@/lib/money";

import type { ImportBody, ReviewRow, StatementLine, StatementReview } from "./types";

const draftForm = ({ draft }: StatementLine): TransactionForm => ({
  ...draft,
  amount: draft.amount.toFixed(2),
  payment_method: String(draft.payment_method),
  transfer_to: draft.transfer_to ? String(draft.transfer_to) : "",
  rental_unit: draft.rental_unit ? String(draft.rental_unit) : "",
  beneficiary: draft.beneficiary ? String(draft.beneficiary) : "",
});

/** Seen lines and duplicates start out of the import. */
export const toRows = (review: StatementReview): ReviewRow[] =>
  review.lines.map((line) => ({
    ...line,
    form: draftForm(line),
    kept: line.flag === null || line.flag === "transfer",
  }));

export type Status = "new" | "removed" | "seen";

export const statusOf = (row: ReviewRow): Status =>
  row.kept ? "new" : row.flag === "seen" ? "seen" : "removed";

/** A line from an earlier statement that still has its ledger entry can't be added again. */
export const canKeep = (row: ReviewRow) => row.flag !== "seen" || row.match === null;

/** What the review says about lines from earlier statements. */
export function overlap(rows: ReviewRow[]) {
  const ignored = rows.filter((row) => statusOf(row) === "seen").length;
  return {
    nothingNew: rows.every((row) => row.flag === "seen") ? "Nothing new in this statement" : null,
    ignored: ignored ? `${formatCount(ignored, "line")} from earlier statements ignored` : null,
  };
}

/** Whether accepting the review would do anything, so whether leaving it loses work. */
export const hasWork = (rows: ReviewRow[]) => rows.some((row) => statusOf(row) !== "seen");

/** What a transaction does to an account, in cents: positive in, negative out. */
export function effectCents(form: TransactionForm, account: string) {
  const cents = toCents(form.amount);
  if (form.kind === "transfer") return form.transfer_to === account ? cents : -cents;
  return form.kind === "income" ? cents : -cents;
}

/** How the ledger would compare with the bank once the kept lines are in, in cents. */
export function compare(review: StatementReview, rows: ReviewRow[]) {
  const account = String(review.payment_method);
  const added = rows
    .filter((row) => row.kept && row.form.date <= review.date_to)
    .reduce((sum, row) => sum + effectCents(row.form, account), 0);
  const after = toCents(review.ledger_closing ?? 0) + added;
  return {
    after,
    difference: after - toCents(review.closing_balance),
    /** How much of the difference was there before the statement starts. */
    before: toCents(review.ledger_opening ?? 0) - toCents(review.opening_balance),
  };
}

export const SHOW = {
  all: "Everything",
  new: "New",
  flagged: "Flagged",
  removed: "Removed",
  seen: "Seen before",
};
export type Show = keyof typeof SHOW;

export type Item = { row: ReviewRow } | { entry: Transaction };

const dateOf = (item: Item) => ("row" in item ? item.row.form.date : item.entry.date);

const shows: Record<Show, (row: ReviewRow) => boolean> = {
  all: (row) => statusOf(row) !== "seen",
  new: (row) => statusOf(row) === "new",
  flagged: (row) => row.flag !== null && row.flag !== "seen",
  removed: (row) => statusOf(row) === "removed",
  seen: (row) => row.flag === "seen",
};

/** The table, in date order. Entries already in the ledger are part of everything only. */
export function itemsToShow(entries: Transaction[], rows: ReviewRow[], show: Show): Item[] {
  const items: Item[] = [
    ...(show === "all" ? entries.map((entry) => ({ entry })) : []),
    ...rows.filter(shows[show]).map((row) => ({ row })),
  ];
  return items.sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
}

export function importBody(
  account: number,
  rows: ReviewRow[],
  toBody: (form: TransactionForm) => TransactionBody,
): ImportBody {
  return {
    payment_method: account,
    lines: rows
      .filter((row) => row.kept)
      .map((row) => ({ key: row.key, bank_text: row.bank_text, ...toBody(row.form) })),
    removed: rows
      .filter((row) => statusOf(row) === "removed")
      .map((row) => ({
        key: row.key,
        bank_text: row.bank_text,
        match: row.match?.id ?? null,
      })),
  };
}
