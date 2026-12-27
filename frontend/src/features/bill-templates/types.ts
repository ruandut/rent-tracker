export type BillChargeType = "basic" | "capacity" | "usage" | "rebate" | "journal" | "other";

export const BILL_CHARGE_TYPES: Record<BillChargeType, string> = {
  basic: "Basic / fixed",
  capacity: "Amperage",
  usage: "Usage",
  rebate: "Rebate / free",
  journal: "Journal / moved in",
  other: "Other",
};

export type FieldType = "text" | "number" | "money" | "date";

export const FIELD_TYPES: Record<FieldType, string> = {
  text: "Text",
  number: "Number",
  money: "Money",
  date: "Date",
};

export type Destination =
  | "water"
  | "electricity"
  | "rates_taxes"
  | "refuse"
  | "sewerage"
  | "levy"
  | "insurance"
  | "other"
  | "none";

export const DESTINATIONS: Record<Destination, string> = {
  water: "Water readings",
  electricity: "Electricity readings",
  rates_taxes: "Rates & taxes",
  refuse: "Refuse",
  sewerage: "Sewerage",
  levy: "Levy",
  insurance: "Insurance",
  other: "Other charges",
  none: "Nowhere, bill only",
};

/** Where a template's charges go when a bill PDF is read. */
export type Allocation = { to: "split" } | { to: "owner" } | { to: "unit"; rental_unit: number };

export type TemplateField = {
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  usage_only: boolean;
};

export type TemplateItem = {
  label: string;
  charge_type: BillChargeType;
  /** Null follows the section. */
  allocation: Allocation | null;
};

export type TemplateSection = {
  key: string;
  label: string;
  destination: Destination;
  allocation: Allocation;
  usage_unit: string;
  fields: TemplateField[];
  items: TemplateItem[];
};

export type TemplateDefinition = { bill_fields: TemplateField[]; sections: TemplateSection[] };

export type BillTemplate = {
  id: number;
  name: string;
  is_default: boolean;
  definition: TemplateDefinition;
  bill_count: number;
};

type Builtin = Pick<TemplateField, "label" | "type"> & { usage_only?: boolean };

/** Fields with a column and a meaning of their own. Everything else is custom. */
export const BILL_BUILTINS: Record<string, Builtin> = {
  account_number: { label: "Account number", type: "text" },
  invoice_number: { label: "Invoice number", type: "text" },
  statement_date: { label: "Statement date", type: "date" },
  due_date: { label: "Due date", type: "date" },
  opening_balance: { label: "Opening balance", type: "money" },
  stated_total: { label: "Total for the month", type: "money" },
  amount_due: { label: "Amount due", type: "money" },
};

export const LINE_BUILTINS: Record<string, Builtin> = {
  vat: { label: "VAT", type: "money" },
  meter_number: { label: "Meter number", type: "text" },
  meter_previous: { label: "Previous reading", type: "number", usage_only: true },
  meter_current: { label: "Current reading", type: "number", usage_only: true },
  usage: { label: "Usage", type: "number", usage_only: true },
  reading_from: { label: "Previous reading date", type: "date", usage_only: true },
  reading_to: { label: "Current reading date", type: "date", usage_only: true },
};

export type BillTemplateDraft = Pick<BillTemplate, "name" | "is_default" | "definition">;
