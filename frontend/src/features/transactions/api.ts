import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { useList } from "@/lib/queries";

import type { Transaction } from "./types";

const TRANSACTIONS = "transactions";

/** Those in the filters' range that also match `narrow` (a kind, a tag, a search…). */
export const useTransactions = (narrow: Record<string, string>) =>
  useList<Transaction>(TRANSACTIONS, narrow);

/** Those between two dates, whatever the filters say. */
export const useTransactionsBetween = (
  date_from: string,
  date_to: string,
  narrow: Record<string, string> = {},
) => {
  const query = new URLSearchParams({ date_from, date_to, ...narrow }).toString();
  return useQuery({
    queryKey: [TRANSACTIONS, "between", query],
    queryFn: () => api<Transaction[]>(`/api/transactions/?${query}`),
  });
};
