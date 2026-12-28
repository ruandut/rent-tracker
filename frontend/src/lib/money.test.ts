import { expect, test } from "vite-plus/test";

import { lineCents, sumCents, toCents } from "./money";

// The same cases as test_line_sums in backend/apps/invoices/test_custom_invoices.py.
test.each([
  ["3", "100.00", "15", 34500],
  ["1", "0.10", "15", 12],
  ["1.005", "1.00", "0", 101],
  ["0.333", "19.99", "15", 766],
  ["2.5", "0.01", "0", 3],
  ["1.115", "100", "0", 11150],
  ["1", "-0.10", "15", -12],
  ["1.005", "-1.00", "0", -101],
  ["1000", "99999.99", "15", 11499998850],
  ["1", "1e2", "0", 10000],
])("%s × %s with %s%% VAT is %i cents", (quantity, price, vat, cents) => {
  expect(lineCents(quantity, price, vat)).toBe(cents);
});

test("a line still being typed counts as nothing", () => {
  expect(lineCents("", "", "15")).toBe(0);
  expect(lineCents("1", "-", "0")).toBe(0);
});

test("sums don't drift", () => {
  expect(sumCents(["0.1", "0.2", 0.7], (amount) => amount)).toBe(100);
  expect(sumCents(undefined, () => 1)).toBe(0);
  expect(toCents(1.15)).toBe(115);
});
