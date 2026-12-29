import type { Transaction, TransactionBody, TransactionForm } from "@/features/transactions/types";

export type Flag = "seen" | "duplicate" | "possible_duplicate" | "transfer";

/** A line of the statement, as reading it answers. */
export type StatementLine = {
  key: string;
  bank_text: string;
  date: string;
  /** Money in is positive. */
  amount: number;
  flag: Flag | null;
  /** The ledger entry it duplicates, or became. */
  match: Transaction | null;
  draft: Omit<TransactionBody, "amount"> & { amount: number };
};

export type StatementReview = {
  template: { id: number; name: string };
  account_ending: string;
  /** Null when it has to be picked, and then there are no lines or entries. */
  payment_method: number | null;
  warning: string;
  date_from: string;
  date_to: string;
  opening_balance: number;
  closing_balance: number;
  ledger_opening: number | null;
  ledger_closing: number | null;
  checks: { label: string; ok: boolean }[];
  entries: Transaction[];
  lines: StatementLine[];
};

/** A line on the review screen: what it will become, and whether it's being imported. */
export type ReviewRow = StatementLine & { form: TransactionForm; kept: boolean };

export type ImportBody = {
  payment_method: number;
  lines: (TransactionBody & { key: string; bank_text: string })[];
  removed: { key: string; bank_text: string; match: number | null }[];
};
