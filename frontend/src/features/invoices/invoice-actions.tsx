import { Download, Mail, Undo2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import { useDownloadInvoice, useUnpayInvoice } from "./api";
import { EmailInvoiceDialog } from "./email-invoice-dialog";
import type { Invoice } from "./types";

/** Saves the invoice's PDF, to send to the tenant. Files come through fetch to carry the JWT. */
export function DownloadInvoiceButton({ invoice, label }: { invoice: Invoice; label?: boolean }) {
  const download = useDownloadInvoice(invoice);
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
      {open && <EmailInvoiceDialog invoice={invoice} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Under an invoice's own dialog: download it, email it, and take back its payment. */
export function InvoiceActions({
  invoice,
  onUnpaid,
}: {
  invoice: Invoice;
  onUnpaid: (invoice: Invoice) => void;
}) {
  const unpay = useUnpayInvoice(onUnpaid);
  return (
    <div className="flex flex-wrap justify-end gap-1">
      <DownloadInvoiceButton invoice={invoice} label />
      <EmailInvoiceButton invoice={invoice} label />
      {invoice.paid_on && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={unpay.isPending}
          onClick={() => unpay.mutate(invoice)}
        >
          <Undo2 /> Mark unpaid
        </Button>
      )}
    </div>
  );
}
