export type TransactionKind = "income" | "expense" | "transfer";

export type Transaction = {
  id: number;
  kind: TransactionKind;
  amount: number;
  date: string;
  description: string;
  payment_method: number;
  payment_method_name: string;
  transfer_to: number | null;
  transfer_to_name: string | null;
  rental_unit: number | null;
  rental_unit_name: string | null;
  beneficiary: number | null;
  beneficiary_name: string | null;
  tags: number[];
  reference: string;
  notes: string;
  source: "manual" | "email" | "statement";
};

export type TransactionForm = {
  kind: TransactionKind;
  amount: string;
  date: string;
  description: string;
  payment_method: string;
  transfer_to: string;
  rental_unit: string;
  beneficiary: string;
  tags: number[];
  reference: string;
  notes: string;
};

/** The form as the API takes it. */
export type TransactionBody = Omit<
  TransactionForm,
  "payment_method" | "transfer_to" | "rental_unit" | "beneficiary"
> & {
  payment_method: number;
  transfer_to: number | null;
  rental_unit: number | null;
  beneficiary: number | null;
};
