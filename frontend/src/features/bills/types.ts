import type {
  BillChargeType,
  Destination,
  TemplateDefinition,
} from "@/features/bill-templates/types";
import type { UtilityKind } from "@/features/utilities/types";

/** A bill's own copy of the template it was logged on. */
export type BillLayout = TemplateDefinition & { name: string };

export type BillLine = {
  id: number;
  section: string;
  charge_type: BillChargeType;
  description: string;
  /** The line's own date, when it differs from the statement's (journals). */
  charged_on: string | null;
  meter_number: string;
  meter_previous: number | null;
  meter_current: number | null;
  reading_from: string | null;
  reading_to: string | null;
  usage: number | null;
  amount_excl: number;
  vat: number;
  extra: Record<string, string>;
  total: number;
};

/** One share of a printed bill: a rental unit's, or the owner's (no unit). */
export type BillShare = {
  id: number;
  rental_unit: number | null;
  owner: boolean;
  rental_unit_name: string;
  total: number;
  lines: BillLine[];
};

export type BillService = {
  total: number;
  usage: number | null;
  usage_unit: string;
  destination: Destination;
};

/** A ledger payment's part in paying a municipal bill. */
export type BillPayment = {
  id: number;
  transaction: number;
  amount: number;
  date: string;
  description: string;
  payment_method_name: string;
};

/** An outgoing payment that could be linked to a bill, with how much of it is left to link. */
export type OfferedPayment = {
  id: number;
  date: string;
  amount: number;
  left: number;
  description: string;
  payment_method_name: string;
};

export type BillSummary = {
  id: number;
  template: number | null;
  template_name: string;
  period: string;
  account_number: string;
  invoice_number: string;
  statement_date: string | null;
  due_date: string | null;
  opening_balance: number | null;
  stated_total: number | null;
  amount_due: number | null;
  /** Balances moved onto the account and deposits, kept apart from the month's totals. */
  journals: number;
  total_excl: number;
  total_vat: number;
  total: number;
  services: Record<string, BillService>;
  units: Pick<BillShare, "rental_unit" | "owner" | "rental_unit_name" | "total">[];
  /** What the municipality is owed: always the whole bill's, whatever the unit filter. */
  amount_to_pay: number;
  amount_paid: number;
  amount_owed: number;
  /** Set only when it was marked settled by hand. */
  settled_on: string | null;
  status: "settled" | "part_paid" | "unsettled";
  payments: BillPayment[];
};

export type Bill = Omit<BillSummary, "units"> & {
  layout: BillLayout;
  extra: Record<string, string>;
  raw_text: string;
  notes: string;
  units: BillShare[];
  attachment: { filename: string; content_type: string; size: number } | null;
};

/** A bill line read from a PDF. Amounts and readings come back as printed, in strings. */
export type BillPdfLine = {
  section: string;
  charge_type: BillChargeType;
  description: string;
  charged_on: string | null;
  meter_number: string;
  meter_previous: string | null;
  meter_current: string | null;
  reading_from: string | null;
  reading_to: string | null;
  usage: string | null;
  amount_excl: string;
  vat: string;
};

/** A meter printed on a bill PDF, with the unit it's linked to (null until it is). */
export type BillPdfMeter = {
  kind: UtilityKind;
  number: string;
  prepaid: boolean;
  tariff: string;
  connection: string;
  usage: string | null;
  rental_unit: number | null;
};

/** What /api/bills/read-pdf/ found in a bill PDF. Nothing is saved until the form is. */
export type BillPdfDraft = {
  /** Which kind of bill the PDF was read as, e.g. "George detailed statement". */
  format: string;
  period: string | null;
  values: Record<string, string | null>;
  /**
   * One share per meter's unit, once every meter is linked; until then, one share with no
   * rental unit for split charges. The owner's share (`owner`) has what the template sends
   * to the owner.
   */
  units: { rental_unit: number | null; owner: boolean; lines: BillPdfLine[] }[];
  meters: BillPdfMeter[];
  checks: { ok: boolean; label: string }[];
  notes: string[];
  raw_text: string;
  existing_bill: number | null;
};
