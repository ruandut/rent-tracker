import { expect, test } from "vite-plus/test";

import type { Transaction } from "@/features/transactions/types";

import {
  canKeep,
  compare,
  hasWork,
  importBody,
  itemsToShow,
  overlap,
  statusOf,
  toRows,
} from "./review";
import type { Flag, StatementLine, StatementReview } from "./types";

const line = (
  date: string,
  amount: number,
  flag: Flag | null = null,
  match: Transaction | null = null,
): StatementLine => ({
  key: `${date}|${amount}`,
  bank_text: "SOMETHING",
  date,
  amount,
  flag,
  match,
  draft: {
    kind: amount > 0 ? "income" : "expense",
    amount: Math.abs(amount),
    date,
    description: "SOMETHING",
    payment_method: 1,
    transfer_to: null,
    rental_unit: null,
    beneficiary: null,
    tags: [],
    reference: "",
    notes: "",
  },
});

const review = (lines: StatementLine[], extra: Partial<StatementReview> = {}): StatementReview => ({
  template: { id: 1, name: "Standard Bank" },
  account_ending: "4321",
  payment_method: 1,
  warning: "",
  date_from: "2026-10-01",
  date_to: "2026-12-31",
  opening_balance: 100,
  closing_balance: 3592.5,
  ledger_opening: 100,
  ledger_closing: 100,
  checks: [],
  entries: [],
  lines,
  ...extra,
});

const october = [
  line("2026-10-05", 8000),
  line("2026-10-31", -7.5),
  line("2026-11-03", -4000),
  line("2026-11-07", -500, "transfer"),
];

test("the difference follows what's kept", () => {
  const rows = toRows(review(october));
  expect(compare(review(october), rows)).toEqual({ after: 359250, difference: 0, before: 0 });
  rows[1].kept = false;
  expect(compare(review(october), rows).difference).toBe(750);
});

test("a transfer in adds to the statement's account, and a date after it doesn't count", () => {
  const rows = toRows(review([line("2026-10-05", 500)]));
  rows[0].form = { ...rows[0].form, kind: "transfer", payment_method: "2", transfer_to: "1" };
  expect(compare(review([]), rows).after).toBe(60000);
  rows[0].form.date = "2027-01-01";
  expect(compare(review([]), rows).after).toBe(10000);
});

test("duplicates and seen lines start out of the import", () => {
  const match = { id: 9 } as Transaction;
  const rows = toRows(
    review([
      line("2026-10-05", 1, "duplicate", match),
      line("2026-10-05", 2, "seen", match),
      line("2026-10-05", 3, "seen"),
    ]),
  );
  expect(rows.map(statusOf)).toEqual(["removed", "seen", "seen"]);
  expect(rows.map(canKeep)).toEqual([true, false, true]);
  const body = importBody(1, rows, () => {
    throw new Error("nothing is kept");
  });
  expect(body.lines).toEqual([]);
  expect(body.removed).toEqual([{ key: "2026-10-05|1", bank_text: "SOMETHING", match: 9 }]);
});

test("it says how many lines were ignored, and when none are new", () => {
  const seen = [line("2026-10-05", 1, "seen"), line("2026-10-06", 2, "seen")];
  const some = toRows(review([...seen, line("2026-10-07", 3)]));
  expect(overlap(some)).toEqual({
    nothingNew: null,
    ignored: "2 lines from earlier statements ignored",
  });
  const none = toRows(review(seen));
  expect(overlap(none).nothingNew).toBe("Nothing new in this statement");
  expect([hasWork(some), hasWork(none)]).toEqual([true, false]);
  none[0].kept = true;
  expect(hasWork(none)).toBe(true);
});

test("kept lines are sent as the form has them", () => {
  const rows = toRows(review([line("2026-10-31", -7.5)]));
  const body = importBody(1, rows, (form) => ({
    ...form,
    payment_method: Number(form.payment_method),
    transfer_to: null,
    rental_unit: null,
    beneficiary: null,
  }));
  expect(body.lines).toMatchObject([
    { key: "2026-10-31|-7.5", bank_text: "SOMETHING", amount: "7.50", payment_method: 1 },
  ]);
  expect(body.removed).toEqual([]);
});

test("everything leaves out the seen before, in date order with the ledger's entries", () => {
  const rows = toRows(review([line("2026-10-07", 1), line("2026-10-01", 2, "seen")]));
  const entries = [{ id: 3, date: "2026-10-02" } as Transaction];
  expect(
    itemsToShow(entries, rows, "all").map((item) => ("row" in item ? "line" : "entry")),
  ).toEqual(["entry", "line"]);
  expect(itemsToShow(entries, rows, "seen")).toHaveLength(1);
});
