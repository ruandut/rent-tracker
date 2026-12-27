import { Droplets, Plus, Zap } from "lucide-react";
import { useState } from "react";

import { FilterBar } from "@/components/filter-bar";
import { EmptyState, flexCell, ListState, ListTable, Page, Stat } from "@/components/page";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BillBadge, useOpenBill } from "@/features/bills";
import { useStartingUnit } from "@/features/units/api";
import { formatMoney, formatMonth, formatNumber } from "@/lib/format";
import { formatCents, sumCents } from "@/lib/money";

import { useReadings } from "./api";
import { ReadingDialog, useReadingDialog } from "./reading-dialog";
import { UTILITY_KINDS, UTILITY_UNITS, type UtilityKind } from "./types";
import { UsageBars } from "./usage-bars";

export function UtilitiesPage() {
  const [kind, setKind] = useState<UtilityKind>("water");
  const query = useReadings(kind);
  const rows = query.data;
  const startingUnit = useStartingUnit();
  const dialog = useReadingDialog();
  const openBill = useOpenBill();
  const name = UTILITY_KINDS[kind].toLowerCase();
  const unit = UTILITY_UNITS[kind];

  const measured = rows?.filter((r) => r.usage != null) ?? [];
  const totalUsage = measured.reduce((s, r) => s + (r.usage ?? 0), 0);
  const totalCost = sumCents(rows, (row) => row.cost ?? 0);
  const months = new Set(measured.map((r) => r.period)).size;

  return (
    <Page
      filters={<FilterBar />}
      description="Monthly usage per unit, from the municipal bill or your own meter readings."
      actions={
        <Button onClick={() => dialog.openNew({ kind, rental_unit: startingUnit })}>
          <Plus /> Log reading
        </Button>
      }
    >
      <Tabs value={kind} onValueChange={(v) => setKind(v as UtilityKind)}>
        <TabsList>
          <TabsTrigger value="water">
            <Droplets /> Water
          </TabsTrigger>
          <TabsTrigger value="electricity">
            <Zap /> Electricity
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label={`Total ${name}`} value={`${formatNumber(totalUsage)} ${unit}`} />
        <Stat
          label="Average per month"
          value={`${formatNumber(measured.length ? totalUsage / measured.length : 0)} ${unit}`}
          hint={`Per unit, per month · ${months} months`}
        />
        <Stat label="Total cost" value={formatCents(totalCost)} tone="out" />
      </div>

      {measured.length > 0 && <UsageBars rows={measured} kind={kind} />}

      <ListState
        query={query}
        rows={rows}
        empty={<EmptyState title={`No ${name} readings in this period`} />}
      >
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Meter</TableHead>
                <TableHead className="text-right">Usage</TableHead>
                <TableHead className="text-right">Cost</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => (row.bill ? openBill(row.bill) : dialog.openEdit(row))}
                >
                  <TableCell>{formatMonth(row.period)}</TableCell>
                  <TableCell className={flexCell}>
                    {row.rental_unit_name} {row.bill && <BillBadge />}
                  </TableCell>
                  <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                    {row.meter_reading != null ? formatNumber(row.meter_reading) : "—"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {row.usage != null ? `${formatNumber(row.usage)} ${unit}` : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.cost != null ? formatMoney(row.cost) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>

      <ReadingDialog dialog={dialog} />
    </Page>
  );
}
