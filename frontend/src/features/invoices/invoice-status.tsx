import { Link } from "@tanstack/react-router";
import { CircleAlert } from "lucide-react";

import { formatDate, today } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { Invoice } from "./types";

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
