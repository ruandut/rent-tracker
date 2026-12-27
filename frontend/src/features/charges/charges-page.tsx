import { Plus } from "lucide-react";
import { useState } from "react";

import { FilterBar } from "@/components/filter-bar";
import { LabelOptions, NativeSelect } from "@/components/form";
import { EmptyState, flexCell, ListState, ListTable, Page, Stat } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BillBadge, useOpenBill } from "@/features/bills";
import { useStartingUnit } from "@/features/units/api";
import { formatMoney, formatMonth } from "@/lib/format";
import { formatCents, sumCents, toCents } from "@/lib/money";

import { useCharges } from "./api";
import { ChargeDialog, useChargeDialog } from "./charge-dialog";
import { CHARGE_CATEGORIES, type ChargeCategory } from "./types";

export function ChargesPage() {
  const [category, setCategory] = useState<ChargeCategory | "">("");
  const query = useCharges(category);
  const rows = query.data;
  const startingUnit = useStartingUnit();
  const dialog = useChargeDialog();
  const openBill = useOpenBill();

  const total = sumCents(rows, (row) => row.amount);
  const byCategory = new Map<ChargeCategory, number>();
  for (const row of rows ?? [])
    byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + toCents(row.amount));
  const top = [...byCategory.entries()].sort(([, a], [, b]) => b - a).slice(0, 2);

  return (
    <Page
      filters={<FilterBar />}
      description="What the municipality (or body corporate) bills each unit per month."
      actions={
        <Button onClick={() => dialog.openNew({ rental_unit: startingUnit })}>
          <Plus /> Log charge
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Total billed"
          value={formatCents(total)}
          tone="out"
          hint={`${rows?.length ?? 0} charges`}
        />
        {top.map(([cat, value]) => (
          <Stat key={cat} label={CHARGE_CATEGORIES[cat]} value={formatCents(value)} />
        ))}
      </div>

      <NativeSelect
        aria-label="Category"
        className="w-auto justify-self-start"
        value={category}
        onChange={(e) => setCategory(e.target.value as ChargeCategory | "")}
      >
        <option value="">All categories</option>
        <LabelOptions labels={CHARGE_CATEGORIES} />
      </NativeSelect>

      <ListState query={query} rows={rows} empty={<EmptyState title="No charges in this period" />}>
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="hidden md:table-cell">Description</TableHead>
                <TableHead className="text-right">Amount</TableHead>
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
                  <TableCell className="max-w-24 truncate sm:max-w-40">
                    {row.rental_unit_name}
                  </TableCell>
                  <TableCell className={flexCell}>
                    {CHARGE_CATEGORIES[row.category]}{" "}
                    {row.transaction && (
                      <Badge
                        variant="secondary"
                        className="align-top"
                        title="Linked to a payment in Expense tracking"
                      >
                        Paid
                      </Badge>
                    )}{" "}
                    {row.bill && <BillBadge />}
                  </TableCell>
                  <TableCell className="hidden max-w-56 truncate text-muted-foreground md:table-cell">
                    {row.description || "—"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(row.amount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>

      <ChargeDialog dialog={dialog} />
    </Page>
  );
}
