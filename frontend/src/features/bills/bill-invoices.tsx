import { ChevronDown, ChevronRight, FileText } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DownloadInvoiceButton,
  EmailInvoiceButton,
  EmailStatus,
  InvoiceLines,
  InvoiceStatus,
  PaymentControl,
  PaymentDetailsNotice,
} from "@/features/invoices";
import {
  useBillInvoices,
  useInvoiceShareNow,
  useMakeBillInvoices,
  useWaitingShares,
} from "@/features/invoices/api";
import type { Invoice } from "@/features/invoices/types";
import { formatDate, formatMoney } from "@/lib/format";
import { formatCents, sumCents, toCents } from "@/lib/money";

import { Agreement } from "./agreement";
import type { Bill } from "./types";

/**
 * The bill's invoices: one per unit and one for the owner, made when the bill is saved. Each
 * can be marked paid; a paid one can't change until it's marked unpaid again.
 */
export function BillInvoices({ bill }: { bill: Bill }) {
  const [open, setOpen] = useState<number | null>(null);
  const invoices = useBillInvoices(bill.id);
  const waiting = useWaitingShares(bill.id);
  const invoiceNow = useInvoiceShareNow(bill.id);
  const create = useMakeBillInvoices(bill.id);
  const rows = invoices.data ?? [];
  const waits = waiting.data ?? [];
  const hasLines = bill.units.some((share) => share.lines.length > 0);
  // A rent invoice carrying this bill's charges counts only for its part of the bill.
  const shareOf = (invoice: Invoice) => invoice.bill_share_total ?? invoice.total;
  const total = sumCents(rows, shareOf) + sumCents(waits, (share) => share.total);
  const unpaid = rows.filter((invoice) => !invoice.paid_on).length;

  return (
    <section className="grid gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">
          Invoices
          {rows.length > 0 && (
            <span className="ml-2 font-normal text-muted-foreground">
              {unpaid ? `${unpaid} unpaid` : "All paid"}
            </span>
          )}
        </h3>
      </div>
      <PaymentDetailsNotice invoices={rows} />

      {invoices.isPending ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length === 0 && waits.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-muted-foreground">
            {hasLines
              ? "This bill was logged before invoices existed."
              : "Invoices are made when the bill has lines and is saved."}
          </p>
          {hasLines && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={create.isPending}
              onClick={() => create.mutate()}
            >
              <FileText /> {create.isPending ? "Making…" : "Make invoices"}
            </Button>
          )}
        </div>
      ) : (
        <ul className="grid">
          {rows.map((invoice) => {
            const expanded = open === invoice.id;
            return (
              <li key={invoice.id} className="border-t first:border-t-0">
                <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 py-2 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={expanded ? "Hide lines" : "Show lines"}
                    aria-expanded={expanded}
                    onClick={() => setOpen(expanded ? null : invoice.id)}
                  >
                    {expanded ? <ChevronDown /> : <ChevronRight />}
                  </Button>
                  <div className="grid min-w-0">
                    <span className="truncate font-medium">
                      {invoice.rental_unit_name}{" "}
                      <span className="font-normal text-muted-foreground tabular-nums">
                        {invoice.number}
                        {invoice.kind === "rent" && " · on the rent invoice"}
                      </span>
                    </span>
                    <span className="flex min-w-0 gap-2">
                      <InvoiceStatus invoice={invoice} />
                      <EmailStatus invoice={invoice} />
                    </span>
                  </div>
                  <span
                    className="text-right font-medium tabular-nums"
                    title={
                      invoice.kind === "rent"
                        ? `This bill's part. The invoice comes to ${formatMoney(invoice.total)} with rent.`
                        : undefined
                    }
                  >
                    {formatMoney(shareOf(invoice))}
                  </span>
                  <div className="col-span-3 flex justify-end gap-1 sm:col-span-1">
                    <DownloadInvoiceButton invoice={invoice} label />
                    <EmailInvoiceButton invoice={invoice} label />
                    <PaymentControl invoice={invoice} />
                  </div>
                </div>
                {expanded && <InvoiceLines invoice={invoice} />}
              </li>
            );
          })}
          {waits.map((share) => (
            <li key={`waiting-${share.rental_unit}`} className="border-t first:border-t-0">
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 py-2 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
                <span className="size-8" />
                <div className="grid min-w-0">
                  <span className="truncate font-medium">{share.rental_unit_name}</span>
                  <span className="truncate text-xs font-medium text-sky-700 dark:text-sky-400">
                    {share.goes_on
                      ? `Goes on the rent invoice of ${formatDate(share.goes_on)}`
                      : "Waiting for a rent invoice (rent is paused)"}
                  </span>
                </div>
                <span className="text-right font-medium tabular-nums">
                  {formatMoney(share.total)}
                </span>
                <div className="col-span-3 flex justify-end gap-1 sm:col-span-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={invoiceNow.isPending}
                    onClick={() => invoiceNow.mutate(share)}
                  >
                    <FileText /> Invoice separately now
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {rows.length + waits.length > 0 && bill.amount_due !== null && (
        <p className="border-t pt-3 text-sm">
          <span className="text-muted-foreground">Invoices come to </span>
          <span className="font-medium tabular-nums">{formatCents(total)}</span>
          <Agreement difference={total - toCents(bill.amount_due)} with="the amount due" />
        </p>
      )}
    </section>
  );
}
