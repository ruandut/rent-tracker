import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CircleCheck, LayoutTemplate } from "lucide-react";
import { useState } from "react";

import {
  DownloadInvoiceButton,
  InvoiceStatus,
  PayDialog,
  PaymentDetailsNotice,
} from "@/components/bill-invoices";
import { NativeSelect } from "@/components/form";
import { EmptyState, flexCell, Page, Stat, TableSkeleton } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useList } from "@/lib/api";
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
  owner: { label: "The owner's", keep: (row) => row.owner },
};

const sum = (rows: Invoice[]) => rows.reduce((total, row) => total + Number(row.total), 0);
const plural = (count: number) => `${count} ${count === 1 ? "invoice" : "invoices"}`;

function InvoicesPage() {
  const [show, setShow] = useState("all");
  const { data: all, isPending } = useList<Invoice>("invoices");
  const rows = all?.filter(SHOW[show].keep);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const unpaid = all?.filter((row) => !row.paid_on) ?? [];
  const overdue = unpaid.filter((row) => row.due_on !== null && row.due_on < today());
  const paid = all?.filter((row) => row.paid_on) ?? [];

  return (
    <Page
      filters
      description="What each unit, and the owner, owes from the municipal bills. They're made when a bill is saved, and change only through their bill."
      actions={
        <Button variant="outline" asChild>
          <Link to="/invoice-templates">
            <LayoutTemplate /> Invoice templates
          </Link>
        </Button>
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
                  title="Open the bill"
                  onClick={() =>
                    void navigate({ to: "/bills/$billId", params: { billId: String(row.bill) } })
                  }
                >
                  <TableCell className="hidden tabular-nums sm:table-cell">{row.number}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatMonth(row.period)}</TableCell>
                  <TableCell className={flexCell}>
                    <span className="font-medium">{row.rental_unit_name}</span>
                    <span className="text-muted-foreground"> · </span>
                    <InvoiceStatus invoice={row} />
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(Number(row.total))}
                  </TableCell>
                  <TableCell className="w-0 text-right whitespace-nowrap">
                    <DownloadInvoiceButton invoice={row} />
                    {!row.paid_on && (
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
          Invoices are made when a municipal bill is saved.
        </EmptyState>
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
