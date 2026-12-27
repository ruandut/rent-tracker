import { useState } from "react";

import { idOrNull, SelectField, TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";
import { useTransactionsBetween } from "@/features/transactions/api";
import { addDays, formatDate, formatMoney, today } from "@/lib/format";

import { usePayInvoice } from "./api";
import type { Invoice } from "./types";

/** Payments near the due date, to link one. A unit's are its income; the owner's are any. */
function useNearbyPayments(invoice: Invoice) {
  const around = invoice.due_on ?? invoice.issued_on;
  return useTransactionsBetween(addDays(around, -60), addDays(around, 60), {
    ...(invoice.rental_unit !== null && { unit: String(invoice.rental_unit), kind: "income" }),
  });
}

/** Marks an invoice paid. Opened on a paid one, it changes the payment instead. */
export function PayDialog({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const changing = !!invoice.paid_on;
  const [paidOn, setPaidOn] = useState(invoice.paid_on ?? today());
  const [transaction, setTransaction] = useState(
    invoice.transaction ? String(invoice.transaction) : "",
  );
  const payments = useNearbyPayments(invoice);
  const pay = usePayInvoice(invoice);
  const linkedMissing =
    invoice.transaction !== null && !payments.data?.some((tx) => tx.id === invoice.transaction);

  const pick = (id: string) => {
    setTransaction(id);
    const chosen = payments.data?.find((tx) => String(tx.id) === id);
    if (chosen) setPaidOn(chosen.date);
  };

  return (
    <FormDialog
      onOpenChange={(open) => !open && onClose()}
      title={
        changing
          ? `Change ${invoice.rental_unit_name}'s payment`
          : `Mark ${invoice.rental_unit_name}'s invoice paid`
      }
      description={`${invoice.number} · ${formatMoney(invoice.total)}. While it's marked paid, what it says can't change.`}
      submit={pay.isPending ? "Saving…" : changing ? "Save" : "Mark paid"}
      pending={pay.isPending}
      error={pay.error?.message}
      onSubmit={() =>
        pay.mutate({ paid_on: paidOn, transaction: idOrNull(transaction) }, { onSuccess: onClose })
      }
    >
      <TextField
        id="pay-date"
        label="Paid on"
        type="date"
        required
        value={paidOn}
        onChange={setPaidOn}
      />
      <SelectField
        id="pay-tx"
        label="Payment in the ledger (optional)"
        value={transaction}
        onChange={pick}
      >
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
      </SelectField>
    </FormDialog>
  );
}
