export type ChargeCategory = "rates_taxes" | "refuse" | "sewerage" | "levy" | "insurance" | "other";

export const CHARGE_CATEGORIES: Record<ChargeCategory, string> = {
  rates_taxes: "Rates & taxes",
  refuse: "Refuse",
  sewerage: "Sewerage",
  levy: "Levy",
  insurance: "Insurance",
  other: "Other",
};

export type MunicipalCharge = {
  id: number;
  /** Null for the owner's own costs. */
  rental_unit: number | null;
  rental_unit_name: string;
  category: ChargeCategory;
  period: string;
  amount: number;
  description: string;
  transaction: number | null;
  notes: string;
  bill: number | null;
};

export type ChargeForm = {
  rental_unit: string;
  category: ChargeCategory;
  month: string;
  amount: string;
  description: string;
  notes: string;
};

/** The form as the API takes it. */
export type ChargeBody = Omit<ChargeForm, "rental_unit" | "month"> & {
  rental_unit: number | null;
  period: string;
};
