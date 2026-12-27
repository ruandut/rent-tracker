// Shapes returned by the Django API. Money comes back as numbers (COERCE_DECIMAL_TO_STRING off).

export type Id = number;

export type RentalUnit = {
  id: Id;
  name: string;
  address: string;
  /** Who the unit's invoices are made out to. */
  tenant_name: string;
  tenant_email: string;
  notes: string;
  is_active: boolean;
  income: number;
  expense: number;
};

export type PaymentMethodKind =
  | "bank_account"
  | "savings_account"
  | "credit_card"
  | "debit_card"
  | "cash"
  | "other";

export type PaymentMethod = {
  id: Id;
  name: string;
  kind: PaymentMethodKind;
  institution: string;
  last4: string;
  /** Bank details for an account tenants pay into; invoice templates can be filled from them. */
  account_holder: string;
  account_number: string;
  branch_code: string;
  opening_balance: number;
  is_active: boolean;
  notes: string;
  balance: number;
  income: number;
  expense: number;
  moved_in: number;
  moved_out: number;
};

export type Beneficiary = {
  id: Id;
  name: string;
  relationship: string;
  notes: string;
  paid: number;
  received: number;
  count: number;
};

export type Tag = {
  id: Id;
  name: string;
  color: string;
  is_system: boolean;
  total: number;
  count: number;
};

export type TransactionKind = "income" | "expense" | "transfer";

export type Transaction = {
  id: Id;
  kind: TransactionKind;
  amount: number;
  date: string;
  description: string;
  payment_method: Id;
  payment_method_name: string;
  transfer_to: Id | null;
  transfer_to_name: string | null;
  rental_unit: Id | null;
  rental_unit_name: string | null;
  beneficiary: Id | null;
  beneficiary_name: string | null;
  tags: Id[];
  reference: string;
  notes: string;
  source: "manual" | "email";
};

export type UtilityKind = "water" | "electricity";

export type UtilityReading = {
  id: Id;
  rental_unit: Id;
  rental_unit_name: string;
  kind: UtilityKind;
  period: string;
  meter_reading: number | null;
  usage: number | null;
  cost: number | null;
  notes: string;
  bill: Id | null;
};

export type ChargeCategory = "rates_taxes" | "refuse" | "sewerage" | "levy" | "insurance" | "other";

export type MunicipalCharge = {
  id: Id;
  /** Null for the owner's own costs. */
  rental_unit: Id | null;
  rental_unit_name: string;
  category: ChargeCategory;
  period: string;
  amount: number;
  description: string;
  transaction: Id | null;
  notes: string;
  bill: Id | null;
};

export type BillChargeType = "basic" | "capacity" | "usage" | "rebate" | "journal" | "other";

/** Where a template's charges go when a bill PDF is read. */
export type Allocation = { to: "split" } | { to: "owner" } | { to: "unit"; rental_unit: Id };

export type FieldType = "text" | "number" | "money" | "date";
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

/** A bill's own copy of the template it was logged on. */
export type BillLayout = TemplateDefinition & { name: string };

export type BillTemplate = {
  id: Id;
  name: string;
  is_default: boolean;
  definition: TemplateDefinition;
  bill_count: number;
};

export type BillLine = {
  id: Id;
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
  id: Id;
  rental_unit: Id | null;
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
  id: Id;
  transaction: Id;
  amount: number;
  date: string;
  description: string;
  payment_method_name: string;
};

/** An outgoing payment that could be linked to a bill, with how much of it is left to link. */
export type OfferedPayment = {
  id: Id;
  date: string;
  amount: number;
  left: number;
  description: string;
  payment_method_name: string;
};

export type BillSummary = {
  id: Id;
  template: Id | null;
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

/** A line of an invoice, as issued: copied from the bill, with amounts as strings. */
export type InvoiceLine = {
  section: string;
  charge_type: BillChargeType | "rent" | "custom";
  description: string;
  charged_on: string | null;
  meter_number: string;
  usage: string | null;
  usage_unit: string;
  amount_excl: string;
  vat: string;
  total: string;
  /** On a rent invoice, a municipal line's bill and heading ("Municipal charges, November 2026"). */
  bill?: Id;
  bill_period?: string;
  group?: string;
  /** On a hand-made invoice's line. */
  quantity?: string;
  unit_price?: string;
  vat_rate?: number;
};

/** A unit's monthly rent, invoiced on a chosen day of each month. */
export type RentSchedule = {
  id: Id;
  rental_unit: Id;
  rental_unit_name: string;
  amount: number;
  description: string;
  /** 1–28, or 0 for the month's last day. */
  issue_day: number;
  due_days: number;
  starts_on: string;
  ends_on: string | null;
  /** The unit's municipal share goes on its rent invoice instead of one of its own. */
  combine_municipal: boolean;
  email_automatically: boolean;
  is_enabled: boolean;
  last_period: string | null;
  next_issue_on: string | null;
  /** Earlier months the rent covers with no rent invoice yet, newest first. */
  past_months: string[];
};

/** A unit's share of a bill waiting for the unit's next rent invoice. */
export type WaitingShare = {
  rental_unit: Id;
  rental_unit_name: string;
  total: number;
  goes_on: string | null;
};

/** What a bill's share comes to, for a unit or (with `owner`) the owner. Made by saving the bill. */
export type Invoice = {
  id: Id;
  /** "bill": a municipal bill's share. "rent": a month's rent, maybe with municipal charges.
   * "custom": made by hand, with its own lines. */
  kind: "bill" | "rent" | "custom";
  number: string;
  bill: Id | null;
  bill_period: string | null;
  /** The bills whose charges are on it. */
  bills: { id: Id; period: string }[];
  /** When listing one bill's invoices: the part of this invoice that bill makes up. */
  bill_share_total: number | null;
  rent_schedule: Id | null;
  rental_unit: Id | null;
  owner: boolean;
  rental_unit_name: string;
  period: string;
  issued_on: string;
  due_on: string | null;
  amount_excl: number;
  vat: number;
  total: number;
  lines: InvoiceLine[];
  paid_on: string | null;
  transaction: Id | null;
  transaction_description: string | null;
  /** The invoice template its PDF uses. */
  template: { id: Id; name: string; has_payment_details: boolean };
  /** Who a hand-made invoice is for when it isn't a unit. */
  party_name: string;
  party_email: string;
  party_address: string;
  notes: string;
  /** Where Email sends it unless told otherwise. */
  tenant_email: string;
  emailed_at: string | null;
  emailed_to: string;
  email_error: string;
};

/** Who a unit's invoices come from and where its tenant pays, printed on its invoice PDFs. */
export type InvoiceTemplate = {
  id: Id;
  name: string;
  /** Used for units no other template names, and for the owner's invoice. */
  is_default: boolean;
  rental_units: Id[];
  from_name: string;
  from_address: string;
  email: string;
  phone: string;
  bank_name: string;
  account_holder: string;
  account_number: string;
  branch_code: string;
  account_type: string;
  footer: string;
  has_payment_details: boolean;
};

export type MeterKind = "water" | "electricity";
export const METER_KINDS: Record<MeterKind, string> = {
  water: "Water",
  electricity: "Electricity",
};

/** A municipal meter and the rental unit it serves, so bill PDFs can split by unit. */
export type Meter = {
  id: Id;
  kind: MeterKind;
  number: string;
  rental_unit: Id;
  rental_unit_name: string;
  prepaid: boolean;
  connection: string;
  tariff: string;
  notes: string;
};

/** A meter printed on a bill PDF, with the unit it's linked to (null until it is). */
export type BillPdfMeter = {
  kind: MeterKind;
  number: string;
  prepaid: boolean;
  tariff: string;
  connection: string;
  usage: string | null;
  rental_unit: Id | null;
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
  units: { rental_unit: Id | null; owner: boolean; lines: BillPdfLine[] }[];
  meters: BillPdfMeter[];
  checks: { ok: boolean; label: string }[];
  notes: string[];
  raw_text: string;
  existing_bill: Id | null;
};

export type SummaryChannel = "email" | "telegram";
export type SummaryFrequency = "once" | "daily" | "weekly" | "monthly";

export type SummarySchedule = {
  id: Id;
  name: string;
  channel: SummaryChannel;
  recipient: string;
  frequency: SummaryFrequency;
  start_at: string;
  is_enabled: boolean;
  next_run_at: string | null;
  last_sent_at: string | null;
  last_error: string;
};

export type DeliverySettings = {
  smtp_host: string;
  smtp_port: number;
  smtp_username: string;
  smtp_use_tls: boolean;
  from_email: string;
  has_smtp_password: boolean;
  has_telegram_bot_token: boolean;
};

export const SUMMARY_FREQUENCIES: Record<SummaryFrequency, string> = {
  once: "Once",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

export type Totals = { income: number; expense: number; net: number };

export type Dashboard = {
  balance: number;
  available: number;
  savings: number;
  accounts: { id: Id; name: string; kind: PaymentMethodKind; balance: number }[];
  month: Totals & { start: string };
  range: Totals;
  monthly: { month: string; income: number; expense: number }[];
  by_tag: { id: Id; name: string; color: string; total: number }[];
  recent: Transaction[];
};

export const PAYMENT_METHOD_KINDS: Record<PaymentMethodKind, string> = {
  bank_account: "Bank account",
  savings_account: "Savings account",
  credit_card: "Credit card",
  debit_card: "Debit card",
  cash: "Cash",
  other: "Other",
};

export const CHARGE_CATEGORIES: Record<ChargeCategory, string> = {
  rates_taxes: "Rates & taxes",
  refuse: "Refuse",
  sewerage: "Sewerage",
  levy: "Levy",
  insurance: "Insurance",
  other: "Other",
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

export const FIELD_TYPES: Record<FieldType, string> = {
  text: "Text",
  number: "Number",
  money: "Money",
  date: "Date",
};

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

export const BILL_CHARGE_TYPES: Record<BillChargeType, string> = {
  basic: "Basic / fixed",
  capacity: "Amperage",
  usage: "Usage",
  rebate: "Rebate / free",
  journal: "Journal / moved in",
  other: "Other",
};

export const UTILITY_KINDS: Record<UtilityKind, { label: string; unit: string }> = {
  water: { label: "Water", unit: "kL" },
  electricity: { label: "Electricity", unit: "kWh" },
};

// --- realms ---------------------------------------------------------------------------------

export type RealmRole = "admin" | "member";

export type Realm = {
  id: Id;
  name: string;
  role: RealmRole;
  member_count: number;
  created_at: string;
};

export type RealmMember = {
  id: Id;
  username: string;
  email: string;
  role: RealmRole;
  joined_at: string;
};

export type RealmInvitation = {
  id: Id;
  email: string;
  role: RealmRole;
  status: "pending" | "accepted" | "rejected";
  invited_by: string | null;
  created_at: string;
  /** The link that answers it, while it's open. */
  link: string | null;
  /** Only on the response to sending one. */
  email_sent?: boolean;
};
