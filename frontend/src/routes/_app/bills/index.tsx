import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { FileUp, Plus } from "lucide-react";
import { useRef, useState } from "react";

import { handOffPdf } from "@/components/bill-editor";
import { BillStatus } from "@/components/bill-payments";
import { FilterBar } from "@/components/filter-bar";
import { NativeSelect } from "@/components/form";
import { EmptyState, Page, Stat, TableSkeleton } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney, formatMonth, formatNumber } from "@/lib/format";
import { useList } from "@/lib/queries";
import type { BillService, BillSummary } from "@/lib/types";

export const Route = createFileRoute("/_app/bills/")({
  staticData: { title: "Municipal bills" },
  component: BillsPage,
});

const usageText = (services: Record<string, BillService>) =>
  Object.values(services)
    .filter((service) => service.usage !== null)
    .map((service) => `${formatNumber(service.usage ?? 0)} ${service.usage_unit}`.trim())
    .join(", ") || "—";

/** Which bills the table shows. The stats always cover the whole date range. */
const SHOW: Record<string, { label: string; keep: (row: BillSummary) => boolean }> = {
  all: { label: "All bills", keep: () => true },
  unsettled: { label: "Unsettled", keep: (row) => row.status !== "settled" },
  settled: { label: "Settled", keep: (row) => row.status === "settled" },
};

function BillsPage() {
  const [show, setShow] = useState("all");
  const { data: rows, isPending } = useList<BillSummary>("bills");
  const navigate = useNavigate();
  const pdfInput = useRef<HTMLInputElement>(null);

  const total = rows?.reduce((sum, row) => sum + row.total, 0) ?? 0;
  const water =
    rows?.reduce(
      (sum, row) =>
        sum +
        Object.values(row.services)
          .filter((service) => service.destination === "water")
          .reduce((used, service) => used + (service.usage ?? 0), 0),
      0,
    ) ?? 0;
  const owing = rows?.filter(SHOW.unsettled.keep) ?? [];
  const visible = rows?.filter(SHOW[show].keep);
  // Bills on different templates can have different services, so the columns follow the rows.
  const shown = [...new Set(rows?.flatMap((row) => Object.keys(row.services)))];

  return (
    <Page
      filters={<FilterBar />}
      description="Each bill, split by rental unit, line by line. Saving one fills in Water & electricity and Rates & taxes."
      actions={
        <>
          <Button variant="outline" onClick={() => pdfInput.current?.click()}>
            <FileUp /> Upload PDF
          </Button>
          <input
            ref={pdfInput}
            type="file"
            hidden
            aria-label="Bill PDF"
            accept=".pdf,application/pdf"
            onChange={(e) => {
              const pdf = e.target.files?.[0];
              e.target.value = "";
              if (!pdf) return;
              handOffPdf(pdf);
              void navigate({ to: "/bills/new" });
            }}
          />
          <Button asChild>
            <Link to="/bills/new">
              <Plus /> Log bill
            </Link>
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Total billed"
          value={formatMoney(total)}
          tone="out"
          hint={`${rows?.length ?? 0} ${rows?.length === 1 ? "bill" : "bills"}, including VAT`}
        />
        <Stat
          label="Still owed"
          value={formatMoney(owing.reduce((sum, row) => sum + row.amount_owed, 0))}
          tone={owing.length ? "out" : undefined}
          hint={`${owing.length} unsettled ${owing.length === 1 ? "bill" : "bills"}`}
        />
        <Stat
          label="Average per bill"
          value={formatMoney(rows?.length ? total / rows.length : 0)}
        />
        <Stat label="Water used" value={`${formatNumber(water)} kL`} />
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

      {isPending && !rows ? (
        <TableSkeleton />
      ) : visible?.length ? (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Units</TableHead>
                {shown.map((category) => (
                  <TableHead key={category} className="hidden text-right lg:table-cell">
                    {category}
                  </TableHead>
                ))}
                <TableHead className="hidden text-right sm:table-cell">Usage</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() =>
                    void navigate({ to: "/bills/$billId", params: { billId: String(row.id) } })
                  }
                >
                  <TableCell>{formatMonth(row.period)}</TableCell>
                  <TableCell>
                    <BillStatus bill={row} />
                  </TableCell>
                  <TableCell className="hidden max-w-40 truncate sm:table-cell">
                    {row.units.map((unit) => unit.rental_unit_name).join(", ")}
                  </TableCell>
                  {shown.map((category) => (
                    <TableCell
                      key={category}
                      className="hidden text-right tabular-nums lg:table-cell"
                    >
                      {row.services[category] ? formatMoney(row.services[category].total) : "—"}
                    </TableCell>
                  ))}
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {usageText(row.services)}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(row.total)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <EmptyState
          title={rows?.length ? "None of this period's bills match" : "No bills in this period"}
        >
          Upload a bill's PDF to have its numbers read in, or use Log bill to enter one by hand.
        </EmptyState>
      )}
    </Page>
  );
}
