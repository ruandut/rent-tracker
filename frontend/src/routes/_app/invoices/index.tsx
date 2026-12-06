import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CircleCheck, LayoutTemplate, Plus, Undo2 } from "lucide-react";
import { useState } from "react";

import {
  DownloadInvoiceButton,
  EmailInvoiceButton,
  EmailStatus,
  InvoiceLines,
  InvoiceStatus,
  KindChip,
  PaidMenu,
  PayDialog,
  PaymentDetailsNotice,
  useUnpay,
} from "@/components/bill-invoices";
import { CrudDialog } from "@/components/crud-dialog";
import { CustomInvoiceDialog } from "@/components/custom-invoice-dialog";
import { Field, NativeSelect } from "@/components/form";
import { EmptyState, flexCell, Page, Stat, TableSkeleton } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api, useList, useRemove } from "@/lib/api";
import { formatMoney, formatMonth, today } from "@/lib/format";
import type { Invoice } from "@/lib/types";

export const Route = createFileRoute("/_app/invoices/")({
  staticData: { title: "Invoices" },
  component: InvoicesPage,
});

/** Which invoices the table shows. The stats always cover the whole date range. */
const SHOW: Record<string, { label: string; keep: (row: Invoice) => boolean }> = {
  all: { label: "All invoices", keep: () => true },
  unpaid: { label: "Unpaid", keep: (row) => !row.paid_on },
  paid: { label: "Paid", keep: (row) => !!row.paid_on },
  rent: { label: "Rent", keep: (row) => row.kind === "rent" },
  bill: { label: "Municipal", keep: (row) => row.kind === "bill" },
  custom: { label: "Other", keep: (row) => row.kind === "custom" },
  owner: { label: "The owner's", keep: (row) => row.owner },
};

const sum = (rows: Invoice[]) => rows.reduce((total, row) => total + Number(row.total), 0);
const plural = (count: number) => `${count} ${count === 1 ? "invoice" : "invoices"}`;

function InvoicesPage() {
  const [show, setShow] = useState("all");
  const { data: all, isPending } = useList<Invoice>("invoices");
  const rows = all?.filter(SHOW[show].keep);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [rentOpen, setRentOpen] = useState<Invoice | null>(null);
  // An invoice made by hand, or "new" for the New invoice dialog.
  const [customOpen, setCustomOpen] = useState<Invoice | "new" | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const unpaid = all?.filter((row) => !row.paid_on) ?? [];
  const overdue = unpaid.filter((row) => row.due_on !== null && row.due_on < today());
  const paid = all?.filter((row) => row.paid_on) ?? [];

  return (
    <Page
      filters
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
          value={formatMoney(sum(unpaid))}
          tone={unpaid.length ? "out" : undefined}
          hint={plural(unpaid.length)}
        />
        <Stat
          label="Overdue"
          value={formatMoney(sum(overdue))}
          tone={overdue.length ? "out" : undefined}
          hint={plural(overdue.length)}
        />
        <Stat label="Paid" value={formatMoney(sum(paid))} tone="in" hint={plural(paid.length)} />
      </div>

      <NativeSelect
        aria-label="Show"
        className="w-auto justify-self-start"
        value={show}
        onChange={(e) => setShow(e.target.value)}
      >
        {Object.entries(SHOW).map(([value, { label }]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </NativeSelect>

      {isPending && !all ? (
        <TableSkeleton />
      ) : rows?.length ? (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="hidden sm:table-cell">Number</TableHead>
                <TableHead>Month</TableHead>
                <TableHead>For</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="w-0">
                  <span className="sr-only">Payment</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  title={
                    row.kind === "bill"
                      ? "Open the bill"
                      : row.kind === "rent"
                        ? "Open the rent invoice"
                        : "Open the invoice"
                  }
                  onClick={() =>
                    row.kind === "rent"
                      ? setRentOpen(row)
                      : row.kind === "custom"
                        ? setCustomOpen(row)
                        : void navigate({
                            to: "/bills/$billId",
                            params: { billId: String(row.bill) },
                          })
                  }
                >
                  <TableCell className="hidden tabular-nums sm:table-cell">{row.number}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatMonth(row.period)}</TableCell>
                  <TableCell className={flexCell}>
                    <span className="font-medium">{row.rental_unit_name}</span>{" "}
                    <span className="hidden sm:inline">
                      <KindChip invoice={row} />
                    </span>
                    <span className="text-muted-foreground"> · </span>
                    <InvoiceStatus invoice={row} />
                    <span className="hidden lg:inline">
                      {(row.emailed_at || row.email_error) && (
                        <span className="text-muted-foreground"> · </span>
                      )}
                      <EmailStatus invoice={row} />
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(Number(row.total))}
                  </TableCell>
                  <TableCell className="w-0 text-right whitespace-nowrap">
                    <DownloadInvoiceButton invoice={row} />
                    <EmailInvoiceButton invoice={row} />
                    {row.paid_on ? (
                      <PaidMenu invoice={row} />
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Mark ${row.number} paid`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPaying(row);
                        }}
                      >
                        <CircleCheck />
                        <span className="hidden md:inline">Mark paid</span>
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <EmptyState
          title={
            all?.length ? "None of this period's invoices match" : "No invoices in this period"
          }
        >
          Invoices are made when a municipal bill is saved, each month from the rent set on the
          Units page, and by hand with New invoice.
        </EmptyState>
      )}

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

      {paying && (
        <PayDialog
          invoice={paying}
          onClose={() => setPaying(null)}
          onPaid={() => {
            setPaying(null);
            void queryClient.invalidateQueries({ queryKey: ["invoices"] });
          }}
        />
      )}
    </Page>
  );
}

/**
 * A rent invoice. While it's unpaid its rent line, due date and notes can change, or it can be
 * deleted; municipal charges on it change only through their bill.
 */
function RentInvoiceDialog({
  invoice: opened,
  onClose,
}: {
  invoice: Invoice;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [invoice, setInvoice] = useState(opened);
  const unpay = useUnpay(setInvoice);
  const rent = invoice.lines.find((line) => line.charge_type === "rent");
  const suffix = `, ${formatMonth(invoice.period)}`;
  const [form, setForm] = useState({
    amount: rent?.total ?? "0",
    description: (rent?.description ?? "Rent").replace(suffix, ""),
    due_on: invoice.due_on ?? "",
    notes: invoice.notes,
  });
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const save = useMutation({
    mutationFn: () =>
      api<Invoice>(`/api/invoices/${invoice.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ ...form, due_on: form.due_on || null }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      onClose();
    },
  });
  const remove = useRemove("invoices", `Invoice ${invoice.number}`);
  const paid = !!invoice.paid_on;

  return (
    <CrudDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${invoice.rental_unit_name}'s invoice ${invoice.number}`}
      description={
        paid
          ? "It's marked paid, so it can't change. Mark it unpaid first."
          : invoice.bills.length
            ? "Municipal charges on it change through their bill. Deleting it puts them back to wait for the next rent invoice."
            : "Deleting it doesn't make it again; the next one comes next month."
      }
      onSubmit={() => (paid ? onClose() : save.mutate())}
      saving={save.isPending}
      error={save.error?.message}
      onDelete={paid ? undefined : () => remove.mutate(invoice.id)}
      deleteLabel={`invoice ${invoice.number}`}
    >
      <fieldset disabled={paid} className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Rent" htmlFor="ri-amount">
            <Input
              id="ri-amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              required
              value={form.amount}
              onChange={(e) => set("amount", e.target.value)}
            />
          </Field>
          <Field label="Due" htmlFor="ri-due">
            <Input
              id="ri-due"
              type="date"
              value={form.due_on}
              onChange={(e) => set("due_on", e.target.value)}
            />
          </Field>
        </div>
        <Field label="Invoice line" htmlFor="ri-description">
          <Input
            id="ri-description"
            required
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </Field>
        <Field label="Notes" htmlFor="ri-notes">
          <Input id="ri-notes" value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </Field>
      </fieldset>
      <div className="-ml-9">
        <InvoiceLines invoice={invoice} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium tabular-nums">Total {formatMoney(Number(invoice.total))}</span>
        <span className="flex flex-wrap justify-end gap-1">
          <DownloadInvoiceButton invoice={invoice} label />
          <EmailInvoiceButton invoice={invoice} label />
          {paid && (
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
        </span>
      </div>
    </CrudDialog>
  );
}
