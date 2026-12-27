import { describe, expect, test } from "vite-plus/test";

import type { TemplateField, TemplateSection } from "@/features/bill-templates/types";

import { parseBillAmount } from "./amounts";
import {
  applyDraft,
  billTotals,
  blankForm,
  carryForward,
  findGap,
  newTab,
  OWNER,
  toForm,
  toPayload,
  usageRead,
  withLine,
} from "./bill-form";
import type { Bill, BillLayout, BillLine, BillPdfDraft, BillPdfLine } from "./types";

const field = (key: string, type: TemplateField["type"], more = {}): TemplateField => ({
  key,
  label: key,
  type,
  required: false,
  usage_only: false,
  ...more,
});
const section = (key: string, fields: TemplateField[]): TemplateSection => ({
  key,
  label: key,
  destination: "water",
  allocation: { to: "split" },
  usage_unit: "kL",
  fields,
  items: [],
});
const layout: BillLayout = {
  name: "George",
  bill_fields: [
    field("account_number", "text"),
    field("amount_due", "money"),
    field("ward", "text"),
  ],
  sections: [
    section("water", [
      field("vat", "money"),
      field("meter_number", "text"),
      field("meter_previous", "number", { usage_only: true }),
      field("meter_current", "number", { usage_only: true, required: true }),
      field("reading_to", "date", { usage_only: true }),
      field("zone", "text"),
    ]),
    section("rates", [field("vat", "money")]),
  ],
};

const line = (more: Partial<BillLine>): BillLine => ({
  id: 1,
  section: "water",
  charge_type: "usage",
  description: "Water",
  charged_on: null,
  meter_number: "W1",
  meter_previous: 10,
  meter_current: 14.5,
  reading_from: "2026-01-01",
  reading_to: "2026-01-31",
  usage: 4.5,
  amount_excl: 100,
  vat: 15,
  extra: { zone: "B" },
  total: 115,
  ...more,
});

const bill = {
  period: "2026-12-01",
  layout,
  account_number: "123",
  amount_due: 115,
  extra: { ward: "7" },
  raw_text: "raw",
  notes: "",
  units: [
    { id: 1, rental_unit: 4, owner: false, rental_unit_name: "A", total: 115, lines: [line({})] },
    {
      id: 2,
      rental_unit: null,
      owner: true,
      rental_unit_name: "Owner",
      total: 50,
      lines: [line({ section: "rates", charge_type: "journal", amount_excl: 50, vat: 0 })],
    },
  ],
} as unknown as Bill;

test.each([
  ["R 1,638.50", "1638.50"],
  ["(R 144.33)", "-144.33"],
  ["−12", "-12"],
  ["1 638.50", "1638.50"],
  ["", ""],
  ["n/a", ""],
  ["1.2.3", ""],
])("an amount printed as %j is %j", (printed, amount) => {
  expect(parseBillAmount(printed)).toBe(amount);
});

test("a saved bill goes back to the server as it came", () => {
  const body = toPayload(toForm(bill), layout);
  expect(body).toMatchObject({
    period: "2026-12-01",
    account_number: "123",
    amount_due: "115.00",
    extra: { ward: "7" },
  });
  expect(body).not.toHaveProperty("template");
  expect(body.units).toMatchObject([
    {
      owner: false,
      rental_unit: 4,
      lines: [{ amount_excl: "100.00", vat: "15.00", meter_current: "14.5", extra: { zone: "B" } }],
    },
    { owner: true, rental_unit: null },
  ]);
});

test("next month starts from this month's items, meters and closing readings", () => {
  const next = carryForward(bill, layout);
  expect(next.month).toBe("2027-01");
  expect(next.values).toEqual({ account_number: "123", opening_balance: "115.00" });
  expect(next.units.map((unit) => unit.rental_unit)).toEqual(["4", OWNER]);
  expect(next.units[0].lines).toMatchObject([
    {
      amount_excl: "",
      values: { meter_number: "W1", zone: "B", meter_previous: "14.5", reading_from: "2026-01-31" },
    },
  ]);
  // Journals are one-off.
  expect(next.units[1].lines).toEqual([]);
});

test("totals keep journals apart, and compare with what's printed", () => {
  const form = toForm(bill);
  expect(billTotals(form)).toEqual({
    lines: 2,
    month: 11500,
    monthOff: null,
    withJournals: 16500,
    dueOff: 5000,
  });
  form.values.stated_total = "R 115.01";
  expect(billTotals(form).monthOff).toBe(-1);
  form.units.pop();
  expect(billTotals(form).withJournals).toBeNull();
});

test("a new line goes at the end of its section, on the same meter", () => {
  const start = toForm(bill).units[0];
  const both = withLine(start, layout, "rates", "Rates", "basic");
  const { lines } = withLine(both, layout, "water", "Basic", "basic");
  expect(lines.map((each) => each.description)).toEqual(["Water", "Basic", "Rates"]);
  expect(lines[1].values).toEqual({ meter_number: "W1" });
});

test("usage is closing minus opening, unless the meter went back", () => {
  expect(usageRead({ meter_current: "14.5", meter_previous: "10.1" })).toBe("4.4");
  expect(usageRead({ meter_current: "3", meter_previous: "10" })).toBeNull();
  expect(usageRead({ meter_current: "3" })).toBeNull();
});

test("the first gap is found on whichever tab it's on", () => {
  const form = toForm(bill);
  const name = () => "Flat A";
  expect(findGap(form, layout, name)).toBeNull();
  form.units[0].lines[0].values.meter_current = "";
  expect(findGap(form, layout, name)?.message).toBe("Flat A needs meter_current on every line.");
  form.units[0].lines[0].amount_excl = "abc";
  expect(findGap(form, layout, name)?.message).toBe("Flat A has a line with no amount.");
  form.units.unshift(newTab(""));
  expect(findGap(form, layout, name)?.unit).toBe(form.units[0]);
});

describe("filling in from a PDF", () => {
  const printed = { ...line({}), amount_excl: "10", vat: "1.5" } as unknown as BillPdfLine;
  const draft = (units: BillPdfDraft["units"]) =>
    ({
      period: "2027-02-01",
      values: { account_number: "999" },
      raw_text: "pdf",
      units,
    }) as unknown as BillPdfDraft;
  const owner = { rental_unit: null, owner: true, lines: [printed] };

  test("with every meter linked, its shares replace the form's", () => {
    const found = draft([{ rental_unit: 8, owner: false, lines: [printed] }, owner]);
    const filled = applyDraft(toForm(bill), found, layout, 0, "");
    expect(filled.month).toBe("2027-02");
    expect(filled.values).toMatchObject({ account_number: "999", ward: "7" });
    expect(filled.units.map((unit) => unit.rental_unit)).toEqual(["8", OWNER]);
    expect(filled.units[0].lines[0].amount_excl).toBe("10.00");
  });

  test("until then, the lines to split go on the open tab and the rest stay", () => {
    const form = { ...blankForm(), units: [newTab("4"), newTab("5")] };
    const found = draft([{ rental_unit: null, owner: false, lines: [printed] }, owner]);
    const filled = applyDraft(form, found, layout, form.units[1].key, "");
    expect(filled.units.map((unit) => [unit.rental_unit, unit.lines.length])).toEqual([
      ["4", 0],
      ["5", 1],
      [OWNER, 1],
    ]);
  });

  test("a blank tab becomes the only unit there is", () => {
    const form = blankForm();
    const found = draft([{ rental_unit: null, owner: false, lines: [printed] }]);
    const filled = applyDraft(form, found, layout, form.units[0].key, "4");
    expect(filled.units.map((unit) => unit.rental_unit)).toEqual(["4"]);
  });
});
