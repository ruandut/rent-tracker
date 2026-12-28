import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, apiBlob, send } from "@/lib/api";
import { useAction, useList, useRemove } from "@/lib/queries";
import { saveFile } from "@/lib/save-file";

import type { CustomInvoiceBody, Invoice, RentInvoiceBody, WaitingShare } from "./types";

const INVOICES = "invoices";
const ALL = [INVOICES];

export const useInvoices = () => useList<Invoice>(INVOICES);

/** A municipal bill's invoices: one per unit, and one for the owner. */
export const useBillInvoices = (bill: number) =>
  useQuery({
    queryKey: [INVOICES, "bill", bill],
    queryFn: () => api<Invoice[]>(`/api/invoices/?bill=${bill}`),
  });

/** The bill's shares waiting to go on their unit's next rent invoice. */
export const useWaitingShares = (bill: number) =>
  useQuery({
    queryKey: [INVOICES, "waiting", bill],
    queryFn: () => api<WaitingShare[]>(`/api/bills/${bill}/waiting-shares/`),
  });

/** Makes the invoices of a bill logged before there were any. */
export const useMakeBillInvoices = (bill: number) =>
  useAction({
    run: () => send<Invoice[]>("POST", `/api/bills/${bill}/invoices/`),
    done: "Invoices made",
    refresh: ALL,
    toastError: true,
  });

/** Gives a waiting share an invoice of its own. */
export const useInvoiceShareNow = (bill: number) =>
  useAction({
    run: (share: WaitingShare) =>
      send<Invoice>("POST", `/api/bills/${bill}/waiting-shares/${share.rental_unit}/invoice-now/`),
    done: (invoice) => `${invoice.rental_unit_name} invoiced on ${invoice.number}`,
    refresh: ALL,
    toastError: true,
  });

/** Adds an invoice made by hand, or changes one. */
export const useSaveCustomInvoice = (id?: number) =>
  useAction({
    run: (body: CustomInvoiceBody) =>
      id
        ? send<Invoice>("PATCH", `/api/invoices/${id}/`, body)
        : send<Invoice>("POST", "/api/invoices/", { kind: "custom", ...body }),
    done: (invoice) => `Invoice ${invoice.number} ${id ? "saved" : "made"}`,
    refresh: ALL,
  });

export const useSaveRentInvoice = (id: number) =>
  useAction({
    run: (body: RentInvoiceBody) => send<Invoice>("PATCH", `/api/invoices/${id}/`, body),
    done: (invoice) => `Invoice ${invoice.number} saved`,
    refresh: ALL,
  });

export const useRemoveInvoice = (invoice?: Invoice) =>
  useRemove(INVOICES, `Invoice ${invoice?.number ?? ""}`);

/** Marks an invoice paid, or changes the payment of one that is. */
export const usePayInvoice = (invoice: Invoice) =>
  useAction({
    run: (payment: { paid_on: string; transaction: number | null }) =>
      send<Invoice>("POST", `/api/invoices/${invoice.id}/pay/`, payment),
    done: invoice.paid_on ? `${invoice.number}'s payment changed` : `${invoice.number} marked paid`,
    refresh: ALL,
  });

/** Marks an invoice unpaid again; `after` gets it back as it is now. */
export const useUnpayInvoice = (after?: (invoice: Invoice) => void) =>
  useAction({
    run: (invoice: Invoice) => send<Invoice>("POST", `/api/invoices/${invoice.id}/unpay/`),
    done: (invoice) => `${invoice.number} marked unpaid`,
    after,
    refresh: ALL,
    toastError: true,
  });

/** Emails the PDF; with no address, to the tenant. */
export function useEmailInvoice(invoice: Invoice) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (to: string) => send<Invoice>("POST", `/api/invoices/${invoice.id}/email/`, { to }),
    onSuccess: (sent) => toast.success(`${sent.number} emailed to ${sent.emailed_to}`),
    // Either way: the invoice says when it was sent, or why it couldn't be.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ALL }),
  });
}

export const useDownloadInvoice = (invoice: Invoice) =>
  useMutation({
    mutationFn: () => apiBlob(`/api/invoices/${invoice.id}/pdf/`),
    onSuccess: (pdf) => saveFile(pdf, `Invoice ${invoice.number} ${invoice.rental_unit_name}.pdf`),
    onError: (error) => toast.error(error.message),
  });
