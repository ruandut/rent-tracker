import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, apiBlob, send, upload } from "@/lib/api";
import { useAction, useAll, useList, useRemove } from "@/lib/queries";

import type { BillPayload } from "./bill-form";
import type { Bill, BillPdfDraft, BillSummary, OfferedPayment } from "./types";

const BILLS = "bills";
const detail = (id: number | string | undefined) => [BILLS, "detail", String(id)];

export const useBills = () => useList<BillSummary>(BILLS);

/** One bill in full. The editor holds unsaved edits, so it isn't loaded again on focus. */
export const useBill = (id: number | string | undefined) =>
  useQuery({
    queryKey: detail(id),
    queryFn: () => api<Bill>(`/api/bills/${id}/`),
    enabled: id !== undefined,
    refetchOnWindowFocus: false,
  });

/** The newest bill on a template, which the next one starts from. */
export function useLatestBill(template: number) {
  const bills = useAll<BillSummary>(BILLS);
  const latest = useBill(bills.data?.find((bill) => bill.template === template)?.id);
  return {
    data: latest.data,
    isPending: bills.isPending || latest.isLoading,
    // Only what stopped it loading: a later refetch failing mustn't close a form being filled in.
    error: bills.data ? (latest.data ? null : latest.error) : bills.error,
  };
}

/** Saves the bill, then its file if there's a new one. */
export const useSaveBill = (id?: number) =>
  useAction({
    run: async ({ body, file }: { body: BillPayload; file: File | null }) => {
      const saved = await (id
        ? send<Bill>("PATCH", `/api/bills/${id}/`, body)
        : send<Bill>("POST", "/api/bills/", body));
      if (file) await upload(`/api/bills/${saved.id}/attachment/`, { file });
      return saved;
    },
    done: id ? "Bill updated" : "Bill logged",
  });

export const useRemoveBill = () => useRemove(BILLS, "Bill");

/** Reads a bill PDF with a template. Nothing is saved. */
export const useReadBillPdf = (
  template: number | undefined,
  after: (found: BillPdfDraft, pdf: File) => void,
) =>
  useMutation({
    mutationFn: (file: File) =>
      upload<BillPdfDraft>("/api/bills/read-pdf/", { file, template: String(template) }),
    onSuccess: (found, pdf) => {
      after(found, pdf);
      if (found.checks.every((check) => check.ok)) toast.success("Read the bill, and it adds up");
      else toast.warning("Read the bill, but some checks failed");
    },
    onError: (error) => toast.error(error.message),
  });

/** The file kept with a bill. */
export const useBillFile = (bill: Bill | undefined, wanted: boolean) =>
  useQuery({
    queryKey: [BILLS, "file", bill?.id, bill?.attachment?.filename, bill?.attachment?.size],
    queryFn: () => apiBlob(`/api/bills/${bill?.id}/attachment/`),
    enabled: wanted && !!bill?.attachment,
  });

export const useRemoveBillFile = (bill?: number) =>
  useAction({
    run: () => send("DELETE", `/api/bills/${bill}/attachment/`),
    toastError: true,
  });

// --- paying the municipality ---------------------------------------------------------------

/** Every payment and settlement call answers with the bill as it is now. */
function useBillChange<Vars = void>(
  run: (vars: Vars) => Promise<Bill>,
  done: (vars: Vars) => string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (bill, vars) => {
      toast.success(done(vars));
      // The bill's page keeps its unsaved edits: its form is only read from the first load.
      queryClient.setQueryData(detail(bill.id), bill);
      void queryClient.invalidateQueries({ queryKey: [BILLS] });
    },
  });
}

type PaymentLink = { transaction: number; amount?: string };

/** Links payments to a bill, each with how much of it went there; all of it if not said. */
export const useLinkPayments = () =>
  useBillChange(
    ({ bill, payments }: { bill: number; payments: PaymentLink[] }) =>
      send<Bill>("POST", `/api/bills/${bill}/payments/`, { payments }),
    ({ payments }) => (payments.length === 1 ? "Payment linked" : "Payments linked"),
  );

export const useUnlinkPayment = () =>
  useBillChange(
    ({ bill, payment }: { bill: number; payment: number }) =>
      send<Bill>("DELETE", `/api/bills/${bill}/payments/${payment}/`),
    () => "Payment unlinked",
  );

export const useSettleBill = (bill: number) =>
  useBillChange(
    (settled_on: string) => send<Bill>("POST", `/api/bills/${bill}/settle/`, { settled_on }),
    () => "Bill marked settled",
  );

export const useUnsettleBill = (bill: number) =>
  useBillChange(
    () => send<Bill>("POST", `/api/bills/${bill}/unsettle/`),
    () => "Bill no longer marked settled",
  );

/** Outgoing payments that could be for a bill: those near its due date, or matching a search. */
export const useOfferedPayments = (bill: number, q: string) =>
  useQuery({
    queryKey: [BILLS, "offered", bill, q],
    queryFn: () =>
      api<OfferedPayment[]>(
        `/api/bills/${bill}/payments/${q ? `?${new URLSearchParams({ q }).toString()}` : ""}`,
      ),
  });

/** The bills a ledger payment went to. */
export const useBillsPaidBy = (transaction: number) =>
  useQuery({
    queryKey: [BILLS, "for-transaction", transaction],
    queryFn: () => api<BillSummary[]>(`/api/bills/?transaction=${transaction}`),
  });

export const useUnsettledBills = () =>
  useQuery({
    queryKey: [BILLS, "owing"],
    queryFn: () => api<BillSummary[]>("/api/bills/?status=unsettled"),
  });
