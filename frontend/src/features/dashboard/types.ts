import type { PaymentMethodKind } from "@/features/payment-methods/types";
import type { Transaction } from "@/features/transactions/types";

export type Totals = { income: number; expense: number; net: number };

export type Dashboard = {
  balance: number;
  available: number;
  savings: number;
  accounts: { id: number; name: string; kind: PaymentMethodKind; balance: number }[];
  month: Totals & { start: string };
  range: Totals;
  monthly: { month: string; income: number; expense: number }[];
  by_tag: { id: number; name: string; color: string; total: number }[];
  recent: Transaction[];
};
