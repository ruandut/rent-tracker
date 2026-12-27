import { Link } from "@tanstack/react-router";
import { LayoutTemplate, Plus } from "lucide-react";
import { useState } from "react";

import { FilterBar } from "@/components/filter-bar";
import { EmptyState, ListState, Page, Stat } from "@/components/page";
import { Button } from "@/components/ui/button";
import { type Views, ViewSelect } from "@/components/view-select";
import { useOpenBill } from "@/features/bills";
import { formatCount, today } from "@/lib/format";
import { formatCents, sumCents } from "@/lib/money";

import { useInvoices } from "./api";
import { CustomInvoiceDialog } from "./custom-invoice-dialog";
import { PaymentDetailsNotice } from "./invoice-status";
import { InvoiceTable } from "./invoice-table";
import { RentInvoiceDialog } from "./rent-invoice-dialog";
import type { Invoice } from "./types";

/** Which invoices the table shows. The stats always cover the whole date range. */
const SHOW: Views<Invoice> = {
  all: { label: "All invoices", keep: () => true },
  unpaid: { label: "Unpaid", keep: (row) => !row.paid_on },
  paid: { label: "Paid", keep: (row) => !!row.paid_on },
  rent: { label: "Rent", keep: (row) => row.kind === "rent" },
  bill: { label: "Municipal", keep: (row) => row.kind === "bill" },
  custom: { label: "Other", keep: (row) => row.kind === "custom" },
  owner: { label: "The owner's", keep: (row) => row.owner },
};

export function InvoicesPage() {
  const [show, setShow] = useState("all");
  const query = useInvoices();
  const all = query.data;
  const rows = all?.filter(SHOW[show].keep);
  const [rentOpen, setRentOpen] = useState<Invoice | null>(null);
  // An invoice made by hand, or "new" for the New invoice dialog.
  const [customOpen, setCustomOpen] = useState<Invoice | "new" | null>(null);
  const openBill = useOpenBill();
  const open = (invoice: Invoice) => {
    if (invoice.kind === "rent") setRentOpen(invoice);
    else if (invoice.kind === "custom") setCustomOpen(invoice);
    else if (invoice.bill) openBill(invoice.bill);
  };

  const unpaid = all?.filter((row) => !row.paid_on) ?? [];
  const overdue = unpaid.filter((row) => row.due_on !== null && row.due_on < today());
  const paid = all?.filter((row) => row.paid_on) ?? [];

  return (
    <Page
      filters={<FilterBar />}
      description="Each unit's monthly rent, each share of the municipal bills, and invoices you make by hand. A bill's invoices change only through the bill."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link to="/invoice-templates">
              <LayoutTemplate /> Invoice templates
            </Link>
          </Button>
          <Button onClick={() => setCustomOpen("new")}>
            <Plus /> New invoice
          </Button>
        </div>
      }
    >
      <PaymentDetailsNotice invoices={all ?? []} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Still unpaid"
          value={formatCents(sumCents(unpaid, (row) => row.total))}
          tone={unpaid.length ? "out" : undefined}
          hint={formatCount(unpaid.length, "invoice")}
        />
        <Stat
          label="Overdue"
          value={formatCents(sumCents(overdue, (row) => row.total))}
          tone={overdue.length ? "out" : undefined}
          hint={formatCount(overdue.length, "invoice")}
        />
        <Stat
          label="Paid"
          value={formatCents(sumCents(paid, (row) => row.total))}
          tone="in"
          hint={formatCount(paid.length, "invoice")}
        />
      </div>

      <ViewSelect views={SHOW} value={show} onChange={setShow} />

      <ListState
        query={query}
        rows={rows}
        empty={
          <EmptyState
            title={
              all?.length ? "None of this period's invoices match" : "No invoices in this period"
            }
          >
            Invoices are made when a municipal bill is saved, each month from the rent set on the
            Units page, and by hand with New invoice.
          </EmptyState>
        }
      >
        {(rows) => <InvoiceTable rows={rows} onOpen={open} />}
      </ListState>

      {customOpen && (
        <CustomInvoiceDialog
          key={customOpen === "new" ? "new" : customOpen.id}
          invoice={customOpen === "new" ? undefined : customOpen}
          onClose={() => setCustomOpen(null)}
        />
      )}

      {rentOpen && (
        <RentInvoiceDialog key={rentOpen.id} invoice={rentOpen} onClose={() => setRentOpen(null)} />
      )}
    </Page>
  );
}
