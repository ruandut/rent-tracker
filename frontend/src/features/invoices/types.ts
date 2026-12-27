import type { BillChargeType } from "@/features/bill-templates/types";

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
  bill?: number;
  bill_period?: string;
  group?: string;
  /** On a hand-made invoice's line. */
  quantity?: string;
  unit_price?: string;
  vat_rate?: number;
};

/** What a bill's share comes to, for a unit or (with `owner`) the owner. Made by saving the bill. */
export type Invoice = {
  id: number;
  /** "bill": a municipal bill's share. "rent": a month's rent, maybe with municipal charges.
   * "custom": made by hand, with its own lines. */
  kind: "bill" | "rent" | "custom";
  number: string;
  bill: number | null;
  bill_period: string | null;
  /** The bills whose charges are on it. */
  bills: { id: number; period: string }[];
  /** When listing one bill's invoices: the part of this invoice that bill makes up. */
  bill_share_total: number | null;
  rent_schedule: number | null;
  rental_unit: number | null;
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
  transaction: number | null;
  transaction_description: string | null;
  /** The invoice template its PDF uses. */
  template: { id: number; name: string; has_payment_details: boolean };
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

/** A unit's share of a bill waiting for the unit's next rent invoice. */
export type WaitingShare = {
  rental_unit: number;
  rental_unit_name: string;
  total: number;
  goes_on: string | null;
};
