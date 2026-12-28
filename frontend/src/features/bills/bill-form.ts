import {
  BILL_BUILTINS,
  type BillChargeType,
  LINE_BUILTINS,
  type TemplateField,
} from "@/features/bill-templates/types";
import { monthStart, thisMonth } from "@/lib/format";

import { billCents, parseBillAmount } from "./amounts";
import type { Bill, BillLayout, BillLine, BillPdfDraft, BillPdfLine } from "./types";

type Values = Record<string, string>;

let lastKey = 0;
/** Tells tabs and lines apart on screen: they have no id until they're saved. */
const newKey = () => ++lastKey;

const sectionOf = (layout: BillLayout, line: { section: string }) =>
  layout.sections.find((section) => section.key === line.section);

export type LineForm = {
  key: number;
  section: string;
  charge_type: BillChargeType;
  description: string;
  /** Kept as read, for lines dated apart from the statement (journals). */
  charged_on: string | null;
  amount_excl: string;
  /** Everything else on the line, built-in or custom, by field key. */
  values: Values;
};

/** A tab of the bill: a rental unit's share, or with `rental_unit` OWNER, the owner's. */
export type UnitForm = { key: number; rental_unit: string; lines: LineForm[] };

export const OWNER = "owner";

export type BillForm = {
  month: string;
  values: Values;
  raw_text: string;
  notes: string;
  units: UnitForm[];
};

const shown = (value: unknown, type: TemplateField["type"]) => {
  if (value === null || value === undefined || value === "") return "";
  return type === "money" ? Number(value).toFixed(2) : String(value as string | number);
};

export const blankForm = (): BillForm => ({
  month: thisMonth(),
  values: {},
  raw_text: "",
  notes: "",
  units: [newTab("")],
});

const fieldValues = (
  fields: TemplateField[],
  builtins: Record<string, unknown>,
  source: Record<string, unknown>,
  extra: Values,
) =>
  Object.fromEntries(
    fields.map((field) => [
      field.key,
      shown(field.key in builtins ? source[field.key] : extra[field.key], field.type),
    ]),
  );

const lineForm = (
  line: BillLine | (BillPdfLine & { extra: Values }),
  layout: BillLayout,
): LineForm => ({
  key: newKey(),
  section: line.section,
  charge_type: line.charge_type,
  description: line.description,
  charged_on: line.charged_on,
  amount_excl: shown(line.amount_excl, "money"),
  values: fieldValues(sectionOf(layout, line)?.fields ?? [], LINE_BUILTINS, line, line.extra),
});

export const toForm = (bill: Bill): BillForm => ({
  month: bill.period.slice(0, 7),
  values: fieldValues(bill.layout.bill_fields, BILL_BUILTINS, bill, bill.extra),
  raw_text: bill.raw_text,
  notes: bill.notes,
  units: bill.units.map((share) => ({
    key: newKey(),
    rental_unit: share.owner ? OWNER : String(share.rental_unit),
    lines: share.lines.map((line) => lineForm(line, bill.layout)),
  })),
});

/** Next month's form: same units and items, with last month's closing reading as the opening. */
export const carryForward = (previous: Bill, layout: BillLayout): BillForm => {
  const [year, month] = previous.period.split("-").map(Number);
  const next = new Date(year, month, 1);
  const form = toForm(previous);
  const sections = new Map(layout.sections.map((section) => [section.key, section]));
  const keepText = (line: LineForm) =>
    Object.fromEntries(
      (sections.get(line.section)?.fields ?? [])
        .filter((field) => field.type === "text" && !field.usage_only)
        .map((field) => [field.key, line.values[field.key] ?? ""]),
    );
  return {
    ...blankForm(),
    month: `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`,
    values: {
      account_number: previous.account_number,
      opening_balance: shown(previous.amount_due, "money"),
    },
    units: form.units.map((unit) => ({
      ...unit,
      lines: unit.lines
        // Journals are one-off balances moved onto the account, not monthly items.
        .filter((line) => sections.has(line.section) && line.charge_type !== "journal")
        .map((line) => ({
          ...line,
          amount_excl: "",
          values: {
            ...keepText(line),
            meter_previous: line.values.meter_current ?? "",
            reading_from: line.values.reading_to ?? "",
          },
        })),
    })),
  };
};

/** The share of a draft that still needs splitting by hand: its meters aren't all linked. */
export const looseShare = (draft: BillPdfDraft) =>
  draft.units.find((unit) => !unit.owner && unit.rental_unit === null);

/**
 * The form with a PDF's numbers in: its bill fields, and its lines. Once its meters are linked
 * the PDF says which unit gets what, so its shares replace the form's; until then the lines to
 * split go on one unit's tab. Either way, what the template sends to the owner is the Owner tab.
 */
export const applyDraft = (
  form: BillForm,
  draft: BillPdfDraft,
  layout: BillLayout,
  unitKey: number,
  onlyUnit: string,
): BillForm => {
  const toTab = (unit: BillPdfDraft["units"][number], tab?: UnitForm): UnitForm => ({
    key: tab?.key ?? newKey(),
    rental_unit: unit.owner ? OWNER : unit.rental_unit === null ? "" : String(unit.rental_unit),
    lines: unit.lines.map((line) => lineForm({ ...line, extra: {} }, layout)),
  });
  const loose = looseShare(draft);
  let units: UnitForm[];
  if (!loose) {
    units = draft.units.map((unit) => toTab(unit));
  } else {
    const owner = draft.units.find((unit) => unit.owner);
    const kept = form.units.filter((unit) => !owner || unit.rental_unit !== OWNER);
    const target =
      kept.find((unit) => unit.key === unitKey) ?? kept.find((unit) => unit.rental_unit !== OWNER);
    units = target
      ? kept.map((unit) =>
          unit.key === target.key
            ? { ...toTab(loose, unit), rental_unit: unit.rental_unit || onlyUnit }
            : unit,
        )
      : [...kept, { ...toTab(loose), rental_unit: onlyUnit }];
    if (owner) units.push(toTab(owner));
  }
  return {
    ...form,
    month: draft.period ? draft.period.slice(0, 7) : form.month,
    values: {
      ...form.values,
      ...Object.fromEntries(
        layout.bill_fields
          .filter((field) => field.key in draft.values)
          .map((field) => [field.key, shown(draft.values[field.key], field.type)]),
      ),
    },
    raw_text: draft.raw_text,
    units,
  };
};

const toApi = (value: string, type: TemplateField["type"]) => {
  if (type === "money") return parseBillAmount(value) || null;
  if (type === "text") return value;
  return value === "" ? null : value;
};

/** Built-in fields go to their own columns, custom ones to `extra`. */
const toPayloadFields = (
  fields: TemplateField[],
  builtins: Record<string, unknown>,
  values: Values,
) => {
  const payload: Record<string, unknown> = {};
  const extra: Record<string, unknown> = {};
  for (const field of fields) {
    const value = toApi(values[field.key] ?? "", field.type);
    (field.key in builtins ? payload : extra)[field.key] = value;
  }
  return { ...payload, extra };
};

export const toPayload = (form: BillForm, layout: BillLayout, templateId?: number) => ({
  ...(templateId === undefined ? {} : { template: templateId }),
  period: monthStart(form.month),
  raw_text: form.raw_text,
  notes: form.notes,
  ...toPayloadFields(layout.bill_fields, BILL_BUILTINS, form.values),
  units: form.units.map((unit) => ({
    ...(unit.rental_unit === OWNER
      ? { owner: true, rental_unit: null }
      : { owner: false, rental_unit: Number(unit.rental_unit) }),
    lines: unit.lines.map((line) => {
      const section = sectionOf(layout, line);
      const fields = toPayloadFields(section?.fields ?? [], LINE_BUILTINS, line.values);
      return {
        section: line.section,
        charge_type: line.charge_type,
        description: line.description,
        charged_on: line.charged_on,
        amount_excl: parseBillAmount(line.amount_excl),
        ...fields,
        vat: parseBillAmount(line.values.vat ?? "") || "0",
      };
    }),
  })),
});

const monthLines = (lines: LineForm[]) => lines.filter((line) => line.charge_type !== "journal");

export const linesCents = (lines: LineForm[]) =>
  lines.reduce((sum, line) => sum + billCents(line.amount_excl) + billCents(line.values.vat), 0);

export const fieldApplies = (field: TemplateField, line: LineForm) =>
  !field.usage_only || line.charge_type === "usage";

/** Bills print consumption, but it's always closing minus opening, so that can be offered. */
export function usageRead({ meter_current: current, meter_previous: previous }: Values) {
  if (!current || !previous) return null;
  const used = Number(current) - Number(previous);
  return used >= 0 ? String(Number(used.toFixed(3))) : null;
}

/** A unit's tab with a new line in `section`, on the same meter as the section's last one. */
export function withLine(
  unit: UnitForm,
  layout: BillLayout,
  section: string,
  description: string,
  charge_type: BillChargeType,
): UnitForm {
  const meter = unit.lines.findLast((line) => line.section === section)?.values.meter_number;
  const line: LineForm = {
    key: newKey(),
    section,
    charge_type,
    description,
    charged_on: null,
    amount_excl: "",
    values: meter ? { meter_number: meter } : {},
  };
  // Lines stay in section order, so a new one lands at the end of its own section.
  const order = layout.sections.map((other) => other.key);
  const at = unit.lines.findIndex((other) => order.indexOf(other.section) > order.indexOf(section));
  return { ...unit, lines: unit.lines.toSpliced(at === -1 ? unit.lines.length : at, 0, line) };
}

/** A new tab, empty or with a copy of another's lines to adjust. */
export const newTab = (rental_unit: string, lines: LineForm[] = []): UnitForm => ({
  key: newKey(),
  rental_unit,
  lines: lines.map((line) => ({ ...line, key: newKey() })),
});

/** The first thing missing, and the tab it's on. Only one tab is on screen, so the browser
 * can't point out a gap in the others. */
export function findGap(form: BillForm, layout: BillLayout, nameOf: (unit: UnitForm) => string) {
  for (const unit of form.units) {
    if (!unit.rental_unit) return { unit, message: "Choose a rental unit for each tab." };
    for (const line of unit.lines) {
      if (parseBillAmount(line.amount_excl) === "")
        return { unit, message: `${nameOf(unit)} has a line with no amount.` };
      const missing = sectionOf(layout, line)?.fields.find(
        (field) => field.required && fieldApplies(field, line) && !line.values[field.key],
      );
      if (missing)
        return { unit, message: `${nameOf(unit)} needs ${missing.label} on every line.` };
    }
  }
  return null;
}

/** What the lines come to in cents, and how far that is from what the bill prints. The month's
 * charges compare with its total for the month; with journals, with the amount due. */
export function billTotals(form: BillForm) {
  const lines = form.units.flatMap((unit) => unit.lines);
  const month = linesCents(monthLines(lines));
  const all = linesCents(lines);
  const off = (total: number, printed: string | undefined) =>
    parseBillAmount(printed ?? "") === "" ? null : total - billCents(printed);
  return {
    lines: lines.length,
    month,
    monthOff: off(month, form.values.stated_total),
    /** Null without journals: it'd be the month's again. */
    withJournals: all === month ? null : all,
    dueOff: off(all, form.values.amount_due),
  };
}

export type BillPayload = ReturnType<typeof toPayload>;
