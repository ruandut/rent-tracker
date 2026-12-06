import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CalendarCog,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Download,
  FileText,
  Mail,
  Undo2,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, apiBlob } from "@/lib/api";
import { formatDate, formatMoney, parseLocal, toIso, today } from "@/lib/format";
import type { Bill, Invoice, Transaction, WaitingShare } from "@/lib/types";
import { cn } from "@/lib/utils";

const cents = (value: number | string) => Math.round(Number(value) * 100);

/** Saves the invoice's PDF, to send to the tenant. Files come through fetch to carry the JWT. */
export function DownloadInvoiceButton({ invoice, label }: { invoice: Invoice; label?: boolean }) {
  const download = useMutation({
    mutationFn: () => apiBlob(`/api/invoices/${invoice.id}/pdf/`),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Invoice ${invoice.number} ${invoice.rental_unit_name}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Button
      type="button"
      variant="ghost"
      size={label ? "sm" : "icon-sm"}
      aria-label={`Download ${invoice.number} as a PDF`}
      title="Download PDF"
      disabled={download.isPending}
      onClick={(e) => {
        // Rows that open their bill shouldn't open it too.
        e.stopPropagation();
        download.mutate();
      }}
    >
      <Download />
      {label && "PDF"}
    </Button>
  );
}

/** Emails the invoice's PDF to the tenant (or an address given), after asking. */
export function EmailInvoiceButton({ invoice, label }: { invoice: Invoice; label?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size={label ? "sm" : "icon-sm"}
        aria-label={`Email ${invoice.number}`}
        title="Email it"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <Mail />
        {label && "Email"}
      </Button>
      {open && <EmailDialog invoice={invoice} onClose={() => setOpen(false)} />}
    </>
  );
}

function EmailDialog({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [to, setTo] = useState(invoice.tenant_email);
  const send = useMutation({
    mutationFn: () =>
      api<Invoice>(`/api/invoices/${invoice.id}/email/`, {
        method: "POST",
        body: JSON.stringify({ to: to === invoice.tenant_email ? "" : to }),
      }),
    onSuccess: (sent) => {
      toast.success(`${sent.number} emailed to ${sent.emailed_to}`);
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      onClose();
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: ["invoices"] }),
  });
  const submit = (e: FormEvent) => {
    // Portalled, but React still bubbles this submit to the bill's own form.
    e.preventDefault();
    e.stopPropagation();
    send.mutate();
  };
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md" onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Email invoice {invoice.number}?</DialogTitle>
          <DialogDescription>
            {invoice.rental_unit_name} · {formatMoney(Number(invoice.total))}. The PDF is attached,
            and you get a copy.
            {invoice.emailed_at &&
              ` It was last sent to ${invoice.emailed_to} on ${formatDate(invoice.emailed_at.slice(0, 10))}.`}
          </DialogDescription>
        </DialogHeader>
        <form id="email-form" className="grid gap-4" onSubmit={submit}>
          <Field label="To" htmlFor="email-to">
            <Input
              id="email-to"
              type="email"
              required
              placeholder={invoice.owner ? "Who gets the owner's invoice" : "The tenant's email"}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
          {send.error && <p className="text-sm text-destructive">{send.error.message}</p>}
        </form>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="email-form" disabled={send.isPending}>
            <Mail /> {send.isPending ? "Sending…" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Emailed 25 Dec", or why the last try failed. */
export function EmailStatus({ invoice }: { invoice: Invoice }) {
  if (invoice.email_error) {
    return (
      <span
        className="truncate text-xs text-rose-700 dark:text-rose-400"
        title={invoice.email_error}
      >
        Not emailed: {invoice.email_error}
      </span>
    );
  }
  if (!invoice.emailed_at) return null;
  return (
    <span className="truncate text-xs text-muted-foreground" title={invoice.emailed_to}>
      Emailed {formatDate(invoice.emailed_at.slice(0, 10))}
    </span>
  );
}

/** Rent or Municipal, so the two kinds read apart in one list. */
export function KindChip({ invoice }: { invoice: Invoice }) {
  const rent = invoice.kind === "rent";
  const custom = invoice.kind === "custom";
  const combined = rent && invoice.bills.length > 0;
  return (
    <span
      className={cn(
        "shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium",
        rent
          ? "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"
          : custom
            ? "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300"
            : "bg-muted text-muted-foreground",
      )}
    >
      {combined ? "Rent + municipal" : rent ? "Rent" : custom ? "Other" : "Municipal"}
    </span>
  );
}

/** Names the invoice templates these invoices use that don't say where to pay yet. */
export function PaymentDetailsNotice({ invoices }: { invoices: Invoice[] }) {
  const missing = [
    ...new Set(
      invoices
        .filter((invoice) => !invoice.template.has_payment_details)
        .map((invoice) => invoice.template.name),
    ),
  ];
  if (!missing.length) return null;
  const names = missing.join(", ");
  return (
    <p className="flex gap-2 text-sm text-amber-700 dark:text-amber-400">
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      <span>
        {missing.length === 1 ? `The ${names} invoice template has` : `The ${names} templates have`}{" "}
        no bank details, so those PDFs won't say where to pay.{" "}
        <Link to="/invoice-templates" className="underline">
          Add them under Invoice templates
        </Link>
      </span>
    </p>
  );
}

/** Paid (and when), or unpaid and due when; overdue once the due date has passed. */
export function InvoiceStatus({ invoice }: { invoice: Invoice }) {
  if (invoice.paid_on) {
    return (
      <span className="truncate text-xs font-medium text-emerald-700 dark:text-emerald-400">
        Paid {formatDate(invoice.paid_on)}
      </span>
    );
  }
  const overdue = invoice.due_on !== null && invoice.due_on < today();
  return (
    <span
      className={cn(
        "truncate text-xs font-medium",
        overdue ? "text-rose-700 dark:text-rose-400" : "text-amber-700 dark:text-amber-400",
      )}
    >
      {overdue ? "Overdue" : "Unpaid"}
      {invoice.due_on && ` · due ${formatDate(invoice.due_on)}`}
    </span>
  );
}

/**
 * The bill's invoices: one per unit and one for the owner, made when the bill is saved. Each
 * can be marked paid; a paid one can't change until it's marked unpaid again.
 */
export function BillInvoices({ bill }: { bill: Bill }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<number | null>(null);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const invoices = useQuery({
    queryKey: ["invoices", "bill", bill.id],
    queryFn: () => api<Invoice[]>(`/api/invoices/?bill=${bill.id}`),
  });
  const waiting = useQuery({
    queryKey: ["invoices", "waiting", bill.id],
    queryFn: () => api<WaitingShare[]>(`/api/bills/${bill.id}/waiting-shares/`),
  });
  const invoiceNow = useMutation({
    mutationFn: (share: WaitingShare) =>
      api<Invoice>(`/api/bills/${bill.id}/waiting-shares/${share.rental_unit}/invoice-now/`, {
        method: "POST",
      }),
    onSuccess: (invoice) => {
      toast.success(`${invoice.rental_unit_name} invoiced on ${invoice.number}`);
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["invoices"] });
  const create = useMutation({
    mutationFn: () => api<Invoice[]>(`/api/bills/${bill.id}/invoices/`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Invoices made");
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });
  const rows = invoices.data ?? [];
  const waits = waiting.data ?? [];
  const hasLines = bill.units.some((share) => share.lines.length > 0);
  // A rent invoice carrying this bill's charges counts only for its part of the bill.
  const shareOf = (invoice: Invoice) => invoice.bill_share_total ?? invoice.total;
  const totalCents =
    rows.reduce((sum, invoice) => sum + cents(shareOf(invoice)), 0) +
    waits.reduce((sum, share) => sum + cents(share.total), 0);
  const dueCents = bill.amount_due === null ? null : cents(bill.amount_due);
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
                        ? `This bill's part. The invoice comes to ${formatMoney(Number(invoice.total))} with rent.`
                        : undefined
                    }
                  >
                    {formatMoney(Number(shareOf(invoice)))}
                  </span>
                  <div className="col-span-3 flex justify-end gap-1 sm:col-span-1">
                    <DownloadInvoiceButton invoice={invoice} label />
                    <EmailInvoiceButton invoice={invoice} label />
                    {invoice.paid_on ? (
                      <PaidMenu invoice={invoice} />
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setPaying(invoice)}
                      >
                        <CircleCheck /> Mark paid
                      </Button>
                    )}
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
                  {formatMoney(Number(share.total))}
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

      {rows.length + waits.length > 0 && dueCents !== null && (
        <p className="border-t pt-3 text-sm">
          <span className="text-muted-foreground">Invoices come to </span>
          <span className="font-medium tabular-nums">{formatMoney(totalCents / 100)}</span>
          <span
            className={cn(
              "ml-2 font-medium",
              totalCents === dueCents
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400",
            )}
          >
            {totalCents === dueCents
              ? "Matches the amount due"
              : `${formatMoney(Math.abs(totalCents - dueCents) / 100)} ${totalCents > dueCents ? "over" : "short of"} the amount due`}
          </span>
        </p>
      )}

      {paying && (
        <PayDialog
          invoice={paying}
          onClose={() => setPaying(null)}
          onPaid={() => {
            setPaying(null);
            refresh();
          }}
        />
      )}
    </section>
  );
}

export function InvoiceLines({ invoice }: { invoice: Invoice }) {
  return (
    <div className="mb-3 ml-9 grid gap-1 rounded-lg bg-muted/50 p-3 text-sm">
      {invoice.lines.map((line, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <span className="truncate">
            <span className="text-muted-foreground">
              {line.group ? `${line.group} · ` : ""}
              {line.section} ·{" "}
            </span>
            {line.description || "—"}
            <span className="text-muted-foreground">
              {line.meter_number && ` · ${line.meter_number}`}
              {line.usage && ` · ${line.usage} ${line.usage_unit}`}
              {line.charged_on && ` · ${formatDate(line.charged_on)}`}
            </span>
          </span>
          <span className="text-right tabular-nums">{formatMoney(Number(line.total))}</span>
        </div>
      ))}
      <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t pt-1 text-muted-foreground">
        <span>Of which VAT</span>
        <span className="text-right tabular-nums">{formatMoney(Number(invoice.vat))}</span>
      </div>
    </div>
  );
}

/** Payments near the due date, to link one. A unit's are its income; the owner's are any. */
function usePayments(invoice: Invoice) {
  const around = parseLocal(invoice.due_on ?? invoice.issued_on);
  const shift = (days: number) =>
    toIso(new Date(around.getFullYear(), around.getMonth(), around.getDate() + days));
  const params = new URLSearchParams({ date_from: shift(-60), date_to: shift(60) });
  if (invoice.rental_unit !== null) {
    params.set("unit", String(invoice.rental_unit));
    params.set("kind", "income");
  }
  return useQuery({
    queryKey: ["transactions", "for-invoice", invoice.id],
    queryFn: () => api<Transaction[]>(`/api/transactions/?${params.toString()}`),
  });
}

export function PayDialog({
  invoice,
  onClose,
  onPaid,
}: {
  invoice: Invoice;
  onClose: () => void;
  onPaid: () => void;
}) {
  // Opened on a paid invoice, it changes the payment instead.
  const changing = !!invoice.paid_on;
  const [paidOn, setPaidOn] = useState(invoice.paid_on ?? today());
  const [transaction, setTransaction] = useState(
    invoice.transaction ? String(invoice.transaction) : "",
  );
  const payments = usePayments(invoice);
  const linkedMissing =
    invoice.transaction !== null && !payments.data?.some((tx) => tx.id === invoice.transaction);
  const pay = useMutation({
    mutationFn: () =>
      api<Invoice>(`/api/invoices/${invoice.id}/pay/`, {
        method: "POST",
        body: JSON.stringify({
          paid_on: paidOn,
          transaction: transaction ? Number(transaction) : null,
        }),
      }),
    onSuccess: () => {
      toast.success(
        changing ? `${invoice.number}'s payment changed` : `${invoice.number} marked paid`,
      );
      onPaid();
    },
  });

  // Portalled, but React still bubbles this submit to the bill's own form, so it stops here.
  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    pay.mutate();
  };

  const pick = (id: string) => {
    setTransaction(id);
    const chosen = payments.data?.find((tx) => String(tx.id) === id);
    if (chosen) setPaidOn(chosen.date);
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {changing
              ? `Change ${invoice.rental_unit_name}'s payment`
              : `Mark ${invoice.rental_unit_name}'s invoice paid`}
          </DialogTitle>
          <DialogDescription>
            {invoice.number} · {formatMoney(Number(invoice.total))}. While it's marked paid, what it
            says can't change.
          </DialogDescription>
        </DialogHeader>
        <form id="pay-form" className="grid gap-4" onSubmit={submit}>
          <Field label="Paid on" htmlFor="pay-date">
            <Input
              id="pay-date"
              type="date"
              required
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
            />
          </Field>
          <Field label="Payment in the ledger (optional)" htmlFor="pay-tx">
            <NativeSelect id="pay-tx" value={transaction} onChange={(e) => pick(e.target.value)}>
              <option value="">
                {payments.isPending
                  ? "Loading…"
                  : payments.data?.length
                    ? "None"
                    : "No payments near the due date"}
              </option>
              {linkedMissing && (
                <option value={invoice.transaction ?? ""}>
                  {invoice.transaction_description ?? "The linked payment"}
                </option>
              )}
              {payments.data?.map((tx) => (
                <option key={tx.id} value={tx.id}>
                  {formatDate(tx.date)} · {formatMoney(tx.amount)}
                  {tx.description ? ` · ${tx.description}` : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {pay.error && <p className="text-sm text-destructive">{pay.error.message}</p>}
        </form>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="pay-form" disabled={pay.isPending}>
            {pay.isPending ? "Saving…" : changing ? "Save" : "Mark paid"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Marks an invoice unpaid again; `onDone` gets it back as it is now. */
export function useUnpay(onDone?: (invoice: Invoice) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invoice: Invoice) =>
      api<Invoice>(`/api/invoices/${invoice.id}/unpay/`, { method: "POST" }),
    onSuccess: (invoice) => {
      toast.success(`${invoice.number} marked unpaid`);
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      onDone?.(invoice);
    },
    onError: (error) => toast.error(error.message),
  });
}

/**
 * A paid invoice's menu: change its payment (date, ledger payment) or mark it unpaid. Clicks
 * stop here, so a clickable row around it doesn't open too.
 */
export function PaidMenu({ invoice, label = true }: { invoice: Invoice; label?: boolean }) {
  const queryClient = useQueryClient();
  const [changing, setChanging] = useState(false);
  const unpay = useUnpay();
  return (
    <span className="inline-flex" onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`${invoice.number} is paid: change or mark unpaid`}
            className="text-emerald-700 dark:text-emerald-400"
          >
            <CircleCheck />
            {label && <span className="hidden md:inline">Paid</span>}
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => setChanging(true)}>
            <CalendarCog /> Change payment
          </DropdownMenuItem>
          <DropdownMenuItem disabled={unpay.isPending} onClick={() => unpay.mutate(invoice)}>
            <Undo2 /> Mark unpaid
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {changing && (
        <PayDialog
          invoice={invoice}
          onClose={() => setChanging(false)}
          onPaid={() => {
            setChanging(false);
            void queryClient.invalidateQueries({ queryKey: ["invoices"] });
          }}
        />
      )}
    </span>
  );
}
