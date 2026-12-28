import { Plus } from "lucide-react";

import { EmptyState, flexCell, ListState, ListTable, Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UTILITY_KINDS } from "@/features/utilities/types";

import { useMeters } from "./api";
import { MeterDialog, useMeterDialog } from "./meter-dialog";

export function MetersPage() {
  const query = useMeters();
  const rows = query.data;
  const dialog = useMeterDialog();

  return (
    <Page
      description="Each municipal meter and the unit it serves. A bill PDF uses these to split its readings and fees between units."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> Add meter
        </Button>
      }
    >
      <ListState
        query={query}
        rows={rows}
        skeletonRows={3}
        empty={
          <EmptyState title="No meters yet">
            Upload a bill PDF and link its meters from there, or add them here by the number on the
            bill.
          </EmptyState>
        }
      >
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Meter</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead className="hidden sm:table-cell">Kind</TableHead>
                <TableHead className="hidden sm:table-cell">Connection</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => dialog.openEdit(row)}
                >
                  <TableCell className={`${flexCell} font-medium tabular-nums`}>
                    {row.number} {row.prepaid && <Badge variant="outline">Prepaid</Badge>}
                  </TableCell>
                  <TableCell className="max-w-32 truncate">{row.rental_unit_name}</TableCell>
                  <TableCell className="hidden sm:table-cell">{UTILITY_KINDS[row.kind]}</TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">
                    {[row.connection, row.tariff].filter(Boolean).join(", ") || "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>

      <MeterDialog dialog={dialog} />
    </Page>
  );
}
