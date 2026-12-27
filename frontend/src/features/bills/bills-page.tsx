import { Link, useNavigate } from "@tanstack/react-router";
import { FileUp, Plus } from "lucide-react";
import { useRef, useState } from "react";

import { EmptyState, ListState, Page, Stat } from "@/components/page";
import { Button } from "@/components/ui/button";
import { type Views, ViewSelect } from "@/components/view-select";
import { FilterBar } from "@/features/filters";
import { formatCount, formatNumber } from "@/lib/format";
import { formatCents, sumCents } from "@/lib/money";

import { useBills } from "./api";
import { BillsTable } from "./bills-table";
import type { BillSummary } from "./types";
import { handOffPdf } from "./use-bill-pdf";

/** Which bills the table shows. The stats always cover the whole date range. */
const SHOW: Views<BillSummary> = {
  all: { label: "All bills", keep: () => true },
  unsettled: { label: "Unsettled", keep: (row) => row.status !== "settled" },
  settled: { label: "Settled", keep: (row) => row.status === "settled" },
};

const waterUsed = (rows: BillSummary[]) =>
  rows
    .flatMap((row) => Object.values(row.services))
    .filter((service) => service.destination === "water")
    .reduce((used, service) => used + (service.usage ?? 0), 0);

export function BillsPage() {
  const [show, setShow] = useState("all");
  const query = useBills();
  const rows = query.data;
  const navigate = useNavigate();
  const pdfInput = useRef<HTMLInputElement>(null);

  const total = sumCents(rows, (row) => row.total);
  const owing = rows?.filter(SHOW.unsettled.keep) ?? [];
  const visible = rows?.filter(SHOW[show].keep);

  // Bills on different templates can have different services. From every bill in the period, so
  // the columns hold still while what's shown is narrowed.
  const services = [...new Set(rows?.flatMap((row) => Object.keys(row.services)))];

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
          value={formatCents(total)}
          tone="out"
          hint={`${formatCount(rows?.length ?? 0, "bill")}, including VAT`}
        />
        <Stat
          label="Still owed"
          value={formatCents(sumCents(owing, (row) => row.amount_owed))}
          tone={owing.length ? "out" : undefined}
          hint={formatCount(owing.length, "unsettled bill")}
        />
        <Stat
          label="Average per bill"
          value={formatCents(rows?.length ? total / rows.length : 0)}
        />
        <Stat label="Water used" value={`${formatNumber(waterUsed(rows ?? []))} kL`} />
      </div>

      <ViewSelect views={SHOW} value={show} onChange={setShow} />

      <ListState
        query={query}
        rows={visible}
        empty={
          <EmptyState
            title={rows?.length ? "None of this period's bills match" : "No bills in this period"}
          >
            Upload a bill's PDF to have its numbers read in, or use Log bill to enter one by hand.
          </EmptyState>
        }
      >
        {(visible) => <BillsTable rows={visible} services={services} />}
      </ListState>
    </Page>
  );
}
