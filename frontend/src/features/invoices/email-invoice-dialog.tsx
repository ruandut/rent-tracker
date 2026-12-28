import { Mail } from "lucide-react";
import { useState } from "react";

import { TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";
import { formatDate, formatMoney } from "@/lib/format";

import { useEmailInvoice } from "./api";
import type { Invoice } from "./types";

/** Emails the invoice's PDF to the tenant, or to an address given here. */
export function EmailInvoiceDialog({
  invoice,
  onClose,
}: {
  invoice: Invoice;
  onClose: () => void;
}) {
  const [to, setTo] = useState(invoice.tenant_email);
  const send = useEmailInvoice(invoice);
  return (
    <FormDialog
      onOpenChange={(open) => !open && onClose()}
      title={`Email invoice ${invoice.number}?`}
      description={
        <>
          {invoice.rental_unit_name} · {formatMoney(invoice.total)}. The PDF is attached, and you
          get a copy.
          {invoice.emailed_at &&
            ` It was last sent to ${invoice.emailed_to} on ${formatDate(invoice.emailed_at.slice(0, 10))}.`}
        </>
      }
      submit={
        <>
          <Mail /> {send.isPending ? "Sending…" : "Send"}
        </>
      }
      pending={send.isPending}
      error={send.error?.message}
      onSubmit={() => send.mutate(to === invoice.tenant_email ? "" : to, { onSuccess: onClose })}
    >
      <TextField
        id="email-to"
        label="To"
        type="email"
        required
        placeholder={invoice.owner ? "Who gets the owner's invoice" : "The tenant's email"}
        value={to}
        onChange={setTo}
      />
    </FormDialog>
  );
}
