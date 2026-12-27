import { Plus } from "lucide-react";
import { useState } from "react";

import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { EmptyState, flexCell, ListState, ListTable, Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RentCell, RentDialog } from "@/features/rent";
import { useRentSchedules } from "@/features/rent/api";

import { useUnits } from "./api";
import type { RentalUnit } from "./types";
import { UnitDialog, useUnitDialog } from "./unit-dialog";

export function UnitsPage() {
  const query = useUnits();
  const rows = query.data;
  const dialog = useUnitDialog();
  const { data: schedules } = useRentSchedules();
  const rentOf = (unit: RentalUnit) => schedules?.find((s) => s.rental_unit === unit.id);
  const [rentFor, setRentFor] = useState<RentalUnit | null>(null);

  return (
    <Page
      filters={<FilterBar />}
      description="The properties you rent out. In/out totals follow the date filter. Set a unit's rent to have its invoice made every month."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> Add unit
        </Button>
      }
    >
      <ListState
        query={query}
        rows={rows}
        skeletonRows={3}
        empty={
          <EmptyState title="No rental units yet">Add one so you can filter by unit.</EmptyState>
        }
      >
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Unit</TableHead>
                <TableHead className="hidden sm:table-cell">Address</TableHead>
                <TableHead>Rent</TableHead>
                <TableHead className="text-right">In</TableHead>
                <TableHead className="text-right">Out</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Net</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => dialog.openEdit(row)}
                >
                  <TableCell className={`${flexCell} font-medium`}>
                    {row.name} {!row.is_active && <Badge variant="outline">Inactive</Badge>}
                  </TableCell>
                  <TableCell className="hidden max-w-56 truncate text-muted-foreground sm:table-cell">
                    {row.address || "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <RentCell schedule={rentOf(row)} onOpen={() => setRentFor(row)} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={row.income} kind="income" />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={row.expense} kind="expense" />
                  </TableCell>
                  <TableCell className="hidden text-right font-medium sm:table-cell">
                    <Money value={row.income - row.expense} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>

      {rentFor && (
        <RentDialog
          key={rentFor.id}
          unit={rentFor}
          schedule={rentOf(rentFor)}
          onClose={() => setRentFor(null)}
        />
      )}

      <UnitDialog dialog={dialog} />
    </Page>
  );
}
