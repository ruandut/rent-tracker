import { useState } from "react";

import { CrudDialog } from "@/components/crud-dialog";
import { TextField } from "@/components/form";
import { formatMoney, formatMonth } from "@/lib/format";
import { useForm } from "@/lib/use-form";

import { useRemoveInvoice, useSaveRentInvoice } from "./api";
import { InvoiceActions } from "./invoice-actions";
import { InvoiceLines } from "./invoice-lines";
import type { Invoice } from "./types";

/**
 * A rent invoice. While it's unpaid its rent line, due date and notes can change, or it can be
 * deleted; municipal charges on it change only through their bill.
 */
export function RentInvoiceDialog({
  invoice: opened,
  onClose,
}: {
  invoice: Invoice;
  onClose: () => void;
}) {
  const [invoice, setInvoice] = useState(opened);
  const rent = invoice.lines.find((line) => line.charge_type === "rent");
  const suffix = `, ${formatMonth(invoice.period)}`;
  const { form, set } = useForm(() => ({
    amount: rent?.total ?? "0",
    description: (rent?.description ?? "Rent").replace(suffix, ""),
    due_on: invoice.due_on ?? "",
    notes: invoice.notes,
  }));
  const save = useSaveRentInvoice(invoice.id);
  const remove = useRemoveInvoice(invoice);
  const paid = !!invoice.paid_on;

  return (
    <CrudDialog
      onOpenChange={(open) => !open && onClose()}
      title={`${invoice.rental_unit_name}'s invoice ${invoice.number}`}
      description={
        paid
          ? "It's marked paid, so it can't change. Mark it unpaid first."
          : invoice.bills.length
            ? "Municipal charges on it change through their bill. Deleting it puts them back to wait for the next rent invoice."
            : "Deleting it doesn't make it again; the next one comes next month."
      }
      onSubmit={() =>
        paid
          ? onClose()
          : save.mutate({ ...form, due_on: form.due_on || null }, { onSuccess: onClose })
      }
      saving={save.isPending}
      error={save.error?.message}
      onDelete={paid ? undefined : () => remove.mutate(invoice.id, { onSuccess: onClose })}
      deleteLabel={`invoice ${invoice.number}`}
    >
      <fieldset disabled={paid} className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            id="ri-amount"
            label="Rent"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            required
            value={form.amount}
            onChange={(value) => set("amount", value)}
          />
          <TextField
            id="ri-due"
            label="Due"
            type="date"
            value={form.due_on}
            onChange={(value) => set("due_on", value)}
          />
        </div>
        <TextField
          id="ri-description"
          label="Invoice line"
          required
          value={form.description}
          onChange={(value) => set("description", value)}
        />
        <TextField
          id="ri-notes"
          label="Notes"
          value={form.notes}
          onChange={(value) => set("notes", value)}
        />
      </fieldset>
      <div className="-ml-9">
        <InvoiceLines invoice={invoice} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium tabular-nums">Total {formatMoney(invoice.total)}</span>
        <InvoiceActions invoice={invoice} onUnpaid={setInvoice} />
      </div>
    </CrudDialog>
  );
}
