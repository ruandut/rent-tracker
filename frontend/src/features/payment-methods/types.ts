export type PaymentMethodKind =
  | "bank_account"
  | "savings_account"
  | "credit_card"
  | "debit_card"
  | "cash"
  | "other";

export const PAYMENT_METHOD_KINDS: Record<PaymentMethodKind, string> = {
  bank_account: "Bank account",
  savings_account: "Savings account",
  credit_card: "Credit card",
  debit_card: "Debit card",
  cash: "Cash",
  other: "Other",
};

export type PaymentMethod = {
  id: number;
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

export type PaymentMethodForm = {
  name: string;
  kind: PaymentMethodKind;
  institution: string;
  last4: string;
  account_holder: string;
  account_number: string;
  branch_code: string;
  opening_balance: string;
  is_active: boolean;
  notes: string;
};
